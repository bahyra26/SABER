"""Audit acquired & reused datasets, prevent split/benchmark leakage, and emit unified manifests."""

from __future__ import annotations

import csv
import json
import os
import random
import shutil
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image

from build_benchmark_protection import FAILURE_REGISTRY_PATH, PROTECTED_MANIFEST_PATH, ProtectedBenchmarkMatcher
from build_phase210 import union_find
from prepare_dataset import RATIOS, orientation_hashes
from storage_budget import (
    AI_ROOT,
    DATASETS_ROOT,
    HARD_LIMIT_BYTES,
    MANIFESTS_ROOT,
    PROCESSED_ROOT,
    QUARANTINE_ROOT,
    TARGET_PERMANENT_BYTES,
    TIER_LIMITS_BYTES,
    StorageBudgetGuard,
    clean_tmp_dir,
    ensure_required_dirs,
    measure_current_ai_bytes,
    sha256_file,
    write_json,
)

SPLITS_DIR = MANIFESTS_ROOT / "splits"
STAGE_META_DIR = PROCESSED_ROOT / "_stage_receipts"

MAX_DIM_BY_OBJECTIVE = {
    "visible_hazard_screening": 1280,
    "unknown_object_screening": 640,
    "material_condition_assessment": 640,
    "material_classification": 640,
}

OBJECTIVE_TO_TIER = {
    "visible_hazard_screening": "hazard_screening",
    "unknown_object_screening": "ood_screening",
    "material_condition_assessment": "material_condition",
    "material_classification": "material_classification",
}


def _verify_protected_baseline(guard: StorageBudgetGuard) -> None:
    expected = guard.baseline.get("protected_hashes", {})
    for rel, exp_hash in expected.items():
        path = AI_ROOT / rel
        if not path.is_file():
            raise RuntimeError(f"Protected baseline file missing: {rel}")
        cur_hash = sha256_file(path)
        if cur_hash != exp_hash:
            raise RuntimeError(f"Protected baseline file modified ({rel}): {cur_hash} != {exp_hash}")


def _orientation_fingerprints(path: Path) -> tuple[list[str], int, int]:
    with Image.open(path) as im:
        im.load()
        w, h = im.size
        fps = [f"{v:032x}" for v in orientation_hashes(im)]
    return fps, w, h


def _lsh_near_pairs(rows: list[dict[str, Any]], threshold: int = 8) -> tuple[list[tuple[int, int, int]], int]:
    """Return list of (idx_a, idx_b, hamming_distance) for pairs with distance <= threshold."""
    bands: list[dict[int, list[int]]] = [{} for _ in range(9)]
    shifts = [14 * i for i in range(8)] + [112]
    masks = [(1 << 14) - 1] * 8 + [(1 << 16) - 1]
    refs: list[int] = []
    pairs: list[tuple[int, int, int]] = []
    for idx, row in enumerate(rows):
        views = [int(x, 16) for x in row["fingerprints"]]
        cands: set[int] = set()
        for b_idx, (shift, mask) in enumerate(zip(shifts, masks)):
            for view in views:
                cands.update(bands[b_idx].get((view >> shift) & mask, ()))
            bands[b_idx].setdefault((views[0] >> shift) & mask, []).append(idx)
        for other in sorted(cands):
            dist = min((v ^ refs[other]).bit_count() for v in views)
            if dist <= threshold:
                pairs.append((other, idx, dist))
        refs.append(views[0])
    return pairs, len(pairs)


def _load_newly_acquired() -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    # Preload RecyBat24 COCO bboxes so studio white light-box background doesn't chain unrelated units
    rb_coco_path = PROCESSED_ROOT / "visible_hazard_screening/recybat24/annotations_coco.json"
    rb_bbox_by_name: dict[str, list[float]] = {}
    if rb_coco_path.is_file():
        rb_coco = json.loads(rb_coco_path.read_text(encoding="utf-8"))
        anns_by_id: dict[int, list[float]] = {}
        for a in rb_coco["annotations"]:
            anns_by_id.setdefault(a["image_id"], a["bbox"])
        for im in rb_coco["images"]:
            if im["id"] in anns_by_id:
                rb_bbox_by_name[im["file_name"]] = anns_by_id[im["id"]]

    for rec_path in sorted(PROCESSED_ROOT.glob("*/*/records.json")):
        items = json.loads(rec_path.read_text(encoding="utf-8"))
        for row in items:
            updated = dict(row)
            if updated["dataset_id"] == "recybat24":
                fp = AI_ROOT / updated["file_path"]
                b = rb_bbox_by_name.get(f"images/{fp.name}")
                if b and fp.is_file():
                    with Image.open(fp) as im:
                        x0, y0 = max(0, int(b[0])), max(0, int(b[1]))
                        x1, y1 = min(im.width, int(b[0] + b[2])), min(im.height, int(b[1] + b[3]))
                        crop = im.crop((x0, y0, max(x0 + 8, x1), max(y0 + 8, y1)))
                        updated["fingerprints"] = [f"{v:032x}" for v in orientation_hashes(crop)]
                cg = updated.get("capture_group", "")
                if ":unit_" in cg:
                    updated["capture_group"] = f"recybat24:unit_{cg.split(':unit_')[-1]}"
            elif updated["dataset_id"] == "hazmat13_symbols":
                updated["provisional_label"] = "hazard_symbol_placard"
            records.append({**updated, "reused_existing": False, "human_verified": False, "review_status": "pending_human_review"})
    return records


def _load_reused_canonical() -> list[dict[str, Any]]:
    reused: list[dict[str, Any]] = []

    # 1. Existing 5-class material classification benchmark (3,133 images)
    m5_dir = DATASETS_ROOT / "materials-five-expanded-v2"
    m5_manifest = json.loads((m5_dir / "manifest.json").read_text(encoding="utf-8"))
    for key, row in sorted(m5_manifest.items()):
        if row.get("status") != "kept":
            continue
        fpath = m5_dir / row["output"]
        if not fpath.is_file():
            continue
        fps, w, h = _orientation_fingerprints(fpath)
        fsize = fpath.stat().st_size
        sha = row["sha256"]
        reused.append({
            "image_id": f"m5v2-{sha[:12]}",
            "dataset_id": "materials_five_expanded_v2",
            "objective": "material_classification",
            "file_path": fpath.relative_to(AI_ROOT).as_posix(),
            "split": row["split"],
            "original_label": row.get("original_label") or row["target_class"],
            "provisional_label": row["target_class"],
            "annotation_format": "folder_class_label",
            "bbox_count": 0,
            "orig_width": w,
            "orig_height": h,
            "width": w,
            "height": h,
            "file_bytes": fsize,
            "raw_sha256": sha,
            "processed_sha256": sha,
            "fingerprints": fps,
            "capture_group": row.get("capture_group") or "",
            "split_group": row.get("split_group") or row.get("duplicate_group") or sha,
            "ambiguous_flag": False,
            "ambiguity_reason": "",
            "human_verified": False,
            "review_status": row.get("review_status", "agent_visual_review_not_human"),
            "license_id": row.get("source_dataset", "mixed_archive"),
            "license_status": row.get("license_status", "Mixed archive provenance; rights unverified"),
            "deployment_training_eligible": False,
            "source_url": row.get("source_url") or "local://ai/datasets/materials-five-expanded-v2",
            "reused_existing": True,
        })

    # 2. Existing Safety Screening v1 non-material splits (1,751 distinct hazard/OOD screening images)
    s1_dir = DATASETS_ROOT / "safety-screening-v1"
    s1_manifest = json.loads((s1_dir / "manifest.json").read_text(encoding="utf-8"))
    for rev_id, row in sorted(s1_manifest.items()):
        if row.get("status") != "kept" or row["label"] == "material_candidate":
            continue
        fpath = s1_dir / row["output"]
        if not fpath.is_file():
            continue
        fps, w, h = _orientation_fingerprints(fpath)
        fsize = fpath.stat().st_size
        sha = row["sha256"]
        obj = "unknown_object_screening" if row["label"] == "unsupported_review" else "visible_hazard_screening"
        prov = {
            "battery_review": "hazard_battery",
            "medical_review": "hazard_medical_item",
            "unsupported_review": "unknown_unsupported_object",
        }[row["label"]]
        reused.append({
            "image_id": f"screenv1-{rev_id}",
            "dataset_id": "safety_screening_v1",
            "objective": obj,
            "file_path": fpath.relative_to(AI_ROOT).as_posix(),
            "split": row["split"],
            "original_label": row.get("original_label") or row["label"],
            "provisional_label": prov,
            "annotation_format": "folder_class_label",
            "bbox_count": 0,
            "orig_width": w,
            "orig_height": h,
            "width": w,
            "height": h,
            "file_bytes": fsize,
            "raw_sha256": sha,
            "processed_sha256": sha,
            "fingerprints": fps,
            "capture_group": row.get("capture_group") or "",
            "split_group": row.get("split_group") or row.get("duplicate_group") or sha,
            "ambiguous_flag": False,
            "ambiguity_reason": "",
            "human_verified": False,
            "review_status": row.get("review_status", "agent_visual_review_not_human"),
            "license_id": row.get("source_dataset", "mixed_archive"),
            "license_status": row.get("license_status", "Research only; image rights unverified"),
            "deployment_training_eligible": False,
            "source_url": row.get("source_url") or "local://ai/datasets/safety-screening-v1",
            "reused_existing": True,
        })

    # 3. Existing Phase 7.3 Material Condition records (398 records, referenced in-place under raw)
    c73_path = DATASETS_ROOT / "conditions-phase73-v1/experimental.json"
    if c73_path.is_file():
        c73 = json.loads(c73_path.read_text(encoding="utf-8"))
        for rec in c73.get("images", []):
            fpath = AI_ROOT / rec["image_path"]
            if not fpath.is_file():
                continue
            fps, w, h = _orientation_fingerprints(fpath)
            fsize = fpath.stat().st_size
            sha = rec["image_id"]
            cond_tags = [
                k for k in ("physical_damage", "suspected_mold", "discoloration", "visible_decay")
                if rec.get(k) == "present"
            ]
            prov = f"{rec.get('material_category', 'unknown')}:{'|'.join(cond_tags) if cond_tags else 'no_confirmed_present_condition'}"
            reused.append({
                "image_id": f"cond73-{sha[:12]}",
                "dataset_id": "conditions_phase73_v1",
                "objective": "material_condition_assessment",
                "file_path": fpath.relative_to(AI_ROOT).as_posix(),
                "split": rec.get("split") or "train",
                "original_label": rec.get("material_category", "unknown"),
                "provisional_label": prov,
                "annotation_format": "multi_head_condition_record",
                "bbox_count": 0,
                "orig_width": w,
                "orig_height": h,
                "width": w,
                "height": h,
                "file_bytes": fsize,
                "raw_sha256": sha,
                "processed_sha256": sha,
                "fingerprints": fps,
                "capture_group": rec.get("capture_group") or "",
                "split_group": rec.get("split_group") or rec.get("duplicate_group") or sha,
                "ambiguous_flag": any(rec.get(k) == "uncertain" for k in ("physical_damage", "suspected_mold", "discoloration", "visible_decay")),
                "ambiguity_reason": "agent_proposed_condition_uncertain_or_unverified",
                "human_verified": False,
                "review_status": rec.get("review_status", "agent_proposed_not_human"),
                "license_id": rec.get("source_dataset", "mixed_archive"),
                "license_status": rec.get("license_status", "Research only; rights unverified"),
                "deployment_training_eligible": False,
                "source_url": "local://ai/datasets/conditions-phase73-v1/experimental.json",
                "reused_existing": True,
            })

    return reused


def _quarantine_file(rec: dict[str, Any], reason: str, quarantined_log: list[dict[str, Any]]) -> None:
    src = AI_ROOT / rec["file_path"]
    if not rec.get("reused_existing") and src.is_file():
        qdir = QUARANTINE_ROOT / "audit_excluded" / rec["dataset_id"]
        qdir.mkdir(parents=True, exist_ok=True)
        shutil.move(str(src), str(qdir / src.name))
        rec["file_path"] = (qdir / src.name).relative_to(AI_ROOT).as_posix()
    quarantined_log.append({
        "image_id": rec["image_id"],
        "dataset_id": rec["dataset_id"],
        "objective": rec["objective"],
        "file_path": rec["file_path"],
        "reason": reason,
        "raw_sha256": rec.get("raw_sha256", ""),
    })


def _assign_grouped_splits(
    rows: list[dict[str, Any]],
    matcher: ProtectedBenchmarkMatcher,
    quarantined_log: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], dict[str, int]]:
    """Audit duplicates, block protected-benchmark training leakage, and assign grouped 70/15/15 splits."""
    kept: list[dict[str, Any]] = []
    seen_exact_new: dict[tuple[str, str], str] = {}
    dup_stats = {"exact_duplicates_quarantined": 0, "near_duplicate_links": 0, "near_duplicate_groups": 0, "benchmark_matches_quarantined": 0}

    # First pass: integrity & exact deduplication + protected benchmark barrier for newly acquired files
    for row in rows:
        row.setdefault("exact_dup_status", "unique")
        row.setdefault("near_dup_status", "unique")
        row.setdefault("near_dup_group", "")
        if row["reused_existing"]:
            kept.append(row)
            continue

        fpath = AI_ROOT / row["file_path"]
        if not fpath.is_file():
            quarantined_log.append({"image_id": row["image_id"], "dataset_id": row["dataset_id"], "reason": "missing_processed_file"})
            continue

        # Check resolution constraint strictly
        cap_dim = MAX_DIM_BY_OBJECTIVE[row["objective"]]
        if max(row["width"], row["height"]) > cap_dim:
            _quarantine_file(row, f"exceeds_max_dim_{cap_dim}", quarantined_log)
            continue

        # Check benchmark leakage on raw/processed SHA + LSH fingerprints + capture group
        bm = matcher.match(
            raw_sha256=row["raw_sha256"],
            processed_sha256=row["processed_sha256"],
            fingerprints=row["fingerprints"],
            capture_group=row.get("capture_group") or None,
        )
        if bm is not None:
            dup_stats["benchmark_matches_quarantined"] += 1
            _quarantine_file(row, f"protected_benchmark_match:{bm['reason']}", quarantined_log)
            continue

        # Check exact duplicate among newly acquired records in the same objective
        raw_key = (row["objective"], row["raw_sha256"])
        proc_key = (row["objective"], row["processed_sha256"])
        if raw_key in seen_exact_new or proc_key in seen_exact_new:
            dup_stats["exact_duplicates_quarantined"] += 1
            row["exact_dup_status"] = "exact_duplicate_quarantined"
            _quarantine_file(row, "exact_duplicate_within_objective", quarantined_log)
            continue
        seen_exact_new[raw_key] = row["image_id"]
        seen_exact_new[proc_key] = row["image_id"]
        kept.append(row)

    # Second pass: per-objective near-duplicate LSH clustering & split assignment
    by_obj: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in kept:
        by_obj[r["objective"]].append(r)

    final_kept: list[dict[str, Any]] = []
    for objective, obj_rows in sorted(by_obj.items()):
        pairs, link_count = _lsh_near_pairs(obj_rows, threshold=8)
        dup_stats["near_duplicate_links"] += link_count
        root, join = union_find(len(obj_rows))
        for a, b, _ in pairs:
            join(a, b)

        # Also join any records sharing a non-empty capture_group or frozen split_group
        anchor_map: dict[str, int] = {}
        for idx, row in enumerate(obj_rows):
            near_id = obj_rows[root(idx)]["processed_sha256"][:16]
            row["near_dup_group"] = f"{objective}:near:{near_id}"
            for key in (row.get("capture_group"), row.get("split_group")):
                if key:
                    if key in anchor_map:
                        join(idx, anchor_map[key])
                    else:
                        anchor_map[key] = idx

        # Count non-singleton near-duplicate clusters before capture merging for accurate telemetry
        near_cluster_counts = Counter(row["near_dup_group"] for row in obj_rows)
        dup_stats["near_duplicate_groups"] += sum(1 for c in near_cluster_counts.values() if c > 1)
        for row in obj_rows:
            if near_cluster_counts[row["near_dup_group"]] > 1:
                row["near_dup_status"] = "near_dup_member_grouped"

        # Group by unified component root
        components: dict[int, list[dict[str, Any]]] = defaultdict(list)
        for idx, row in enumerate(obj_rows):
            components[root(idx)].append(row)

        # If a component contains any reused record with a frozen split (especially val/test), respect it!
        alloc_counts = {s: Counter() for s in RATIOS}
        all_new_class_counts: Counter[str] = Counter()
        free_components: list[tuple[str, list[dict[str, Any]]]] = []

        for comp_id, members in sorted(components.items()):
            frozen_splits = {m["split"] for m in members if m["reused_existing"]}
            if frozen_splits:
                # Preserve reused frozen records in-place and quarantine any newly acquired overlaps
                for m in members:
                    if m["reused_existing"]:
                        m["split_group"] = f"{objective}:frozen:{m['split']}:{m['split_group']}"
                        alloc_counts[m["split"]][m["provisional_label"]] += 1
                        final_kept.append(m)
                    else:
                        _quarantine_file(m, "near_duplicate_of_reused_dataset_image", quarantined_log)
            else:
                sg = f"{objective}:grp:{members[0]['processed_sha256'][:16]}"
                for m in members:
                    m["split_group"] = sg
                    all_new_class_counts[m["provisional_label"]] += 1
                free_components.append((sg, members))

        # Balance-preserving grouped 70/15/15 split for free newly acquired components
        free_components.sort(key=lambda item: (-len(item[1]), item[0]))
        rng = random.Random(42)
        # Mild shuffle within equal-size buckets while keeping determinism
        sized_buckets: dict[int, list[tuple[str, list[dict[str, Any]]]]] = defaultdict(list)
        for item in free_components:
            sized_buckets[len(item[1])].append(item)
        ordered_free: list[tuple[str, list[dict[str, Any]]]] = []
        for sz in sorted(sized_buckets, reverse=True):
            b_items = sized_buckets[sz]
            rng.shuffle(b_items)
            ordered_free.extend(b_items)

        new_counts = {s: Counter() for s in RATIOS}
        for sg, members in ordered_free:
            lbl_counts = Counter(m["provisional_label"] for m in members)

            def split_cost(sp: str) -> float:
                score = 0.0
                for lbl, cnt in lbl_counts.items():
                    target = max(all_new_class_counts[lbl] * RATIOS[sp] / 100.0, 1.0)
                    before = new_counts[sp][lbl] - target
                    score += ((before + cnt) ** 2 - before**2) / target
                return score

            chosen = min(RATIOS, key=split_cost)
            new_counts[chosen].update(lbl_counts)
            for m in members:
                m["split"] = chosen
                final_kept.append(m)

    return final_kept, dup_stats


def _build_human_review_queue(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    queue: list[dict[str, Any]] = []
    q_idx = 0

    for row in sorted(rows, key=lambda r: (r["objective"], r["dataset_id"], r["image_id"])):
        reason = None
        prio = None
        role = "domain_material_reviewer"

        if row["objective"] == "visible_hazard_screening" and not row["reused_existing"]:
            if row["dataset_id"] == "openimages_v7_medical":
                prio = "P0-high"
                reason = "Medical/syringe Open Images candidate; verify needle/sharps vs sterile packaging before safety screening promotion."
                role = "b3_and_medical_safety_specialist"
            elif row["dataset_id"] == "hazmat13_symbols":
                prio = "P0-high"
                reason = "Hazard diamond placard reference; confirm applicability to authentic UMKM packaging context."
                role = "b3_and_chemical_safety_specialist"
            elif row["dataset_id"] == "taco_hazard":
                prio = "P0-high"
                reason = "Litter hazard candidate (broken glass/battery/aerosol/blister) with unverified per-image Flickr rights."
                role = "b3_and_license_reviewer"
            elif row.get("ambiguous_flag"):
                prio = "P1-medium"
                reason = "Multi-object battery scene; confirm dominant battery chemistry family boundaries."
                role = "battery_ewaste_specialist"
        elif row["objective"] == "unknown_object_screening" and not row["reused_existing"]:
            if row.get("ambiguous_flag"):
                prio = "P1-medium"
                reason = row.get("ambiguity_reason") or "Ambiguous or multi-object OOD image (e.g., co-occurring textile + non-textile); verify OOD target."
                role = "ood_screening_reviewer"
        elif row["objective"] == "material_condition_assessment" and not row["reused_existing"]:
            if "deterioration" in row["provisional_label"]:
                prio = "P1-medium"
                reason = "Organic visible rot/deterioration sample; confirm severity tier and never treat photo alone as chemical contamination status."
                role = "organic_condition_reviewer"
        elif row["objective"] == "material_classification" and not row["reused_existing"]:
            prio = "P0-high"
            reason = row.get("ambiguity_reason") or "Newly acquired material candidate (post-consumer remnant or unreviewed FWNet frame); verify UMKM waste suitability."
            role = "material_taxonomy_reviewer"

        if reason and prio:
            q_idx += 1
            queue.append({
                "queue_id": f"HRQ-{q_idx:05d}",
                "priority": prio,
                "objective": row["objective"],
                "dataset_id": row["dataset_id"],
                "image_id": row["image_id"],
                "file_path": row["file_path"],
                "original_label": row["original_label"],
                "provisional_label": row["provisional_label"],
                "reason_for_review": reason,
                "recommended_reviewer_role": role,
                "human_verified": "false",
                "reviewer_decision": "pending",
                "reviewer_id": "",
                "reviewed_at": "",
                "notes": f"split={row['split']}; license={row['license_id']}",
            })

    # Also append all 67 documented historical failure cases from failure_cases_registry.json
    if FAILURE_REGISTRY_PATH.is_file():
        f_doc = json.loads(FAILURE_REGISTRY_PATH.read_text(encoding="utf-8"))
        for fcase in f_doc.get("failure_cases", []):
            q_idx += 1
            queue.append({
                "queue_id": f"HRQ-{q_idx:05d}",
                "priority": "P0-benchmark-guard",
                "objective": "unknown_object_screening" if "screening" in fcase["source_experiment"] else "material_classification",
                "dataset_id": fcase["source_experiment"],
                "image_id": fcase["failure_id"],
                "file_path": fcase["image_path"],
                "original_label": str(fcase.get("original_kind") or fcase.get("actual_label") or ""),
                "provisional_label": f"historical_failure:{fcase['category']}",
                "reason_for_review": "Previously flagged model failure/error audit case (must remain outside all training splits).",
                "recommended_reviewer_role": "benchmark_adjudicator",
                "human_verified": "false",
                "reviewer_decision": "holdout_locked",
                "reviewer_id": "",
                "reviewed_at": "",
                "notes": f"category={fcase['category']}; must_stay_outside_training=true",
            })

    return queue


def run_audit() -> dict[str, Any]:
    ensure_required_dirs()
    SPLITS_DIR.mkdir(parents=True, exist_ok=True)
    guard = StorageBudgetGuard()
    _verify_protected_baseline(guard)
    clean_tmp_dir(guard)

    matcher = ProtectedBenchmarkMatcher()
    newly_acquired = _load_newly_acquired()
    reused = _load_reused_canonical()
    quarantined_log: list[dict[str, Any]] = []

    all_kept, dup_stats = _assign_grouped_splits(newly_acquired + reused, matcher, quarantined_log)

    # Also copy stage-level quarantined counts if any were recorded during download/resize
    stage_receipts: dict[str, Any] = {}
    if STAGE_META_DIR.is_dir():
        for p in sorted(STAGE_META_DIR.glob("*.json")):
            stage_receipts[p.stem] = json.loads(p.read_text(encoding="utf-8"))

    # Write per-objective split manifests (zero file duplication)
    by_obj: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in all_kept:
        by_obj[row["objective"]].append(row)

    for obj, obj_rows in sorted(by_obj.items()):
        split_doc = {
            "objective": obj,
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "total_images": len(obj_rows),
            "split_counts": dict(Counter(r["split"] for r in obj_rows)),
            "deployment_eligible_counts": dict(Counter(r["split"] for r in obj_rows if r["deployment_training_eligible"])),
            "human_verified_count": sum(1 for r in obj_rows if r["human_verified"]),
            "records": [
                {
                    "image_id": r["image_id"],
                    "dataset_id": r["dataset_id"],
                    "file_path": r["file_path"],
                    "split": r["split"],
                    "provisional_label": r["provisional_label"],
                    "split_group": r["split_group"],
                    "near_dup_group": r["near_dup_group"],
                    "deployment_training_eligible": bool(r["deployment_training_eligible"]),
                    "human_verified": False,
                    "reused_existing": bool(r["reused_existing"]),
                }
                for r in obj_rows
            ],
        }
        write_json(SPLITS_DIR / f"{obj}_splits.json", split_doc)

    # Write image_inventory.csv
    inv_fields = [
        "image_id", "objective", "dataset_id", "file_path", "split",
        "original_label", "provisional_label", "annotation_format", "bbox_count",
        "orig_width", "orig_height", "width", "height", "file_bytes",
        "raw_sha256", "processed_sha256", "near_dup_group", "split_group",
        "exact_dup_status", "near_dup_status", "ambiguous_flag", "ambiguity_reason",
        "human_verified", "review_status", "license_id", "deployment_training_eligible",
        "reused_existing", "source_url",
    ]
    inv_path = MANIFESTS_ROOT / "image_inventory.csv"
    with inv_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=inv_fields)
        writer.writeheader()
        for r in sorted(all_kept, key=lambda x: (x["objective"], x["dataset_id"], x["image_id"])):
            writer.writerow({
                k: ("true" if r.get(k) is True else "false" if r.get(k) is False else r.get(k, ""))
                for k in inv_fields
            })

    # Write human_review_queue.csv
    hrq_rows = _build_human_review_queue(all_kept)
    hrq_path = MANIFESTS_ROOT / "human_review_queue.csv"
    hrq_fields = [
        "queue_id", "priority", "objective", "dataset_id", "image_id", "file_path",
        "original_label", "provisional_label", "reason_for_review",
        "recommended_reviewer_role", "human_verified", "reviewer_decision",
        "reviewer_id", "reviewed_at", "notes",
    ]
    with hrq_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=hrq_fields)
        writer.writeheader()
        writer.writerows(hrq_rows)

    # Build dataset_registry.csv
    by_ds: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in all_kept:
        by_ds[r["dataset_id"]].append(r)

    registry_meta = {
        "recybat24": ("P0", "visible_hazard_screening", "downloaded_local_tar_subset", "https://zenodo.org/records/15232653", "datasets/processed/visible_hazard_screening/recybat24", "CC-BY-4.0", "CC BY 4.0 verified on Zenodo record 15232653", "true", "true", 262839713, "coco_bbox_and_polygon", "Reused existing local recybat24.tar.gz (1,200 diverse cylindric/pouch/prismatic images); skipped 2.62 GB augmented archive."),
        "medbin": ("P0", "visible_hazard_screening", "failed_auth_required", "https://universe.roboflow.com/uob-ylti8/medbin_dataset", "", "Roboflow-Restricted", "Auth required (API HTTP 401; Universe HTTP 403); ROBOFLOW_API_KEY not configured", "false", "false", 0, "unavailable", "Skipped without bypassing auth/anti-bot gate."),
        "ghs_hazard": ("P0", "visible_hazard_screening", "failed_auth_required", "https://universe.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy", "", "Roboflow-Restricted", "Auth required (API HTTP 401; Universe page JS/auth-gated without key); ROBOFLOW_API_KEY not configured", "false", "false", 0, "unavailable", "Skipped without bypassing auth/anti-bot gate."),
        "openimages_v7_medical": ("P0", "visible_hazard_screening", "downloaded_selective", "https://storage.googleapis.com/openimages/web/download_v7.html", "datasets/processed/visible_hazard_screening/openimages_v7_medical", "CC-BY-2.0", "Open Images V7 verified CC-BY-2.0 images (Syringe & Medical equipment)", "true", "false", 0, "oid_converted_coco_bbox", "Partial mitigation for MedBin auth gate."),
        "hazmat13_symbols": ("P0", "visible_hazard_screening", "downloaded_selective", "https://github.com/mrl-amrl/HAZMAT13", "datasets/processed/visible_hazard_screening/hazmat13_symbols", "MIT", "MIT License verified on GitHub mrl-amrl/HAZMAT13", "true", "false", 0, "image_level_class_from_filename", "39 multi-distance real-photo hazard diamond placards; not authentic chemical container packaging."),
        "taco_hazard": ("P0", "visible_hazard_screening", "downloaded_selective", "https://github.com/pedropro/TACO", "datasets/processed/visible_hazard_screening/taco_hazard", "TACO-CC-BY-4.0_Flickr-Unverified", "TACO MIT code / CC-BY-4.0 metadata; individual Flickr image licenses unverified", "false", "false", 0, "coco_bbox_and_polygon", "Research/internal validation only until per-image Flickr license verification."),
        "sortex_ood": ("P0", "unknown_object_screening", "downloaded_selective", "https://huggingface.co/datasets/wargoninnovation/Presorting_of_textiles", "datasets/processed/unknown_object_screening/sortex", "CC-BY-4.0", "CC BY 4.0 verified on Hugging Face dataset card & data.yaml", "true", "false", 0, "yolo_converted_coco_bbox", "Deduplicated Roboflow .rf. variants before download; session-disjoint from textile remnants."),
        "openimages_v7_ood": ("P0", "unknown_object_screening", "downloaded_selective", "https://storage.googleapis.com/openimages/web/download_v7.html", "datasets/processed/unknown_object_screening/openimages_v7", "CC-BY-2.0", "Open Images V7 verified CC-BY-2.0 across 6 OOD buckets", "true", "false", 0, "oid_converted_coco_bbox", "Shoes/sandals, electronics, ceramics, toys, bags/accessories, unrelated/mixed."),
        "taco_ood": ("P0", "unknown_object_screening", "downloaded_selective", "https://github.com/pedropro/TACO", "datasets/processed/unknown_object_screening/taco_ood", "TACO-CC-BY-4.0_Flickr-Unverified", "TACO CC-BY-4.0 metadata; individual Flickr image licenses unverified", "false", "false", 0, "coco_bbox_and_polygon", "Prioritizes shoes, scrap metal, glass, mixed litter; research/eval only pending rights check."),
        "fresh_rotten_fruits_bdd69gyhv8": ("P1", "material_condition_assessment", "downloaded_selective_mirror", "https://data.mendeley.com/datasets/bdd69gyhv8/1", "datasets/processed/material_condition_assessment/fresh_rotten_fruits_bdd69gyhv8", "CC-BY-4.0", "CC BY 4.0 raw subset via Project-AgML (cites Sultana et al. 10.17632/bdd69gyhv8.1)", "true", "false", 0, "image_level_condition_label", "640 balanced original images (8 fruits x 40 fresh/40 rotten); visible rot != chemical contamination."),
        "sortex_textile_remnants": ("P1", "material_classification", "downloaded_selective", "https://huggingface.co/datasets/wargoninnovation/Presorting_of_textiles", "datasets/processed/material_classification/sortex_textile_remnants", "CC-BY-4.0", "CC BY 4.0 verified on Hugging Face dataset card & data.yaml", "true", "false", 0, "yolo_converted_coco_bbox", "Session-disjoint small_textile/textile municipal pre-sorting remnants; pending human UMKM check."),
        "fwnet_workshop_candidates": ("P1", "material_classification", "reused_local_unreviewed", "https://zenodo.org/records/20674124", "datasets/processed/material_classification/fwnet_workshop_candidates", "CC-BY-4.0", "Zenodo CC BY 4.0 record; mixed provenance notes in FWNet; unreviewed pending human check", "false", "true", 2086083453, "folder_label_pending_human_review", "Unreviewed Recyclable Plastics/Scraps/Biomass queued for human verification."),
        "materials_five_expanded_v2": ("P1", "material_classification", "reused_existing", "local://ai/datasets/materials-five-expanded-v2", "datasets/materials-five-expanded-v2", "Mixed-Unverified", "Contains RealWaste CC-BY-NC-SA-4.0 and Kaggle unverified image rights", "false", "true", 0, "folder_class_label", "Reused in-place (3,133 images across 5 supported classes; val=355, test=353 protected)."),
        "safety_screening_v1": ("P0", "visible_hazard_screening+unknown_object_screening", "reused_existing", "local://ai/datasets/safety-screening-v1", "datasets/safety-screening-v1", "Mixed-Research-Only", "Medical Waste 4.0 other-open + Kaggle Mostafa/others (research only)", "false", "true", 0, "folder_class_label", "Reused 1,751 non-material screening images in-place (1,068 material_candidate overlap omitted from inventory)."),
        "conditions_phase73_v1": ("P1", "material_condition_assessment", "reused_existing", "local://ai/datasets/conditions-phase73-v1", "datasets/conditions-phase73-v1", "Mixed-Research-Only", "Archive candidates with agent-proposed labels; human verification pending", "false", "true", 0, "multi_head_condition_record", "Reused 398 condition records in-place (val=50, test=11 protected)."),
    }

    reg_path = MANIFESTS_ROOT / "dataset_registry.csv"
    reg_fields = [
        "dataset_id", "name", "priority_tier", "objective", "acquisition_status",
        "source_url", "local_path", "license_id", "license_status", "deployment_eligible",
        "reused_existing", "raw_archive_bytes", "extracted_bytes", "processed_bytes",
        "image_count_total", "image_count_train", "image_count_val", "image_count_test",
        "annotation_format", "notes",
    ]
    pretty_names = {
        "recybat24": "RecyBat24 Battery Dataset",
        "medbin": "MedBin Medical Waste Dataset",
        "ghs_hazard": "GHS Hazard Symbols Dataset",
        "openimages_v7_medical": "Open Images V7 Medical & Syringe Subset",
        "hazmat13_symbols": "HAZMAT13 Real-Photo Multi-Distance Signs",
        "taco_hazard": "TACO Litter Hazard Subset",
        "sortex_ood": "SorTex Pre-Sorting Non-Textile/OOD Subset",
        "openimages_v7_ood": "Open Images V7 OOD 6-Bucket Subset",
        "taco_ood": "TACO Litter OOD & Mixed-Waste Subset",
        "fresh_rotten_fruits_bdd69gyhv8": "Fresh and Rotten Fruits (Sultana et al. V1)",
        "sortex_textile_remnants": "SorTex Small Textile Remnants Subset",
        "fwnet_workshop_candidates": "FWNet Unreviewed Workshop Scraps/Plastics",
        "materials_five_expanded_v2": "SisaJadi Five-Class Material Snapshot V2",
        "safety_screening_v1": "SisaJadi Visual Safety Screening V1 (Non-Material Subset)",
        "conditions_phase73_v1": "SisaJadi Visual Condition Recovery V7.3",
    }

    tier_actual_processed = defaultdict(int)
    for r in all_kept:
        if not r["reused_existing"]:
            tier_actual_processed[OBJECTIVE_TO_TIER[r["objective"]]] += int(r["file_bytes"])

    with reg_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=reg_fields)
        writer.writeheader()
        for ds_id, meta in registry_meta.items():
            prio, obj, status, url, loc, lic_id, lic_stat, dep_el, reused_flag, raw_b, ann_fmt, notes = meta
            ds_rows = by_ds.get(ds_id, [])
            sp_c = Counter(r["split"] for r in ds_rows)
            proc_b = sum(r["file_bytes"] for r in ds_rows) if (ds_rows and not ds_rows[0]["reused_existing"]) else 0
            ext_b = stage_receipts.get("recybat24", {}).get("extracted_bytes", 0) if ds_id == "recybat24" else 0
            writer.writerow({
                "dataset_id": ds_id,
                "name": pretty_names[ds_id],
                "priority_tier": prio,
                "objective": obj,
                "acquisition_status": status,
                "source_url": url,
                "local_path": loc,
                "license_id": lic_id,
                "license_status": lic_stat,
                "deployment_eligible": dep_el,
                "reused_existing": reused_flag,
                "raw_archive_bytes": raw_b,
                "extracted_bytes": ext_b,
                "processed_bytes": proc_b,
                "image_count_total": len(ds_rows),
                "image_count_train": sp_c["train"],
                "image_count_val": sp_c["val"],
                "image_count_test": sp_c["test"],
                "annotation_format": ann_fmt,
                "notes": notes,
            })

    stage_q_summary = {}
    for k, v in stage_receipts.items():
        if "quarantined" in v:
            stage_q_summary[k] = int(v["quarantined"])
        else:
            stage_q_summary[k] = sum(int(val) for key, val in v.items() if key.endswith("_quarantined"))

    write_json(QUARANTINE_ROOT / "quarantine_manifest.json", {
        "quarantined_at_audit": quarantined_log,
        "stage_quarantine_counts": stage_q_summary,
    })

    guard.save()
    final_ai_bytes, subdirs = measure_current_ai_bytes()
    baseline_ai_bytes = int(guard.baseline["baseline_tracked_bytes"])
    final_additional = max(0, final_ai_bytes - baseline_ai_bytes)
    peak_additional = max(final_additional, int(guard.ledger["peak_additional_bytes"]))

    storage_report = {
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "hard_limit_bytes": HARD_LIMIT_BYTES,
        "target_permanent_bytes": TARGET_PERMANENT_BYTES,
        "baseline_ai_bytes": baseline_ai_bytes,
        "baseline_datasets_bytes": int(guard.baseline["baseline_datasets_bytes"]),
        "final_ai_bytes": final_ai_bytes,
        "final_datasets_bytes": subdirs["datasets"]["bytes"],
        "total_downloaded_bytes": int(guard.ledger["total_downloaded_bytes"]),
        "total_extracted_bytes": int(guard.ledger["total_extracted_bytes"]),
        "total_processed_bytes": sum(tier_actual_processed.values()),
        "temp_cleaned_bytes": int(guard.ledger["temp_cleaned_bytes"]),
        "peak_additional_bytes": peak_additional,
        "final_additional_bytes": final_additional,
        "within_hard_limit": peak_additional <= HARD_LIMIT_BYTES and final_additional <= HARD_LIMIT_BYTES,
        "within_permanent_target": final_additional <= TARGET_PERMANENT_BYTES,
        "tier_limits_bytes": TIER_LIMITS_BYTES,
        "tier_processed_bytes": dict(tier_actual_processed),
        "duplicate_audit": dup_stats,
        "inventory_counts": {
            "total_images": len(all_kept),
            "newly_acquired_images": sum(1 for r in all_kept if not r["reused_existing"]),
            "reused_canonical_images": sum(1 for r in all_kept if r["reused_existing"]),
            "human_review_queue_rows": len(hrq_rows),
            "quarantined_at_audit": len(quarantined_log),
            "by_objective": {
                obj: {
                    "total": len(rows),
                    "splits": dict(Counter(r["split"] for r in rows)),
                    "deployment_eligible": sum(1 for r in rows if r["deployment_training_eligible"]),
                }
                for obj, rows in sorted(by_obj.items())
            },
        },
        "failed_downloads": stage_receipts.get("roboflow_probes", {}).get("probes", []),
    }
    write_json(MANIFESTS_ROOT / "storage_report.json", storage_report)
    print("Audit complete:", json.dumps({
        "peak_additional_bytes": peak_additional,
        "final_additional_bytes": final_additional,
        "within_hard_limit": storage_report["within_hard_limit"],
        "inventory_counts": storage_report["inventory_counts"],
    }, indent=2), flush=True)
    return storage_report


if __name__ == "__main__":
    run_audit()

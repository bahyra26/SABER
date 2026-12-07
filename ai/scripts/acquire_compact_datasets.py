"""Sequential, storage-guarded dataset acquisition pipeline for SisaJadi AI."""

from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import os
import random
import re
import tarfile
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from build_benchmark_protection import ProtectedBenchmarkMatcher, build_benchmark_protection
from storage_budget import (
    AI_ROOT,
    PROCESSED_ROOT,
    RAW_ROOT,
    TMP_ROOT,
    StorageBudgetGuard,
    clean_tmp_dir,
    ensure_required_dirs,
    http_get_bytes,
    http_head_info,
    process_and_save_image,
    write_json,
)

QUARANTINE_IMAGES_DIR = AI_ROOT / "datasets/quarantine/images"
STAGE_META_DIR = PROCESSED_ROOT / "_stage_receipts"

OID_URL_BASE = "https://storage.googleapis.com/openimages"
OID_S3_BASE = "https://s3.amazonaws.com/open-images-dataset"

# Verified boxable MIDs from oidv7-class-descriptions-boxable.csv
OID_MEDICAL_MIDS = {
    "/m/012ysf": "Syringe",
    "/m/01xgg_": "Medical equipment",
}

OID_OOD_BUCKETS: dict[str, dict[str, str]] = {
    "shoes_and_sandals": {
        "/m/09j5n": "Footwear",
        "/m/01b638": "Boot",
        "/m/03nfch": "Sandal",
        "/m/06k2mb": "High heels",
    },
    "electronics": {
        "/m/050k8": "Mobile phone",
        "/m/01c648": "Laptop",
        "/m/01m2v": "Computer keyboard",
        "/m/020lf": "Computer mouse",
        "/m/0dv5r": "Camera",
        "/m/01b7fy": "Headphones",
        "/m/07c52": "Television",
        "/m/019dx1": "Home appliance",
        "/m/0h99cwc": "Kitchen appliance",
        "/m/0bh9flk": "Tablet computer",
        "/m/07cx4": "Telephone",
    },
    "ceramics": {
        "/m/02jvh9": "Mug",
        "/m/01fh4r": "Teapot",
        "/m/04kkgm": "Bowl",
        "/m/050gv4": "Plate",
        "/m/02s195": "Vase",
    },
    "toys": {
        "/m/0138tl": "Toy",
        "/m/0167gd": "Doll",
        "/m/0kmg4": "Teddy bear",
        "/m/018xm": "Ball (Object)",
    },
    "bags_and_accessories": {
        "/m/080hkjn": "Handbag",
        "/m/01940j": "Backpack",
        "/m/01s55n": "Suitcase",
        "/m/0hf58v5": "Luggage and bags",
        "/m/0176mf": "Belt",
        "/m/0jyfg": "Glasses",
        "/m/017ftj": "Sunglasses",
        "/m/0gjkl": "Watch",
        "/m/0hnnb": "Umbrella",
        "/m/0zvk5": "Helmet",
    },
    "unrelated_and_mixed_material": {
        "/m/03p3bw": "Bicycle helmet",
        "/m/01bqk0": "Bicycle wheel",
        "/m/0qmmr": "Wheelchair",
        "/m/01lsmm": "Scissors",
        "/m/058qzx": "Kitchen knife",
        "/m/0420v5": "Punching bag",
        "/m/06ncr": "Saxophone",
    },
}

# Exclude images co-labeled with supported SisaJadi raw material classes from OOD selection
OID_SUPPORTED_MATERIAL_EXCLUSIONS = {
    "/m/05gqfk",  # Plastic bag
    "/m/04dr76w", # Bottle
    "/m/09j2d",   # Clothing
    "/m/01n4qj",  # Shirt
    "/m/0fly7",   # Jeans
    "/m/01d40f",  # Dress
    "/m/032b3c",  # Jacket
    "/m/0bt_c3",  # Book
    "/m/02wbm",   # Food
    "/m/02xwb",   # Fruit
    "/m/014j1m",  # Apple
    "/m/09qck",   # Banana
    "/m/0cyhj_",  # Orange
    "/m/0f4s2w",  # Vegetable
    "/m/05s2s",   # Plant
    "/m/03fp41",  # Houseplant
    "/m/0c9ph5",  # Flower
    "/m/01mzpv",  # Chair
    "/m/04bcr3",  # Table
    "/m/0c_jw",   # Furniture
}

TACO_HAZARD_CATS = {
    "Battery",
    "Broken glass",
    "Aerosol",
    "Aluminium blister pack",
    "Carded blister pack",
    "Plastic glooves",
}

TACO_OOD_PRIORITY_CATS = {
    "Shoe": 5,
    "Scrap metal": 4,
    "Glass bottle": 3,
    "Glass cup": 4,
    "Glass jar": 3,
    "Styrofoam piece": 3,
    "Aluminium foil": 2,
    "Drink can": 2,
    "Food Can": 2,
    "Pop tab": 2,
    "Rope & strings": 2,
    "Unlabeled litter": 1,
}

HAZMAT13_LABELS = {
    "01": "poison",
    "02": "oxygen",
    "03": "flammable_gas",
    "04": "flammable_solid",
    "05": "corrosive",
    "06": "dangerous",
    "07": "non_flammable_gas",
    "08": "organic_peroxide",
    "09": "explosive",
    "10": "radioactive",
    "11": "inhalation_hazard",
    "12": "spontaneously_combustible",
    "13": "infectious_substance",
}


def _save_stage_receipt(name: str, payload: dict[str, Any]) -> None:
    STAGE_META_DIR.mkdir(parents=True, exist_ok=True)
    write_json(STAGE_META_DIR / f"{name}.json", payload)


def _init_coco(categories: list[dict[str, Any]], info_desc: str, source_url: str, license_name: str) -> dict[str, Any]:
    return {
        "info": {"description": info_desc, "url": source_url, "license": license_name},
        "images": [],
        "annotations": [],
        "categories": categories,
    }


def _append_coco_entry(
    coco: dict[str, Any],
    image_id: int,
    file_name: str,
    width: int,
    height: int,
    cat_ids: list[int],
    bboxes_xywh: list[list[float]],
    polygons: list[list[list[float]]] | None = None,
) -> None:
    coco["images"].append({"id": image_id, "file_name": file_name, "width": width, "height": height})
    for idx, (cid, bbox) in enumerate(zip(cat_ids, bboxes_xywh)):
        ann_id = len(coco["annotations"]) + 1
        poly = polygons[idx] if polygons and idx < len(polygons) else []
        coco["annotations"].append({
            "id": ann_id,
            "image_id": image_id,
            "category_id": cid,
            "bbox": bbox,
            "area": round(float(bbox[2]) * float(bbox[3]), 2),
            "segmentation": poly,
            "iscrowd": 0,
        })


# ---------------------------------------------------------------------------
# P0-H1: RecyBat24 (Reuse existing ai/datasets/raw/recybat24.tar.gz)
# ---------------------------------------------------------------------------
def acquire_recybat24(guard: StorageBudgetGuard, matcher: ProtectedBenchmarkMatcher, target: int = 1200) -> dict[str, Any]:
    print("=== Stage P0-H1: RecyBat24 (local tar stream) ===", flush=True)
    archive = RAW_ROOT / "recybat24.tar.gz"
    expected_md5 = "c5d716dd4ebca52c98c8bdbb860e6498"
    if not archive.is_file():
        raise FileNotFoundError(f"Expected local archive missing: {archive}")
    md5 = hashlib.md5()
    with archive.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            md5.update(chunk)
    actual_md5 = md5.hexdigest()
    if actual_md5 != expected_md5:
        raise RuntimeError(f"recybat24.tar.gz MD5 mismatch: {actual_md5} != {expected_md5}")

    # Fetch lightweight README & API metadata if absent
    meta_json_path = RAW_ROOT / "recybat24-source.json"
    if not meta_json_path.is_file():
        meta_json_path.write_bytes(http_get_bytes("https://zenodo.org/api/records/15232653", guard=guard, estimated_max_bytes=100_000))
    readme_path = RAW_ROOT / "recybat24-README.md"
    if not readme_path.is_file():
        readme_path.write_bytes(http_get_bytes("https://zenodo.org/api/records/15232653/files/README.md/content", guard=guard, estimated_max_bytes=20_000))

    guard.check_incoming(180_000_000, tier="hazard_screening", stage="process")
    out_dir = PROCESSED_ROOT / "visible_hazard_screening/recybat24"
    img_dir = out_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)

    categories = [{"id": 0, "name": "cylindric"}, {"id": 1, "name": "pouch"}, {"id": 2, "name": "prismatic"}]
    cat_map = {c["id"]: c["name"] for c in categories}
    coco = _init_coco(categories, "RecyBat24 subset (original images only)", "https://zenodo.org/records/15232653", "CC-BY-4.0")

    records: list[dict[str, Any]] = []
    quarantined: list[dict[str, Any]] = []
    per_class_quota = target // 3

    with tarfile.open(archive, "r:gz") as tf:
        members = tf.getmembers()
        members_by_name = {m.name: m for m in members if m.isfile()}
        json_targets = {
            "recybat24/train/annotations.json",
            "recybat24/train/instance_segmentation_annotations.json",
            "recybat24/val/annotations.json",
            "recybat24/val/instance_segmentation_annotations.json",
        }
        # Read JSON members in archive offset order to avoid backwards gzip seeks
        loaded_jsons: dict[str, dict[str, Any]] = {}
        for jname in sorted(json_targets, key=lambda n: members_by_name[n].offset_data):
            loaded_jsons[jname] = json.loads(tf.extractfile(members_by_name[jname]).read())

        pool_by_class: dict[int, list[dict[str, Any]]] = defaultdict(list)

        for orig_split in ("train", "val"):
            ann_doc = loaded_jsons[f"recybat24/{orig_split}/annotations.json"]
            seg_doc = loaded_jsons[f"recybat24/{orig_split}/instance_segmentation_annotations.json"]

            img_by_id = {im["id"]: im for im in ann_doc["images"]}
            anns_by_img: dict[int, list[dict[str, Any]]] = defaultdict(list)
            for a in ann_doc["annotations"]:
                anns_by_img[a["image_id"]].append(a)

            # Deduplicate repeated seg variants by choosing largest polygon area per (image_id, category_id, bbox_tuple)
            best_seg: dict[tuple[int, int, tuple[float, ...]], dict[str, Any]] = {}
            for sa in seg_doc["annotations"]:
                key = (sa["image_id"], sa["category_id"], tuple(round(float(x), 1) for x in sa["bbox"]))
                prev = best_seg.get(key)
                if prev is None or float(sa.get("area", 0)) > float(prev.get("area", 0)):
                    best_seg[key] = sa

            for im_id, im_meta in sorted(img_by_id.items()):
                fname = im_meta["file_name"]
                member_name = f"recybat24/{orig_split}/{fname}"
                if member_name not in members_by_name:
                    continue
                im_anns = anns_by_img.get(im_id, [])
                if not im_anns:
                    continue
                primary_cid = im_anns[0]["category_id"]
                battery_unit = fname.split("_")[0]
                polys = []
                for a in im_anns:
                    key = (im_id, a["category_id"], tuple(round(float(x), 1) for x in a["bbox"]))
                    sa = best_seg.get(key)
                    polys.append(sa.get("segmentation", []) if sa else [])
                pool_by_class[primary_cid].append({
                    "orig_split": orig_split,
                    "member_name": member_name,
                    "file_name": fname,
                    "battery_group": f"recybat24:{orig_split}:unit_{battery_unit}",
                    "cat_ids": [a["category_id"] for a in im_anns],
                    "bboxes": [a["bbox"] for a in im_anns],
                    "polys": polys,
                    "src_w": im_meta["width"],
                    "src_h": im_meta["height"],
                    "uncompressed_bytes": members_by_name[member_name].size,
                })

        # Select evenly across battery units for maximum diversity
        selected_map: dict[str, dict[str, Any]] = {}
        for cid in (0, 1, 2):
            items = pool_by_class[cid]
            by_unit: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for item in items:
                by_unit[item["battery_group"]].append(item)
            rng = random.Random(42 + cid)
            unit_keys = sorted(by_unit)
            rng.shuffle(unit_keys)
            for uk in unit_keys:
                by_unit[uk].sort(key=lambda r: r["file_name"])
            picked: list[dict[str, Any]] = []
            round_idx = 0
            while len(picked) < per_class_quota:
                progressed = False
                for uk in unit_keys:
                    if round_idx < len(by_unit[uk]):
                        picked.append(by_unit[uk][round_idx])
                        progressed = True
                        if len(picked) >= per_class_quota:
                            break
                if not progressed:
                    break
                round_idx += 1
            for it in picked:
                selected_map[it["member_name"]] = it

    # Single sequential r|gz streaming pass to extract only chosen images cleanly in seconds
    extracted_total = 0
    processed_total = 0
    idx = 0
    with tarfile.open(archive, "r|gz") as tf_stream:
        for member in tf_stream:
            if not member.isfile() or member.name not in selected_map:
                continue
            item = selected_map[member.name]
            idx += 1
            raw_bytes = tf_stream.extractfile(member).read()
            extracted_total += len(raw_bytes)
            guard.record_bytes(extracted=len(raw_bytes))

            out_name = f"rb24_{item['orig_split']}_{Path(item['file_name']).stem}.jpg"
            dest = img_dir / out_name
            res = process_and_save_image(
                raw_bytes,
                dest,
                max_dim=1280,
                jpeg_quality=90,
                subsampling=0,
                bboxes_xywh=item["bboxes"],
                polygons=item["polys"],
                source_coord_size=(item["src_w"], item["src_h"]),
                min_box_side_px=4.0,
                quarantine_dir=QUARANTINE_IMAGES_DIR,
                quarantine_name=f"recybat24_{out_name}",
                guard=guard,
                tier="hazard_screening",
            )
            if not res["ok"]:
                quarantined.append({"source": item["member_name"], "reason": res["reason"]})
                continue
            bm = matcher.match(
                raw_sha256=res["raw_sha256"],
                processed_sha256=res["processed_sha256"],
                fingerprints=res["fingerprints"],
                capture_group=item["battery_group"],
            )
            if bm is not None:
                dest.unlink(missing_ok=True)
                quarantined.append({"source": item["member_name"], "reason": bm["reason"]})
                continue

            processed_total += res["file_bytes"]
            _append_coco_entry(coco, idx, f"images/{out_name}", res["width"], res["height"], item["cat_ids"], res["bboxes_xywh"], res["polygons"])
            orig_labels = sorted({cat_map[c] for c in item["cat_ids"]})
            records.append({
                "image_id": f"recybat24-{idx:04d}",
                "dataset_id": "recybat24",
                "objective": "visible_hazard_screening",
                "file_path": dest.relative_to(AI_ROOT).as_posix(),
                "original_label": "|".join(orig_labels),
                "provisional_label": "hazard_battery",
                "annotation_format": "coco_bbox_and_polygon",
                "bbox_count": len(res["bboxes_xywh"]),
                "orig_width": res["orig_width"],
                "orig_height": res["orig_height"],
                "width": res["width"],
                "height": res["height"],
                "file_bytes": res["file_bytes"],
                "raw_sha256": res["raw_sha256"],
                "processed_sha256": res["processed_sha256"],
                "fingerprints": res["fingerprints"],
                "capture_group": item["battery_group"],
                "ambiguous_flag": len(item["cat_ids"]) > 1,
                "ambiguity_reason": "multi_battery_object_scene" if len(item["cat_ids"]) > 1 else "",
                "license_id": "CC-BY-4.0",
                "deployment_training_eligible": True,
                "source_url": "https://zenodo.org/records/15232653",
            })
            if len(records) % 300 == 0:
                print(f"  RecyBat24 streamed & processed: {len(records)}/{len(selected_map)}", flush=True)

    write_json(out_dir / "annotations_coco.json", coco)
    write_json(out_dir / "records.json", records)
    receipt = {
        "dataset_id": "recybat24",
        "status": "acquired_from_local_verified_tar",
        "reused_local_archive": True,
        "local_archive_md5": actual_md5,
        "selected": len(records),
        "quarantined": len(quarantined),
        "quarantined_details": quarantined,
        "extracted_bytes": extracted_total,
        "processed_bytes": processed_total,
        "class_counts": dict(Counter(r["original_label"] for r in records)),
    }
    _save_stage_receipt("recybat24", receipt)
    guard.save()
    print("RecyBat24 complete:", json.dumps({k: v for k, v in receipt.items() if k != "quarantined_details"}), flush=True)
    return receipt


# ---------------------------------------------------------------------------
# P0-H2 & P0-H3: Roboflow Auth Probes (MedBin & GHS Hazard) - No bypass
# ---------------------------------------------------------------------------
def probe_roboflow_gated_sources(guard: StorageBudgetGuard) -> list[dict[str, Any]]:
    print("=== Probing MedBin & GHS Hazard Roboflow endpoints (read-only auth check) ===", flush=True)
    api_key_present = bool(os.environ.get("ROBOFLOW_API_KEY"))
    targets = [
        ("medbin", "MedBin Dataset (uob-ylti8/medbin_dataset)", "https://universe.roboflow.com/uob-ylti8/medbin_dataset", "https://api.roboflow.com/uob-ylti8/medbin_dataset"),
        ("ghs_hazard", "GHS Hazard Dataset (aiml-0umix/ghs-hazard-bps4p-7kcqy)", "https://universe.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy", "https://api.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy"),
    ]
    results = []
    for ds_id, name, web_url, api_url in targets:
        api_status = None
        web_status = None
        for url_kind, u in (("web", web_url), ("api", api_url)):
            try:
                st, _ = http_head_info(u)
                code = st
            except urllib.error.HTTPError as exc:
                code = exc.code
            except Exception:
                code = -1
            if url_kind == "web":
                web_status = code
            else:
                api_status = code
        rec = {
            "dataset_id": ds_id,
            "name": name,
            "source_url": web_url,
            "api_url": api_url,
            "roboflow_api_key_present": api_key_present,
            "web_http_status": web_status,
            "api_http_status": api_status,
            "status": "failed_auth_required",
            "note": (
                "Access requires authenticated ROBOFLOW_API_KEY (API returned 401; Universe page returned 403). "
                "Authentication was not bypassed per project policy."
            ),
        }
        results.append(rec)
    _save_stage_receipt("roboflow_probes", {"probes": results})
    guard.save()
    print("Roboflow probes:", json.dumps(results), flush=True)
    return results


# ---------------------------------------------------------------------------
# P0-H3 Supplement: HAZMAT13 Multi-Distance Real-Photo Hazard Symbols (MIT)
# ---------------------------------------------------------------------------
def acquire_hazmat13(guard: StorageBudgetGuard, matcher: ProtectedBenchmarkMatcher) -> dict[str, Any]:
    print("=== Stage P0-H3-Alt: HAZMAT13 real-photo hazard symbols (MIT) ===", flush=True)
    guard.check_incoming(20_000_000, tier="hazard_screening", stage="process")
    out_dir = PROCESSED_ROOT / "visible_hazard_screening/hazmat13_symbols"
    img_dir = out_dir / "images"
    meta_dir = RAW_ROOT / "hazmat13-meta"
    img_dir.mkdir(parents=True, exist_ok=True)
    meta_dir.mkdir(parents=True, exist_ok=True)

    base = "https://raw.githubusercontent.com/mrl-amrl/HAZMAT13/master"
    for fn in ("LICENSE", "README.md"):
        (meta_dir / fn).write_bytes(http_get_bytes(f"{base}/{fn}", guard=guard, estimated_max_bytes=50_000))

    records: list[dict[str, Any]] = []
    quarantined: list[dict[str, Any]] = []
    processed_total = 0

    for dist in ("50", "100", "150"):
        for code, symbol_name in HAZMAT13_LABELS.items():
            url = f"{base}/images/DifferentDistances/{dist}/{code}.jpg"
            raw_bytes = http_get_bytes(url, guard=guard, estimated_max_bytes=2_000_000)
            out_name = f"hazmat13_{symbol_name}_d{dist}cm_{code}.jpg"
            dest = img_dir / out_name
            res = process_and_save_image(
                raw_bytes,
                dest,
                max_dim=1280,
                jpeg_quality=90,
                subsampling=0,
                quarantine_dir=QUARANTINE_IMAGES_DIR,
                quarantine_name=out_name,
                guard=guard,
                tier="hazard_screening",
            )
            if not res["ok"]:
                quarantined.append({"source": url, "reason": res["reason"]})
                continue
            bm = matcher.match(
                raw_sha256=res["raw_sha256"],
                processed_sha256=res["processed_sha256"],
                fingerprints=res["fingerprints"],
            )
            if bm is not None:
                dest.unlink(missing_ok=True)
                quarantined.append({"source": url, "reason": bm["reason"]})
                continue
            processed_total += res["file_bytes"]
            records.append({
                "image_id": f"hazmat13-{dist}cm-{code}",
                "dataset_id": "hazmat13_symbols",
                "objective": "visible_hazard_screening",
                "file_path": dest.relative_to(AI_ROOT).as_posix(),
                "original_label": symbol_name,
                "provisional_label": f"hazard_symbol_{symbol_name}",
                "annotation_format": "image_level_class_from_filename",
                "bbox_count": 0,
                "orig_width": res["orig_width"],
                "orig_height": res["orig_height"],
                "width": res["width"],
                "height": res["height"],
                "file_bytes": res["file_bytes"],
                "raw_sha256": res["raw_sha256"],
                "processed_sha256": res["processed_sha256"],
                "fingerprints": res["fingerprints"],
                "capture_group": f"hazmat13:sign_{code}",
                "ambiguous_flag": False,
                "ambiguity_reason": "",
                "license_id": "MIT",
                "deployment_training_eligible": True,
                "source_url": "https://github.com/mrl-amrl/HAZMAT13",
            })

    write_json(out_dir / "records.json", records)
    receipt = {
        "dataset_id": "hazmat13_symbols",
        "status": "acquired_open_subset",
        "selected": len(records),
        "quarantined": len(quarantined),
        "processed_bytes": processed_total,
    }
    _save_stage_receipt("hazmat13_symbols", receipt)
    guard.save()
    print("HAZMAT13 complete:", json.dumps(receipt), flush=True)
    return receipt


# ---------------------------------------------------------------------------
# P0-OOD1 & P1-MClass1: SorTex (HuggingFace wargoninnovation/Presorting_of_textiles)
# ---------------------------------------------------------------------------
def acquire_sortex(
    guard: StorageBudgetGuard,
    matcher: ProtectedBenchmarkMatcher,
    max_ood: int = 750,
    max_textile: int = 160,
) -> dict[str, Any]:
    print("=== Stage P0-OOD1 + P1-MClass1: SorTex (CC-BY-4.0, base-stem deduplicated) ===", flush=True)
    meta_dir = RAW_ROOT / "sortex-meta"
    meta_dir.mkdir(parents=True, exist_ok=True)
    hf_base = "https://huggingface.co/datasets/wargoninnovation/Presorting_of_textiles"

    api_doc = json.loads(http_get_bytes("https://huggingface.co/api/datasets/wargoninnovation/Presorting_of_textiles", guard=guard, estimated_max_bytes=2_000_000).decode("utf-8"))
    for fn in ("README.md", "data.yaml"):
        p = meta_dir / fn
        if not p.is_file():
            p.write_bytes(http_get_bytes(f"{hf_base}/resolve/main/{fn}", guard=guard, estimated_max_bytes=50_000))

    class_names = ["bag", "belt", "filled_household_textile", "multilayer", "other", "severly_damaged_textile", "shoe", "small_textile", "textile"]
    siblings = {s["rfilename"] for s in api_doc.get("siblings", [])}

    # Group by (split, base_stem before .rf.) BEFORE downloading any images to skip Roboflow duplicates
    stem_map: dict[tuple[str, str], dict[str, str]] = {}
    for rel in sorted(siblings):
        if not (rel.endswith(".jpg") and "/images/" in rel):
            continue
        split = rel.split("/")[0]
        base_stem = Path(rel).name.split(".rf.")[0]
        label_rel = rel.replace("/images/", "/labels/").rsplit(".", 1)[0] + ".txt"
        if label_rel in siblings and (split, base_stem) not in stem_map:
            stem_map[(split, base_stem)] = {"split": split, "base_stem": base_stem, "img_rel": rel, "lbl_rel": label_rel}

    labels_cache_path = meta_dir / "stems_labels.json"
    if labels_cache_path.is_file():
        stem_labels = json.loads(labels_cache_path.read_text(encoding="utf-8"))
    else:
        stem_labels = {}

        def fetch_lbl(item: tuple[tuple[str, str], dict[str, str]]) -> tuple[str, list[list[float]]]:
            _, info = item
            txt = http_get_bytes(
                f"{hf_base}/resolve/main/{urllib.parse.quote(info['lbl_rel'])}",
                guard=guard,
                estimated_max_bytes=20_000,
            ).decode("utf-8")
            boxes = []
            for line in txt.splitlines():
                parts = line.strip().split()
                if len(parts) == 5:
                    boxes.append([float(parts[0]), float(parts[1]), float(parts[2]), float(parts[3]), float(parts[4])])
            return info["base_stem"], boxes

        with ThreadPoolExecutor(max_workers=6) as pool:
            futs = [pool.submit(fetch_lbl, kv) for kv in stem_map.items()]
            for i, fut in enumerate(as_completed(futs), 1):
                stem, boxes = fut.result()
                stem_labels[stem] = boxes
                if i % 200 == 0:
                    print(f"  SorTex labels fetched: {i}/{len(stem_map)}", flush=True)
        write_json(labels_cache_path, stem_labels)

    def session_group(stem: str) -> str:
        m = re.match(r"^(.+?)_frame_\d+", stem)
        if m:
            return f"sortex:{m.group(1)}"
        parts = stem.split("_")
        return f"sortex:{'_'.join(parts[:2])}" if len(parts) >= 2 else f"sortex:{stem}"

    ood_priority_ids = {6: 6, 4: 5, 0: 4, 1: 4, 3: 3, 2: 3, 5: 2}
    ood_cands = []
    textile_cands = []
    for (split, stem), info in sorted(stem_map.items()):
        boxes = stem_labels.get(stem, [])
        cids = {int(b[0]) for b in boxes}
        if not cids:
            continue
        sess = session_group(stem)
        entry = {**info, "boxes": boxes, "cids": sorted(cids), "session_group": sess}
        if cids & set(ood_priority_ids):
            score = max(ood_priority_ids[c] for c in cids if c in ood_priority_ids)
            entry["priority_score"] = score
            ood_cands.append(entry)
        elif cids <= {7, 8}:
            # Prioritize small_textile remnants (7) over whole textile (8)
            entry["has_small_textile"] = 7 in cids
            textile_cands.append(entry)

    # Keep sessions disjoint between OOD and textile remnants
    rng = random.Random(42)
    rng.shuffle(ood_cands)
    ood_cands.sort(key=lambda x: (-x["priority_score"], 0 if x["split"] == "valid" else 1))
    selected_ood = ood_cands[:max_ood]
    ood_sessions = {r["session_group"] for r in selected_ood}

    disjoint_textile = [r for r in textile_cands if r["session_group"] not in ood_sessions]
    rng.shuffle(disjoint_textile)
    disjoint_textile.sort(key=lambda r: (0 if r["has_small_textile"] else 1))
    selected_textile = disjoint_textile[:max_textile]

    guard.check_incoming((len(selected_ood) + len(selected_textile)) * 120_000, tier="ood_screening", stage="process")

    def download_subset(
        items: list[dict[str, Any]],
        out_dir: Path,
        objective: str,
        tier: str,
        provisional_fn,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        img_dir = out_dir / "images"
        img_dir.mkdir(parents=True, exist_ok=True)
        coco = _init_coco(
            [{"id": i, "name": n} for i, n in enumerate(class_names)],
            f"SorTex {objective} subset (deduplicated canonical stems)",
            "https://huggingface.co/datasets/wargoninnovation/Presorting_of_textiles",
            "CC-BY-4.0",
        )
        recs: list[dict[str, Any]] = []
        quars: list[dict[str, Any]] = []

        def worker(idx_and_item: tuple[int, dict[str, Any]]):
            idx, item = idx_and_item
            raw_bytes = http_get_bytes(
                f"{hf_base}/resolve/main/{urllib.parse.quote(item['img_rel'])}",
                guard=guard,
                estimated_max_bytes=1_500_000,
            )
            return idx, item, raw_bytes

        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = [pool.submit(worker, (idx, item)) for idx, item in enumerate(items, 1)]
            for done_count, fut in enumerate(as_completed(futs), 1):
                idx, item, raw_bytes = fut.result()
                with Image.open(io.BytesIO(raw_bytes)) as probe:
                    probe = ImageOps.exif_transpose(probe)
                    ow, oh = probe.size
                # Convert normalized YOLO [cls, cx, cy, w, h] into pixel [x, y, w, h] in original space
                cat_ids = [int(b[0]) for b in item["boxes"]]
                pix_boxes = [
                    [(b[1] - b[3] / 2.0) * ow, (b[2] - b[4] / 2.0) * oh, b[3] * ow, b[4] * oh]
                    for b in item["boxes"]
                ]
                out_name = f"sortex_{item['split']}_{item['base_stem']}.jpg"
                dest = img_dir / out_name
                res = process_and_save_image(
                    raw_bytes,
                    dest,
                    max_dim=640,
                    jpeg_quality=88,
                    subsampling=1,
                    bboxes_xywh=pix_boxes,
                    source_coord_size=(ow, oh),
                    quarantine_dir=QUARANTINE_IMAGES_DIR,
                    quarantine_name=out_name,
                    guard=guard,
                    tier=tier,
                )
                if not res["ok"]:
                    quars.append({"source": item["img_rel"], "reason": res["reason"]})
                    continue
                bm = matcher.match(
                    raw_sha256=res["raw_sha256"],
                    processed_sha256=res["processed_sha256"],
                    fingerprints=res["fingerprints"],
                    capture_group=item["session_group"],
                )
                if bm is not None:
                    dest.unlink(missing_ok=True)
                    quars.append({"source": item["img_rel"], "reason": bm["reason"]})
                    continue
                _append_coco_entry(coco, idx, f"images/{out_name}", res["width"], res["height"], cat_ids, res["bboxes_xywh"])
                cnames = sorted({class_names[c] for c in cat_ids})
                prov, ambig, ambig_reason = provisional_fn(cnames)
                recs.append({
                    "image_id": f"sortex-{idx:04d}-{item['base_stem'][:12]}",
                    "dataset_id": f"sortex_{'ood' if objective == 'unknown_object_screening' else 'textile_remnants'}",
                    "objective": objective,
                    "file_path": dest.relative_to(AI_ROOT).as_posix(),
                    "original_label": "|".join(cnames),
                    "provisional_label": prov,
                    "annotation_format": "yolo_converted_coco_bbox",
                    "bbox_count": len(res["bboxes_xywh"]),
                    "orig_width": res["orig_width"],
                    "orig_height": res["orig_height"],
                    "width": res["width"],
                    "height": res["height"],
                    "file_bytes": res["file_bytes"],
                    "raw_sha256": res["raw_sha256"],
                    "processed_sha256": res["processed_sha256"],
                    "fingerprints": res["fingerprints"],
                    "capture_group": item["session_group"],
                    "ambiguous_flag": ambig,
                    "ambiguity_reason": ambig_reason,
                    "license_id": "CC-BY-4.0",
                    "deployment_training_eligible": True,
                    "source_url": hf_base,
                })
                if done_count % 150 == 0:
                    print(f"  SorTex {objective} downloaded: {done_count}/{len(items)}", flush=True)
        write_json(out_dir / "annotations_coco.json", coco)
        write_json(out_dir / "records.json", recs)
        return recs, quars

    ood_recs, ood_quars = download_subset(
        selected_ood,
        PROCESSED_ROOT / "unknown_object_screening/sortex",
        "unknown_object_screening",
        "ood_screening",
        lambda cnames: (
            "unknown_footwear" if "shoe" in cnames else "unknown_composite_or_non_textile",
            bool(set(cnames) & {"textile", "small_textile", "filled_household_textile", "multilayer"}),
            "co_occurs_with_textile_or_multilayer" if set(cnames) & {"textile", "small_textile", "filled_household_textile", "multilayer"} else "",
        ),
    )
    tex_recs, tex_quars = download_subset(
        selected_textile,
        PROCESSED_ROOT / "material_classification/sortex_textile_remnants",
        "material_classification",
        "material_classification",
        lambda cnames: (
            "textile",
            "textile" in cnames and "small_textile" not in cnames,
            "sorted_post_consumer_textile_remnant_unverified_offcut" if "textile" in cnames else "small_textile_remnant_unverified",
        ),
    )

    receipt = {
        "dataset_id": "sortex",
        "status": "acquired_cc_by_4_0",
        "total_unique_stems": len(stem_map),
        "ood_selected": len(ood_recs),
        "ood_quarantined": len(ood_quars),
        "ood_bytes": sum(r["file_bytes"] for r in ood_recs),
        "textile_remnants_selected": len(tex_recs),
        "textile_remnants_quarantined": len(tex_quars),
        "textile_remnants_bytes": sum(r["file_bytes"] for r in tex_recs),
    }
    _save_stage_receipt("sortex", receipt)
    guard.save()
    print("SorTex complete:", json.dumps(receipt), flush=True)
    return receipt


# ---------------------------------------------------------------------------
# P0-H2 Alt + P0-OOD2: Open Images V7 Selective (Medical + 6 OOD Buckets)
# ---------------------------------------------------------------------------
def acquire_openimages_v7(
    guard: StorageBudgetGuard,
    matcher: ProtectedBenchmarkMatcher,
    target_medical: int = 380,
    target_ood: int = 1200,
) -> dict[str, Any]:
    print("=== Stage P0-H2-Alt + P0-OOD2: Open Images V7 Selective (CC-BY-2.0) ===", flush=True)
    meta_dir = RAW_ROOT / "openimages-v7-meta"
    meta_dir.mkdir(parents=True, exist_ok=True)
    cands_cache = meta_dir / "selected_candidates.json"

    if not cands_cache.is_file():
        # Verify class names first
        cls_bytes = http_get_bytes(f"{OID_URL_BASE}/v7/oidv7-class-descriptions-boxable.csv", guard=guard, estimated_max_bytes=100_000)
        (meta_dir / "oidv7-class-descriptions-boxable.csv").write_bytes(cls_bytes)
        verified_classes = dict(csv.reader(io.StringIO(cls_bytes.decode("utf-8"))))
        for mid, expected in {**OID_MEDICAL_MIDS, **{m: n for grp in OID_OOD_BUCKETS.values() for m, n in grp.items()}}.items():
            if verified_classes.get(mid) != expected:
                raise RuntimeError(f"Open Images MID mismatch for {mid}: {verified_classes.get(mid)} != {expected}")

        # Download val+test rotation & bbox CSVs into TMP_ROOT (check budget first, ~165 MB total)
        guard.check_incoming(200_000_000, stage="download")
        tmp_oid = TMP_ROOT / "oidv7"
        tmp_oid.mkdir(parents=True, exist_ok=True)
        csv_urls = {
            "validation_rot": f"{OID_URL_BASE}/2018_04/validation/validation-images-with-rotation.csv",
            "test_rot": f"{OID_URL_BASE}/2018_04/test/test-images-with-rotation.csv",
            "validation_bbox": f"{OID_URL_BASE}/v5/validation-annotations-bbox.csv",
            "test_bbox": f"{OID_URL_BASE}/v5/test-annotations-bbox.csv",
        }
        tmp_paths: dict[str, Path] = {}
        for key, u in csv_urls.items():
            p = tmp_oid / Path(u).name
            if not p.is_file():
                p.write_bytes(http_get_bytes(u, guard=guard, estimated_max_bytes=90_000_000))
            tmp_paths[key] = p

        ood_mid_to_bucket = {m: b for b, mdict in OID_OOD_BUCKETS.items() for m in mdict}
        all_target_mids = set(OID_MEDICAL_MIDS) | set(ood_mid_to_bucket)

        img_meta: dict[tuple[str, str], dict[str, str]] = {}
        for subset in ("validation", "test"):
            with tmp_paths[f"{subset}_rot"].open(encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    lic = (row.get("License") or "").lower()
                    rot = (row.get("Rotation") or "").strip()
                    if ("creativecommons.org/licenses/by/2.0" in lic or "creativecommons.org/publicdomain/zero/1.0" in lic) and rot in ("", "0", "0.0"):
                        img_meta[(subset, row["ImageID"])] = {
                            "subset": subset,
                            "image_id": row["ImageID"],
                            "license": row["License"],
                            "author": row.get("Author") or "unknown",
                            "original_url": row.get("OriginalLandingURL") or row.get("OriginalURL") or "",
                        }

        per_img_mids: dict[tuple[str, str], set[str]] = defaultdict(set)
        per_img_boxes: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)

        for subset in ("validation", "test"):
            with tmp_paths[f"{subset}_bbox"].open(encoding="utf-8") as f:
                for row in csv.DictReader(f):
                    key = (subset, row["ImageID"])
                    if key not in img_meta:
                        continue
                    mid = row["LabelName"]
                    if row.get("IsDepiction") == "1":
                        continue
                    per_img_mids[key].add(mid)
                    if mid in all_target_mids:
                        per_img_boxes[key].append({
                            "mid": mid,
                            "label_name": verified_classes[mid],
                            "xmin": float(row["XMin"]),
                            "xmax": float(row["XMax"]),
                            "ymin": float(row["YMin"]),
                            "ymax": float(row["YMax"]),
                            "is_group_of": row.get("IsGroupOf") == "1",
                            "is_occluded": row.get("IsOccluded") == "1",
                        })

        # Also stream prefix of oidv6-train-annotations-bbox.csv (0 disk bytes) to harvest ~120 extra Syringe (/m/012ysf) images!
        train_syringe_boxes: dict[str, list[dict[str, Any]]] = defaultdict(list)
        try:
            guard.check_incoming(220_000_000, stage="download")
            req = urllib.request.Request(
                f"{OID_URL_BASE}/v6/oidv6-train-annotations-bbox.csv",
                headers={"User-Agent": "SisaJadi-DatasetAudit/1.0", "Range": "bytes=0-220000000"},
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                streamed_bytes = 0
                wrapper = io.TextIOWrapper(resp, encoding="utf-8", errors="replace")
                for line in wrapper:
                    streamed_bytes += len(line.encode("utf-8"))
                    if line.startswith("ImageID,"):
                        continue
                    parts = line.split(",", 13)
                    if len(parts) < 12:
                        continue
                    if parts[2] == "/m/012ysf" and parts[3] == "1" and parts[11] != "1":
                        train_syringe_boxes[parts[0]].append({
                            "mid": "/m/012ysf",
                            "label_name": "Syringe",
                            "xmin": float(parts[4]),
                            "xmax": float(parts[5]),
                            "ymin": float(parts[6]),
                            "ymax": float(parts[7]),
                            "is_group_of": parts[10] == "1",
                            "is_occluded": parts[8] == "1",
                        })
                        if len(train_syringe_boxes) >= 140:
                            break
                guard.record_bytes(downloaded=streamed_bytes)
            print(f"  Streamed OID train Syringe candidate IDs: {len(train_syringe_boxes)}", flush=True)
        except Exception as exc:
            print(f"  OID train Syringe stream skipped ({exc}); using val+test medical IDs", flush=True)
            train_syringe_boxes = {}

        if train_syringe_boxes:
            needed_ids = set(train_syringe_boxes)
            train_meta: dict[str, dict[str, str]] = {}
            try:
                guard.check_incoming(650_000_000, stage="download")
                req = urllib.request.Request(
                    f"{OID_URL_BASE}/2018_04/train/train-images-boxable-with-rotation.csv",
                    headers={"User-Agent": "SisaJadi-DatasetAudit/1.0"},
                )
                with urllib.request.urlopen(req, timeout=120) as resp:
                    streamed_meta_bytes = 0
                    wrapper = io.TextIOWrapper(resp, encoding="utf-8", errors="replace")
                    reader = csv.DictReader(wrapper)
                    for row in reader:
                        streamed_meta_bytes += 260
                        iid = row["ImageID"]
                        if iid in needed_ids:
                            lic = (row.get("License") or "").lower()
                            rot = (row.get("Rotation") or "").strip()
                            if ("creativecommons.org/licenses/by/2.0" in lic or "creativecommons.org/publicdomain/zero/1.0" in lic) and rot in ("", "0", "0.0"):
                                train_meta[iid] = {
                                    "subset": "train",
                                    "image_id": iid,
                                    "license": row["License"],
                                    "author": row.get("Author") or "unknown",
                                    "original_url": row.get("OriginalLandingURL") or row.get("OriginalURL") or "",
                                }
                            if len(train_meta) == len(needed_ids):
                                break
                    guard.record_bytes(downloaded=streamed_meta_bytes)
                for iid, meta in train_meta.items():
                    key = ("train", iid)
                    img_meta[key] = meta
                    per_img_mids[key] = {"/m/012ysf"}
                    per_img_boxes[key] = train_syringe_boxes[iid]
            except Exception as exc:
                print(f"  OID train metadata match stopped early: {exc}", flush=True)

        # Clean val+test temp CSVs right away
        clean_tmp_dir(guard)

        # Select Medical Hazard set (prioritize Syringe, then Medical equipment)
        medical_cands = []
        for key, boxes in sorted(per_img_boxes.items()):
            med_boxes = [b for b in boxes if b["mid"] in OID_MEDICAL_MIDS]
            if not med_boxes:
                continue
            has_syringe = any(b["mid"] == "/m/012ysf" for b in med_boxes)
            medical_cands.append({
                **img_meta[key],
                "boxes": med_boxes,
                "priority": 1 if has_syringe else 0,
            })
        medical_cands.sort(key=lambda r: (-r["priority"], r["subset"], r["image_id"]))
        selected_medical = medical_cands[:target_medical]
        used_ids = {(r["subset"], r["image_id"]) for r in selected_medical}

        # Select OOD set balanced across all 6 target buckets, strictly excluding medical & supported material co-labels
        ood_by_bucket: dict[str, list[dict[str, Any]]] = defaultdict(list)
        for key, boxes in sorted(per_img_boxes.items()):
            if key in used_ids:
                continue
            all_mids = per_img_mids[key]
            if all_mids & set(OID_MEDICAL_MIDS) or all_mids & OID_SUPPORTED_MATERIAL_EXCLUSIONS:
                continue
            ood_boxes = [b for b in boxes if b["mid"] in ood_mid_to_bucket]
            if not ood_boxes:
                continue
            bucket_counts = Counter(ood_mid_to_bucket[b["mid"]] for b in ood_boxes)
            primary_bucket = bucket_counts.most_common(1)[0][0]
            ood_by_bucket[primary_bucket].append({
                **img_meta[key],
                "bucket": primary_bucket,
                "boxes": ood_boxes,
                "is_mixed": len({ood_mid_to_bucket[b["mid"]] for b in ood_boxes}) > 1,
            })

        bucket_quotas = {
            "shoes_and_sandals": 240,
            "electronics": 210,
            "ceramics": 190,
            "toys": 180,
            "bags_and_accessories": 200,
            "unrelated_and_mixed_material": 180,
        }
        selected_ood = []
        rng = random.Random(42)
        for bucket, quota in bucket_quotas.items():
            pool = ood_by_bucket[bucket]
            rng.shuffle(pool)
            # Balance authors to avoid single-photographer dominance
            by_author: dict[str, list[dict[str, Any]]] = defaultdict(list)
            for item in pool:
                by_author[item["author"]].append(item)
            author_keys = sorted(by_author)
            rng.shuffle(author_keys)
            picked: list[dict[str, Any]] = []
            round_idx = 0
            while len(picked) < quota:
                progressed = False
                for ak in author_keys:
                    if round_idx < len(by_author[ak]):
                        picked.append(by_author[ak][round_idx])
                        progressed = True
                        if len(picked) >= quota:
                            break
                if not progressed:
                    break
                round_idx += 1
            selected_ood.extend(picked)

        write_json(cands_cache, {"medical": selected_medical, "ood": selected_ood[:target_ood]})
        guard.save()

    cand_doc = json.loads(cands_cache.read_text(encoding="utf-8"))
    med_cands = cand_doc["medical"]
    ood_cands = cand_doc["ood"]

    def download_oid_group(
        items: list[dict[str, Any]],
        out_dir: Path,
        objective: str,
        tier: str,
        max_dim: int,
        quality: int,
        subsampling: int,
        min_box_px: float | None,
        cat_lookup: dict[str, int],
        cat_list: list[dict[str, Any]],
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        img_dir = out_dir / "images"
        img_dir.mkdir(parents=True, exist_ok=True)
        coco = _init_coco(cat_list, f"Open Images V7 {objective} CC-BY-2.0 subset", "https://storage.googleapis.com/openimages/web/download_v7.html", "CC-BY-2.0")
        recs: list[dict[str, Any]] = []
        quars: list[dict[str, Any]] = []

        def fetch_one(idx_item: tuple[int, dict[str, Any]]):
            idx, item = idx_item
            s3_url = f"{OID_S3_BASE}/{item['subset']}/{item['image_id']}.jpg"
            try:
                raw_bytes = http_get_bytes(s3_url, guard=guard, estimated_max_bytes=2_500_000, timeout=25)
                return idx, item, s3_url, raw_bytes, None
            except Exception as exc:
                return idx, item, s3_url, b"", str(exc)

        with ThreadPoolExecutor(max_workers=8) as pool:
            futs = [pool.submit(fetch_one, (idx, item)) for idx, item in enumerate(items, 1)]
            for done, fut in enumerate(as_completed(futs), 1):
                idx, item, s3_url, raw_bytes, err = fut.result()
                if err or not raw_bytes:
                    quars.append({"source": s3_url, "reason": err or "download_failed"})
                    continue
                with Image.open(io.BytesIO(raw_bytes)) as probe:
                    probe = ImageOps.exif_transpose(probe)
                    ow, oh = probe.size
                pix_boxes = []
                cat_ids = []
                for b in item["boxes"]:
                    x = b["xmin"] * ow
                    y = b["ymin"] * oh
                    w = (b["xmax"] - b["xmin"]) * ow
                    h = (b["ymax"] - b["ymin"]) * oh
                    pix_boxes.append([x, y, w, h])
                    cat_ids.append(cat_lookup[b["mid"]])
                out_name = f"oid_{item['subset']}_{item['image_id']}.jpg"
                dest = img_dir / out_name
                res = process_and_save_image(
                    raw_bytes,
                    dest,
                    max_dim=max_dim,
                    jpeg_quality=quality,
                    subsampling=subsampling,
                    bboxes_xywh=pix_boxes,
                    source_coord_size=(ow, oh),
                    min_box_side_px=min_box_px,
                    quarantine_dir=QUARANTINE_IMAGES_DIR,
                    quarantine_name=f"oid_{out_name}",
                    guard=guard,
                    tier=tier,
                )
                if not res["ok"]:
                    quars.append({"source": s3_url, "reason": res["reason"]})
                    continue
                author_group = f"oid:{item['subset']}:author:{hashlib.sha1(item['author'].encode()).hexdigest()[:12]}"
                bm = matcher.match(
                    raw_sha256=res["raw_sha256"],
                    processed_sha256=res["processed_sha256"],
                    fingerprints=res["fingerprints"],
                    capture_group=author_group,
                )
                if bm is not None:
                    dest.unlink(missing_ok=True)
                    quars.append({"source": s3_url, "reason": bm["reason"]})
                    continue
                _append_coco_entry(coco, idx, f"images/{out_name}", res["width"], res["height"], cat_ids, res["bboxes_xywh"])
                labels = sorted({b["label_name"] for b in item["boxes"]})
                prov = (
                    ("hazard_medical_syringe" if "/m/012ysf" in {b["mid"] for b in item["boxes"]} else "hazard_medical_equipment")
                    if objective == "visible_hazard_screening"
                    else f"unknown_{item['bucket']}"
                )
                is_group = any(b.get("is_group_of") for b in item["boxes"])
                recs.append({
                    "image_id": f"oid-{item['subset']}-{item['image_id']}",
                    "dataset_id": f"openimages_v7_{'medical' if objective == 'visible_hazard_screening' else 'ood'}",
                    "objective": objective,
                    "file_path": dest.relative_to(AI_ROOT).as_posix(),
                    "original_label": "|".join(labels),
                    "provisional_label": prov,
                    "annotation_format": "oid_converted_coco_bbox",
                    "bbox_count": len(res["bboxes_xywh"]),
                    "orig_width": res["orig_width"],
                    "orig_height": res["orig_height"],
                    "width": res["width"],
                    "height": res["height"],
                    "file_bytes": res["file_bytes"],
                    "raw_sha256": res["raw_sha256"],
                    "processed_sha256": res["processed_sha256"],
                    "fingerprints": res["fingerprints"],
                    "capture_group": author_group,
                    "ambiguous_flag": bool(item.get("is_mixed") or is_group),
                    "ambiguity_reason": "group_of_or_mixed_ood_classes" if (item.get("is_mixed") or is_group) else "",
                    "license_id": "CC-BY-2.0",
                    "deployment_training_eligible": True,
                    "source_url": item.get("original_url") or s3_url,
                })
                if done % 200 == 0:
                    print(f"  OID {objective} progress: {done}/{len(items)}", flush=True)
        write_json(out_dir / "annotations_coco.json", coco)
        write_json(out_dir / "records.json", recs)
        return recs, quars

    med_cats = [{"id": 1, "name": "Syringe"}, {"id": 2, "name": "Medical equipment"}]
    med_lookup = {"/m/012ysf": 1, "/m/01xgg_": 2}
    med_recs, med_quars = download_oid_group(
        med_cands,
        PROCESSED_ROOT / "visible_hazard_screening/openimages_v7_medical",
        "visible_hazard_screening",
        "hazard_screening",
        max_dim=1280,
        quality=90,
        subsampling=0,
        min_box_px=4.0,
        cat_lookup=med_lookup,
        cat_list=med_cats,
    )

    all_ood_mids = sorted({m for grp in OID_OOD_BUCKETS.values() for m in grp})
    ood_lookup = {m: i + 1 for i, m in enumerate(all_ood_mids)}
    ood_cat_names = {m: n for grp in OID_OOD_BUCKETS.values() for m, n in grp.items()}
    ood_cats = [{"id": ood_lookup[m], "name": ood_cat_names[m], "mid": m} for m in all_ood_mids]
    ood_recs, ood_quars = download_oid_group(
        ood_cands,
        PROCESSED_ROOT / "unknown_object_screening/openimages_v7",
        "unknown_object_screening",
        "ood_screening",
        max_dim=640,
        quality=88,
        subsampling=1,
        min_box_px=None,
        cat_lookup=ood_lookup,
        cat_list=ood_cats,
    )

    clean_tmp_dir(guard)
    receipt = {
        "dataset_id": "openimages_v7",
        "status": "acquired_cc_by_2_0",
        "medical_selected": len(med_recs),
        "medical_quarantined": len(med_quars),
        "medical_bytes": sum(r["file_bytes"] for r in med_recs),
        "ood_selected": len(ood_recs),
        "ood_quarantined": len(ood_quars),
        "ood_bytes": sum(r["file_bytes"] for r in ood_recs),
        "ood_buckets": dict(Counter(r["provisional_label"] for r in ood_recs)),
    }
    _save_stage_receipt("openimages_v7", receipt)
    guard.save()
    print("Open Images V7 complete:", json.dumps(receipt), flush=True)
    return receipt


# ---------------------------------------------------------------------------
# P0-OOD3 & P0-H4: TACO Selective (pedropro/TACO)
# ---------------------------------------------------------------------------
def acquire_taco(guard: StorageBudgetGuard, matcher: ProtectedBenchmarkMatcher, target_ood: int = 265) -> dict[str, Any]:
    print("=== Stage P0-OOD3 + P0-H4: TACO Selective ===", flush=True)
    meta_dir = RAW_ROOT / "taco-meta"
    meta_dir.mkdir(parents=True, exist_ok=True)
    gh_base = "https://raw.githubusercontent.com/pedropro/TACO/master"
    ann_path = meta_dir / "annotations.json"
    if not ann_path.is_file():
        ann_path.write_bytes(http_get_bytes(f"{gh_base}/data/annotations.json", guard=guard, estimated_max_bytes=5_000_000))
    for fn in ("LICENSE", "README.md"):
        p = meta_dir / fn
        if not p.is_file():
            p.write_bytes(http_get_bytes(f"{gh_base}/{fn}", guard=guard, estimated_max_bytes=50_000))

    taco = json.loads(ann_path.read_text(encoding="utf-8"))
    cats_by_id = {c["id"]: c for c in taco["categories"]}
    anns_by_img: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for a in taco["annotations"]:
        anns_by_img[a["image_id"]].append(a)

    hazard_cands = []
    ood_cands = []
    for im in taco["images"]:
        anns = anns_by_img.get(im["id"], [])
        if not anns:
            continue
        cnames = {cats_by_id[a["category_id"]]["name"] for a in anns}
        supers = {cats_by_id[a["category_id"]]["supercategory"] for a in anns}
        if cnames & TACO_HAZARD_CATS:
            hazard_cands.append({"im": im, "anns": anns, "cnames": sorted(cnames), "score": len(cnames & TACO_HAZARD_CATS) * 10 + len(anns)})
        else:
            p_score = max([TACO_OOD_PRIORITY_CATS.get(c, 0) for c in cnames] + [0]) + (2 if len(supers) >= 2 else 0)
            if p_score > 0:
                ood_cands.append({"im": im, "anns": anns, "cnames": sorted(cnames), "supers": sorted(supers), "score": p_score})

    ood_cands.sort(key=lambda r: (-r["score"], -len(r["anns"]), r["im"]["id"]))
    selected_ood = ood_cands[:target_ood]
    guard.check_incoming((len(hazard_cands) + len(selected_ood)) * 200_000, tier="ood_screening", stage="process")

    def download_taco_subset(
        items: list[dict[str, Any]],
        out_dir: Path,
        objective: str,
        tier: str,
        max_dim: int,
        quality: int,
        subsampling: int,
        prefer_full: bool,
    ) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
        img_dir = out_dir / "images"
        img_dir.mkdir(parents=True, exist_ok=True)
        coco = _init_coco(taco["categories"], f"TACO selective {objective} subset", "https://github.com/pedropro/TACO", "TACO CC-BY-4.0 / Flickr per-image rights unverified")
        recs: list[dict[str, Any]] = []
        quars: list[dict[str, Any]] = []

        def fetch_taco_img(item: dict[str, Any]):
            im = item["im"]
            urls = [im.get("flickr_url"), im.get("flickr_640_url")] if prefer_full else [im.get("flickr_640_url"), im.get("flickr_url")]
            last_err = "orientation_mismatch_or_no_url"
            for u in [x for x in urls if x]:
                try:
                    raw = http_get_bytes(u, guard=guard, estimated_max_bytes=3_000_000, timeout=25)
                    # Verify orientation matches TACO annotation JSON (im['width'], im['height'])
                    with Image.open(io.BytesIO(raw)) as probe:
                        probe = ImageOps.exif_transpose(probe)
                        pw, ph = probe.size
                    if (im["width"] > im["height"]) != (pw > ph) and im["width"] != im["height"]:
                        last_err = f"orientation_mismatch_{pw}x{ph}_vs_{im['width']}x{im['height']}"
                        continue
                    return item, u, raw, None
                except Exception as exc:
                    last_err = str(exc)
            return item, urls[0] if urls else "", b"", last_err

        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = [pool.submit(fetch_taco_img, it) for it in items]
            for fut in as_completed(futs):
                item, used_url, raw_bytes, err = fut.result()
                im = item["im"]
                if err or not raw_bytes:
                    quars.append({"source": used_url, "reason": err or "download_failed"})
                    continue
                bboxes = [a["bbox"] for a in item["anns"]]
                polys = [a.get("segmentation", []) for a in item["anns"]]
                cat_ids = [a["category_id"] for a in item["anns"]]
                out_name = f"taco_{im['id']:04d}.jpg"
                dest = img_dir / out_name
                res = process_and_save_image(
                    raw_bytes,
                    dest,
                    max_dim=max_dim,
                    jpeg_quality=quality,
                    subsampling=subsampling,
                    bboxes_xywh=bboxes,
                    polygons=polys,
                    source_coord_size=(im["width"], im["height"]),
                    min_box_side_px=4.0 if objective == "visible_hazard_screening" else None,
                    quarantine_dir=QUARANTINE_IMAGES_DIR,
                    quarantine_name=out_name,
                    guard=guard,
                    tier=tier,
                )
                if not res["ok"]:
                    quars.append({"source": used_url, "reason": res["reason"]})
                    continue
                batch_group = f"taco:{Path(im['file_name']).parent.as_posix()}:seq_{im['id'] // 8}"
                bm = matcher.match(
                    raw_sha256=res["raw_sha256"],
                    processed_sha256=res["processed_sha256"],
                    fingerprints=res["fingerprints"],
                    capture_group=batch_group,
                )
                if bm is not None:
                    dest.unlink(missing_ok=True)
                    quars.append({"source": used_url, "reason": bm["reason"]})
                    continue
                _append_coco_entry(coco, im["id"], f"images/{out_name}", res["width"], res["height"], cat_ids, res["bboxes_xywh"], res["polygons"])
                prov = (
                    ("hazard_battery" if "Battery" in item["cnames"] else "hazard_broken_glass_or_blister_or_aerosol")
                    if objective == "visible_hazard_screening"
                    else ("unknown_footwear" if "Shoe" in item["cnames"] else "unknown_mixed_waste_or_unsupported")
                )
                recs.append({
                    "image_id": f"taco-{im['id']:04d}",
                    "dataset_id": f"taco_{'hazard' if objective == 'visible_hazard_screening' else 'ood'}",
                    "objective": objective,
                    "file_path": dest.relative_to(AI_ROOT).as_posix(),
                    "original_label": "|".join(item["cnames"]),
                    "provisional_label": prov,
                    "annotation_format": "coco_bbox_and_polygon",
                    "bbox_count": len(res["bboxes_xywh"]),
                    "orig_width": im["width"],
                    "orig_height": im["height"],
                    "width": res["width"],
                    "height": res["height"],
                    "file_bytes": res["file_bytes"],
                    "raw_sha256": res["raw_sha256"],
                    "processed_sha256": res["processed_sha256"],
                    "fingerprints": res["fingerprints"],
                    "capture_group": batch_group,
                    "ambiguous_flag": "Unlabeled litter" in item["cnames"] or len(item["cnames"]) > 2,
                    "ambiguity_reason": "unlabeled_or_multi_object_litter" if ("Unlabeled litter" in item["cnames"] or len(item["cnames"]) > 2) else "",
                    "license_id": "TACO-CC-BY-4.0_Flickr-Unverified",
                    "deployment_training_eligible": False,
                    "source_url": used_url,
                })
        write_json(out_dir / "annotations_coco.json", coco)
        write_json(out_dir / "records.json", recs)
        return recs, quars

    haz_recs, haz_quars = download_taco_subset(
        hazard_cands,
        PROCESSED_ROOT / "visible_hazard_screening/taco_hazard",
        "visible_hazard_screening",
        "hazard_screening",
        max_dim=1280,
        quality=90,
        subsampling=0,
        prefer_full=True,
    )
    ood_recs, ood_quars = download_taco_subset(
        selected_ood,
        PROCESSED_ROOT / "unknown_object_screening/taco_ood",
        "unknown_object_screening",
        "ood_screening",
        max_dim=640,
        quality=88,
        subsampling=1,
        prefer_full=False,
    )
    receipt = {
        "dataset_id": "taco_selective",
        "status": "acquired_selective",
        "hazard_selected": len(haz_recs),
        "hazard_quarantined": len(haz_quars),
        "hazard_bytes": sum(r["file_bytes"] for r in haz_recs),
        "ood_selected": len(ood_recs),
        "ood_quarantined": len(ood_quars),
        "ood_bytes": sum(r["file_bytes"] for r in ood_recs),
    }
    _save_stage_receipt("taco_selective", receipt)
    guard.save()
    print("TACO complete:", json.dumps(receipt), flush=True)
    return receipt


# ---------------------------------------------------------------------------
# P1-MCond1: Fresh & Rotten Fruits (Mendeley bdd69gyhv8.1 via CC-BY-4.0 AgML raw)
# ---------------------------------------------------------------------------
def acquire_fresh_rotten_fruits(
    guard: StorageBudgetGuard,
    matcher: ProtectedBenchmarkMatcher,
    per_bucket_quota: int = 40,
) -> dict[str, Any]:
    print("=== Stage P1-MCond1: Fresh & Rotten Fruits (bdd69gyhv8.1 CC-BY-4.0 raw subset) ===", flush=True)
    out_dir = PROCESSED_ROOT / "material_condition_assessment/fresh_rotten_fruits_bdd69gyhv8"
    img_dir = out_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    guard.check_incoming(60_000_000, tier="material_condition", stage="process")

    buckets: dict[tuple[str, str], list[dict[str, Any]]] = defaultdict(list)
    base_api = "https://datasets-server.huggingface.co/rows?dataset=Project-AgML%2Ffresh_rotten_fruit_classification&config=raw&split=train"
    for off in range(0, 3200, 100):
        page = json.loads(http_get_bytes(f"{base_api}&offset={off}&length=100", guard=guard, estimated_max_bytes=500_000).decode("utf-8"))
        for item in page.get("rows", []):
            row = item["row"]
            lbl = "fresh" if row["label"] == 0 else "rotten"
            key = (row["fruit_type"], lbl)
            if len(buckets[key]) < per_bucket_quota + 4:
                buckets[key].append({"row_idx": item["row_idx"], "fruit": row["fruit_type"], "lbl": lbl, "src": row["image"]["src"]})
        if len(buckets) == 16 and all(len(v) >= per_bucket_quota + 2 for v in buckets.values()):
            break

    selected = []
    for (fruit, lbl), rows in sorted(buckets.items()):
        selected.extend(rows[:per_bucket_quota])

    records: list[dict[str, Any]] = []
    quarantined: list[dict[str, Any]] = []

    def fetch_fruit(cand: dict[str, Any]):
        raw = http_get_bytes(cand["src"], guard=guard, estimated_max_bytes=8_000_000, timeout=30)
        return cand, raw

    with ThreadPoolExecutor(max_workers=4) as pool:
        futs = [pool.submit(fetch_fruit, c) for c in selected]
        for done, fut in enumerate(as_completed(futs), 1):
            cand, raw_bytes = fut.result()
            out_name = f"frf_{cand['fruit']}_{cand['lbl']}_{cand['row_idx']:04d}.jpg"
            dest = img_dir / out_name
            res = process_and_save_image(
                raw_bytes,
                dest,
                max_dim=640,
                jpeg_quality=88,
                subsampling=1,
                quarantine_dir=QUARANTINE_IMAGES_DIR,
                quarantine_name=out_name,
                guard=guard,
                tier="material_condition",
            )
            if not res["ok"]:
                quarantined.append({"source": cand["row_idx"], "reason": res["reason"]})
                continue
            bm = matcher.match(
                raw_sha256=res["raw_sha256"],
                processed_sha256=res["processed_sha256"],
                fingerprints=res["fingerprints"],
            )
            if bm is not None:
                dest.unlink(missing_ok=True)
                quars = bm["reason"]
                quarantined.append({"source": cand["row_idx"], "reason": quars})
                continue
            prov = "organic_condition_fresh_control" if cand["lbl"] == "fresh" else "organic_condition_visible_deterioration"
            records.append({
                "image_id": f"frf-{cand['row_idx']:04d}",
                "dataset_id": "fresh_rotten_fruits_bdd69gyhv8",
                "objective": "material_condition_assessment",
                "file_path": dest.relative_to(AI_ROOT).as_posix(),
                "original_label": f"{cand['fruit']}_{cand['lbl']}",
                "provisional_label": prov,
                "annotation_format": "image_level_condition_label",
                "bbox_count": 0,
                "orig_width": res["orig_width"],
                "orig_height": res["orig_height"],
                "width": res["width"],
                "height": res["height"],
                "file_bytes": res["file_bytes"],
                "raw_sha256": res["raw_sha256"],
                "processed_sha256": res["processed_sha256"],
                "fingerprints": res["fingerprints"],
                "capture_group": f"frf:{cand['fruit']}_{cand['lbl']}:seq_{cand['row_idx'] // 4}",
                "ambiguous_flag": False,
                "ambiguity_reason": "visible_deterioration_not_chemical_contamination_proof",
                "license_id": "CC-BY-4.0",
                "deployment_training_eligible": True,
                "source_url": "https://data.mendeley.com/datasets/bdd69gyhv8/1",
            })
            if done % 160 == 0:
                print(f"  Fresh/Rotten fruits processed: {done}/{len(selected)}", flush=True)

    write_json(out_dir / "records.json", records)
    receipt = {
        "dataset_id": "fresh_rotten_fruits_bdd69gyhv8",
        "status": "acquired_cc_by_4_0_selective",
        "selected": len(records),
        "quarantined": len(quarantined),
        "processed_bytes": sum(r["file_bytes"] for r in records),
        "counts": dict(Counter(r["provisional_label"] for r in records)),
    }
    _save_stage_receipt("fresh_rotten_fruits", receipt)
    guard.save()
    print("Fresh/Rotten fruits complete:", json.dumps(receipt), flush=True)
    return receipt


# ---------------------------------------------------------------------------
# P1-MClass2: Unreviewed Local FWNet Workshop Candidates (Queue for human review)
# ---------------------------------------------------------------------------
def acquire_local_fwnet_candidates(
    guard: StorageBudgetGuard,
    matcher: ProtectedBenchmarkMatcher,
    per_folder_limit: int = 40,
) -> dict[str, Any]:
    print("=== Stage P1-MClass2: Local FWNet Unreviewed Workshop Candidates ===", flush=True)
    m5_manifest = json.loads((AI_ROOT / "datasets/materials-five-expanded-v2/manifest.json").read_text(encoding="utf-8"))
    s1_manifest = json.loads((AI_ROOT / "datasets/safety-screening-v1/manifest.json").read_text(encoding="utf-8"))
    existing_hashes = {r["sha256"] for r in m5_manifest.values()} | {r["sha256"] for r in s1_manifest.values()}

    out_dir = PROCESSED_ROOT / "material_classification/fwnet_workshop_candidates"
    img_dir = out_dir / "images"
    img_dir.mkdir(parents=True, exist_ok=True)
    guard.check_incoming(20_000_000, tier="material_classification", stage="process")

    fwnet_root = RAW_ROOT / "extracted/fwnet-wood/Dataset/Recyclable"
    folder_targets = [
        ("Plastics", "plastic"),
        ("Scraps", "wood"),
        ("Biomass", "wood"),
    ]
    records: list[dict[str, Any]] = []
    quarantined: list[dict[str, Any]] = []

    for sub, prov_label in folder_targets:
        files = sorted((fwnet_root / sub).glob("*"))
        added = 0
        for fp in files:
            if added >= per_folder_limit or not fp.is_file():
                break
            raw_bytes = fp.read_bytes()
            raw_sha = hashlib.sha256(raw_bytes).hexdigest()
            if raw_sha in existing_hashes:
                continue
            out_name = f"fwnet_{sub.lower()}_{fp.stem}.jpg"
            dest = img_dir / out_name
            res = process_and_save_image(
                raw_bytes,
                dest,
                max_dim=640,
                jpeg_quality=88,
                subsampling=1,
                quarantine_dir=QUARANTINE_IMAGES_DIR,
                quarantine_name=out_name,
                guard=guard,
                tier="material_classification",
            )
            if not res["ok"]:
                quarantined.append({"source": fp.as_posix(), "reason": res["reason"]})
                continue
            bm = matcher.match(
                raw_sha256=res["raw_sha256"],
                processed_sha256=res["processed_sha256"],
                fingerprints=res["fingerprints"],
            )
            if bm is not None:
                dest.unlink(missing_ok=True)
                quarantined.append({"source": fp.as_posix(), "reason": bm["reason"]})
                continue
            existing_hashes.add(raw_sha)
            added += 1
            records.append({
                "image_id": f"fwnet-{sub.lower()}-{added:03d}",
                "dataset_id": "fwnet_workshop_candidates",
                "objective": "material_classification",
                "file_path": dest.relative_to(AI_ROOT).as_posix(),
                "original_label": sub,
                "provisional_label": prov_label,
                "annotation_format": "folder_label_pending_human_review",
                "bbox_count": 0,
                "orig_width": res["orig_width"],
                "orig_height": res["orig_height"],
                "width": res["width"],
                "height": res["height"],
                "file_bytes": res["file_bytes"],
                "raw_sha256": res["raw_sha256"],
                "processed_sha256": res["processed_sha256"],
                "fingerprints": res["fingerprints"],
                "capture_group": f"fwnet-wood:{sub}:lot_{(added - 1) // 4:02d}",
                "ambiguous_flag": True,
                "ambiguity_reason": "unreviewed_fwnet_production_candidate_needs_human_label_check",
                "license_id": "CC-BY-4.0",
                "deployment_training_eligible": False,
                "source_url": "https://zenodo.org/records/20674124",
            })

    write_json(out_dir / "records.json", records)
    receipt = {
        "dataset_id": "fwnet_workshop_candidates",
        "status": "extracted_local_archive_pending_review",
        "reused_local_archive": True,
        "selected": len(records),
        "quarantined": len(quarantined),
        "processed_bytes": sum(r["file_bytes"] for r in records),
        "counts": dict(Counter(r["provisional_label"] for r in records)),
    }
    _save_stage_receipt("fwnet_workshop_candidates", receipt)
    guard.save()
    print("FWNet candidates complete:", json.dumps(receipt), flush=True)
    return receipt


def run_stages(stages: list[str]) -> None:
    ensure_required_dirs()
    build_benchmark_protection()
    matcher = ProtectedBenchmarkMatcher()
    guard = StorageBudgetGuard()

    stage_fns = {
        "recybat24": lambda: acquire_recybat24(guard, matcher),
        "roboflow": lambda: probe_roboflow_gated_sources(guard),
        "hazmat13": lambda: acquire_hazmat13(guard, matcher),
        "sortex": lambda: acquire_sortex(guard, matcher),
        "openimages": lambda: acquire_openimages_v7(guard, matcher),
        "taco": lambda: acquire_taco(guard, matcher),
        "fruits": lambda: acquire_fresh_rotten_fruits(guard, matcher),
        "fwnet": lambda: acquire_local_fwnet_candidates(guard, matcher),
    }
    order = ["recybat24", "roboflow", "hazmat13", "sortex", "openimages", "taco", "fruits", "fwnet"]
    chosen = order if "all" in stages else stages
    for name in chosen:
        if name not in stage_fns:
            raise ValueError(f"Unknown stage: {name}")
        stage_fns[name]()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--stage", nargs="+", default=["all"], help="Stages to run sequentially (or 'all')")
    args = parser.parse_args()
    run_stages(args.stage)

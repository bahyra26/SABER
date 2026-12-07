"""Storage budget guard, verified download utilities, and image/annotation resizing helpers."""

from __future__ import annotations

import hashlib
import io
import json
import os
import random
import threading
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps

from prepare_dataset import orientation_hashes

AI_ROOT = Path(__file__).resolve().parents[1]
DATASETS_ROOT = AI_ROOT / "datasets"
RAW_ROOT = DATASETS_ROOT / "raw"
PROCESSED_ROOT = DATASETS_ROOT / "processed"
MANIFESTS_ROOT = DATASETS_ROOT / "manifests"
BENCHMARKS_ROOT = DATASETS_ROOT / "benchmarks"
QUARANTINE_ROOT = DATASETS_ROOT / "quarantine"
TMP_ROOT = QUARANTINE_ROOT / ".tmp"

SNAPSHOT_PATH = MANIFESTS_ROOT / ".baseline_storage_snapshot.json"
LEDGER_PATH = MANIFESTS_ROOT / ".acquisition_ledger.json"

HARD_LIMIT_BYTES = 5_000_000_000
TARGET_PERMANENT_BYTES = 4_000_000_000
TEMP_RESERVE_BYTES = 1_000_000_000

TIER_LIMITS_BYTES = {
    "hazard_screening": 1_500_000_000,
    "ood_screening": 1_000_000_000,
    "material_condition": 800_000_000,
    "material_classification": 700_000_000,
}

TRACKED_AI_DIRS = ("datasets", "annotations", "models", "experiments", "docs", "scripts")
DEFAULT_USER_AGENT = "SisaJadi-DatasetAcquisition/1.0 (+research-audit)"


def ensure_required_dirs() -> None:
    """Create standard SisaJadi AI dataset directories without altering existing files."""
    for path in (RAW_ROOT, PROCESSED_ROOT, MANIFESTS_ROOT, BENCHMARKS_ROOT, QUARANTINE_ROOT, TMP_ROOT):
        path.mkdir(parents=True, exist_ok=True)


def directory_size_bytes(root: Path) -> tuple[int, int]:
    """Return (total_bytes, file_count) under root, ignoring symlinks."""
    if not root.exists():
        return 0, 0
    total = 0
    count = 0
    stack = [root]
    while stack:
        current = stack.pop()
        try:
            with os.scandir(current) as entries:
                for entry in entries:
                    try:
                        if entry.is_symlink():
                            continue
                        if entry.is_dir(follow_symlinks=False):
                            stack.append(Path(entry.path))
                        elif entry.is_file(follow_symlinks=False):
                            total += entry.stat(follow_symlinks=False).st_size
                            count += 1
                    except OSError:
                        continue
        except OSError:
            continue
    return total, count


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    with path.open("rb") as handle:
        return hashlib.file_digest(handle, "sha256").hexdigest()


def load_baseline_snapshot() -> dict[str, Any]:
    if not SNAPSHOT_PATH.is_file():
        raise RuntimeError(f"Baseline snapshot missing at {SNAPSHOT_PATH}. Capture it before writes.")
    return json.loads(SNAPSHOT_PATH.read_text(encoding="utf-8"))


def measure_current_ai_bytes() -> tuple[int, dict[str, dict[str, int]]]:
    details: dict[str, dict[str, int]] = {}
    total = 0
    for name in TRACKED_AI_DIRS:
        b, c = directory_size_bytes(AI_ROOT / name)
        details[name] = {"bytes": b, "files": c}
        total += b
    return total, details


class StorageBudgetError(RuntimeError):
    """Raised when an operation would breach the 5 GB additional storage limit."""


class StorageBudgetGuard:
    """Thread-safe byte accounting and hard 5 GB limit guard across acquisition runs."""

    def __init__(self) -> None:
        ensure_required_dirs()
        self.baseline = load_baseline_snapshot()
        self.baseline_total = int(self.baseline["baseline_tracked_bytes"])
        self._lock = threading.Lock()
        if LEDGER_PATH.is_file():
            self.ledger = json.loads(LEDGER_PATH.read_text(encoding="utf-8"))
        else:
            self.ledger = {
                "baseline_tracked_bytes": self.baseline_total,
                "baseline_datasets_bytes": int(self.baseline["baseline_datasets_bytes"]),
                "total_downloaded_bytes": 0,
                "total_extracted_bytes": 0,
                "total_processed_bytes": 0,
                "temp_cleaned_bytes": 0,
                "peak_additional_bytes": 0,
                "tier_processed_bytes": {k: 0 for k in TIER_LIMITS_BYTES},
                "events": [],
            }
        self._last_measured_additional = 0
        self._last_scan_ts = 0.0
        self.refresh_peak(force_scan=True)

    def current_additional_bytes(self, force_scan: bool = False) -> int:
        now = time.monotonic()
        with self._lock:
            if not force_scan and (now - self._last_scan_ts) < 20.0:
                return self._last_measured_additional
        cur, _ = measure_current_ai_bytes()
        add = max(0, cur - self.baseline_total)
        with self._lock:
            self._last_measured_additional = add
            self._last_scan_ts = time.monotonic()
            if add > self.ledger["peak_additional_bytes"]:
                self.ledger["peak_additional_bytes"] = add
        return add

    def refresh_peak(self, force_scan: bool = True) -> int:
        return self.current_additional_bytes(force_scan=force_scan)

    def check_incoming(self, estimated_bytes: int, tier: str | None = None, stage: str = "download") -> int:
        """Check before any download/extract/write that additional usage stays <= 5 GB."""
        cur_add = self.current_additional_bytes(force_scan=False)
        projected = cur_add + max(0, int(estimated_bytes))
        if projected > HARD_LIMIT_BYTES:
            # Confirm with a fresh scan before failing
            cur_add = self.current_additional_bytes(force_scan=True)
            projected = cur_add + max(0, int(estimated_bytes))
        if projected > HARD_LIMIT_BYTES:
            raise StorageBudgetError(
                f"Projected additional disk usage {projected:,} bytes exceeds hard 5 GB cap "
                f"({HARD_LIMIT_BYTES:,} bytes) at stage={stage}."
            )
        if stage in ("process", "permanent") and projected > TARGET_PERMANENT_BYTES:
            raise StorageBudgetError(
                f"Projected permanent disk usage {projected:,} bytes exceeds 4 GB permanent target."
            )
        if tier is not None:
            tier_cap = TIER_LIMITS_BYTES[tier]
            with self._lock:
                cur_tier = int(self.ledger["tier_processed_bytes"].get(tier, 0))
            if stage in ("process", "permanent") and cur_tier + estimated_bytes > tier_cap:
                raise StorageBudgetError(
                    f"Tier '{tier}' projected processed usage {cur_tier + estimated_bytes:,} exceeds cap {tier_cap:,}."
                )
        return cur_add

    def record_bytes(
        self,
        *,
        downloaded: int = 0,
        extracted: int = 0,
        processed: int = 0,
        temp_cleaned: int = 0,
        tier: str | None = None,
        note: str | None = None,
    ) -> None:
        with self._lock:
            self.ledger["total_downloaded_bytes"] += int(downloaded)
            self.ledger["total_extracted_bytes"] += int(extracted)
            self.ledger["total_processed_bytes"] += int(processed)
            self.ledger["temp_cleaned_bytes"] += int(temp_cleaned)
            if tier and processed:
                self.ledger["tier_processed_bytes"][tier] = (
                    int(self.ledger["tier_processed_bytes"].get(tier, 0)) + int(processed)
                )
            # Track high-water mark using disk delta (processed - cleaned) + transient downloaded/extracted buffers
            net_change = int(processed) - int(temp_cleaned)
            transient = max(self._last_measured_additional + max(0, net_change), self._last_measured_additional + int(downloaded) + int(extracted))
            if transient > self.ledger["peak_additional_bytes"] and transient <= HARD_LIMIT_BYTES:
                self.ledger["peak_additional_bytes"] = transient
            self._last_measured_additional = max(0, self._last_measured_additional + net_change)
            if note:
                self.ledger["events"].append({
                    "ts": datetime.now(timezone.utc).isoformat(),
                    "note": note,
                    "downloaded": downloaded,
                    "extracted": extracted,
                    "processed": processed,
                    "temp_cleaned": temp_cleaned,
                    "peak_additional_bytes": self.ledger["peak_additional_bytes"],
                })

    def save(self) -> None:
        self.refresh_peak()
        with self._lock:
            LEDGER_PATH.write_text(json.dumps(self.ledger, indent=2) + "\n", encoding="utf-8")


def http_get_bytes(
    url: str,
    *,
    timeout: int = 30,
    retries: int = 6,
    headers: dict[str, str] | None = None,
    guard: StorageBudgetGuard | None = None,
    estimated_max_bytes: int = 20_000_000,
) -> bytes:
    """Download bytes cleanly with retry/backoff for 429/5xx while never exceeding storage cap."""
    if guard is not None:
        guard.check_incoming(estimated_max_bytes, stage="download")
    req_headers = {"User-Agent": DEFAULT_USER_AGENT}
    if headers:
        req_headers.update(headers)
    last_exc: Exception | None = None
    for attempt in range(retries):
        req = urllib.request.Request(url, headers=req_headers)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                data = resp.read()
            if guard is not None:
                guard.record_bytes(downloaded=len(data))
            return data
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code in (401, 403, 404, 410):
                raise
            retry_after = exc.headers.get("Retry-After") if exc.headers else None
            delay = float(retry_after) if retry_after and retry_after.isdigit() else (1.5 * (2**attempt) + random.uniform(0, 0.5))
            time.sleep(min(delay, 20.0))
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            last_exc = exc
            time.sleep(1.5 * (2**attempt) + random.uniform(0, 0.5))
    assert last_exc is not None
    raise last_exc


def http_head_info(url: str, timeout: int = 15) -> tuple[int, dict[str, str]]:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": DEFAULT_USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.status, dict(resp.headers)


def _scale_boxes_and_polygons(
    bboxes_xywh: list[list[float]] | None,
    polygons: list[Any] | None,
    sx: float,
    sy: float,
    new_w: int,
    new_h: int,
) -> tuple[list[list[float]], list[Any]]:
    scaled_boxes: list[list[float]] = []
    if bboxes_xywh:
        for box in bboxes_xywh:
            x, y, w, h = box
            nx = max(0.0, min(float(new_w), x * sx))
            ny = max(0.0, min(float(new_h), y * sy))
            nx2 = max(0.0, min(float(new_w), (x + w) * sx))
            ny2 = max(0.0, min(float(new_h), (y + h) * sy))
            nw = nx2 - nx
            nh = ny2 - ny
            scaled_boxes.append([round(nx, 2), round(ny, 2), round(nw, 2), round(nh, 2)])
    scaled_polys: list[Any] = []
    if polygons:
        same_scale = abs(sx - 1.0) < 1e-6 and abs(sy - 1.0) < 1e-6
        for seg_group in polygons:
            if isinstance(seg_group, dict):
                scaled_polys.append(seg_group if same_scale else [])
                continue
            new_group: list[list[float]] = []
            for poly in seg_group:
                if not isinstance(poly, list):
                    continue
                pts: list[float] = []
                for idx in range(0, len(poly) - 1, 2):
                    px = max(0.0, min(float(new_w), float(poly[idx]) * sx))
                    py = max(0.0, min(float(new_h), float(poly[idx + 1]) * sy))
                    pts.extend([round(px, 2), round(py, 2)])
                if len(pts) >= 6:
                    new_group.append(pts)
            scaled_polys.append(new_group)
    return scaled_boxes, scaled_polys


def process_and_save_image(
    raw_bytes: bytes,
    dest_path: Path,
    *,
    max_dim: int,
    jpeg_quality: int = 88,
    subsampling: int = 1,
    bboxes_xywh: list[list[float]] | None = None,
    polygons: list[list[list[float]]] | None = None,
    source_coord_size: tuple[int, int] | None = None,
    min_box_side_px: float | None = None,
    quarantine_dir: Path | None = None,
    quarantine_name: str | None = None,
    guard: StorageBudgetGuard | None = None,
    tier: str | None = None,
) -> dict[str, Any]:
    """Validate, proportionally resize (never upscale), scale annotations, and save as JPEG."""
    if not raw_bytes:
        return {"ok": False, "reason": "empty_bytes"}
    raw_sha = sha256_bytes(raw_bytes)
    try:
        with Image.open(io.BytesIO(raw_bytes)) as probe:
            fmt = probe.format
            if fmt not in ("JPEG", "PNG", "WEBP", "BMP", "MPO"):
                raise ValueError(f"Unsupported image format: {fmt}")
            if getattr(probe, "is_animated", False) or getattr(probe, "n_frames", 1) > 1:
                raise ValueError("Animated or multi-frame image")
            probe.verify()
        with Image.open(io.BytesIO(raw_bytes)) as img:
            img.load()
            img_rgb = ImageOps.exif_transpose(img).convert("RGB")
            orig_w, orig_h = img_rgb.size
            if min(orig_w, orig_h) < 48:
                raise ValueError(f"Image too small: {orig_w}x{orig_h}")
            # Check orientation compatibility if caller passed annotation coordinate dimensions
            coord_w, coord_h = source_coord_size if source_coord_size else (orig_w, orig_h)
            if (coord_w > coord_h) != (orig_w > orig_h) and coord_w != coord_h:
                raise ValueError(
                    f"Orientation mismatch between decoded image {orig_w}x{orig_h} and annotations {coord_w}x{coord_h}"
                )
            longest = max(orig_w, orig_h)
            if longest > max_dim:
                scale = max_dim / float(longest)
                new_w = max(1, int(round(orig_w * scale)))
                new_h = max(1, int(round(orig_h * scale)))
                resized = img_rgb.resize((new_w, new_h), Image.Resampling.LANCZOS)
            else:
                new_w, new_h = orig_w, orig_h
                resized = img_rgb
            sx = new_w / float(coord_w)
            sy = new_h / float(coord_h)
            scaled_boxes, scaled_polys = _scale_boxes_and_polygons(bboxes_xywh, polygons, sx, sy, new_w, new_h)
            # Ensure bounding boxes retain valid evidence
            if bboxes_xywh:
                for b in scaled_boxes:
                    if b[2] <= 0.0 or b[3] <= 0.0:
                        raise ValueError("Zero-area bbox after scaling")
                    if min_box_side_px is not None and (b[2] < min_box_side_px or b[3] < min_box_side_px):
                        raise ValueError(f"Hazard evidence too small after resize: {b[2]:.1f}x{b[3]:.1f}")

            buf = io.BytesIO()
            resized.save(buf, format="JPEG", quality=jpeg_quality, subsampling=subsampling, optimize=True)
            out_bytes = buf.getvalue()
            fingerprints = [f"{val:032x}" for val in orientation_hashes(resized)]
    except (OSError, ValueError, SyntaxError, Image.DecompressionBombError) as exc:
        if quarantine_dir is not None and quarantine_name:
            quarantine_dir.mkdir(parents=True, exist_ok=True)
            qpath = quarantine_dir / quarantine_name
            if guard is not None:
                guard.check_incoming(len(raw_bytes), stage="permanent")
            qpath.write_bytes(raw_bytes)
            if guard is not None:
                guard.record_bytes(processed=len(raw_bytes), tier=tier)
        return {"ok": False, "reason": str(exc), "raw_sha256": raw_sha}

    if guard is not None:
        guard.check_incoming(len(out_bytes), tier=tier, stage="process")
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = dest_path.with_suffix(".tmp")
    tmp_path.write_bytes(out_bytes)
    tmp_path.replace(dest_path)
    if guard is not None:
        guard.record_bytes(processed=len(out_bytes), tier=tier)

    return {
        "ok": True,
        "raw_sha256": raw_sha,
        "processed_sha256": sha256_bytes(out_bytes),
        "orig_width": orig_w,
        "orig_height": orig_h,
        "width": new_w,
        "height": new_h,
        "file_bytes": len(out_bytes),
        "bboxes_xywh": scaled_boxes,
        "polygons": scaled_polys,
        "fingerprints": fingerprints,
    }


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def clean_tmp_dir(guard: StorageBudgetGuard | None = None) -> int:
    """Remove temporary downloaded caches inside ai/datasets/quarantine/.tmp and record bytes freed."""
    if not TMP_ROOT.exists():
        return 0
    freed, _ = directory_size_bytes(TMP_ROOT)
    for item in sorted(TMP_ROOT.rglob("*"), reverse=True):
        try:
            if item.is_file() or item.is_symlink():
                item.unlink()
            elif item.is_dir():
                item.rmdir()
        except OSError:
            pass
    if guard is not None and freed:
        guard.record_bytes(temp_cleaned=freed, note="Cleaned quarantine/.tmp scratch")
    return freed

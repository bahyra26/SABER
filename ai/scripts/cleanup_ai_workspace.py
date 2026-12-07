"""Dry-run an audited allowlist; deletion requires a separately approved manifest hash."""

import argparse
import hashlib
import json
import os
import shutil
import stat
import subprocess
from datetime import datetime, timezone
from pathlib import Path

AI = Path(__file__).resolve().parents[1]
ROOT = AI.parent
TEXT = {".py", ".ts", ".tsx", ".js", ".mjs", ".json", ".jsonl", ".csv", ".yaml", ".yml", ".md", ".toml", ".txt"}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def checked_path(relative, base=AI):
    path = Path(relative)
    if path.anchor or not path.parts or any(p in {"..", "."} or ":" in p for p in path.parts):
        raise ValueError(f"Unsafe relative path: {relative}")
    current = base
    for part in path.parts:
        current = current / part
        info = current.lstat()
        if info.st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT:
            raise ValueError(f"Reparse point refused: {current}")
    if not current.resolve().is_relative_to(base.resolve()) or not current.is_file():
        raise ValueError(f"Not a regular file inside scope: {current}")
    return current


def dependencies():
    result = {}
    for directory, dirs, names in os.walk(ROOT, followlinks=False):
        dirs[:] = [d for d in dirs if d not in {"node_modules", ".git", ".next", ".venv", "__pycache__", ".pytest_cache"}
                   and not (Path(directory) / d).lstat().st_file_attributes & stat.FILE_ATTRIBUTE_REPARSE_POINT
                   and Path(directory) / d != AI / "cleanup"]
        for name in names:
            path = Path(directory) / name
            if path == AI / "docs/AI_WORKSPACE_CLEANUP_REPORT.md":
                continue
            if path.suffix.lower() in TEXT or name in {".gitignore", "pnpm-lock.yaml"}:
                checked_path(path.relative_to(ROOT), ROOT)
                result[path.relative_to(ROOT).as_posix()] = digest(path)
    return result


def verify_entry(entry):
    path = checked_path(entry["path"])
    parts = Path(entry["path"]).parts
    kind = entry["kind"]
    allowed = (
        kind == "python_bytecode" and parts[:2] == ("scripts", "__pycache__") and path.suffix == ".pyc"
        or kind == "installer_wheel" and parts[:2] == ("experiments", "wheels") and path.suffix == ".whl"
        or kind == "training_cache" and len(parts) == 4 and parts[0] == "experiments"
        and parts[2] == "data" and parts[3] in {"train.cache", "val.cache"}
        or kind == "training_copy" and len(parts) == 6 and parts[0] == "experiments"
        and parts[2] == "data" and parts[3] in {"train", "val"}
        and path.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp", ".bmp"}
    )
    if not allowed or entry["action"] != "SAFE_DELETE":
        raise ValueError(f"Protected or unsupported target: {path}")
    info = path.stat()
    if info.st_nlink != 1 or info.st_size != entry["bytes"] or digest(path) != entry["sha256"]:
        raise ValueError(f"File identity changed or hard-linked: {path}")
    if kind == "training_copy":
        original = checked_path(entry["retained_original"])
        if original.relative_to(AI).parts[0] != "datasets" or digest(original) != entry["sha256"]:
            raise ValueError(f"Retained dataset copy changed: {original}")
    return path


def other_python_processes():
    command = "Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^python(w)?\\.exe$' } | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress"
    completed = subprocess.run(["powershell", "-NoProfile", "-Command", command], check=True, capture_output=True, text=True)
    rows = json.loads(completed.stdout or "[]")
    if isinstance(rows, dict):
        rows = [rows]
    own = {os.getpid(), os.getppid()}
    return [r for r in rows if r["ProcessId"] not in own]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, default=AI / "cleanup/cleanup_manifest.json")
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--confirm", help="SHA-256 of the explicitly approved manifest")
    args = parser.parse_args()
    manifest_path = checked_path(args.manifest.resolve().relative_to(AI))
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    manifest_hash = digest(manifest_path)
    log = AI / "cleanup/actions.jsonl"
    if log.exists():
        checked_path(log.relative_to(AI))

    def record(value):
        value["time_utc"] = datetime.now(timezone.utc).isoformat()
        with log.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(value) + "\n")
        print(json.dumps(value), flush=True)

    try:
        if args.apply and args.confirm != manifest_hash:
            raise ValueError("Explicit approval requires --apply --confirm <approved manifest SHA-256>.")
        if dependencies() != manifest["dependency_snapshot"]:
            raise ValueError("Repository dependencies changed; refresh the audit before cleanup.")
        if args.apply and other_python_processes():
            raise ValueError("Other Python processes are running; finish their work before cleanup.")
        entries = [e for e in manifest["entries"] if e["action"] == "SAFE_DELETE"]
        paths = [verify_entry(entry) for entry in entries]
        if len(set(paths)) != len(paths):
            raise ValueError("Repeated deletion target in manifest.")
        if args.apply:
            if dependencies() != manifest["dependency_snapshot"]:
                raise ValueError("Repository dependencies changed during preflight; nothing deleted.")
            if other_python_processes():
                raise ValueError("Another Python process started during preflight; nothing deleted.")
        record({"mode": "apply" if args.apply else "dry_run", "manifest_sha256": manifest_hash,
                "files": len(paths), "proposed_bytes": sum(e["bytes"] for e in entries)})
        free_before = shutil.disk_usage(AI).free
        reclaimed = 0
        for entry, path in zip(entries, paths):
            if args.apply:
                verify_entry(entry)
                path.unlink()
                reclaimed += entry["bytes"]
            record({"action": "deleted" if args.apply else "would_delete", "path": str(path), "bytes": entry["bytes"]})
        record({"deleted_logical_bytes": reclaimed,
                "observed_free_space_delta_bytes": shutil.disk_usage(AI).free - free_before,
                "note": "Volume free-space delta includes other processes; deleted bytes are measured logical file sizes."})
    except Exception as error:
        record({"action": "refused", "error": str(error)})
        raise


if __name__ == "__main__":
    main()

"""Verify the seller form in Edge and authorization on local Convex."""

import argparse
import base64
from concurrent.futures import ThreadPoolExecutor
import hashlib
import io
import json
import subprocess
from pathlib import Path
import time
from urllib.parse import urlparse
from urllib.request import urlopen
from uuid import uuid4

from PIL import Image


ROOT = Path(__file__).resolve().parents[2]
DATASET = ROOT / "ai/datasets/materials-phase210/test"
MODEL = ROOT / "ai/models/material-classifier-phase210-v1"
ORIGIN = "http://127.0.0.1:3000"
SELLER_PAGE = f"{ORIGIN}/seller/materials/new"
IDENTITY = {"issuer": "https://phase6.test", "subject": "seller-fixture"}
OTHER = {**IDENTITY, "subject": "other-fixture"}


def convex(function, args=None, identity=None, error=None):
    command = ["node", "node_modules/convex/bin/main.js", "run", function, json.dumps(args or {})]
    if identity:
        command.extend(["--identity", json.dumps(identity)])
    result = subprocess.run(command, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30)
    if error:
        assert result.returncode and error in result.stderr, result
        return None
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout) if result.stdout.strip() else None


def test_convex():
    # The CLI's identity override uses local developer credentials; it is absent from the app.
    subprocess.run([
        "node", "--env-file=.env.local", "-e",
        "const url=new URL(process.env.NEXT_PUBLIC_CONVEX_URL);"
        "if (!['localhost','127.0.0.1'].includes(url.hostname)||"
        "!process.env.CONVEX_DEPLOYMENT?.startsWith('anonymous:')) process.exit(1)",
    ], cwd=ROOT, check=True)
    assert convex("health:check")["status"] == "ok"
    assert convex("materials:viewer") == {"signedIn": False}
    assert convex("materials:viewer", identity=IDENTITY) == {"signedIn": True}
    png = io.BytesIO()
    Image.new("RGB", (16, 16), (28, 45, 75)).save(png, "PNG")
    now = int(time.time() * 1000)
    metadata = {
        "status": "completed", "predictedCategory": "organic", "confidence": 0.8,
        "provider": "wasm", "inferenceMs": 20, "analyzedAt": now,
        "modelVersion": "material-classifier-phase210-v1",
        "scores": [
            {"category": "organic", "confidence": 0.8},
            {"category": "wood", "confidence": 0.1},
            {"category": "textile", "confidence": 0.07},
            {"category": "plastic", "confidence": 0.03},
        ],
    }
    args = {
        "requestId": str(uuid4()), "photo": {"$bytes": base64.b64encode(png.getvalue()).decode()},
        "title": "[Uji lokal Phase 6] Listing AI", "description": "Fixture uji alur penyimpanan.",
        "category": "wood", "materialName": "Potongan kayu", "condition": "Keterangan penjual",
        "quantity": 2, "unit": "kg", "price": 1000, "location": "Jakarta",
        "pickup": True, "localDelivery": False, "analysis": metadata,
    }
    convex("materials:submit", args, error="Masuk sebagai penjual")
    invalid = {**args, "analysis": {**metadata, "confidence": 1.2}}
    convex("materials:submit", invalid, IDENTITY, error="Metadata analisis AI tidak valid")
    invalid = {**args, "analysis": {**metadata, "scores": metadata["scores"][:-1]}}
    convex("materials:submit", invalid, IDENTITY, error="Metadata analisis AI tidak valid")
    invalid = {**args, "photo": {"$bytes": base64.b64encode(b"invalid image data" * 4).decode()}}
    convex("materials:submit", invalid, IDENTITY, error="Isi foto harus berupa")
    with ThreadPoolExecutor(max_workers=2) as pool:
        first, duplicate = list(pool.map(lambda _: convex("materials:submit", args, IDENTITY), range(2)))
    assert first == duplicate
    stored = convex("materials:getMine", {"id": first}, IDENTITY)
    assert stored["status"] == "pending_review" and stored["createdAt"] >= now
    assert stored["category"] == "wood" and stored["sellerCorrected"] and stored["analysis"] == metadata
    assert urlparse(stored["photoUrl"]).hostname in {"localhost", "127.0.0.1"}
    with urlopen(stored["photoUrl"], timeout=10) as response:
        assert response.read() == png.getvalue()
        assert response.headers.get_content_type() == "image/png"
    assert sum(row["_id"] == first for row in convex("materials:listMine", identity=IDENTITY)) == 1
    convex("materials:getMine", {"id": first}, OTHER, error="Listing tidak ditemukan")
    convex("materials:updateCategory", {"id": first, "category": "textile"}, OTHER, error="Listing tidak ditemukan")
    convex("materials:moderate", {"id": first, "decision": "approved"}, IDENTITY, error="Akses moderator diperlukan")
    convex("materials:listPending", identity=IDENTITY, error="Akses moderator diperlukan")
    assert all(row["_id"] != first for row in convex("materials:listPublic"))
    convex("materials:updateCategory", {"id": first, "category": "organic"}, IDENTITY)
    updated = convex("materials:getMine", {"id": first}, IDENTITY)
    assert updated["category"] == "organic" and not updated["sellerCorrected"] and updated["analysis"] == metadata
    manual = {key: value for key, value in args.items() if key != "analysis"}
    manual.update(requestId=str(uuid4()), category="unknown", title="[Uji lokal Phase 6] Listing manual")
    manual_id = convex("materials:submit", manual, IDENTITY)
    stored_manual = convex("materials:getMine", {"id": manual_id}, IDENTITY)
    assert stored_manual["category"] == "unknown" and "analysis" not in stored_manual
    assert stored_manual["status"] == "pending_review"
    print("Convex: actual local file storage, ownership, metadata, concurrent idempotency and pending visibility passed.")
    print("Two local pending fixtures created; no public listing.")


def test_browser():
    from playwright.sync_api import expect, sync_playwright

    report = json.loads((MODEL / "validation_report.json").read_text())
    with urlopen(f"{ORIGIN}/models/material-classifier-phase210-v1/best.onnx", timeout=15) as response:
        assert hashlib.sha256(response.read()).hexdigest() == report["model_sha256"]
    reference = {
        label: ROOT / "ai/datasets/materials-phase210" / next(
            row["image"] for row in report["predictions"]
            if report["class_order"][row["onnx_index"]] == label and row["target"] == label
        ) for label in ("organic", "plastic")
    }

    def open_form(context):
        page = context.new_page()
        page.goto(SELLER_PAGE, wait_until="networkidle", timeout=90000)
        expect(page.get_by_role("heading", name="Tambah material")).to_be_visible()
        expect(page.get_by_role("button", name="Kirim untuk ditinjau")).to_be_disabled()
        return page

    with sync_playwright() as playwright, playwright.chromium.launch(channel="msedge") as browser:
        for mode in ("auto", "wasm"):
            context = browser.new_context(viewport={"width": 390, "height": 844} if mode == "wasm" else None)
            if mode == "wasm":
                context.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            page = open_form(context)
            errors, fetches = [], []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.on("request", lambda request: fetches.append(request.url) if request.url.endswith("/best.onnx") else None)
            photo = page.get_by_label("Foto material")
            category = page.get_by_label("Kategori material")
            for label, display in (("organic", "Organik"), ("plastic", "Plastik")):
                photo.set_input_files(reference[label])
                expect(page.get_by_alt_text("Pratinjau foto material")).to_be_visible()
                expect(page.get_by_text(f"Kategori yang disarankan {display}")).to_be_visible(timeout=45000)
                page.get_by_role("button", name="Konfirmasi saran AI").click()
                expect(category).to_have_value(label)
                category.select_option("wood")
                expect(category).to_have_value("wood")
                print(f"{mode}: {display}, " + page.get_by_text("Keyakinan klasifikasi").inner_text() +
                      ", " + page.get_by_text("Model eksperimental").inner_text())
            assert len(fetches) == 1 and not errors, (fetches, errors)
            if mode == "wasm":
                expect(page.get_by_text("Model eksperimental")).to_contain_text("WASM")
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            photo.set_input_files({"name": "invalid.jpg", "mimeType": "image/jpeg", "buffer": b"invalid"})
            expect(page.get_by_text("Foto gagal dibuka.")).to_be_visible()
            context.close()

        for action in ("remove", "replace"):
            context = browser.new_context()
            page = open_form(context)
            intercepted = []
            page.route("**/best.onnx", lambda route: intercepted.append(route))
            photo = page.get_by_label("Foto material")
            photo.set_input_files(reference["organic"])
            expect(page.get_by_text("Memuat model di perangkat…")).to_be_visible()
            if action == "remove":
                page.get_by_role("button", name="Hapus foto").click()
            else:
                photo.set_input_files(reference["plastic"])
            assert intercepted
            intercepted[0].continue_()
            if action == "remove":
                expect(page.get_by_text("Pilih foto untuk memulai analisis.")).to_be_visible()
                page.wait_for_load_state("networkidle")
                expect(page.get_by_role("button", name="Konfirmasi saran AI")).to_have_count(0)
            else:
                expect(page.get_by_text("Kategori yang disarankan Plastik")).to_be_visible(timeout=45000)
                expect(page.get_by_text("Kategori yang disarankan Organik")).to_have_count(0)
            context.close()

        for failed_asset in ("**/best.onnx", "**/*.asyncify.wasm"):
            context = browser.new_context()
            context.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            page = open_form(context)
            page.route(failed_asset, lambda route: route.fulfill(status=404, body="missing"))
            page.get_by_label("Foto material").set_input_files(reference["organic"])
            expect(page.get_by_text("Analisis belum berhasil.")).to_be_visible(timeout=45000)
            page.get_by_label("Kategori material").select_option("unknown")
            expect(page.get_by_label("Kategori material")).to_have_value("unknown")
            if failed_asset.endswith("best.onnx"):
                page.unroute(failed_asset)
                page.get_by_role("button", name="Analisis ulang").click()
                expect(page.get_by_text("Kategori yang disarankan Organik")).to_be_visible(timeout=45000)
                expect(page.get_by_label("Kategori material")).to_have_value("unknown")
            context.close()
    print("Edge: automatic analysis, confirm/correct, stale-result guards, errors/retry and mobile passed.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scope", choices=("all", "browser", "convex"), default="all")
    options = parser.parse_args()
    if options.scope in ("all", "convex"):
        test_convex()
    if options.scope in ("all", "browser"):
        test_browser()

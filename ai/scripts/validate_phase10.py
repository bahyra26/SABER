"""Run Phase 10 browser, local Convex and production-access integration scenarios."""

import argparse
import base64
import io
import json
import subprocess
from urllib.error import HTTPError
from urllib.request import urlopen
from uuid import uuid4

from PIL import Image
from validate_phase6 import IDENTITY, MODEL, ORIGIN, ROOT, convex


POLICY = "SISAJADI_ACTIVE_SAFETY_POLICY"
MODERATORS = "SISAJADI_MODERATOR_TOKEN_IDS"
REVIEWER = {"issuer": "https://phase10.test", "subject": "reviewer-" + uuid4().hex}


def convex_env(*args, missing_ok=False):
    process = subprocess.run(
        ["node", "node_modules/convex/bin/main.js", "env", *args],
        cwd=ROOT, capture_output=True, text=True, encoding="utf-8", timeout=30,
    )
    if missing_ok and not process.stdout.strip() and "not found" in process.stderr:
        return None
    if process.returncode:
        raise RuntimeError(f"Local Convex environment command failed: {args[0]}")
    return process.stdout.strip()


def test_convex():
    subprocess.run([
        "node", "--env-file=.env.local", "-e",
        "const url=new URL(process.env.NEXT_PUBLIC_CONVEX_URL);"
        "if (!['localhost','127.0.0.1'].includes(url.hostname)||"
        "!process.env.CONVEX_DEPLOYMENT?.startsWith('anonymous:')||"
        "process.env.CONVEX_DEPLOY_KEY||process.env.CONVEX_SELF_HOSTED_URL)process.exit(1)",
    ], cwd=ROOT, check=True)
    if convex_env("get", POLICY, missing_ok=True) is not None:
        raise RuntimeError("Run the activation test on an anonymous local deployment with no active safety policy.")
    previous = convex_env("get", MODERATORS, missing_ok=True)
    actor = f"{REVIEWER['issuer']}|{REVIEWER['subject']}"
    photo = io.BytesIO()
    Image.new("RGB", (16, 16), (28, 45, 75)).save(photo, "PNG")
    evidence = {
        "origin": "Synthetic local fixture", "moisture": "dry",
        "risks": dict.fromkeys(("medical_waste", "sharps", "hazardous_chemical_residue", "unknown_chemical_container",
                                "potential_contamination", "prohibited_material", "other_safety_concern"), False),
        "observations": dict.fromkeys(("physical_damage", "visible_stains", "suspected_mold"), "not_observed"),
    }

    def submit(report, *, error=None, **fields):
        return convex("materials:submit", {
            "requestId": str(uuid4()), "photo": {"$bytes": base64.b64encode(photo.getvalue()).decode()},
            "title": "[Phase 10 local test] Synthetic fixture", "description": "Local testing only",
            "category": "textile", "materialName": "Synthetic fabric", "condition": "Synthetic declaration",
            "quantity": 2, "unit": "kg", "price": 1000, "location": "Local fixture", "pickup": True,
            "localDelivery": False, "sellerReport": report, **fields,
        }, IDENTITY, error=error)

    def moderate(id_, decision="approved", *, identity=REVIEWER, error=None):
        return convex("materials:moderate", {"id": id_, "decision": decision}, identity, error=error)

    ids = []
    activated = False
    try:
        convex_env("set", MODERATORS, f"{previous},{actor}" if previous else actor)
        submit({**evidence, "storageDays": -1}, error="Data asesmen tidak valid")
        submit({**evidence, "reviewerId": actor}, error="extra field")
        safe = submit(evidence)
        ids.append(safe)
        moderate(safe, identity=None, error="Masuk sebagai penjual")
        moderate(safe, identity=IDENTITY, error="Akses moderator diperlukan")
        moderate(safe, error="Versi kebijakan publikasi belum diaktifkan")
        unknown = submit({**evidence, "origin": None})
        ids.append(unknown)
        moderate(unknown, error="perlu ditinjau")
        for risk in ("medical_waste", "hazardous_chemical_residue"):
            blocked = submit({**evidence, "risks": {**evidence["risks"], risk: True}})
            ids.append(blocked)
            assert convex("materials:getMine", {"id": blocked}, IDENTITY)["submissionSafety"]["status"] == "blocked"
            moderate(blocked, error="Publikasi diblokir")
        conflict = submit(evidence)
        ids.append(conflict)
        review = {"id": conflict, "report": {"risks": {"potential_contamination": True}}}
        convex("materials:recordReview", review, IDENTITY, error="Akses moderator diperlukan")
        result = convex("materials:recordReview", review, REVIEWER)
        assert result["status"] == "needs_review" and "risk.potential_contamination" in result["conflicts"]
        moderate(conflict, error="perlu ditinjau")
        convex("materials:updateCategory", {"id": conflict, "category": "wood"}, IDENTITY, error="Kategori terkunci")
        assert "reviewerReport" not in convex("materials:getMine", {"id": conflict}, IDENTITY)
        assert convex("materials:recommendForListing", {"id": safe}) is None
        assert not convex("materials:listPublic")
        convex_env("set", POLICY, "sisa-safety-v1")
        activated = True
        for id_ in ids[1:]:
            moderate(id_, error="diblokir" if id_ not in (unknown, conflict) else "perlu ditinjau")
        moderate(safe)
        approved = convex("materials:getMine", {"id": safe}, IDENTITY)
        assert approved["approvedSafetyPolicyVersion"] == "sisa-safety-v1"
        public = convex("materials:listPublic")
        assert sum(row["_id"] in ids for row in public) == 1
        row = next(row for row in public if row["_id"] == safe)
        assert "sellerReport" not in row and "reviewerReport" not in row and "owner" not in row
        result = convex("materials:recommendForListing", {
            "id": safe, "goalRecipeId": "fabric-ties", "tools": ["gunting kain"], "skill": "beginner",
        })
        assert result["recommendationMode"] == "review_only"
        assert result["recommendations"][0]["eligibility"] == "conditional"
        assert not result["recommendations"][0]["processingOverview"]
        for id_ in ids[1:]:
            assert convex("materials:recommendForListing", {"id": id_}) is None
        convex("materials:updateCategory", {"id": safe, "category": "wood"}, IDENTITY, error="Kategori hanya bisa diubah")
    finally:
        try:
            if activated:
                convex_env("remove", POLICY)
            for id_ in ids:
                moderate(id_, "rejected")
        finally:
            if previous is None:
                convex_env("remove", MODERATORS)
            else:
                convex_env("set", MODERATORS, previous)
    assert not convex("materials:listPublic")
    print("Phase 10 Convex passed: validation, authorization, hazards, review, local opt-in approval, buyer visibility and cleanup.")


def test_browser():
    from playwright.sync_api import expect, sync_playwright

    report = json.loads((MODEL / "validation_report.json").read_text())
    organic = next(row["image"] for row in report["predictions"]
                   if row["target"] == "organic" and report["class_order"][row["onnx_index"]] == "organic")
    with sync_playwright() as playwright, playwright.chromium.launch(channel="msedge") as browser:
        page = browser.new_page(viewport={"width": 390, "height": 844})
        page.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
        page.goto(f"{ORIGIN}/ai-test", wait_until="networkidle", timeout=90000)
        page.get_by_label("Material photo").set_input_files(ROOT / "ai/datasets/materials-phase210" / organic)
        page.get_by_role("button", name="Run Classification").click()
        expect(page.get_by_role("heading", name="organic", exact=True)).to_be_visible(timeout=45000)
        expect(page.get_by_text("WASM", exact=False)).to_be_visible()
        category = page.get_by_label("Confirmed category")
        category.select_option("textile")
        expect(page.get_by_text("Corrected, original retained above")).to_be_visible()
        option = page.get_by_text("Pengikat kain serbaguna · eligible", exact=True)
        expect(option).to_be_visible()
        option.click()
        expect(option.locator("..").get_by_text("Batch cost unavailable", exact=True)).to_be_visible()
        page.get_by_label("Use synthetic batch costs and yield").check()
        expect(page.get_by_text("Synthetic gross surplus", exact=False)).to_be_visible()
        page.get_by_label("Risk evidence").select_option("medical_waste")
        expect(option).to_have_count(0)
        expect(page.get_by_text("blocked", exact=True)).to_have_count(2)
        page.get_by_label("Risk evidence").select_option("none")
        scenario = page.get_by_label("Demo lot")
        scenario.select_option("wood")
        category.select_option("wood")
        expect(page.get_by_text("not_recommended_for_intended_use", exact=False)).to_be_visible()
        expect(page.get_by_text("Mosaik kayu dekoratif · eligible", exact=True)).to_be_visible()
        scenario.select_option("plastic")
        category.select_option("plastic")
        expect(page.get_by_text("Bahan baku daur ulang PET · eligible", exact=True)).to_be_visible()
        page.get_by_label("Risk evidence").select_option("unknown")
        expect(page.get_by_text("Bahan baku daur ulang PET · eligible", exact=True)).to_have_count(0)
        page.get_by_label("Risk evidence").select_option("none")
        scenario.select_option("organic")
        category.select_option("organic")
        expect(page.get_by_text("Kompos sisa sayur dan buah · eligible", exact=True)).to_be_visible()
        page.get_by_label("Storage duration unknown").check()
        expect(page.get_by_text("No score", exact=False)).to_be_visible()
        expect(page.get_by_role("heading", name="organic", exact=True)).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    print("Phase 10 Edge passed: real WASM prediction, correction, four lot scenarios, blocked guidance, missing data and batch economics.")


def test_production(origin):
    assets = "/models/material-classifier-phase210-v1"
    restricted = [
        "/ai-test", "/%61i-test", f"{assets}/best.onnx", f"{assets}/%62est.onnx",
        f"{assets}/ort%2Fort-wasm-simd-threaded.asyncify.wasm", f"{assets}/labels.json", f"{assets}/model_metadata.json",
        f"{assets}/ort/ort-wasm-simd-threaded.asyncify.mjs", f"{assets}/ort/ort-wasm-simd-threaded.asyncify.wasm",
        "/ai/datasets/PHASE210_REPORT.md", "/ai/experiments/material-classifier-phase210-v1/train/weights/best.pt",
        "/ai/experiments/material-classifier-phase210-v1/EXPERIMENT_REPORT.md", "/.env.local",
    ]
    with urlopen(f"{origin}/seller/materials/new", timeout=15) as response:
        assert response.status == 200
    for path in restricted:
        try:
            with urlopen(origin + path, timeout=15) as response:
                raise AssertionError((path, response.status))
        except HTTPError as error:
            assert error.code == 404, (path, error.code)
            assert str(ROOT).encode() not in error.read(), path
    print(f"Production: seller 200, {len(restricted)} restricted paths returned HTTP 404.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scope", choices=("browser", "convex", "production"), required=True)
    parser.add_argument("--production-url", default="http://127.0.0.1:3018")
    args = parser.parse_args()
    if args.scope == "browser":
        test_browser()
    elif args.scope == "convex":
        test_convex()
    else:
        test_production(args.production_url.rstrip("/"))

"""Test upload state with synthetic ONNX probabilities, not classifier accuracy."""

import argparse
import json
from pathlib import Path
from time import monotonic

import onnx
from onnx import TensorProto, helper
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]
VERSION = "material-classifier-five-v1"
DEFAULT_DATASET = ROOT / "ai/datasets/materials-five-reviewed-v1"
LABELS = ["organic", "paper", "plastic", "textile", "wood"]


def graph(probabilities):
    constant = helper.make_node("Constant", [], ["output0"], value=helper.make_tensor(
        "probabilities", TensorProto.FLOAT, [1, 5], probabilities,
    ))
    model = helper.make_model(helper.make_graph(
        [constant], "synthetic-browser-state-test",
        [helper.make_tensor_value_info("images", TensorProto.FLOAT, [1, 3, 224, 224])],
        [helper.make_tensor_value_info("output0", TensorProto.FLOAT, [1, 5])],
    ), opset_imports=[helper.make_opsetid("", 17)], ir_version=10)
    onnx.checker.check_model(model)
    return model.SerializeToString()


def test(url, version=VERSION, dataset=DEFAULT_DATASET):
    metadata = {
        "version": version,
        "input": {"name": "images", "shape": [1, 3, 224, 224], "dtype": "float32"},
        "output": {"name": "output0", "shape": [1, 5], "kind": "probabilities"},
        "preprocessing": {"short_edge": 224},
    }
    photo = next((dataset / "test/paper").glob("*.jpg"))
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        for scenario in ("automatic", "manual_during_inference", "uncertain", "similar", "uniform", "outside", "hazard", "missing_model"):
            context = browser.new_context(viewport={"width": 390, "height": 844},
                                          color_scheme="dark" if scenario == "hazard" else "light")
            context.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            context.route(f"**/{version}/labels.json", lambda route: route.fulfill(json=LABELS))
            context.route(f"**/{version}/model_metadata.json", lambda route: route.fulfill(json=metadata))
            pending = []
            context.route("**/best.onnx", lambda route: pending.append(route))
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url + "/seller/materials/new", wait_until="networkidle", timeout=120000)
            category = page.get_by_label("Kategori material", exact=True)
            assert category.input_value() == ""
            with page.expect_request("**/best.onnx"):
                page.get_by_label("Foto material", exact=True).set_input_files(photo)
            deadline = monotonic() + 5
            while not pending and monotonic() < deadline:
                page.wait_for_timeout(20)
            assert pending
            if scenario == "manual_during_inference":
                category.select_option("wood")
            if scenario == "missing_model":
                pending[0].fulfill(status=404, body="synthetic unavailable model")
                page.get_by_text("Analisis belum berhasil.", exact=False).wait_for()
                category.select_option("paper")
                assert category.input_value() == "paper"
                with page.expect_request("**/best.onnx"):
                    page.get_by_role("button", name="Analisis ulang", exact=True).click()
                deadline = monotonic() + 5
                while len(pending) < 2 and monotonic() < deadline:
                    page.wait_for_timeout(20)
                assert len(pending) == 2
                pending[1].fulfill(body=graph([.01, .96, .01, .01, .01]), content_type="application/octet-stream")
                expect(page.get_by_text("Kategori yang disarankan Kardus & Kertas", exact=True)).to_be_visible(timeout=60000)
            else:
                probabilities = {
                    "uncertain": [.2, .4, .15, .15, .1],
                    "similar": [.02, .48, .46, .02, .02],
                    "uniform": [.2, .2, .2, .2, .2],
                }.get(scenario, [.01, .96, .01, .01, .01])
                pending[0].fulfill(body=graph(probabilities), content_type="application/octet-stream")
                confirm = page.get_by_role("button", name="Konfirmasi saran AI", exact=True)
                confirm.wait_for(timeout=60000)
                if scenario in ("uncertain", "similar", "uniform"):
                    assert category.input_value() == ""
                    if scenario in ("similar", "uniform"):
                        expect(page.get_by_text("Skor kategori terlalu mirip.", exact=False)).to_be_visible()
                    confirm.press("Enter")
                    assert category.input_value() == ("organic" if scenario == "uniform" else "paper")
                elif scenario == "outside":
                    page.get_by_role("button", name="Tidak sesuai kategori / belum diketahui", exact=True).click()
                    expect(category).to_have_value("unknown")
                elif scenario == "hazard":
                    page.get_by_label("Residu bahan kimia berbahaya", exact=False).select_option("true")
                    expect(page.get_by_text("Pengajuan ditahan karena ada bahan terlarang", exact=False)).to_be_visible()
                    expect(confirm).not_to_be_visible()
                    expect(page.get_by_role("button", name="Kirim untuk ditinjau", exact=True)).to_be_disabled()
                else:
                    expected = "wood" if scenario == "manual_during_inference" else "paper"
                    assert category.input_value() == expected, (scenario, category.input_value())
                    category.select_option("textile")
                    assert category.input_value() == "textile"
                    if scenario == "automatic":
                        summary = page.get_by_text("Lihat skor per kategori", exact=True)
                        summary.press("Enter")
                        expect(page.locator("#analysis-heading").locator("..").locator("dl")).to_be_visible()
                        summary.press("Space")
                        expect(page.locator("#analysis-heading").locator("..").locator("dl")).not_to_be_visible()
                        page.get_by_role("button", name="Analisis ulang", exact=True).click()
                        expect(category).to_have_value("paper", timeout=60000)
            assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
            if scenario in ("uniform", "hazard", "outside"):
                card = page.get_by_role("region", name="Analisis material AI", exact=True)
                card.screenshot(path=str(ROOT / f"node_modules/.cache/ai-fallback-{scenario}.png"))
            assert not errors, errors
            print(f"Passed synthetic UI state: {scenario}", flush=True)
            context.close()
        browser.close()


def test_real(url, version=VERSION, dataset=DEFAULT_DATASET):
    model = ROOT / "ai/models" / version / "export"
    report = json.loads((model / "validation_report.json").read_text(encoding="utf-8"))
    assert report["checks_passed"]
    names = {"organic": "Organik", "paper": "Kardus & Kertas", "plastic": "Plastik",
             "textile": "Kain & Tekstil", "wood": "Kayu & Mebel"}
    references = {}
    for label in LABELS:
        references[label] = dataset / next(
            row["image"] for row in report["predictions"]
            if row["target"] == label == report["class_order"][row["onnx_index"]]
            and max(row["onnx_probabilities"]) > .9
        )
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge", headless=True)
        for mode in ("automatic", "wasm"):
            context = browser.new_context(viewport={"width": 390, "height": 844} if mode == "wasm" else None)
            if mode == "wasm":
                context.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            page = context.new_page()
            fetches, errors = [], []
            page.on("request", lambda request: fetches.append(request.url) if request.url.endswith("/best.onnx") else None)
            page.on("pageerror", lambda error: errors.append(str(error)))
            page.goto(url + "/seller/materials/new", wait_until="networkidle", timeout=120000)
            category = page.get_by_label("Kategori material", exact=True)
            for label, reference in references.items():
                page.get_by_label("Foto material", exact=True).set_input_files(reference)
                expect(page.get_by_text(f"Kategori yang disarankan {names[label]}", exact=True)).to_be_visible(timeout=60000)
                expect(category).to_have_value(label)
                category.select_option("unknown")
                expect(category).to_have_value("unknown")
                print(f"Passed actual {mode} upload and manual correction: {label}", flush=True)
            if mode == "wasm":
                expect(page.get_by_text("Model eksperimental", exact=False)).to_contain_text("WASM")
                assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
                page.screenshot(path=str(ROOT / "node_modules/.cache/five-class-upload-mobile.png"), full_page=True)
            assert len(fetches) == 1 and not errors, (fetches, errors)
            page.get_by_role("button", name="Hapus foto", exact=True).click()
            expect(category).to_have_value("")
            context.close()
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:3000")
    parser.add_argument("--real", action="store_true", help="Use the evaluated local model instead of synthetic outputs")
    parser.add_argument("--model-version", default=VERSION)
    parser.add_argument("--dataset", type=Path, default=DEFAULT_DATASET)
    args = parser.parse_args()
    (test_real if args.real else test)(args.url.rstrip("/"), args.model_version, args.dataset.resolve())

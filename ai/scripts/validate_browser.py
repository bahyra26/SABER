"""Exercise the local /ai-test page and compare its output against Python."""

import argparse
import base64
import json
import statistics
import subprocess
from pathlib import Path

import cv2
from PIL import Image
from playwright.sync_api import expect, sync_playwright
from ultralytics.data.augment import classify_transforms
from ultralytics.utils.patches import imread

from export_onnx import DATASET, MODEL_DIR, ROOT, SIZE, write_json


def reference_cases(report, dataset=DATASET):
    rows = report["predictions"]
    selected = [row for row in rows if row["domain"] == "production_waste"]
    for label in report["class_order"]:
        candidates = [row for row in rows if row["target"] == label and row not in selected]
        selected.extend([candidates[0], candidates[len(candidates) // 2], candidates[-1]])
    transform = classify_transforms(SIZE)
    cases = []
    for row in selected:
        path = dataset / row["image"]
        rgb = cv2.cvtColor(imread(path), cv2.COLOR_BGR2RGB)
        tensor = transform(Image.fromarray(rgb)).numpy().astype("<f4", copy=False)
        ok, png = cv2.imencode(".png", cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR))
        if not ok:
            raise ValueError(f"Could not encode reference pixels: {path}")
        cases.append((row, path, base64.b64encode(png).decode(), base64.b64encode(tensor).decode()))
    return cases


def browser_tensor_error(page, module, image, expected):
    return page.evaluate("""async ({ module, image, expected }) => {
      const code = URL.createObjectURL(new Blob([module], { type: "text/javascript" }));
      try {
        const { preprocessMaterialImage } = await import(code);
        const bytes = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
        const actual = await preprocessMaterialImage(new Blob([bytes(image)], {
          type: image.startsWith("iVBORw0") ? "image/png" : "image/jpeg",
        }), 224);
        const target = new Float32Array(bytes(expected).buffer);
        if (actual.length !== target.length) throw new Error("Tensor lengths differ");
        let max = 0, total = 0;
        for (let i = 0; i < actual.length; i++) {
          const error = Math.abs(actual[i] - target[i]);
          max = Math.max(max, error);
          total += error;
        }
        return { max, mean: total / actual.length };
      } finally {
        URL.revokeObjectURL(code);
      }
    }""", {"module": module, "image": image, "expected": expected})


def run_page(context, url, cases, labels, module):
    page = context.new_page()
    browser_errors = []
    requests = []
    page.on("pageerror", lambda error: browser_errors.append(str(error)))
    page.on("request", lambda request: requests.append(request.url))
    page.goto(url, wait_until="networkidle", timeout=120000)
    photo = page.get_by_label("Material photo")
    button = page.get_by_role("button", name="Run Classification")
    assert not button.is_enabled()
    results = []
    for row, path, png, expected in cases:
        photo.set_input_files(path)
        page.get_by_alt_text("Selected material").wait_for()
        button.click()
        probabilities = page.get_by_label("Category probabilities")
        probabilities.wait_for(timeout=45000)
        ranked = probabilities.get_by_role("term").all_text_contents()
        values = probabilities.locator("data").evaluate_all("(nodes) => nodes.map(node => Number(node.value))")
        scores = [dict(zip(ranked, values, strict=True))[label] for label in labels]
        timing = probabilities.locator("..").get_by_text("ms ·", exact=False).inner_text()
        latency, provider = timing.split(" ms · ")
        results.append({
            "image": row["image"], "target": row["target"], "domain": row["domain"],
            "provider": provider, "inference_ms": float(latency), "prediction": ranked[0],
            "probabilities": scores, "pytorch_probabilities": row["pytorch_probabilities"],
            "onnx_probabilities": row["onnx_probabilities"],
            "pytorch_ms": row["pytorch_ms"], "onnx_ms": row["onnx_ms"],
            "pytorch_prediction": labels[row["pytorch_index"]],
            "onnx_prediction": labels[row["onnx_index"]],
            "jpeg_tensor_error": browser_tensor_error(page, module, base64.b64encode(path.read_bytes()).decode(), expected),
            "same_pixels_png_tensor_error": browser_tensor_error(page, module, png, expected),
        })
    photo.set_input_files({"name": "invalid.jpg", "mimeType": "image/jpeg", "buffer": b"invalid"})
    button.click()
    expect(page.get_by_role("main").get_by_role("alert")).to_contain_text("Could not read the image.")
    assert sum(url.endswith("/best.onnx") for url in requests) == 1
    assert all(request.startswith((url.rsplit("/", 1)[0], "blob:")) for request in requests)
    assert not browser_errors, browser_errors
    page.close()
    return results


def validate(url, model_dir, output, dataset=DATASET):
    if output.exists():
        raise FileExistsError(output)
    report = json.loads((model_dir / "validation_report.json").read_text())
    if not report["checks_passed"]:
        raise ValueError("Python parity must pass first.")
    cases = reference_cases(report, dataset)
    source = "src/lib/ai/material-preprocessing.ts"
    module = subprocess.check_output(
        ["node", "-e",
         "const t=require('typescript'); const f=require('fs'); console.log(t.transpileModule("
         "f.readFileSync(process.argv[1],'utf8'),{compilerOptions:{target:t.ScriptTarget.ES2022,"
         "module:t.ModuleKind.ES2022}}).outputText)", source],
        cwd=ROOT, text=True,
    )
    constants = subprocess.check_output(
        ["node", "-e", "const t=require('typescript');const f=require('fs');console.log(t.transpileModule("
         "f.readFileSync('src/lib/materials.ts','utf8'),{compilerOptions:{target:t.ScriptTarget.ES2022,"
         "module:t.ModuleKind.ES2022}}).outputText)"], cwd=ROOT, text=True,
    )
    module = constants + "\n" + module.replace('import { materialPhotoTypes, maxMaterialPhotoBytes } from "../materials";', '')
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        runs = {}
        for mode in ("automatic", "wasm_only"):
            context = browser.new_context()
            if mode == "wasm_only":
                context.add_init_script("Object.defineProperty(navigator, 'gpu', {value: undefined})")
            rows = run_page(context, url, cases, report["class_order"], module)
            context.close()
            runs[mode] = {
                "providers": sorted({row["provider"] for row in rows}),
                "agreement": sum(row["prediction"] == row["onnx_prediction"] == row["pytorch_prediction"] for row in rows),
                "max_probability_error": {
                    runtime: max(abs(a - b) for row in rows for a, b in zip(row["probabilities"], row[f"{runtime}_probabilities"]))
                    for runtime in ("pytorch", "onnx")
                },
                "max_jpeg_tensor_error": max(row["jpeg_tensor_error"]["max"] for row in rows),
                "max_same_pixels_png_tensor_error": max(row["same_pixels_png_tensor_error"]["max"] for row in rows),
                "median_warm_inference_ms": statistics.median(row["inference_ms"] for row in rows[1:]),
                "first_inference_ms": rows[0]["inference_ms"],
                "predictions": rows,
            }
        page = browser.new_page()
        page.route("**/best.onnx", lambda route: route.fulfill(status=404, body="missing"))
        page.goto(url, wait_until="networkidle", timeout=120000)
        page.get_by_label("Material photo").set_input_files(cases[0][1])
        button = page.get_by_role("button", name="Run Classification")
        button.click()
        expect(page.get_by_role("main").get_by_role("alert")).to_contain_text("Local classification is unavailable.")
        page.unroute("**/best.onnx")
        button.click()
        page.get_by_label("Category probabilities").wait_for(timeout=45000)
        write_json(output, {"browser": f"Microsoft Edge {browser.version}", "images": len(cases), "runs": runs})
        browser.close()
    print(json.dumps({mode: {k: v for k, v in data.items() if k != "predictions"} for mode, data in runs.items()}, indent=2))
    if runs["wasm_only"]["providers"] != ["WASM"] or any(
        run["agreement"] != len(cases) or run["max_same_pixels_png_tensor_error"] > 1 / 255 + 1e-6
        or max(run["max_probability_error"].values()) > 0.01 for run in runs.values()
    ):
        raise SystemExit("Browser parity gate failed. Inspect the measured results.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--url", default="http://127.0.0.1:3000/ai-test")
    parser.add_argument("--model-dir", type=Path, default=MODEL_DIR)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--dataset", type=Path, default=DATASET)
    args = parser.parse_args()
    validate(args.url, args.model_dir, args.output or args.model_dir / "browser_parity.json", args.dataset)

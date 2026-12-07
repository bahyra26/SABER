# SABER AI local quickstart

Use the existing provisioned repository, Node.js, pinned pnpm12.11.2, installed node_modules and `ai/.venv`. Phase18 installed/upgraded no dependencies and downloaded no data. If approved local assets/dependencies are absent, obtain the authorized team provisioning first; do not substitute another model, export new weights or copy files into public.

## Local model and runtime assets

Existing directory `ai/models/material-classifier-five-v2/browser-assets/` must contain `best.onnx`, `labels.json`, `model_metadata.json`, and matching `ort/ort-wasm-simd-threaded.asyncify.mjs` and `.wasm`. The model is6,157,906bytes, SHA256 `d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413`. Export/reference metadata remains in `ai/models/material-classifier-five-v2/export/`; selected Python checkpoint is `ai/experiments/material-classifier-five-v2-finetune/train/weights/best.pt`. These remain ignored local artifacts and are not public-release assets.

Do not reorder labels: organic,paper,plastic,textile,wood. Browser loader independently pins model bytes/hash and checks metadata. Different/corrupt assets yield model_unavailable; they do not enable another candidate. ONNX output is already probabilities, so do not add softmax.

## Environment and demo

The existing `.env.local` contains `NEXT_PUBLIC_CONVEX_URL`; never paste/commit its secret values. The application provider requires that public URL to be configured. Use the team's approved local configuration, not a production target for testing. Browser AI demo can run independently of authenticated persistence; the complete marketplace chain still needs an implemented adapter and suitable running backend. Phase18 found the configured local backend listener unavailable and changed no configuration.

```powershell
pnpm dev
```

Open `http://127.0.0.1:3000/ai-test`. Upload an ordinary JPEG/PNG/WebP up to5MiB,24MP and8192px per side. Run Classification, inspect raw uncalibrated scores, change Confirmed category, adjust synthetic condition/risk inputs and expand Complete AI result payload. Choose paper to see explicit unavailable suitability/recipe coverage. Synthetic costs/yield are demonstration assumptions. Nothing on this test page saves a marketplace listing or verifies real human evidence.

Development inference is local browser WebGPU or same-model WASM. Production `/ai-test` and model routes return404. OOD/hazard/condition/calibration/experimental policy stay inactive. Do not publicly deploy the demo or publish model assets to bypass these gates.

Optional backend variables, owned by backend team: `AI_MODE` (explicit no-paid mode for an isolated test deployment), `GEMINI_API_KEY` (not required for browser inference), `GEMINI_MODEL`. Existing backend default mode is live if unset and can call Gemini if a key exists; this path was not invoked. Do not enable it for this handoff. Older publication policy variables `SISAJADI_ACTIVE_SAFETY_POLICY` and `SISAJADI_MODERATOR_TOKEN_IDS` belong to a separate legacy workflow and must not be changed to make tests pass. No production settings were changed.

## Checks and expected current result

```powershell
pnpm test
pnpm typecheck
pnpm lint
pnpm build
.\ai\.venv\Scripts\python.exe -m unittest discover -s ai/scripts -p 'test_*.py'
```

The [backend remediation](SABER_AI_BACKEND_REMEDIATION.md) gives the executable red security suite. It currently exits1 with14 failing acceptance cases,3 passes and2 RPC cases not tested; this is a release blocker. Do not invert it into a green "gap reproduced" check. The Phase18 runner `ai/scripts/run_phase18_checks.py` records each command independently and preserves failed status. Browser wrapper `ai/scripts/validate_phase18_browser.py inference` reuses current checks while routing artifacts into Phase18. Demo scope also expects a locally built server on port3018. Run such servers only on loopback and stop temporary verification servers afterward.

Do not rerun older scripts with default output paths that overwrite protected Phase17 experiment files. Phase18 wrappers redirect their output to `ai/experiments/phase18-final-validation-v1/`. Before a future independent refresh, use a new evidence run directory and preserve this completed handoff; never reset the conservative acquisition/storage ledger or reuse protected evaluation images for training/tuning.

Entrypoints/types/examples: [API contract](SABER_AI_API_CONTRACT.md) and [final handoff](SABER_AI_FINAL_HANDOFF.md). Team work and release status: [remediation](SABER_AI_BACKEND_REMEDIATION.md), [checklist](SABER_AI_RELEASE_CHECKLIST.md), [limitations](SABER_AI_KNOWN_LIMITATIONS.md). No authenticated seller-to-database success or public/commercial readiness is implied by a local demo.

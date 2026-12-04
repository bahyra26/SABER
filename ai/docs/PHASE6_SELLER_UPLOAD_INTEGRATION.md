# Phase 6 seller material upload

## Seller flow

Open [Tambah material](http://127.0.0.1:3000/seller/materials/new). Select one JPEG, PNG, or WebP up to 5 MiB. The form validates that the browser can decode the photo, shows a preview, and starts local AI analysis. Confirm the suggestion or select another category. Use **Lainnya / belum diketahui** to send ambiguous material for review. The seller supplies the title, specific material, condition, quantity, unit, price in rupiah, location, description, and pickup or local delivery preferences.

The app has no login provider yet. The route supports local photo and category testing without an account. The submit button requires an identity verified by Convex. It uses the existing Convex client and will need the project's chosen identity provider wired to Convex before a seller can submit from a browser.

## AI and seller corrections

The existing classifier loads ONNX Runtime Web and the same Phase 5 FP32 model on first use. It uses WebGPU when available and falls back to WASM. Requests share a session and take turns using it so a fallback cannot dispose of another request's session. An abort signal skips queued work and suppresses stale results when a photo is replaced or removed. The validated resize, crop, RGB conversion, and normalization are unchanged. The page releases preview URLs and the classifier disposes of inference tensors.

The analysis result records the model version, timestamp, provider, elapsed inference time, predicted category, top confidence, four scores, and status. Failures record a small error code with no filename or runtime stack. The 70% threshold is a configurable experimental heuristic. Results below it prompt manual review. High-confidence errors are possible. In Phase 4 the two production wood offcuts were both classified as plastic at over 90% confidence. Seller corrections are feedback for review. Keep them out of verified training labels until independently checked. [Phase 4 report](../experiments/material-classifier-phase210-v1/EXPERIMENT_REPORT.md)

## Convex schema and authorization

The repository had an empty schema, so Phase 6 adds one `materials` table. A record holds the seller's selected category and optional analysis separately. `sellerCorrected` is derived on the server when a prediction exists. The backend validates score bounds, four distinct categories, probability sum, winning class, finite duration, and analysis timestamp shape. These checks verify the client payload's structure. The backend cannot verify that a browser-provided prediction came from the model.

| Function | Access and behavior |
|---|---|
| `materials:viewer` | Reports whether Convex authenticated the caller. |
| `materials:submit` | Requires identity, validates the listing and photo, stores both, then sets `pending_review`. |
| `materials:listMine`, `materials:getMine` | Require owner identity. Details resolve the file URL. |
| `materials:updateCategory` | Owner can update a pending listing. The original prediction persists. |
| `materials:listPending`, `materials:moderate` | Only allowlisted identities may review, approve or reject pending listings. |
| `materials:listPublic` | Returns approved listings without owner identifiers or AI metadata. |

`submit` sends up to 5 MiB as Convex binary arguments. Convex 1.51 stores the validated blob and listing in one mutation. This bounded transactional path replaces the separate upload-URL handshake. It prevents the browser from attaching arbitrary storage IDs and avoids abandoned uploads from that handshake. The mutation derives ownership from Convex's issuer and subject identifier and deduplicates simultaneous or retried submissions by owner and request ID. Server checks the byte length and recognizes JPEG, PNG, or WebP from byte signatures and framing. Browser decoding is an additional check. Production would need a full image decode and sanitization policy if uploads need stronger validation. No image binary is stored in a listing document. [Convex storage API](https://docs.convex.dev/api/interfaces/server.StorageWriter) · [Convex limits](https://docs.convex.dev/production/state/limits)

Configure `SISAJADI_MODERATOR_TOKEN_IDS` in Convex server settings with a comma-separated allowlist of verified token identifiers when an identity provider is connected. An empty list grants nobody moderation access. Seller actions and ML metadata cannot change publication state. Owner file URLs returned by `getMine` are bearer URLs, so someone with a copied URL can fetch the photo. If product policy requires request-by-request photo access, serve pending photos through an authenticated endpoint before production. [Convex file serving](https://docs.convex.dev/file-storage/serve-files)

## Local verification

From the repo root, use separate terminals for Convex and Next.js.

```powershell
pnpm install --frozen-lockfile
pnpm dev:backend
pnpm dev
```

The validated Phase 5 artifacts are already staged on this workstation. To restage after a clean local setup, run these commands from the root once you have the [validated Phase 5 export](PHASE5_ONNX_BROWSER_INFERENCE.md):

```powershell
$model = 'ai/models/material-classifier-phase210-v1'
$assets = "$model/browser-assets"
$report = Get-Content "$model/validation_report.json" -Raw | ConvertFrom-Json
if (!$report.checks_passed -or (Get-FileHash "$model/best.onnx").Hash -ne $report.model_sha256) { throw 'Model validation failed' }
if (Test-Path $assets) { throw 'Browser assets are already staged' }
New-Item -ItemType Directory -Path "$assets/ort" -Force | Out-Null
Copy-Item "$model/best.onnx","$model/labels.json" -Destination $assets
Get-Content "$model/model_metadata.json" -Raw | ConvertFrom-Json |
  Select-Object version,input,output,preprocessing,file |
  ConvertTo-Json -Depth 8 | Set-Content "$assets/model_metadata.json" -Encoding ascii
Copy-Item 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.mjs','node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm' -Destination "$assets/ort"
```

With both running, use the existing Python environment with Playwright and Edge installed for browser automation. Convex tests use the local development CLI identity override and create two labeled pending fixtures. The app itself has no identity override.

```powershell
pnpm exec convex codegen --typecheck enable
pnpm exec convex run health:check
.\ai\.venv\Scripts\python.exe ai/scripts/validate_phase6.py --scope browser
.\ai\.venv\Scripts\python.exe ai/scripts/validate_phase6.py --scope convex
pnpm typecheck
pnpm lint
pnpm build
```

The older Phase 5 parity script also accepts a per-run `--output` path to preserve the original report.

## Acceptance results

| Criteria | Verification |
|---|---|
| 1–5. Photo selection, classification, suggestions, seller confirmation and correction, and manual fallback | Automated Edge tests passed in WebGPU and WASM, including a 390 px viewport. Replaced and removed photos suppressed stale results. Invalid photos, unavailable model, runtime binary failure, and model retry were exercised. |
| 6–9. Photo storage, listing and AI persistence, distinct original and corrected categories, and pending review | Verified with real local Convex storage and CLI test identities. The owner retrieved identical photo bytes. Browser-to-Convex submission with a real seller account is pending auth integration. |
| 10–11. Ownership and moderation | Local Convex denied anonymous writes, cross-owner reads/edits, malformed metadata, and unauthorized approval or queue access. Concurrent duplicate submissions returned the same record. An allowlisted CLI test moderator read the queue, rejected one fixture, and was denied a subsequent approval of that rejected fixture. Pending and rejected fixtures were absent from the public query. The temporary allowlist was removed. Real moderator and seller sign-ins remain pending. |
| 12. TypeScript and build | Convex codegen with type checking, Next.js type check, ESLint, and production build passed. The starter had no separate test suite. |
| 13–14. Browser-only inference and restricted asset access | Edge ran inference without a Python process serving it. Production Edge showed the manual form and made zero model requests. Normal and encoded production asset URLs returned 404. Production file traces excluded all model assets. |

The seller route predicted **Organik (99.2%)** and **Plastik (100.0% rounded)** on two archive reference images. With the development-only asset route, the first and second inference calls took 1,028 ms and 26 ms on WebGPU, and 140 ms and 50 ms on WASM. This is a local observation of two calls, excluding model download and preprocessing. The retained Phase 5 parity test also reran after the classifier changes and matched Python for all 14 references on both providers, with identical input tensors. This does not estimate accuracy on real production waste.

## Deployment and next phase

The model remains local while image rights and Ultralytics terms are unresolved. The seller page keeps manual categories in production, and the browser classifier refuses to initialize outside development. Phase 6 moved the 33.34 MiB browser assets out of `public/` to `ai/models/material-classifier-phase210-v1/browser-assets/`. This supersedes the Phase 5 public-folder setup. The loopback-only development route serves an allowlist at the existing URLs with `Cache-Control: no-store`. The browser still reuses its active inference session. Git excludes the model workspace and Vercel excludes `ai/`. The production config rejects the old public staging directory. This protects encoded URL variants as well as the normal paths. Phase 6 did not deploy to Vercel or Convex Cloud. [Phase 5 deployment notes](PHASE5_ONNX_BROWSER_INFERENCE.md)

Before a live seller pilot, connect and verify real authentication, confirm moderator access and image privacy requirements, resolve dataset and model rights, and evaluate human-reviewed photos of real production leftovers. Once the seller workflow is ready, Phase 7 can add a separate visual condition model. Condition, suitability, and upcycling are separate features from category classification.

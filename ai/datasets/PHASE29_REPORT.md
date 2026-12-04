# SisaJadi Phase 2.9 dataset integration

Phase 2.9 retains the 209 Phase 2.7 images in their original splits and adds 84 reviewed images. All four categories are represented. This snapshot remains too narrow for four-class fine-tuning intended to generalize to new producers.

## Source provenance

| Archive | Isolated extraction | Content | License |
|---|---|---|---|
| `fwnet-wood.zip` | `raw/extracted/fwnet-wood/` | 810 photos. The local archive's MD5 matches the published archive. | CC BY 4.0 in Zenodo record metadata. The authors describe a mixture of original workshop photos, public collections, and scraped images. Image-level attribution is not available for every file. [Manrique Zavala and Valdivieso Chávez, FWNet Wood Waste Dataset](https://zenodo.org/records/20674124) |
| `realwaste.zip` | `raw/extracted/realwaste/` | 4,752 photos and a bundled README. Textile photos come from a landfill collection, with no evidence of MSME provenance. | The bundled README specifies CC BY-NC-SA 4.0, while UCI lists CC BY 4.0. Apply the bundled noncommercial terms for this local research snapshot until the rights holder resolves the conflict. [Single, Iranmanesh, and Raad, RealWaste](https://archive.ics.uci.edu/dataset/908/realwaste) |

Both ZIPs and their original directory labels were retained. Extraction rejected unsafe paths and preserved the bundled README. The provenance and license details for the earlier 209 images are in the [dataset report](DATASET_REPORT.md).

## Curation

Reviewed contact sheets for all 175 FWNet `Scraps`, 160 FWNet `Biomass`, and 318 RealWaste `Textile Trash` photos. The remaining source categories were outside this targeted review. No previously excluded archive image was reconsidered.

| Decision | Images |
|---|---:|
| Accepted as wood | 72 |
| Accepted as textile | 12 |
| Out of scope | 403 |
| Related or alternate view excluded | 131 |
| Deferred to human review | 35 |
| **Visually inspected** | **653** |

Wood accepts recognizable workshop offcuts, shavings, and sawdust. Textile accepts visible fabric remnants or cut pieces, with production origin unverified. The review excluded intact garments, footwear, catalog-like items, finished components, and ambiguous or mixed material. See `raw/phase29-curation.json` for per-image decisions and `raw/phase29-needs-review.json` for deferred cases.

## Duplicate and split audit

The initial 113 proposals were compared with all 209 distinct Phase 2.7 images and with one another by SHA-256 and a rotated 128-bit visual hash. The Phase 2.8 smoke dataset uses the same 209 images; its copies were verified byte for byte against this snapshot. The proposed additions had no exact matches. Three visual candidate pairs fell at or below distance 25. Two were covered by manual related-view exclusions, and one matched a wood block with an unrelated plastic image and was dismissed as a false positive.

The review retained at most one image per identified physical sample or visibly related sequence, so those groups do not span splits. The hash and visual checks can miss changes in crop, viewpoint, or capture session. Producer lot IDs are unavailable, and the new training and test examples share collection backgrounds. The test split is therefore not an independent producer holdout.

The final build dropped the same eight redundant exact copies already present in the previous selection, with zero invalid inputs and zero near pairs at distance 10. All 293 retained files decoded and had distinct hashes. All 209 inherited files match both earlier snapshots byte for byte and retain their Phase 2.7 split paths. See `raw/phase29-duplicate-audit.json` and `materials-phase29/report.json`.

## Final distribution

| Class | Train | Validation | Test | Total |
|---|---:|---:|---:|---:|
| Textile | 8 | 2 | 2 | 12 |
| Wood | 50 | 11 | 11 | 72 |
| Plastic | 86 | 18 | 18 | 122 |
| Organic | 61 | 13 | 13 | 87 |
| **Total** | **205** | **44** | **44** | **293** |

## Annotations and readiness

The separate `ai/annotations/phase29-review.csv` contains 84 pending rows, one for each addition. It records source identifiers and file references; conditions, material type, visible quality, and intended use are unknown pending human review. The previous 209-row sheet remains valid. See the [annotation guide](../docs/ANNOTATION_GUIDE.md) for the added visual condition vocabulary.

**Hold four-class fine-tuning.** Two textile test images and a single landfill source cannot assess generalization. The wood sample is also concentrated in one workshop capture style, and plastic and organic retain their previous production-domain gaps. Obtain rights-cleared textile offcuts from multiple sewing or upholstery producers, more independently sourced wood offcuts and sawdust, and producer and lot identifiers to build a held-out set. Measure agreement on condition labels before using them for training.

## Reproduce

Use the flat file-to-class map in `raw/phase29-selection.json`, the current preparation script, and seed 42. Run from `ai/`, with an unused output directory:

```powershell
.\.venv\Scripts\python.exe .\scripts\prepare_dataset.py --selection .\datasets\raw\phase29-selection.json --near-distance 10 --seed 42 --output .\datasets\materials-phase29-rebuild
```

The new file-level manifest is `materials-phase29/manifest.json`. The dataset files, curation JSON, and annotations remain Git-ignored.

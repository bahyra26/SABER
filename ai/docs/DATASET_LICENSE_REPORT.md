# SisaJadi AI â€” Dataset License & Commercial Eligibility Audit Report

**Audit Date:** 2026-12-06
**Authoritative Manifests:** `ai/datasets/manifests/dataset_registry.csv`, `ai/datasets/manifests/image_inventory.csv`

---

## 1. Licensing Policy & Deployment Gate

SisaJadi strictly enforces separation between **internal research/evaluation** (`reused_existing` or web-scraped archives with unverified downstream rights) and **deployment-approved training** (`deployment_training_eligible = true` in `image_inventory.csv`):

1. **Eligible for Deployment-Approved Training (`deployment_training_eligible = true`)** requires **all** of the following:
   - Verified machine-readable open license allowing commercial model training (`CC-BY-4.0`, `CC-BY-2.0`, `CC0-1.0`, or `MIT`) checked per image or per dataset card.
   - Clean passage through quarantine/integrity and protected-benchmark separation checks.
   - *(Operational note: Even when `deployment_training_eligible = true` at the image-rights level, SisaJadi still requires specialist `human_verified = true` review in `human_review_queue.csv` before promoting any model checkpoint to production.)*
2. **Excluded from Deployment-Approved Training (`deployment_training_eligible = false`):**
   - `CC-BY-NC-SA-4.0` (Non-Commercial restrictions in `RealWaste`).
   - Unverified web-scraped image collections where original uploaders/photographers retain copyright (`Garbage Classification 12-class`, `TACO` Flickr images with `licenses: []`, `Garbage Classification V2` mixed web rights, `Waste Classification Data`).
   - Academic datasets listed as `other-open` without explicit commercial image grants (`Medical Waste 4.0`).
   - Authentication-gated datasets requiring API terms acceptance (`MedBin`, `GHS Hazard`).

---

## 2. Dataset-by-Dataset License Register

| Dataset ID | Source URL | Recorded License | Per-Image Provenance | Deployment Eligible? | Attribution & Handling Notes |
| --- | --- | --- | --- | --- | --- |
| `recybat24` | https://zenodo.org/records/15232653 | **CC-BY-4.0** | Zenodo record metadata verified (`creators`: Acaro ChacÃ³n et al.) | **Yes (1,200)** | Cite Zenodo DOI `10.5281/zenodo.15232653`. Skipped `recybat24_aug.tar.gz`. |
| `openimages_v7_medical` | https://storage.googleapis.com/openimages/web/download_v7.html | **CC-BY-2.0** | Verified per `ImageID` against Open Images `License` CSV (`Author`, `OriginalLandingURL` stored) | **Yes (319)** | Provide attribution for CC-BY-2.0 contributors on redistribution; open weights training permitted under Open Images terms. |
| `openimages_v7_ood` | https://storage.googleapis.com/openimages/web/download_v7.html | **CC-BY-2.0** | Verified per `ImageID` against Open Images `License` CSV | **Yes (1,195)** | Filtered to non-rotated (`Rotation=0`) CC-BY-2.0 photos only. |
| `hazmat13_symbols` | https://github.com/mrl-amrl/HAZMAT13 | **MIT** | `LICENSE` saved in `ai/datasets/raw/hazmat13-meta/LICENSE` | **Yes (39)** | Cite DeepHazmat / Sharifi et al. (2021) + retain MIT copyright notice. |
| `sortex_ood` | https://huggingface.co/datasets/wargoninnovation/Presorting_of_textiles | **CC-BY-4.0** | Dataset card YAML + Roboflow `data.yaml` both state `CC BY 4.0` | **Yes (750)** | Attribute **The SorTex project - WargÃ¶n Innovation**. Pre-augmented `.rf.` duplicates removed before download. |
| `sortex_textile_remnants` | https://huggingface.co/datasets/wargoninnovation/Presorting_of_textiles | **CC-BY-4.0** | Dataset card YAML + `data.yaml` state `CC BY 4.0` | **Yes (90)** | Attribute **The SorTex project - WargÃ¶n Innovation**. Session-disjoint from `sortex_ood`. |
| `fresh_rotten_fruits_bdd69gyhv8` | https://data.mendeley.com/datasets/bdd69gyhv8/1 (mirror: `Project-AgML/fresh_rotten_fruit_classification`) | **CC-BY-4.0** | Hugging Face card & original Mendeley record (`DOI: 10.17632/bdd69gyhv8.1`) both specify `CC-BY-4.0` | **Yes (640)** | Cite Sultana, Jahan & Uddin (2022) & Project-AgML `config=raw` (skipped `augmented`). |
| `fwnet_workshop_candidates` | https://zenodo.org/records/20674124 | CC-BY-4.0 listing (mixed provenance caveat) | Zenodo record lists CC-BY-4.0, but authors note mixed workshop + web scraping | **No (120 Held)** | Marked `deployment_training_eligible=false` until image-level provenance and human verification complete. |
| `taco_hazard` & `taco_ood` | https://github.com/pedropro/TACO | Repo **MIT**; Dataset `CC-BY-4.0` / Flickr unverified | `annotations.json` contains `licenses: []` with `license: null` per Flickr image | **No (301 Held)** | Kept strictly outside deployment-approved training splits (`research/benchmark only`) unless individual Flickr CC licenses are audited. |
| `materials_five_expanded_v2` | `local://ai/datasets/materials-five-expanded-v2` | **Mixed / Unverified** | Includes `RealWaste` (bundled `CC-BY-NC-SA-4.0`), Kaggle 12-class (copyrighted by authors), `Archive`/`Archive-2`, `FWNet`, `Zenodo 17447590` | **No (3,133 Held)** | Kept research-only; must replace RealWaste & unverified Kaggle photos with rights-cleared UMKM images prior to production training. |
| `safety_screening_v1` | `local://ai/datasets/safety-screening-v1` | **Mixed / Research-Only** | Includes `Medical Waste 4.0` (`other-open`), `mostafaabla` (original authors hold copyright), `sumn2u`, `techsash`, `uci:908` | **No (1,751 Held)** | Preserved as internal held-out research/screening benchmark only. |
| `conditions_phase73_v1` | `local://ai/datasets/conditions-phase73-v1` | **Mixed / Research-Only** | Derived from local unverified raw archives + agent labels | **No (398 Held)** | Research benchmark only; zero human ground truth. |
| `medbin` (`uob-ylti8`) | https://universe.roboflow.com/uob-ylti8/medbin_dataset | **Auth-Gated (Roboflow)** | Unauthenticated check returned API `401` / web `403` | **N/A (0 acquired)** | Not downloaded; requires explicit Roboflow account/API key and license review before acquisition. |
| `ghs_hazard` (`aiml-0umix`) | https://universe.roboflow.com/aiml-0umix/ghs-hazard-bps4p-7kcqy | **Auth-Gated (Roboflow)** | Unauthenticated check returned API `401` | **N/A (0 acquired)** | Not downloaded; requires explicit Roboflow account/API key and license review before acquisition. |

---

## 3. Summary Counts of Cleared vs. Held Data

| Objective | Total Images | Rights-Cleared Images (`deployment_training_eligible=true`) | Research-Only Held (`deployment_training_eligible=false`) |
| --- | ---: | ---: | ---: |
| `visible_hazard_screening` | 2,755 | 1,558 (`recybat24`, `openimages_v7_medical`, `hazmat13_symbols`) | 1,197 (`safety_screening_v1`, `taco_hazard`) |
| `unknown_object_screening` | 2,800 | 1,945 (`openimages_v7_ood`, `sortex_ood`) | 855 (`safety_screening_v1`, `taco_ood`) |
| `material_condition_assessment` | 1,038 | 640 (`fresh_rotten_fruits_bdd69gyhv8`) | 398 (`conditions_phase73_v1`) |
| `material_classification` | 3,343 | 90 (`sortex_textile_remnants` pending UMKM check) | 3,253 (`materials_five_expanded_v2`, `fwnet_workshop_candidates`) |
| **Total** | **9,936** | **4,233** | **5,703** |

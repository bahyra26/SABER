# Techcomfest local AI demo

## Set up

From the project root, run `pnpm install --frozen-lockfile`. Start `pnpm dev:backend` and `pnpm dev` in separate PowerShell terminals. Use the existing local browser assets described in the integration guide. Open [http://127.0.0.1:3000/ai-test](http://127.0.0.1:3000/ai-test) in Edge. Use one locally available photo whose use is permitted for the demo. Check that the slide or screen sharing setup keeps the application on loopback. [Asset setup](AI_INTEGRATION_GUIDE.md#local-setup)

## Present the workflow

1. Pick the photo and click **Run Classification**. Show the actual category probabilities and the reported WebGPU or WASM provider. The photo supplies only the model's category suggestion.
2. Pick **Fabric offcuts** under **Demo lot**. Set **Confirmed category** to textile. If the original prediction differs, point out that it remains on-screen while the selected category drives the recommendation. Open **Pengikat kain serbaguna** to show the processing overview, then point out the unavailable batch cost.
3. Enable **Use synthetic batch costs and yield** to show the batch range. The demo example totals Rp20,000 to Rp21,000 in costs. Its gross surplus spans −Rp6,000 to Rp30,000 under the entered synthetic ranges.
4. Set **Risk evidence** to **Declared medical waste**, then **Conflicting seller and reviewer reports**. The first blocks recommendations and the second requires review. Open the details to show the corresponding rule or evidence gap. These are synthetic statements and rule evaluations.
5. Reset risk to **None reported**. Pick **Wood offcuts**, then confirm wood. The scenario reports damage, so the furniture profile rejects it while the mosaic option can use a confirmed intact portion. Next, try **Vegetable leftovers** with organic confirmed and toggle **Storage duration unknown** to show the null suitability score.
6. Optionally show [the seller form](http://127.0.0.1:3000/seller/materials/new) and its category confirmation, correction and manual fallback. The authenticated submit flow needs a real login provider. The demo itself writes no listings.

## Claims for judging

| Supported | Evidence limit |
|---|---|
| YOLO runs on-device and suggests four broad material categories | 224 of 233 correct on the local archive holdout, with 95.44% macro F1. Both production-waste test photos were wood offcuts and both were misclassified. |
| The guardrail can block declared hazards and request review on missing evidence | It evaluates reports and policy rules. A photo alone cannot identify chemical hazards or establish safety. |
| Recommendations and economics react to materials, intended use, constraints and assumptions | Recipes and rankings are provisional. The demo's money figures come from synthetic scenario inputs. |
| Seller and reviewer observations can be used when condition inference is unavailable | The researched condition model did not pass its acceptance gate and remains disabled. |

Keep the demonstration local until model rights and deployment permissions are resolved. Use [the final report](PHASE10_FINAL_INTEGRATION_REPORT.md) for benchmark details and outstanding production requirements.

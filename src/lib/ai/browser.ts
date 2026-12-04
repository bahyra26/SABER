export { analyzeMaterial, classifyMaterial } from "./material-classifier";
import type { classifyMaterial } from "./material-classifier";

export type MaterialClassificationResult = Awaited<ReturnType<typeof classifyMaterial>>;

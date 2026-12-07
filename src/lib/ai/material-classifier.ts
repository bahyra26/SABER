import type { InferenceSession } from "onnxruntime-web";
import { preprocessMaterialImage } from "./material-preprocessing";
import {
  materialModelCategories, materialModelVersion, type MaterialCategory, type MaterialModelVersion,
} from "../materials";
import { assessClassification } from "./classification-policy";
import { validateMaterialModelMetadata, verifyMaterialModelBytes, type MaterialModelAsset } from "./material-model";

const modelUrl = `/models/${materialModelVersion}`;
type Provider = "webgpu" | "wasm";
type Runtime = typeof import("onnxruntime-web/webgpu");
type Loaded = {
  runtime: Runtime;
  session: InferenceSession;
  bytes: ArrayBuffer;
  provider: Provider;
  labels: MaterialCategory[];
  spec: MaterialModelAsset;
};

let loaded: Promise<Loaded> | undefined;
let inferenceQueue: Promise<unknown> = Promise.resolve();

export type MaterialAnalysis = {
  modelVersion: MaterialModelVersion;
  analyzedAt: number;
} & ({
  status: "completed" | "needs_review";
  predictedCategory: MaterialCategory;
  confidence: number;
  scores: { category: MaterialCategory; confidence: number }[];
  provider: Provider;
  inferenceMs: number;
} | {
  status: "error";
  code: "invalid_image" | "model_unavailable" | "inference_failed";
});

const experimentalModelEnabled = process.env.NODE_ENV === "development";

async function fetchAsset(file: string) {
  const response = await fetch(`${modelUrl}/${file}`);
  if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status}). Check the local model assets.`);
  return response;
}

async function loadModel(): Promise<Loaded> {
  if (typeof window === "undefined" || typeof WebAssembly === "undefined") {
    throw new Error("Classification requires a browser with WebAssembly support.");
  }
  const [runtime, model, labels, spec] = await Promise.all([
    import("onnxruntime-web/webgpu"),
    fetchAsset("best.onnx").then((response) => response.arrayBuffer()),
    fetchAsset("labels.json").then((response) => response.json()) as Promise<MaterialCategory[]>,
    fetchAsset("model_metadata.json").then((response) => response.json()) as Promise<unknown>,
  ]);
  validateMaterialModelMetadata(labels, spec);
  await verifyMaterialModelBytes(model);

  runtime.env.wasm.numThreads = 1;
  const wasmBase = `${window.location.origin}${modelUrl}/ort/`;
  runtime.env.wasm.wasmPaths = {
    mjs: `${wasmBase}ort-wasm-simd-threaded.asyncify.mjs`,
    wasm: `${wasmBase}ort-wasm-simd-threaded.asyncify.wasm`,
  };
  let provider: Provider = "wasm";
  let session: InferenceSession | undefined;
  const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
  if (gpu) {
    try {
      if (await gpu.requestAdapter()) {
        session = await runtime.InferenceSession.create(model, { executionProviders: ["webgpu"] });
        provider = "webgpu";
      }
    } catch (error) {
      console.warn("WebGPU initialization failed. Using WASM.", error);
    }
  }
  session ??= await runtime.InferenceSession.create(model, { executionProviders: ["wasm"] });
  return { runtime, session, bytes: model, provider, labels: [...materialModelCategories[materialModelVersion]], spec };
}

function cacheSession(promise: Promise<Loaded>) {
  loaded = promise;
  void promise.catch(() => { if (loaded === promise) loaded = undefined; });
  return promise;
}

async function run(model: Loaded, input: Float32Array) {
  const { session, spec, runtime, labels, provider } = model;
  const [inputName] = session.inputNames;
  const [outputName] = session.outputNames;
  if (session.inputNames.length !== 1 || session.outputNames.length !== 1 ||
      inputName !== spec.input.name || outputName !== spec.output.name) {
    throw new Error("The ONNX tensor names do not match the local metadata.");
  }
  const tensor = new runtime.Tensor("float32", input, spec.input.shape);
  let outputs: InferenceSession.ReturnType | undefined;
  try {
    const start = performance.now();
    outputs = await session.run({ [inputName]: tensor });
    const inferenceMs = performance.now() - start;
    const scores = Array.from(outputs[outputName].data as Float32Array);
    if (scores.length !== labels.length || scores.some((score) => !Number.isFinite(score) || score < 0) ||
        Math.abs(scores.reduce((sum, score) => sum + score, 0) - 1) > 1e-4) {
      throw new Error("The classifier returned an invalid probability distribution.");
    }
    const predictions = labels.map((label, index) => ({ label, confidence: scores[index] }))
      .sort((a, b) => b.confidence - a.confidence);
    return { predictions, inferenceMs, provider };
  } finally {
    tensor.dispose();
    Object.values(outputs ?? {}).forEach((output) => output.dispose());
  }
}

class ClassificationError extends Error {
  constructor(readonly code: Extract<MaterialAnalysis, { status: "error" }>["code"], cause: unknown) {
    super(cause instanceof Error ? cause.message : "Classification failed.", { cause });
  }
}

async function classify(
  file: File, onModelReady?: () => void, signal?: AbortSignal,
) {
  signal?.throwIfAborted();
  if (!experimentalModelEnabled) throw new ClassificationError("model_unavailable", "Local development only");
  const start = performance.now();
  const model = await (loaded ?? cacheSession(loadModel()))
    .catch((error: unknown) => { throw new ClassificationError("model_unavailable", error); });
  signal?.throwIfAborted();
  const modelWaitMs = performance.now() - start;
  onModelReady?.();
  const inference = inferenceQueue.then(async () => {
    signal?.throwIfAborted();
    // A previous request can switch providers while this request waits its turn.
    let active = await (loaded ?? cacheSession(loadModel()));
    const preprocessingStart = performance.now();
    const input = await preprocessMaterialImage(file, model.spec.preprocessing.short_edge)
      .catch((error: unknown) => { throw new ClassificationError("invalid_image", error); });
    const preprocessingMs = performance.now() - preprocessingStart;
    signal?.throwIfAborted();
    try {
      return { ...await run(active, input), timings: { modelWaitMs, preprocessingMs, totalMs: performance.now() - start } };
    } catch (error) {
      if (active.provider === "wasm") throw error;
      const gpu = active;
      console.warn("WebGPU inference failed. Using WASM.", error);
      active = await cacheSession(gpu.runtime.InferenceSession.create(gpu.bytes, { executionProviders: ["wasm"] })
        .then((session): Loaded => ({ ...gpu, session, provider: "wasm" }))
        .finally(() => gpu.session.release().catch(() => undefined)));
      signal?.throwIfAborted();
      return { ...await run(active, input), timings: { modelWaitMs, preprocessingMs, totalMs: performance.now() - start } };
    }
  });
  inferenceQueue = inference.catch(() => undefined);
  return inference;
}

export function classifyMaterial(file: File, onModelReady?: () => void) {
  return classify(file, onModelReady);
}

export async function analyzeMaterial(
  file: File, onModelReady: () => void, signal: AbortSignal,
  onTimings?: (timings: { modelWaitMs: number; preprocessingMs: number; totalMs: number }) => void,
): Promise<MaterialAnalysis> {
  try {
    const { predictions, provider, inferenceMs, timings } = await classify(file, onModelReady, signal);
    signal.throwIfAborted();
    onTimings?.(timings);
    const { label: predictedCategory, confidence } = predictions[0];
    const scores = predictions.map(({ label, confidence }) => ({ category: label, confidence }));
    return {
      status: assessClassification({ modelVersion: materialModelVersion, predictedCategory, confidence, scores }).status,
      predictedCategory, confidence, provider, inferenceMs,
      scores,
      modelVersion: materialModelVersion, analyzedAt: Date.now(),
    };
  } catch (error) {
    signal.throwIfAborted();
    return {
      status: "error", code: error instanceof ClassificationError ? error.code : "inference_failed",
      modelVersion: materialModelVersion, analyzedAt: Date.now(),
    };
  }
}

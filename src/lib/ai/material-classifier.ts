import type { InferenceSession } from "onnxruntime-web";
import { preprocessMaterialImage } from "./material-preprocessing";
import {
  materialModelCategories, materialModelVersion, type MaterialCategory,
} from "../materials";
import {
  aggregatePhotoAnalyses,
  assessClassification,
  buildGeminiFallbackScores,
  type AggregatedMaterialAnalysis,
  type PhotoAnalysisEntry,
  type PhotoVisualSafety,
  type VisualSafetySummary,
} from "./classification-policy";
import { validateMaterialModelMetadata, verifyMaterialModelBytes, type MaterialModelAsset } from "./material-model";
import { screenPhotoVisualSafety } from "./safety-screener";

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
type CachedPhotoResult =
  | Omit<Extract<PhotoAnalysisEntry, { status: "completed" | "needs_review" }>, "photoIndex" | "photoLabel">
  | Omit<Extract<PhotoAnalysisEntry, { status: "error" }>, "photoIndex" | "photoLabel">;
const photoEntryCache = new WeakMap<File, CachedPhotoResult>();

export type { PhotoAnalysisEntry, PhotoVisualSafety, VisualSafetySummary };
export type MaterialAnalysis = AggregatedMaterialAnalysis;
export { aggregatePhotoAnalyses };

const experimentalModelEnabled = process.env.NODE_ENV === "development";

async function fetchAsset(file: string) {
  const response = await fetch(`${modelUrl}/${file}`);
  if (!response.ok) throw new Error(`Could not load ${file} (HTTP ${response.status}). Check the local model assets.`);
  return response;
}

async function loadModel(): Promise<Loaded> {
  if (process.env.NODE_ENV !== "development" || !experimentalModelEnabled) {
    throw new Error("Experimental ONNX model is disabled outside development.");
  }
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

export async function analyzeMaterialPhotos(
  files: readonly { file: File; photoIndex: number; photoLabel: string }[],
  onProgress: (info: { stage: "loading_model" | "analyzing"; current: number; total: number }) => void,
  signal: AbortSignal,
  options?: { bypassCache?: boolean },
): Promise<MaterialAnalysis> {
  if (files.length === 0) {
    return aggregatePhotoAnalyses([], materialModelVersion, Date.now());
  }
  const bypassCache = Boolean(options?.bypassCache);
  const entries: PhotoAnalysisEntry[] = [];
  for (let i = 0; i < files.length; i++) {
    signal.throwIfAborted();
    const target = files[i];
    if (!bypassCache) {
      const cached = photoEntryCache.get(target.file);
      if (cached) {
        entries.push({
          ...cached,
          photoIndex: target.photoIndex,
          photoLabel: target.photoLabel,
        });
        continue;
      }
    }
    if (i === 0 && experimentalModelEnabled) {
      onProgress({ stage: "loading_model", current: 1, total: files.length });
    } else {
      onProgress({ stage: "analyzing", current: i + 1, total: files.length });
    }
    const startMs = performance.now();
    const [single, visualSafety] = experimentalModelEnabled
      ? await Promise.all([
          analyzeMaterial(
            target.file,
            () => {
              if (!signal.aborted) {
                onProgress({ stage: "analyzing", current: i + 1, total: files.length });
              }
            },
            signal,
          ),
          screenPhotoVisualSafety(target.file, signal),
        ])
      : [
          {
            status: "error" as const,
            code: "model_unavailable" as const,
            modelVersion: materialModelVersion,
            analyzedAt: Date.now(),
          },
          await screenPhotoVisualSafety(target.file, signal),
        ];
    const elapsedMs = Math.max(1, performance.now() - startMs);
    signal.throwIfAborted();
    if (single.status === "error") {
      const geminiCategory = visualSafety?.suggestedCategory;
      if (
        visualSafety &&
        visualSafety.verdict === "safe_candidate" &&
        geminiCategory &&
        geminiCategory !== "unknown"
      ) {
        const scores = buildGeminiFallbackScores(
          geminiCategory,
          visualSafety.confidence,
          materialModelVersion,
        );
        const topConfidence = scores[0]?.confidence ?? 0.85;
        const decision = assessClassification({
          modelVersion: materialModelVersion,
          predictedCategory: geminiCategory,
          confidence: topConfidence,
          scores,
        });
        const entryCore: CachedPhotoResult = {
          status: decision.status,
          predictedCategory: geminiCategory,
          confidence: topConfidence,
          scores,
          provider: "gemini",
          inferenceMs: elapsedMs,
          visualSafety,
        };
        photoEntryCache.set(target.file, entryCore);
        entries.push({
          ...entryCore,
          photoIndex: target.photoIndex,
          photoLabel: target.photoLabel,
        });
      } else {
        const entryCore: CachedPhotoResult = {
          status: "error",
          code: single.code,
          ...(visualSafety ? { visualSafety } : {}),
        };
        if (visualSafety) {
          photoEntryCache.set(target.file, entryCore);
        }
        entries.push({
          ...entryCore,
          photoIndex: target.photoIndex,
          photoLabel: target.photoLabel,
        });
      }
    } else {
      const entryCore: CachedPhotoResult = {
        status: single.status,
        predictedCategory: single.predictedCategory,
        confidence: single.confidence,
        scores: single.scores,
        provider: single.provider,
        inferenceMs: single.inferenceMs,
        ...(visualSafety ? { visualSafety } : {}),
      };
      photoEntryCache.set(target.file, entryCore);
      entries.push({
        ...entryCore,
        photoIndex: target.photoIndex,
        photoLabel: target.photoLabel,
      });
    }
  }
  return aggregatePhotoAnalyses(entries, materialModelVersion, Date.now());
}

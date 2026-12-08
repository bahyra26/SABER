import type { InferenceSession } from "onnxruntime-web";
import { getStoredRealSessionToken } from "../api/real-adapter";
import { materialModelVersion } from "../materials";
import {
  mergeVisualSafety,
  type PhotoVisualSafety,
  type VisualHazardKey,
} from "./classification-policy";
import { preprocessMaterialImage } from "./material-preprocessing";

const SAFETY_MODEL_VERSION = "safety-screening-v1";
const SAFETY_MODEL_URL = `/models/${SAFETY_MODEL_VERSION}`;
const SAFETY_LABELS = [
  "battery_review",
  "material_candidate",
  "medical_review",
  "unsupported_review",
] as const;

// Threshold from ai/docs/SAFETY_SCREENING_PROTOCOL.md
const MATERIAL_CANDIDATE_MIN_PROB = 0.8;
const HAZARD_TRIGGER_PROB = 0.45;

type Runtime = typeof import("onnxruntime-web/webgpu");
type LoadedSafetyModel = {
  runtime: Runtime;
  session: InferenceSession;
  inputName: string;
  outputName: string;
  inputShape: number[];
};

let safetyModelPromise: Promise<LoadedSafetyModel | null> | undefined;
let safetyQueue: Promise<unknown> = Promise.resolve();

const experimentalModelEnabled = process.env.NODE_ENV === "development";

async function loadSafetyOnnxModel(): Promise<LoadedSafetyModel | null> {
  if (process.env.NODE_ENV !== "development" || !experimentalModelEnabled) return null;
  if (typeof window === "undefined" || typeof WebAssembly === "undefined") return null;
  try {
    const [runtime, modelResp, metaResp] = await Promise.all([
      import("onnxruntime-web/webgpu"),
      fetch(`${SAFETY_MODEL_URL}/best.onnx`),
      fetch(`${SAFETY_MODEL_URL}/model_metadata.json`),
    ]);
    if (!modelResp.ok || !metaResp.ok) return null;
    const [modelBytes, meta] = await Promise.all([
      modelResp.arrayBuffer(),
      metaResp.json() as Promise<{
        input?: { name?: string; shape?: number[] };
        output?: { name?: string };
      }>,
    ]);
    runtime.env.wasm.numThreads = 1;
    const wasmBase = `${window.location.origin}/models/${materialModelVersion}/ort/`;
    runtime.env.wasm.wasmPaths = {
      mjs: `${wasmBase}ort-wasm-simd-threaded.asyncify.mjs`,
      wasm: `${wasmBase}ort-wasm-simd-threaded.asyncify.wasm`,
    };
    const session = await runtime.InferenceSession.create(modelBytes, {
      executionProviders: ["wasm"],
    });
    return {
      runtime,
      session,
      inputName: meta.input?.name ?? session.inputNames[0] ?? "images",
      outputName: meta.output?.name ?? session.outputNames[0] ?? "output0",
      inputShape: meta.input?.shape ?? [1, 3, 224, 224],
    };
  } catch (error) {
    console.warn("ONNX safety-screening-v1 unavailable, falling back.", error);
    return null;
  }
}

async function runOnnxSafetyScreen(
  file: File,
  signal?: AbortSignal,
): Promise<PhotoVisualSafety | null> {
  if (!experimentalModelEnabled) return null;
  signal?.throwIfAborted();
  const model = await (safetyModelPromise ??= loadSafetyOnnxModel());
  if (!model) return null;
  signal?.throwIfAborted();

  const job = safetyQueue.then(async (): Promise<PhotoVisualSafety | null> => {
    signal?.throwIfAborted();
    let tensor: InstanceType<Runtime["Tensor"]> | undefined;
    let outputs: InferenceSession.ReturnType | undefined;
    try {
      const input = await preprocessMaterialImage(file, 224);
      signal?.throwIfAborted();
      tensor = new model.runtime.Tensor("float32", input, model.inputShape);
      outputs = await model.session.run({ [model.inputName]: tensor });
      const probs = Array.from(outputs[model.outputName].data as Float32Array);
      if (probs.length !== SAFETY_LABELS.length) return null;

      const batteryProb = probs[0] ?? 0;
      const candidateProb = probs[1] ?? 0;
      const medicalProb = probs[2] ?? 0;
      const unsupportedProb = probs[3] ?? 0;

      const maxHazard = Math.max(batteryProb, medicalProb);
      const hazardKeys: VisualHazardKey[] = [];
      if (batteryProb >= HAZARD_TRIGGER_PROB || (batteryProb >= medicalProb && batteryProb >= candidateProb && batteryProb >= unsupportedProb)) {
        if (batteryProb >= 0.35) hazardKeys.push("hazardous_chemical_b3");
      }
      if (medicalProb >= HAZARD_TRIGGER_PROB || (medicalProb >= batteryProb && medicalProb >= candidateProb && medicalProb >= unsupportedProb)) {
        if (medicalProb >= 0.35) hazardKeys.push("medical_waste");
      }

      if (hazardKeys.length > 0) {
        const isMedical = hazardKeys.includes("medical_waste") && medicalProb >= batteryProb;
        return {
          verdict: "hazardous_b3",
          hazardKeys,
          detectedObject: isMedical ? "Indikasi limbah medis" : "Indikasi baterai / B3",
          reason: isMedical
            ? `Model skrining visual mendeteksi indikasi limbah medis (${(medicalProb * 100).toFixed(0)}%).`
            : `Model skrining visual mendeteksi indikasi baterai / B3 (${(batteryProb * 100).toFixed(0)}%).`,
          sources: ["onnx_safety_v1"],
          suggestedCategory: "unknown",
          confidence: maxHazard,
        };
      }

      if (candidateProb < MATERIAL_CANDIDATE_MIN_PROB || unsupportedProb >= candidateProb) {
        return {
          verdict: "uncertain_or_unsupported",
          hazardKeys: [],
          detectedObject: "Objek di luar 5 kategori atau kurang jelas",
          reason: `Model skrining visual menilai kandidat bahan hanya ${(candidateProb * 100).toFixed(0)}% (ambang 80%). Wajib evaluasi manual.`,
          sources: ["onnx_safety_v1"],
          suggestedCategory: "unknown",
          confidence: Math.max(unsupportedProb, 1 - candidateProb),
        };
      }

      return {
        verdict: "safe_candidate",
        hazardKeys: [],
        reason: `Model skrining visual menilai kandidat bahan ${(candidateProb * 100).toFixed(0)}%.`,
        sources: ["onnx_safety_v1"],
        confidence: candidateProb,
      };
    } catch (error) {
      if (signal?.aborted) throw error;
      console.warn("ONNX safety-screening-v1 inference failed.", error);
      return null;
    } finally {
      tensor?.dispose();
      Object.values(outputs ?? {}).forEach((out) => out.dispose());
    }
  });

  safetyQueue = job.catch(() => undefined);
  return job;
}

async function downscalePhotoForVision(file: File, maxDimension = 768): Promise<File> {
  if (typeof document === "undefined" || file.size <= 150 * 1024) {
    return file;
  }
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource | null = null;
    let cleanup: (() => void) | undefined;

    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
      cleanup = () => bitmap.close();
    } else {
      const objectUrl = URL.createObjectURL(file);
      const img = new window.Image();
      img.src = objectUrl;
      await img.decode();
      sourceWidth = img.naturalWidth;
      sourceHeight = img.naturalHeight;
      drawSource = img;
      cleanup = () => URL.revokeObjectURL(objectUrl);
    }

    try {
      const longest = Math.max(sourceWidth, sourceHeight);
      if (longest <= 0) return file;
      const scale = longest > maxDimension ? maxDimension / longest : 1;
      const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
      const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx || !drawSource) return file;
      ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.82),
      );
      if (!blob || blob.size <= 0 || blob.size >= file.size) {
        return file;
      }
      const baseName = file.name.replace(/\.[^.]+$/, "") || "photo";
      return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    } finally {
      cleanup?.();
    }
  } catch {
    return file;
  }
}

async function runGeminiSafetyScreen(
  file: File,
  signal?: AbortSignal,
): Promise<PhotoVisualSafety | null> {
  if (typeof window === "undefined") return null;
  signal?.throwIfAborted();
  try {
    const uploadPhoto = await downscalePhotoForVision(file);
    signal?.throwIfAborted();
    const formData = new FormData();
    formData.append("photo", uploadPhoto);
    const token = getStoredRealSessionToken();
    const response = await fetch("/api/ai/screen-photo", {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      body: formData,
      signal,
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      available?: boolean;
      result?: PhotoVisualSafety;
    };
    if (payload.available && payload.result) {
      return payload.result;
    }
    return null;
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

export async function screenPhotoVisualSafety(
  file: File,
  signal?: AbortSignal,
): Promise<PhotoVisualSafety | undefined> {
  signal?.throwIfAborted();
  const [onnxRes, geminiRes] = await Promise.all([
    runOnnxSafetyScreen(file, signal).catch((error) => {
      if (signal?.aborted) throw error;
      return null;
    }),
    runGeminiSafetyScreen(file, signal).catch((error) => {
      if (signal?.aborted) throw error;
      return null;
    }),
  ]);
  signal?.throwIfAborted();
  return mergeVisualSafety(onnxRes, geminiRes);
}

import { materialModelCategories, materialModelVersion } from "../materials";

export const materialModelAsset = {
  bytes: 6157906,
  sha256: "d4541be285bbabbda3e46a31b57f6df5c3e99abadad2a00aaac86e1400244413",
} as const;

export type MaterialModelAsset = {
  version: string;
  input: { name: string; shape: [number, number, number, number]; dtype: string };
  output: { name: string; shape: number[]; kind: string };
  preprocessing: { short_edge: number };
};

export function validateMaterialModelMetadata(labels: unknown, metadata: unknown): asserts metadata is MaterialModelAsset {
  const expected = materialModelCategories[materialModelVersion];
  const spec = metadata as Partial<MaterialModelAsset> | null;
  if (!Array.isArray(labels) || labels.length !== expected.length || labels.some((label, index) => label !== expected[index]) ||
      spec?.version !== materialModelVersion || spec.input?.name !== "images" ||
      spec.input?.shape?.join(",") !== "1,3,224,224" || spec.input?.dtype !== "float32" ||
      spec.output?.name !== "output0" || spec.output?.shape?.join(",") !== "1,5" ||
      spec.output?.kind !== "probabilities" || spec.preprocessing?.short_edge !== 224) {
    throw new Error("The local classifier metadata or class order is incompatible.");
  }
}

export async function verifyMaterialModelBytes(bytes: ArrayBuffer) {
  if (bytes.byteLength !== materialModelAsset.bytes) throw new Error("Classifier asset size mismatch.");
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  const digest = Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
  if (digest !== materialModelAsset.sha256) throw new Error("Classifier asset checksum mismatch.");
}

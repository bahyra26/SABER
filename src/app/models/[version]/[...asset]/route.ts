import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { materialModelCategories } from "@/lib/materials";

const contentTypes = new Map([
  ["best.onnx", "application/octet-stream"],
  ["labels.json", "application/json"],
  ["model_metadata.json", "application/json"],
  ["ort/ort-wasm-simd-threaded.asyncify.mjs", "text/javascript"],
  ["ort/ort-wasm-simd-threaded.asyncify.wasm", "application/wasm"],
]);

export async function GET(
  request: Request,
  { params }: { params: Promise<{ version: string; asset: string[] }> },
) {
  if (process.env.NODE_ENV !== "development" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(new URL(request.url).hostname)) {
    return new Response(null, { status: 404 });
  }
  const { version, asset: parts } = await params;
  const isMaterialModel = Object.hasOwn(materialModelCategories, version);
  const isSafetyScreeningModel = version === "safety-screening-v1";
  if (!isMaterialModel && !isSafetyScreeningModel) return new Response(null, { status: 404 });
  const asset = parts.join("/");
  const contentType = contentTypes.get(asset);
  if (!contentType) return new Response(null, { status: 404 });
  try {
    const subdir = isSafetyScreeningModel ? "export" : "browser-assets";
    const file = join(process.cwd(), "ai", "models", version, subdir, asset);
    const bytes = new Uint8Array(await readFile(file));
    return new Response(bytes, {
      headers: { "Content-Type": contentType, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return new Response(null, { status: 404 });
  }
}

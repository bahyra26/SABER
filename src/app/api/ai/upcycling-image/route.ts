import type { MaterialCategory } from "@/lib/materials";
import { cleanAnalyzeText } from "@/lib/ai/upcycling-analyze";
import {
  buildUpcyclingImagePrompt,
  resolveUpcyclingImageApiUrl,
} from "@/lib/ai/upcycling-image";
import {
  authenticateAiRouteRequest,
  checkRouteRateLimit,
  detectImageMagicMime,
  isSameOriginAllowed,
} from "@/lib/server/ai-route-guard";

export const maxDuration = 30;

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WINDOW = 24;
const MAX_JSON_BODY_BYTES = 16 * 1024;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const WORKER_TIMEOUT_MS = 24_000;

const VALID_CATEGORIES = new Set<MaterialCategory>([
  "organic",
  "paper",
  "plastic",
  "textile",
  "wood",
]);

async function fetchWorkerImage(
  workerUrl: string,
  prompt: string,
): Promise<{ ok: true; bytes: Uint8Array; mime: string } | { ok: false; status: number; message: string }> {
  const startedAt = Date.now();

  const queryUrl = `${workerUrl}/?prompt=${encodeURIComponent(prompt)}`;

  const tryFetch = async (method: "GET" | "POST", remainingMs: number) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(3_000, remainingMs));
    try {
      if (method === "GET") {
        return await fetch(queryUrl, {
          method: "GET",
          redirect: "error",
          signal: controller.signal,
        });
      }
      return await fetch(queryUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt }),
        redirect: "error",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    let response = await tryFetch("GET", WORKER_TIMEOUT_MS);
    if (!response.ok) {
      const elapsed = Date.now() - startedAt;
      const remaining = WORKER_TIMEOUT_MS - elapsed;
      if (remaining > 4_000) {
        response = await tryFetch("POST", remaining);
      }
    }

    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        message: "Layanan pembuat visual AI sedang sibuk. Coba lagi sebentar.",
      };
    }

    const arrayBuffer = await response.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
      return {
        ok: false,
        status: 502,
        message: "Ukuran gambar dari layanan AI tidak valid.",
      };
    }

    const detectedMime = detectImageMagicMime(bytes);
    if (!detectedMime) {
      return {
        ok: false,
        status: 502,
        message: "Format gambar dari layanan AI tidak dikenali.",
      };
    }

    return { ok: true, bytes, mime: detectedMime };
  } catch (error) {
    return {
      ok: false,
      status: error instanceof Error && error.name === "AbortError" ? 504 : 502,
      message:
        error instanceof Error && error.name === "AbortError"
          ? "Pembuatan visual AI melebihi batas waktu. Coba lagi sebentar."
          : "Gagal menghubungi layanan pembuat visual AI.",
    };
  }
}

export async function POST(request: Request) {
  if (!isSameOriginAllowed(request)) {
    return Response.json(
      { ok: false, code: "FORBIDDEN", message: "Permintaan lintas situs tidak diizinkan." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = await authenticateAiRouteRequest(request);
  if (!auth.ok) {
    return Response.json(
      {
        ok: false,
        code: auth.status === 401 ? "UNAUTHENTICATED" : "EMAIL_UNVERIFIED",
        message: auth.message,
      },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limit = await checkRouteRateLimit({
    namespace: "upcycling-image",
    rateKey: auth.rateKey,
    nowMs: Date.now(),
    windowMs: RATE_WINDOW_MS,
    maxPerWindow: RATE_MAX_PER_WINDOW,
  });
  if (!limit.allowed) {
    return Response.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        message: "Terlalu banyak permintaan visualisasi AI. Coba lagi sebentar.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limit.retryAfterSec),
        },
      },
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_JSON_BODY_BYTES) {
    return Response.json(
      { ok: false, code: "PAYLOAD_TOO_LARGE", message: "Ukuran payload permintaan terlalu besar." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    const rawText = await request.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_JSON_BODY_BYTES) {
      return Response.json(
        { ok: false, code: "PAYLOAD_TOO_LARGE", message: "Ukuran payload permintaan terlalu besar." },
        { status: 413, headers: { "Cache-Control": "no-store" } },
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return Response.json(
      { ok: false, code: "BAD_REQUEST", message: "Format permintaan JSON tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json(
      { ok: false, code: "BAD_REQUEST", message: "Isi permintaan harus berupa objek JSON." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const payload = body as Record<string, unknown>;
  const title = cleanAnalyzeText(payload.title, 80);
  const description = cleanAnalyzeText(payload.description, 160);
  const materialName = cleanAnalyzeText(payload.materialName, 80);
  const imagePrompt = cleanAnalyzeText(payload.imagePrompt, 200);
  const rawCategory = cleanAnalyzeText(payload.category, 20) as MaterialCategory;
  const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : undefined;

  if (!title && !imagePrompt) {
    return Response.json(
      {
        ok: false,
        code: "BAD_REQUEST",
        message: "Judul produk atau deskripsi visual wajib diisi.",
      },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const prompt = buildUpcyclingImagePrompt({
    title,
    description,
    materialName,
    category,
    imagePrompt,
  });

  const workerUrl = resolveUpcyclingImageApiUrl();
  const result = await fetchWorkerImage(workerUrl, prompt);
  if (!result.ok) {
    return Response.json(
      {
        ok: false,
        code: "IMAGE_PROVIDER_ERROR",
        message: result.message,
      },
      { status: result.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  return new Response(new Blob([Uint8Array.from(result.bytes)], { type: result.mime }), {
    status: 200,
    headers: {
      "Content-Type": result.mime,
      "Cache-Control": "private, max-age=3600",
      "X-Image-Provider": "saber-ai",
    },
  });
}

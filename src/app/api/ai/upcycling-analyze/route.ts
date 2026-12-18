import type { MaterialCategory } from "@/lib/materials";
import {
  buildUpcyclingAnalyzeSystemPrompt,
  cleanAnalyzeText,
  parseUpcyclingAnalyzePayload,
} from "@/lib/ai/upcycling-analyze";
import {
  authenticateAiRouteRequest,
  checkRouteRateLimit,
  detectImageMagicMime,
  isSameOriginAllowed,
  resolveGeminiModels,
} from "@/lib/server/ai-route-guard";

export const maxDuration = 30;

const ALLOWED_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const DEFAULT_GEMINI_MODELS = ["gemini-2.5-flash-lite", "gemini-2.5-flash"] as const;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_PER_WINDOW = 20;

const VALID_CATEGORIES = new Set<MaterialCategory>([
  "organic",
  "paper",
  "plastic",
  "textile",
  "wood",
]);

const CATEGORY_LABELS_ID: Record<MaterialCategory, string> = {
  wood: "Kayu & Potongan",
  textile: "Kain & Tekstil",
  plastic: "Plastik Bersih",
  paper: "Kardus & Kertas",
  organic: "Organik Segar (Non-Konsumsi)",
};

async function callGeminiAnalyze(input: {
  model: string;
  apiKey: string;
  userPrompt: string;
  photo?: { mimeType: string; base64Data: string };
}): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14_000);
  try {
    const parts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [{ text: input.userPrompt }];
    if (input.photo) {
      parts.push({
        inlineData: {
          mimeType: input.photo.mimeType,
          data: input.photo.base64Data,
        },
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": input.apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: buildUpcyclingAnalyzeSystemPrompt() }],
          },
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
            ...(input.model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
        }),
      },
    );

    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: "Layanan SABER AI sedang sibuk. Coba lagi sebentar.",
      };
    }

    const payload = (await response.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const text = payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim();
    if (!text) {
      return { ok: false, status: 502, message: "SABER AI mengembalikan respons kosong." };
    }
    return { ok: true, text };
  } catch (error) {
    return {
      ok: false,
      status: 504,
      message:
        error instanceof Error && error.name === "AbortError"
          ? "Analisis SABER AI melebihi batas waktu. Coba lagi sebentar."
          : "Gagal menghubungi layanan SABER AI.",
    };
  } finally {
    clearTimeout(timer);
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
    namespace: "upcycling-analyze",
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
        message: "Terlalu banyak permintaan analisis upcycling. Coba lagi sebentar.",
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

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return Response.json(
      {
        ok: false,
        code: "UNAVAILABLE",
        message: "Layanan SABER AI belum aktif di server.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { ok: false, code: "VALIDATION", message: "Body multipart/form-data tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const rawCategory = String(formData.get("category") ?? "").trim();
  const category: MaterialCategory = VALID_CATEGORIES.has(rawCategory as MaterialCategory)
    ? (rawCategory as MaterialCategory)
    : "wood";
  const materialName = cleanAnalyzeText(formData.get("materialName"), 120);
  const quantity = cleanAnalyzeText(formData.get("quantity"), 60);
  const condition = cleanAnalyzeText(formData.get("condition"), 60);

  if (!materialName) {
    return Response.json(
      { ok: false, code: "VALIDATION", message: "Nama material wajib diisi sebelum analisis." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  let photoPayload: { mimeType: string; base64Data: string } | undefined;
  const photo = formData.get("photo");
  if (photo instanceof File && photo.size > 0) {
    if (!ALLOWED_MIMES.has(photo.type)) {
      return Response.json(
        { ok: false, code: "VALIDATION", message: "Format foto harus JPG, PNG, atau WebP." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (photo.size > MAX_PHOTO_BYTES) {
      return Response.json(
        { ok: false, code: "VALIDATION", message: "Ukuran foto maksimal 5 MiB." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    const bytes = Buffer.from(await photo.arrayBuffer());
    const detectedMime = detectImageMagicMime(bytes);
    if (!detectedMime) {
      return Response.json(
        {
          ok: false,
          code: "VALIDATION",
          message: "Isi berkas foto bukan gambar JPEG, PNG, atau WebP yang valid.",
        },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    photoPayload = {
      mimeType: detectedMime,
      base64Data: bytes.toString("base64"),
    };
  }

  const userPrompt = [
    "Analisis bahan sisa berikut dan susun rekomendasi upcycling JSON sesuai skema:",
    `- Nama material: ${materialName}`,
    `- Kategori pilihan pengguna: ${CATEGORY_LABELS_ID[category]} (${category})`,
    `- Jumlah tersedia: ${quantity || "Tidak disebutkan"}`,
    `- Kondisi bahan: ${condition || "Tidak disebutkan"}`,
    photoPayload
      ? "- Foto material terlampir: periksa visual foto secara teliti untuk jenis bahan, kondisi nyata, dan deteksi potensi bahaya B3."
      : "- Tidak ada foto baru terlampir: analisis berdasarkan spesifikasi teks di atas.",
  ].join("\n");

  let lastError = "Gagal menghubungi layanan SABER AI.";
  for (const model of resolveGeminiModels(DEFAULT_GEMINI_MODELS)) {
    const attempt = await callGeminiAnalyze({
      model,
      apiKey,
      userPrompt,
      photo: photoPayload,
    });
    if (attempt.ok) {
      const parsed = parseUpcyclingAnalyzePayload(attempt.text, category);
      if (parsed) {
        return Response.json(
          { ok: true, model: "saber-ai", result: parsed },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      }
      lastError = "Format respons AI tidak sesuai skema.";
      continue;
    }
    lastError = attempt.message;
    if (attempt.status === 429 || attempt.status >= 500) {
      continue;
    }
    break;
  }

  return Response.json(
    { ok: false, code: "UPSTREAM_ERROR", message: lastError },
    { status: 502, headers: { "Cache-Control": "no-store" } },
  );
}

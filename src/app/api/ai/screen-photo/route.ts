import type { MaterialCategory } from "@/lib/materials";
import type { PhotoVisualSafety, VisualHazardKey, VisualSafetyVerdict } from "@/lib/ai/classification-policy";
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

const VALID_VERDICTS = new Set<VisualSafetyVerdict>([
  "safe_candidate",
  "hazardous_b3",
  "uncertain_or_unsupported",
]);

const VALID_HAZARD_KEYS = new Set<VisualHazardKey>([
  "hazardous_chemical_b3",
  "medical_waste",
  "severe_decay_or_mold",
  "unseparated_sharps_or_hazardous_metal",
  "hazardous_packaging",
  "illegal_goods",
]);

const VALID_CATEGORIES = new Set<MaterialCategory | "unknown">([
  "organic",
  "paper",
  "plastic",
  "textile",
  "wood",
  "unknown",
]);

const SYSTEM_PROMPT = `Anda adalah sistem skrining keamanan visual bahan sisa produksi UMKM untuk platform SABER (Sisa Bermanfaat) di Indonesia.

Analisis foto ini secara objektif dan kembalikan HANYA JSON valid dengan skema:
{
  "verdict": "safe_candidate" | "hazardous_b3" | "uncertain_or_unsupported",
  "hazardKeys": [],
  "detectedObject": "nama singkat objek di foto dalam Bahasa Indonesia (maks 60 karakter)",
  "reason": "penjelasan singkat 1 kalimat dalam Bahasa Indonesia (maks 180 karakter)",
  "suggestedCategory": "textile" | "wood" | "plastic" | "paper" | "organic" | "unknown",
  "confidence": 0.0
}

Aturan penilaian (WAJIB ketat demi keselamatan):
1. Pilih verdict = "hazardous_b3" dan isi hazardKeys yang relevan jika terlihat salah satu dari 6 daftar larangan SABER:
   - "hazardous_chemical_b3": baterai/aki bekas, oli bekas, cat kimia, pelarut, tiner, pestisida, herbisida, pupuk kimia berbahaya, tabung gas/aerosol kimia, cairan kimia korosif/beracun, lampu neon/merkuri, atau simbol bahaya B3/tengkorak/mudah terbakar/korosif.
   - "medical_waste": jarum suntik/spuit, selang infus, masker medis bekas, perban/kasa medis, sarung tangan medis bekas, botol obat/vial/ampul klinik, limbah rumah sakit.
   - "severe_decay_or_mold": bahan organik/basah yang terlihat busuk berat, berjamur luas/tebal, atau berlendir.
   - "unseparated_sharps_or_hazardous_metal": pecahan kaca tajam, silet, pisau/paku berkarat yang belum dipisahkan, serpihan logam tajam berbahaya.
   - "hazardous_packaging": jeriken, drum, kaleng, atau botol bekas oli, pestisida, cat kimia, tiner, cairan pembersih keras, atau bahan kimia industri (meskipun kosong).
   - "illegal_goods": senjata tajam/api, bahan peledak, atau barang ilegal.
2. Pilih verdict = "uncertain_or_unsupported" (hazardKeys kosong, suggestedCategory = "unknown") jika:
   - Foto buram, terlalu gelap, kosong, tangkapan layar/teks, wajah/orang, hewan, kendaraan, atau barang di luar 5 kategori bahan sisa SABER (misal elektronik utuh, sepatu, keramik/kaca utuh, logam utuh).
3. Pilih verdict = "safe_candidate" HANYA jika foto jelas menunjukkan bahan sisa produksi dari salah satu 5 kategori SABER tanpa tanda visual B3/larangan:
   - "textile": kain perca, benang, gulungan kain.
   - "wood": potongan kayu, papan, serbuk gergaji bersih.
   - "plastic": botol/kemasan plastik bersih non-kimia, potongan plastik produksi.
   - "paper": kardus, karton, potongan kertas bersih.
   - "organic": sisa organik non-konsumsi yang masih layak olah/kompos (ampas kopi, kulit buah segar, daun).`;

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\u2014/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function parseGeminiPayload(rawText: string): PhotoVisualSafety | null {
  let cleaned = rawText.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      parsed = JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
  if (!parsed || typeof parsed !== "object") return null;
  const obj = parsed as Record<string, unknown>;

  const rawHazardKeys = Array.isArray(obj.hazardKeys) ? obj.hazardKeys : [];
  const hazardKeys = Array.from(
    new Set(
      rawHazardKeys.filter(
        (key): key is VisualHazardKey =>
          typeof key === "string" && VALID_HAZARD_KEYS.has(key as VisualHazardKey),
      ),
    ),
  );

  let verdict: VisualSafetyVerdict =
    typeof obj.verdict === "string" && VALID_VERDICTS.has(obj.verdict as VisualSafetyVerdict)
      ? (obj.verdict as VisualSafetyVerdict)
      : "uncertain_or_unsupported";

  // Fail-closed: any detected hazard key forces hazardous_b3.
  if (hazardKeys.length > 0) {
    verdict = "hazardous_b3";
  }

  const suggestedCategory: MaterialCategory | "unknown" =
    typeof obj.suggestedCategory === "string" &&
    VALID_CATEGORIES.has(obj.suggestedCategory as MaterialCategory | "unknown")
      ? (obj.suggestedCategory as MaterialCategory | "unknown")
      : "unknown";

  const rawConf = typeof obj.confidence === "number" && Number.isFinite(obj.confidence) ? obj.confidence : 0.7;
  const confidence = Math.max(0, Math.min(1, rawConf));
  const detectedObject = cleanString(obj.detectedObject, 80) || undefined;
  const reason =
    cleanString(obj.reason, 220) ||
    (verdict === "hazardous_b3"
      ? "Terindikasi bahan berbahaya / B3 pada foto oleh SABER Vision AI."
      : verdict === "uncertain_or_unsupported"
        ? "Objek pada foto tidak terdeteksi pasti dalam 5 kategori SABER."
        : "Foto tampak sebagai kandidat bahan sisa dalam 5 kategori SABER.");

  return {
    verdict,
    hazardKeys,
    ...(detectedObject ? { detectedObject } : {}),
    reason,
    sources: ["gemini_vision"],
    suggestedCategory: verdict === "hazardous_b3" ? "unknown" : suggestedCategory,
    confidence,
  };
}

async function callGeminiModel(
  model: string,
  apiKey: string,
  mimeType: string,
  base64Data: string,
): Promise<{ ok: true; text: string } | { ok: false; status: number; message: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: SYSTEM_PROMPT },
                { inlineData: { mimeType, data: base64Data } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 320,
            responseMimeType: "application/json",
            ...(model.startsWith("gemini-2.5") ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
          },
        }),
      },
    );
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        message: "Layanan SABER Vision AI sedang sibuk. Coba lagi sebentar.",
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
      return { ok: false, status: 502, message: "SABER Vision AI mengembalikan respons kosong." };
    }
    return { ok: true, text };
  } catch {
    return {
      ok: false,
      status: 504,
      message: "Gagal menghubungi layanan SABER Vision AI.",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  if (!isSameOriginAllowed(request)) {
    return Response.json(
      { available: false, reason: "Permintaan lintas situs tidak diizinkan." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const auth = await authenticateAiRouteRequest(request);
  if (!auth.ok) {
    return Response.json(
      { available: false, reason: auth.message },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  const limit = await checkRouteRateLimit({
    namespace: "screen-photo",
    rateKey: auth.rateKey,
    nowMs: Date.now(),
    windowMs: RATE_WINDOW_MS,
    maxPerWindow: RATE_MAX_PER_WINDOW,
  });
  if (!limit.allowed) {
    return Response.json(
      { available: false, reason: "Terlalu banyak permintaan analisis foto. Coba lagi sebentar." },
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
      { available: false, reason: "Layanan SABER Vision AI belum aktif di server." },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { available: false, reason: "Body multipart/form-data tidak valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const photo = formData.get("photo");
  if (!(photo instanceof File)) {
    return Response.json(
      { available: false, reason: "Field foto tidak ditemukan." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (!ALLOWED_MIMES.has(photo.type)) {
    return Response.json(
      { available: false, reason: "Format foto harus JPEG, PNG, atau WebP." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  if (photo.size <= 0 || photo.size > MAX_PHOTO_BYTES) {
    return Response.json(
      { available: false, reason: "Ukuran foto maksimal 5 MiB." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const bytes = Buffer.from(await photo.arrayBuffer());
  const detectedMime = detectImageMagicMime(bytes);
  if (!detectedMime) {
    return Response.json(
      { available: false, reason: "Isi berkas foto bukan gambar JPEG, PNG, atau WebP yang valid." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const base64Data = bytes.toString("base64");

  let lastError = "Gagal menghubungi SABER Vision AI.";
  for (const model of resolveGeminiModels(DEFAULT_GEMINI_MODELS)) {
    const attempt = await callGeminiModel(model, apiKey, detectedMime, base64Data);
    if (attempt.ok) {
      const parsed = parseGeminiPayload(attempt.text);
      if (parsed) {
        return Response.json(
          { available: true, model: "saber-vision-ai", result: parsed },
          { status: 200, headers: { "Cache-Control": "no-store" } },
        );
      }
      lastError = "Format respons SABER Vision AI tidak sesuai skema.";
      continue;
    }
    lastError = attempt.message;
    // Retry next fallback model on rate-limit or transient server errors
    if (attempt.status === 429 || attempt.status >= 500) {
      continue;
    }
    break;
  }

  return Response.json(
    { available: false, reason: lastError },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
}

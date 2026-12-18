import type { MaterialCategory } from "../materials";

export type UpcyclingAnalyzeStep = {
  title: string;
  detail: string;
};

export type UpcyclingAnalyzeIdea = {
  id: string;
  title: string;
  difficulty: "Mudah" | "Sedang";
  description: string;
  imagePrompt?: string;
  guideSubtitle: string;
  steps: UpcyclingAnalyzeStep[];
  tools: string[];
  estimatedTime: string;
  timeNote: string;
};

export type UpcyclingAnalyzeResult = {
  safetyStatus: "safe" | "blocked";
  safetyWarning: string | null;
  detectedCategory: MaterialCategory;
  analysisSummary: string;
  materialType: string;
  characteristics: string;
  potential: string;
  recommendationsSubtitle: string;
  ideas: UpcyclingAnalyzeIdea[];
};

const VALID_CATEGORIES = new Set<MaterialCategory>([
  "organic",
  "paper",
  "plastic",
  "textile",
  "wood",
]);

export function cleanAnalyzeText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\u2014/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function buildUpcyclingAnalyzeSystemPrompt(): string {
  return [
    "Anda adalah Asisten AI Upcycling SABER (Sisa Bermanfaat) untuk bahan sisa produksi UMKM di Indonesia.",
    "Tugas Anda: menganalisis foto (jika tersedia) dan data bahan sisa yang diberikan pengguna, melakukan skrining keselamatan B3, lalu menyusun analisis material dan 3 ide produk upcycling yang praktis, aman, dan konkret dalam Bahasa Indonesia.",
    "",
    "ATURAN KESELAMATAN WAJIB (FAIL-CLOSED):",
    "1. Jika foto atau deskripsi menunjukkan bahan terlarang / B3 (baterai/aki bekas, oli/cat/pelarut/pestisida/bahan kimia beracun, limbah medis seperti jarum/masker/perban bekas, bekas jeriken/kaleng kimia berbahaya, bahan organik busuk berat/berjamur parah, pecahan kaca atau logam tajam berbahaya tak terpisah, atau barang ilegal), WAJIB kembalikan safetyStatus = \"blocked\", isi safetyWarning dengan alasan keselamatan yang jelas dalam Bahasa Indonesia, dan kosongkan array ideas ([]).",
    "2. Untuk bahan kategori organik, JANGAN pernah menyarankan untuk konsumsi manusia atau pakan langsung tanpa pengolahan aman; fokuskan pada kompos, media tanam, ekoenzim non-pangan, atau kriya/pewarna alami.",
    "3. Untuk bahan plastik atau kayu berlapis, cantumkan peringatan non-pangan dan ventilasi/APD seperlunya.",
    "4. Jangan gunakan karakter em-dash. Gunakan tanda hubung biasa (-).",
    "",
    "Kembalikan HANYA JSON valid dengan skema persis berikut:",
    "{",
    "  \"safetyStatus\": \"safe\" | \"blocked\",",
    "  \"safetyWarning\": string | null,",
    "  \"detectedCategory\": \"wood\" | \"textile\" | \"plastic\" | \"paper\" | \"organic\",",
    "  \"analysisSummary\": \"Ringkasan analisis 2 kalimat mengenai karakter bahan dan potensi olahannya (maks 260 karakter)\",",
    "  \"materialType\": \"Jenis material singkat (maks 70 karakter)\",",
    "  \"characteristics\": \"Karakteristik ringkas kondisi & ukuran (maks 90 karakter)\",",
    "  \"potential\": \"Potensi pengolahan utama (maks 80 karakter)\",",
    "  \"recommendationsSubtitle\": \"1 kalimat pengantar rekomendasi produk (maks 140 karakter)\",",
    "  \"ideas\": [",
    "    {",
    "      \"title\": \"Nama produk upcycling (maks 50 karakter)\",",
    "      \"difficulty\": \"Mudah\" | \"Sedang\",",
    "      \"description\": \"Deskripsi singkat 1-2 kalimat nilai guna produk (maks 160 karakter)\",",
    "      \"imagePrompt\": \"Prompt visual singkat dalam bahasa Inggris (maks 160 karakter) yang menggambarkan foto produk jadi di atas meja studio krem\",",
    "      \"guideSubtitle\": \"Pengantar singkat panduan pengolahan (maks 120 karakter)\",",
    "      \"steps\": [",
    "        { \"title\": \"Judul langkah 1\", \"detail\": \"Instruksi konkret 1-2 kalimat\" },",
    "        { \"title\": \"Judul langkah 2\", \"detail\": \"Instruksi konkret 1-2 kalimat\" },",
    "        { \"title\": \"Judul langkah 3\", \"detail\": \"Instruksi konkret 1-2 kalimat\" },",
    "        { \"title\": \"Judul langkah 4\", \"detail\": \"Instruksi konkret 1-2 kalimat\" }",
    "      ],",
    "      \"tools\": [\"Alat 1\", \"Alat 2\", \"Alat 3\", \"Alat 4\"],",
    "      \"estimatedTime\": \"Contoh: 60-90 menit pengerjaan\",",
    "      \"timeNote\": \"Catatan singkat waktu kering/finishing atau APD\"",
    "    }",
    "  ]",
    "}",
    "Jika safetyStatus = \"safe\", array ideas WAJIB berisi tepat 3 ide yang berbeda, masing-masing memiliki 4 steps dan minimal 3 tools.",
  ].join("\n");
}

function slugifyIdeaId(title: string, idx: number): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return slug ? `${slug}-${idx + 1}` : `ide-upcycling-${idx + 1}`;
}

export function parseUpcyclingAnalyzePayload(
  rawText: string,
  fallbackCategory: MaterialCategory,
): UpcyclingAnalyzeResult | null {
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

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const obj = parsed as Record<string, unknown>;
  const safetyStatus = obj.safetyStatus === "blocked" ? "blocked" : "safe";
  const detectedCategory: MaterialCategory =
    typeof obj.detectedCategory === "string" &&
    VALID_CATEGORIES.has(obj.detectedCategory as MaterialCategory)
      ? (obj.detectedCategory as MaterialCategory)
      : fallbackCategory;

  const safetyWarningRaw = cleanAnalyzeText(obj.safetyWarning, 280);
  const analysisSummary =
    cleanAnalyzeText(obj.analysisSummary, 320) ||
    "Analisis bahan sisa selesai. Periksa kondisi fisik bahan sebelum mulai mengolah.";
  const materialType = cleanAnalyzeText(obj.materialType, 90) || "Bahan sisa produksi";
  const characteristics = cleanAnalyzeText(obj.characteristics, 110) || "Kondisi sesuai input pengguna";
  const potential = cleanAnalyzeText(obj.potential, 100) || "Produk kriya & upcycling fungsional";
  const recommendationsSubtitle =
    cleanAnalyzeText(obj.recommendationsSubtitle, 180) ||
    "Tiga ide pengolahan untuk mengubah bahan sisa ini menjadi produk bernilai guna.";

  if (safetyStatus === "blocked") {
    return {
      safetyStatus: "blocked",
      safetyWarning:
        safetyWarningRaw ||
        "Bahan ini terindikasi termasuk daftar larangan/B3 atau tidak aman untuk diolah melalui panduan upcycling SABER.",
      detectedCategory,
      analysisSummary,
      materialType,
      characteristics,
      potential: "Tidak disarankan untuk diolah (diblokir kebijakan keselamatan)",
      recommendationsSubtitle: "Rekomendasi ide tidak ditampilkan demi keselamatan pengguna.",
      ideas: [],
    };
  }

  const rawIdeas = Array.isArray(obj.ideas) ? obj.ideas : [];
  const ideas: UpcyclingAnalyzeIdea[] = [];

  for (let i = 0; i < rawIdeas.length && ideas.length < 3; i += 1) {
    const item = rawIdeas[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const title = cleanAnalyzeText(rec.title, 70);
    const description = cleanAnalyzeText(rec.description, 220);
    if (!title || !description) continue;

    const rawDifficulty = cleanAnalyzeText(rec.difficulty, 20).toLowerCase();
    const difficulty: "Mudah" | "Sedang" =
      rawDifficulty === "mudah" ? "Mudah" : "Sedang";

    const rawSteps = Array.isArray(rec.steps) ? rec.steps : [];
    const steps: UpcyclingAnalyzeStep[] = rawSteps
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === "object" && !Array.isArray(s)))
      .slice(0, 5)
      .map((s, stepIdx) => ({
        title: cleanAnalyzeText(s.title, 90) || `Langkah ${stepIdx + 1}`,
        detail: cleanAnalyzeText(s.detail, 260) || "Ikuti tahapan pengolahan dengan memperhatikan keselamatan kerja.",
      }));

    if (steps.length === 0) continue;

    const rawTools = Array.isArray(rec.tools) ? rec.tools : [];
    const tools = rawTools
      .map((tool) => cleanAnalyzeText(tool, 70))
      .filter((tool) => tool.length > 0)
      .slice(0, 6);

    const imagePrompt = cleanAnalyzeText(rec.imagePrompt, 200) || undefined;

    ideas.push({
      id: slugifyIdeaId(title, ideas.length),
      title,
      difficulty,
      description,
      ...(imagePrompt ? { imagePrompt } : {}),
      guideSubtitle:
        cleanAnalyzeText(rec.guideSubtitle, 160) ||
        `Panduan langkah praktis membuat ${title.toLowerCase()}.`,
      steps,
      tools: tools.length > 0 ? tools : ["Peralatan dasar pengrajin", "Sarung tangan pelindung"],
      estimatedTime: cleanAnalyzeText(rec.estimatedTime, 60) || "45-90 menit pengerjaan",
      timeNote:
        cleanAnalyzeText(rec.timeNote, 140) ||
        "Periksa kondisi fisik bahan dan gunakan perlengkapan keselamatan dasar.",
    });
  }

  if (ideas.length === 0) {
    return null;
  }

  return {
    safetyStatus: "safe",
    safetyWarning: null,
    detectedCategory,
    analysisSummary,
    materialType,
    characteristics,
    potential,
    recommendationsSubtitle,
    ideas,
  };
}

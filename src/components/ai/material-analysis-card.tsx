import { categoryNames, type SellerCategory } from "@/lib/materials";
import type { MaterialAnalysis, VisualSafetySummary } from "@/lib/ai";
import { assessClassification } from "@/lib/ai/classification-policy";

export type AnalysisState =
  | MaterialAnalysis
  | { status: "idle" | "loading_model" | "analyzing" | "unavailable"; progressText?: string };

const messages = {
  idle: "Pilih foto untuk memulai analisis kategori dan skrining B3 visual.",
  loading_model: "Memuat model analisis dan skrining B3...",
  analyzing: "Sedang menganalisis foto dan memindai indikasi B3...",
  needs_review: "Foto tidak terdeteksi pasti. Wajib evaluasi manual oleh admin.",
  completed: "Foto terdeteksi konsisten dan lolos skrining visual awal. Periksa kategori sebelum mengirim.",
  error: "Foto gagal terdeteksi oleh AI. Pilih kategori secara manual dan wajib evaluasi manual.",
  unavailable: "Pilih kategori secara manual.",
};

function formatSafetySources(summary?: VisualSafetySummary): string {
  if (!summary || summary.sources.length === 0) {
    return "Skrining visual: model klasifikasi 5 kategori lokal.";
  }
  const hasGemini = summary.sources.includes("gemini_vision");
  const hasOnnx = summary.sources.includes("onnx_safety_v1");
  if (hasGemini && hasOnnx) {
    return "Skrining B3 visual aktif: Gemini Vision + ONNX Safety Screening.";
  }
  if (hasGemini) {
    return "Skrining B3 visual aktif: Gemini Vision.";
  }
  return "Skrining B3 visual aktif: ONNX Safety Screening lokal (baterai, limbah medis, dan objek di luar kategori).";
}

export function MaterialAnalysisCard({
  state,
  onConfirm,
  onRetry,
  safetyStatus,
  blockedReasons = [],
  categoryLocked,
}: {
  state: AnalysisState;
  onConfirm: (category: SellerCategory) => void;
  onRetry: () => void;
  safetyStatus?: "blocked" | "needs_review" | "eligible";
  blockedReasons?: readonly string[];
  categoryLocked: boolean;
}) {
  const result = "scores" in state ? state : null;
  const visualSafetySummary =
    "visualSafetySummary" in state ? state.visualSafetySummary : undefined;
  const decision = result ? assessClassification(result) : null;
  const uncertain = decision?.status === "needs_review";
  const inconsistent = result?.consistency === "inconsistent";
  const uncertainPhoto = result?.consistency === "uncertain_photo";
  const partialError = result?.consistency === "partial_error";
  const isVisualHazard = visualSafetySummary?.verdict === "hazardous_b3";
  const isVisualUnsupported = visualSafetySummary?.verdict === "uncertain_or_unsupported";
  const photoCount = result?.photoCount ?? ("photoCount" in state ? (state.photoCount ?? 1) : 1);
  const photoEntries =
    "photoAnalyses" in state ? (state.photoAnalyses ?? []) : [];

  const isBusy = state.status === "loading_model" || state.status === "analyzing";
  const isRed = !isBusy && (safetyStatus === "blocked" || isVisualHazard);
  const isYellow =
    !isRed &&
    !isBusy &&
    (uncertain ||
      state.status === "error" ||
      inconsistent ||
      uncertainPhoto ||
      isVisualUnsupported ||
      partialError);
  const isGreen = !isRed && !isYellow && !isBusy && result !== null;

  const statusMessage =
    "progressText" in state && state.progressText
      ? state.progressText
      : isRed
        ? "Terindikasi bahan berbahaya / B3. Pengajuan ditahan dan tidak boleh dipublikasikan."
        : isVisualUnsupported && !result
          ? "Objek pada foto tidak terdeteksi pasti dalam 5 kategori SABER. Wajib evaluasi manual oleh admin."
          : messages[decision?.status ?? state.status];

  const mergedBlockedReasons = Array.from(
    new Set([
      ...blockedReasons,
      ...(isVisualHazard ? (visualSafetySummary?.reasons ?? []) : []),
    ]),
  );

  const showPerPhotoList =
    photoEntries.length > 1 ||
    photoEntries.some((entry) => Boolean(entry.visualSafety?.detectedObject));

  return (
    <section
      className="space-y-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700"
      aria-labelledby="analysis-heading"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="analysis-heading" className="font-semibold">
          Analisis material & skrining B3 AI
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {isRed && (
            <span className="rounded-md border border-red-400 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-900 dark:border-red-700 dark:bg-red-950/60 dark:text-red-100">
              Merah: Berbahaya / B3
            </span>
          )}
          {isYellow && (
            <span className="rounded-md border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-100">
              Kuning: Wajib Evaluasi Manual
            </span>
          )}
          {isGreen && (
            <span className="rounded-md border border-emerald-400 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-100">
              Hijau: Terdeteksi Aman Awal
            </span>
          )}
          {photoCount > 1 && (result || isRed) && (
            <span className="rounded-md border border-zinc-400 px-2 py-0.5 text-xs font-medium dark:border-zinc-600">
              Gabungan {photoCount} foto
            </span>
          )}
        </div>
      </div>

      <p role="status" className="text-sm">
        {statusMessage}
      </p>

      {isRed ? (
        <div
          role="alert"
          className="space-y-1.5 rounded-lg border border-red-400 bg-red-50 p-3 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
        >
          <p className="font-semibold">
            Terindikasi bahan berbahaya / B3 (Diblokir)
          </p>
          <p className="text-xs">
            Pengajuan ditahan karena AI visual atau keterangan mendeteksi B3 atau salah satu dari 6 daftar larangan SABER. Material berbahaya tidak boleh dipublikasikan.
          </p>
          {mergedBlockedReasons.length > 0 && (
            <ul className="list-disc pl-4 text-xs">
              {mergedBlockedReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-xs text-zinc-700 dark:text-zinc-300">
          {formatSafetySources(visualSafetySummary)} Hasil AI bersifat skrining awal; keputusan akhir tetap pada pemeriksaan admin dan deklarasi penjual.
        </p>
      )}

      {!isRed && inconsistent && result && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
        >
          <p className="font-semibold">
            Ketidaksesuaian kategori terdeteksi antar foto (Wajib evaluasi manual)
          </p>
          <p className="text-xs">
            Model mendeteksi kategori berbeda antar foto (
            {(result.disagreedCategories ?? []).map((c) => categoryNames[c]).join(", ")}). Kategori tidak diisi otomatis dan admin wajib memeriksa seluruh galeri foto.
          </p>
        </div>
      )}

      {!isRed && !inconsistent && (uncertainPhoto || isVisualUnsupported) && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
        >
          <p className="font-semibold">
            Ada foto yang tidak terdeteksi pasti atau di luar 5 kategori (Wajib evaluasi manual)
          </p>
          {isVisualUnsupported && (visualSafetySummary?.reasons.length ?? 0) > 0 ? (
            <ul className="list-disc pl-4 text-xs">
              {visualSafetySummary?.reasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs">
              {(result?.uncertainPhotoIndices ?? []).length > 0
                ? `${(result?.uncertainPhotoIndices ?? []).map((idx) => `Foto ${idx + 1}`).join(", ")} memiliki skor rendah atau meragukan (bisa jadi benda di luar 5 kategori atau foto kurang jelas).`
                : "Foto memiliki skor rendah atau meragukan."}{" "}
              Kategori tidak diisi otomatis dan wajib diperiksa manual oleh admin.
            </p>
          )}
        </div>
      )}

      {!isRed && partialError && !isVisualUnsupported && (
        <p
          role="alert"
          className="rounded-lg border border-amber-400 bg-amber-50 p-2.5 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
        >
          Sebagian foto gagal dianalisis AI. Kategori tidak diisi otomatis dan admin wajib meninjau seluruh galeri foto.
        </p>
      )}

      {isGreen && (
        <p className="rounded-lg border border-emerald-400 bg-emerald-50 p-2.5 text-xs text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100">
          {safetyStatus === "eligible"
            ? "Semua foto terdeteksi konsisten dan lolos skrining B3 visual maupun teks. Indikator admin akan tampil Aman jika bukti tetap lengkap."
            : "Foto terdeteksi konsisten dan tidak ada tanda B3 visual. Lengkapi deklarasi risiko, waktu produksi, dan detail kondisi agar indikator admin berstatus Aman."}
        </p>
      )}

      {showPerPhotoList && (
        <details open={isRed || inconsistent || uncertainPhoto || isVisualUnsupported || partialError}>
          <summary className="text-sm font-medium">
            Lihat hasil AI & skrining visual per foto ({photoEntries.length} foto)
          </summary>
          <ul className="mt-2 space-y-1.5 text-xs">
            {photoEntries.map((entry) => {
              const visualVerdict = entry.visualSafety?.verdict;
              const entryHazard = visualVerdict === "hazardous_b3";
              const entryUnsupported = visualVerdict === "uncertain_or_unsupported";
              const differs =
                result !== null &&
                entry.status !== "error" &&
                entry.predictedCategory !== result.predictedCategory;
              const entryUncertain = entry.status === "needs_review";
              const flaggedYellow =
                !entryHazard && (entry.status === "error" || differs || entryUncertain || entryUnsupported);
              const detectedObj = entry.visualSafety?.detectedObject;
              return (
                <li
                  key={`${entry.photoIndex}-${entry.photoLabel}`}
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 ${
                    entryHazard
                      ? "border-red-400 bg-red-50 text-red-900 dark:border-red-700 dark:bg-red-950/50 dark:text-red-100"
                      : flaggedYellow
                        ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
                        : "border-emerald-300 bg-emerald-50 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-100"
                  }`}
                >
                  <span className="font-medium">
                    {entry.photoLabel}
                    {detectedObj ? ` (${detectedObj})` : ""}
                  </span>
                  <span>
                    {entryHazard
                      ? "Merah: Terindikasi B3 / Berbahaya"
                      : entryUnsupported
                        ? "Kuning: Di luar 5 kategori / tidak pasti · Wajib evaluasi manual"
                        : entry.status === "error"
                          ? `Tidak terdeteksi (${entry.code}) · Wajib evaluasi manual`
                          : entryUncertain
                            ? `Tidak terdeteksi pasti (${categoryNames[entry.predictedCategory]} ${(entry.confidence * 100).toFixed(1)}%) · Wajib evaluasi manual`
                            : `${categoryNames[entry.predictedCategory]} (${(entry.confidence * 100).toFixed(1)}%)${differs ? " · Berbeda dari foto lain" : " · Terdeteksi"}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      {result && (
        <div className="space-y-2 text-sm">
          {!isRed && (
            <>
              <p>
                {uncertain ? "Perkiraan teratas (belum terdeteksi pasti)" : "Kategori yang disarankan"}{" "}
                <strong>{categoryNames[result.predictedCategory]}</strong>
              </p>
              {uncertain && !inconsistent && !uncertainPhoto && !isVisualUnsupported && !partialError && (
                <p>
                  {decision?.reason === "similar_scores"
                    ? "Skor kategori terlalu mirip sehingga tidak terdeteksi pasti. Kategori tidak diisi otomatis."
                    : "Skor terlalu rendah sehingga tidak terdeteksi pasti. Kategori tidak diisi otomatis."}{" "}
                  Wajib evaluasi manual oleh admin atau unggah foto yang lebih jelas.
                </p>
              )}
              <p>
                Keyakinan klasifikasi{photoCount > 1 ? ` (rata-rata ${photoCount} foto)` : ""}{" "}
                <strong>{(result.confidence * 100).toFixed(1)}%</strong>
              </p>
            </>
          )}

          {!isRed && (
            <details>
              <summary>Lihat skor rata-rata per kategori</summary>
              <dl className="mt-1 grid grid-cols-2 gap-x-4">
                {result.scores.map(({ category, confidence }) => (
                  <div key={category} className="flex flex-wrap justify-between gap-x-2">
                    <dt>{categoryNames[category]}</dt>
                    <dd>{(confidence * 100).toFixed(1)}%</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}

          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            {result.provider === "gemini"
              ? `Gemini Vision (${result.inferenceMs.toFixed(0)} ms)`
              : `ONNX (${result.provider.toUpperCase()}, ${result.inferenceMs.toFixed(0)} ms)`}
            {result.provider !== "gemini" && visualSafetySummary?.sources.includes("gemini_vision")
              ? " + Gemini Vision"
              : ""}
            {visualSafetySummary?.sources.includes("onnx_safety_v1") ? " + ONNX Safety Screening" : ""}
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            {!isRed && !categoryLocked && !inconsistent && !uncertainPhoto && !isVisualUnsupported && (
              <button
                type="button"
                className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
                onClick={() => onConfirm(result.predictedCategory)}
              >
                Konfirmasi saran AI
              </button>
            )}
            <button
              type="button"
              className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
              onClick={onRetry}
            >
              Analisis ulang{photoCount > 1 ? ` (${photoCount} foto)` : ""}
            </button>
          </div>
        </div>
      )}

      {!result && state.status === "error" && (
        <button
          type="button"
          className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
          onClick={onRetry}
        >
          Analisis ulang
        </button>
      )}

      {!categoryLocked && !isRed && (
        <button
          type="button"
          className="min-h-11 rounded-lg border border-zinc-500 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
          onClick={() => onConfirm("unknown")}
        >
          Tidak sesuai kategori / belum diketahui
        </button>
      )}
    </section>
  );
}

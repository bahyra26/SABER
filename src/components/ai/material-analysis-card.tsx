import { categoryNames, type SellerCategory } from "@/lib/materials";
import type { MaterialAnalysis } from "@/lib/ai";
import { assessClassification } from "@/lib/ai/classification-policy";

export type AnalysisState = MaterialAnalysis | { status: "idle" | "loading_model" | "analyzing" | "unavailable" };

const messages = {
  idle: "Pilih foto untuk memulai analisis.",
  loading_model: "Memuat model di perangkat…",
  analyzing: "Sedang menganalisis foto…",
  needs_review: "Perlu pemeriksaan manual.",
  completed: "Periksa kategori sebelum mengirim.",
  error: "Analisis belum berhasil. Pilih kategori secara manual atau analisis ulang.",
  unavailable: "Pilih kategori secara manual.",
};

export function MaterialAnalysisCard({ state, onConfirm, onRetry, safetyStatus, categoryLocked }: {
  state: AnalysisState;
  onConfirm: (category: SellerCategory) => void;
  onRetry: () => void;
  safetyStatus?: "blocked" | "needs_review" | "eligible";
  categoryLocked: boolean;
}) {
  const result = "scores" in state ? state : null;
  const decision = result ? assessClassification(result) : null;
  const uncertain = decision?.status === "needs_review";
  return (
    <section className="space-y-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700" aria-labelledby="analysis-heading">
      <h2 id="analysis-heading" className="font-semibold">Analisis material AI</h2>
      <p role="status" className="text-sm">{messages[decision?.status ?? state.status]}</p>
      {safetyStatus === "blocked" ? (
        <p role="alert" className="text-sm font-medium">Pengajuan ditahan karena ada bahan terlarang atau risiko yang memblokir. Simpan draf dan periksa deklarasi risiko bersama admin.</p>
      ) : (
        <p className="text-sm">Foto ini belum diperiksa untuk B3 atau kontaminasi. Lengkapi deklarasi risiko; bahan yang dicurigai perlu diperiksa admin.</p>
      )}
      {result && (
        <div className="space-y-2 text-sm">
          <p>{uncertain ? "Perkiraan teratas (belum dikonfirmasi)" : "Kategori yang disarankan"} <strong>{categoryNames[result.predictedCategory]}</strong></p>
          {uncertain && (
            <p>{decision?.reason === "similar_scores"
              ? "Skor kategori terlalu mirip. Kategori tidak diisi otomatis."
              : "Hasil belum cukup pasti. Kategori tidak diisi otomatis."} Unggah foto satu bahan dengan lebih jelas atau pilih kategori setelah memeriksa bahan.</p>
          )}
          <p>Keyakinan klasifikasi <strong>{(result.confidence * 100).toFixed(1)}%</strong></p>
          <details>
            <summary className="cursor-pointer">Lihat skor per kategori</summary>
            <dl className="mt-1 grid grid-cols-2 gap-x-4">
              {result.scores.map(({ category, confidence }) => (
                <div key={category} className="flex flex-wrap justify-between gap-x-2">
                  <dt>{categoryNames[category]}</dt><dd>{(confidence * 100).toFixed(1)}%</dd>
                </div>
              ))}
            </dl>
          </details>
          <p className="text-zinc-600 dark:text-zinc-400">
            Model eksperimental · {result.provider.toUpperCase()} · {result.inferenceMs.toFixed(0)} ms
          </p>
          <p className="text-zinc-600 dark:text-zinc-400">Skor ini memperkirakan kategori saja. Nilai keamanan dan kelayakan secara terpisah.</p>
          {safetyStatus !== "blocked" && !categoryLocked && <button type="button" className="rounded-lg border border-zinc-500 px-3 py-2 font-medium"
            onClick={() => onConfirm(result.predictedCategory)}>Konfirmasi saran AI</button>
          }
        </div>
      )}
      {(result || state.status === "error") && (
        <button type="button" className="rounded-lg border border-zinc-500 px-3 py-2 text-sm font-medium"
          onClick={onRetry}>Analisis ulang</button>
      )}
      <p className="text-sm">Model hanya membandingkan lima kategori. Skor tinggi juga bisa muncul pada benda di luar kategori tersebut.</p>
      {!categoryLocked && <button type="button" className="rounded-lg border border-zinc-500 px-3 py-2 text-sm font-medium"
        onClick={() => onConfirm("unknown")}>Tidak sesuai kategori / belum diketahui</button>
      }
    </section>
  );
}

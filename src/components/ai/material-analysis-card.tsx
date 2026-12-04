import { categoryNames, type SellerCategory } from "@/lib/materials";
import type { MaterialAnalysis } from "@/lib/ai";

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

export function MaterialAnalysisCard({ state, onConfirm, onRetry }: {
  state: AnalysisState;
  onConfirm: (category: SellerCategory) => void;
  onRetry: () => void;
}) {
  const result = "scores" in state ? state : null;
  return (
    <section className="space-y-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700" aria-labelledby="analysis-heading">
      <h2 id="analysis-heading" className="font-semibold">Analisis material AI</h2>
      <p role="status" className="text-sm">{messages[state.status]}</p>
      {result && (
        <div className="space-y-2 text-sm">
          <p>Kategori yang disarankan <strong>{categoryNames[result.predictedCategory]}</strong></p>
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
          <button type="button" className="rounded-lg border border-zinc-500 px-3 py-2 font-medium"
            onClick={() => onConfirm(result.predictedCategory)}>Konfirmasi saran AI</button>
        </div>
      )}
      {state.status === "error" && (
        <button type="button" className="rounded-lg border border-zinc-500 px-3 py-2 text-sm font-medium"
          onClick={onRetry}>Analisis ulang</button>
      )}
    </section>
  );
}

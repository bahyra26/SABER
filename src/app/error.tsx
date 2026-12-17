"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[SABER UI Error]", error.digest ?? error.message);
  }, [error]);

  return (
    <main className="min-h-[70vh] flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full rounded-2xl border border-stone-200 bg-white p-8 shadow-sm text-center space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
          SABER — Gangguan Sementara
        </p>
        <h1 className="text-2xl font-bold text-stone-900">
          Terjadi kesalahan saat memuat halaman
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          Permintaan Anda tidak dapat diproses saat ini. Silakan muat ulang atau kembali ke katalog utama.
        </p>
        {error.digest && (
          <p className="text-xs font-mono text-stone-400">Kode referensi: {error.digest}</p>
        )}
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
          >
            Coba Lagi
          </button>
          <Link
            href="/buyer/marketplace"
            className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50 transition-colors"
          >
            Ke Katalog
          </Link>
        </div>
      </div>
    </main>
  );
}

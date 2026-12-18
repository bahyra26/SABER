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
    <main className="flex min-h-[75vh] items-center justify-center bg-[#fbf7e8] px-6 py-16 text-[#24231d]">
      <div className="w-full max-w-md space-y-4 rounded-[28px] border border-[#e5e2d7] bg-white p-8 text-center shadow-[0_18px_45px_-20px_rgba(36,35,29,0.14)]">
        <p className="text-xs font-semibold tracking-wider text-[#80651f] uppercase">
          SABER: Gangguan Sementara
        </p>
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold text-[#24231d]">
          Terjadi kesalahan saat memuat halaman
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          Permintaan Anda tidak dapat diproses saat ini. Silakan muat ulang atau kembali ke katalog utama.
        </p>
        {error.digest && (
          <p className="font-mono text-xs text-[#75736c]">Kode referensi: {error.digest}</p>
        )}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            Coba Lagi
          </button>
          <Link
            href="/buyer/marketplace"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2.5 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Ke Katalog
          </Link>
        </div>
      </div>
    </main>
  );
}

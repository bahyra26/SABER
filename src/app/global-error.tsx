"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="id">
      <body className="min-h-screen flex items-center justify-center bg-[#fbf7e8] text-[#24231d] px-6">
        <div className="max-w-md w-full rounded-[26px] border border-[#e5e2d7] bg-white p-8 shadow-[0_18px_45px_-20px_rgba(36,35,29,0.14)] text-center space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-[#807d4a]">
            SABER (Sisa Bermanfaat)
          </p>
          <h1 className="text-2xl font-bold text-[#24231d]">Sistem sedang mengalami kendala</h1>
          <p className="text-sm text-[#5c5a52]">
            Mohon maaf atas ketidaknyamanan ini. Muat ulang halaman untuk mencoba kembali.
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-[#89877f]">Ref: {error.digest}</p>
          )}
          <button
            type="button"
            onClick={reset}
            className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#807d4a] px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            Muat Ulang
          </button>
        </div>
      </body>
    </html>
  );
}

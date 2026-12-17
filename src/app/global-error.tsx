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
      <body className="min-h-screen flex items-center justify-center bg-stone-50 text-stone-900 px-6">
        <div className="max-w-md w-full rounded-2xl border border-stone-200 bg-white p-8 shadow-sm text-center space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
            SABER (Sisa Bermanfaat)
          </p>
          <h1 className="text-2xl font-bold">Sistem sedang mengalami kendala</h1>
          <p className="text-sm text-stone-600">
            Mohon maaf atas ketidaknyamanan ini. Muat ulang halaman untuk mencoba kembali.
          </p>
          {error.digest && (
            <p className="text-xs font-mono text-stone-400">Ref: {error.digest}</p>
          )}
          <button
            type="button"
            onClick={reset}
            className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
          >
            Muat Ulang
          </button>
        </div>
      </body>
    </html>
  );
}

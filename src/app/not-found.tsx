import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-[70vh] flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full rounded-2xl border border-stone-200 bg-white p-8 shadow-sm text-center space-y-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
          404 — Tidak Ditemukan
        </p>
        <h1 className="text-2xl font-bold text-stone-900">
          Halaman tidak ditemukan
        </h1>
        <p className="text-sm text-stone-600 leading-relaxed">
          Tautan yang Anda buka mungkin sudah berubah atau bahan sudah tidak tersedia.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/buyer/marketplace"
            className="rounded-lg bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 transition-colors"
          >
            Jelajahi Katalog
          </Link>
          <Link
            href="/"
            className="rounded-lg border border-stone-300 px-4 py-2.5 text-sm font-semibold text-stone-700 hover:bg-stone-50 transition-colors"
          >
            Beranda
          </Link>
        </div>
      </div>
    </main>
  );
}

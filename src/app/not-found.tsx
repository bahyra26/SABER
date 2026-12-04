import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main lang="id" className="mx-auto my-16 w-full max-w-lg px-4">
      <section className="space-y-4 rounded-xl border border-zinc-300 p-6 text-center dark:border-zinc-700">
        <p className="font-mono text-sm text-zinc-500">404</p>
        <h1 className="text-2xl font-semibold">Halaman tidak ditemukan</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Rute yang Anda buka tidak tersedia atau tidak dapat diakses di lingkungan ini.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            href="/login"
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
          >
            Kembali ke Halaman Masuk
          </Link>
        </div>
      </section>
    </main>
  );
}

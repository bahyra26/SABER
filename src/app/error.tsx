"use client";

import Link from "next/link";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  void error;
  return (
    <main lang="id" className="mx-auto my-16 w-full max-w-lg px-4">
      <section role="alert" className="space-y-4 rounded-xl border border-red-300 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950/30">
        <h1 className="text-xl font-semibold text-red-900 dark:text-red-200">
          Terjadi gangguan pada halaman
        </h1>
        <p className="text-sm text-red-800 dark:text-red-300">
          Silakan muat ulang tampilan ini atau kembali ke halaman masuk.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
          >
            Coba Lagi
          </button>
          <Link href="/login" className="rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium">
            Ke Halaman Masuk
          </Link>
        </div>
      </section>
    </main>
  );
}

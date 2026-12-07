import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { HomeHeader } from "@/components/home/home-header";
import { HomeSessionBar } from "@/components/home/home-session-bar";
import {
  categoryNames,
  materialCategories,
  type MaterialCategory,
} from "@/lib/materials";

export const metadata: Metadata = {
  title: "SABER (Sisa Bermanfaat): Beranda Bahan Sisa Produksi UMKM",
  description:
    "Platform penyaluran bahan sisa produksi UMKM yang terverifikasi untuk pengrajin dan pembeli lokal.",
};

const categoryDetails: Record<
  MaterialCategory,
  { handling: string; examples: string }
> = {
  textile: {
    handling: "Kering, tahan lama",
    examples: "Potongan kain perca, sisa benang, atau gulungan kain dari usaha konveksi dan jahit.",
  },
  wood: {
    handling: "Kering, tahan lama",
    examples: "Potongan kayu solid, serbuk gergaji bersih, dan sisa papan dari bengkel mebel.",
  },
  plastic: {
    handling: "Kering, tahan lama",
    examples: "Potongan plastik produksi dan kemasan bersih yang bukan bekas bahan berbahaya.",
  },
  paper: {
    handling: "Kering, tahan lama",
    examples: "Kardus layak pakai dan sisa potongan kertas bersih dari percetakan atau gudang UMKM.",
  },
  organic: {
    handling: "Cepat rusak, khusus lokal satu kota",
    examples: "Bahan organik non-konsumsi seperti ampas kopi atau kulit buah segar untuk kompos.",
  },
};

export default function HomePage() {
  return (
    <div lang="id" className="flex min-h-full flex-1 flex-col bg-background text-foreground">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-background"
      >
        Langsung ke konten utama
      </a>

      <HomeHeader />

      <main
        id="konten-utama"
        className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-10 px-4 py-8 sm:gap-12 sm:px-6 sm:py-12"
      >
        <section aria-labelledby="hero-heading" className="space-y-6">
          <div className="max-w-3xl space-y-3">
            <h1
              id="hero-heading"
              className="text-2xl font-semibold tracking-tight sm:text-3xl lg:text-4xl"
            >
              Penyaluran bahan sisa produksi UMKM untuk diolah ulang
            </h1>
            <p className="text-sm leading-relaxed text-zinc-700 sm:text-base dark:text-zinc-300">
              SABER (Sisa Bermanfaat) mempertemukan pelaku UMKM yang memiliki bahan sisa produksi layak pakai dengan pengrajin dan pembeli lokal. Setiap pengajuan bahan melalui klasifikasi awal, deklarasi bebas bahan terlarang oleh penjual, serta peninjauan admin sebelum tayang.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-foreground px-5 py-2.5 text-sm font-medium text-background transition-opacity hover:opacity-90 active:opacity-80 motion-reduce:transition-none"
            >
              Login (Masuk Pembeli)
            </Link>
            <Link
              href="/register/buyer"
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
            >
              Sign Up (Daftar Pembeli)
            </Link>
          </div>

          <Suspense
            fallback={
              <div
                role="status"
                aria-live="polite"
                className="min-h-20 rounded-lg border border-zinc-300 bg-zinc-50 p-4 text-sm text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
              >
                Memeriksa status sesi akun Anda...
              </div>
            }
          >
            <HomeSessionBar />
          </Suspense>
        </section>

        <section
          id="tentang"
          aria-labelledby="tentang-heading"
          className="space-y-4 border-t border-zinc-300 pt-8 dark:border-zinc-700"
        >
          <h2 id="tentang-heading" className="text-xl font-semibold tracking-tight">
            Cara kerja dan aturan keamanan
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-6">
            <div className="space-y-2 rounded-lg border border-zinc-300 p-5 dark:border-zinc-700">
              <h3 className="text-base font-semibold">Pemeriksaan sebelum tayang</h3>
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                Penjual mengunggah foto, jumlah, harga, dan waktu bahan dihasilkan, lalu menandatangani deklarasi bebas bahan terlarang. Admin meninjau kecocokan data dan kondisi fisik sebelum listing masuk ke katalog pembeli beserta rekomendasi ide upcycling.
              </p>
            </div>
            <div className="space-y-2 rounded-lg border border-zinc-300 p-5 dark:border-zinc-700">
              <h3 className="text-base font-semibold">Daftar larangan dan masa tayang</h3>
              <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                Platform menolak bahan kimia berbahaya (B3), limbah medis, bahan busuk berat atau berjamur, benda tajam belum dipisah, bekas kemasan bahan berbahaya, dan barang terlarang hukum. Masa tayang dihitung otomatis sejak unggah, dan bahan cepat rusak hanya tersedia untuk ambil langsung atau kurir lokal satu kota.
              </p>
            </div>
          </div>
        </section>

        <section
          id="kategori"
          aria-labelledby="kategori-heading"
          className="space-y-4 border-t border-zinc-300 pt-8 dark:border-zinc-700"
        >
          <div className="space-y-1">
            <h2 id="kategori-heading" className="text-xl font-semibold tracking-tight">
              Lima kategori bahan sisa produksi
            </h2>
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Setiap kategori mengikuti aturan masa tayang dan pengiriman sesuai sifat bahannya.
            </p>
          </div>

          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {materialCategories.map((category) => {
              const info = categoryDetails[category];
              return (
                <li
                  key={category}
                  className="flex flex-col justify-between gap-3 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700"
                >
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold">{categoryNames[category]}</h3>
                    <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
                      {info.examples}
                    </p>
                  </div>
                  <p className="font-mono text-xs text-zinc-600 dark:text-zinc-400">
                    {info.handling}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>

        <section
          id="akses"
          aria-labelledby="akses-heading"
          className="space-y-4 border-t border-zinc-300 pt-8 dark:border-zinc-700"
        >
          <div className="space-y-1">
            <h2 id="akses-heading" className="text-xl font-semibold tracking-tight">
              Akses sesuai peran
            </h2>
            <p className="text-sm text-zinc-700 dark:text-zinc-300">
              Setiap pengguna memulai dari akun Pembeli (Buyer). Setiap Penjual sudah pasti Pembeli, sedangkan Pembeli belum tentu Penjual sampai memverifikasi akun dan mendaftarkan tokonya.
            </p>
          </div>

          <div className="divide-y divide-zinc-300 rounded-lg border border-zinc-300 dark:divide-zinc-700 dark:border-zinc-700">
            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="space-y-1">
                <h3 className="text-base font-semibold">1. Pembeli & Pengrajin (Akses Utama)</h3>
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  Semua pengguna masuk atau mendaftar sebagai Pembeli terlebih dahulu untuk mencari bahan sisa aktif satu kota, melihat panduan upcycling, dan membuat pesanan.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Link
                  href="/register/buyer"
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                >
                  Sign Up
                </Link>
                <Link
                  href="/login"
                  className="inline-flex min-h-11 items-center justify-center rounded-md px-3 py-2 text-sm font-medium underline underline-offset-4 hover:opacity-80"
                >
                  Login
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="space-y-1">
                <h3 className="text-base font-semibold">2. Penjual UMKM (Aktivasi dari Akun Pembeli)</h3>
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  Setelah masuk sebagai Pembeli, lakukan verifikasi login ulang dan lengkapi nama toko, jenis usaha, serta titik pickup untuk menyalurkan bahan sisa produksi.
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Link
                  href="/register/seller"
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                >
                  Verifikasi & Jadi Penjual
                </Link>
              </div>
            </div>

            <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="space-y-1">
                <h3 className="text-base font-semibold">3. Admin & Moderator</h3>
                <p className="text-sm text-zinc-700 dark:text-zinc-300">
                  Tinjau antrean verifikasi material, pantau pesanan, dan kelola kebijakan keamanan.
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <Link
                  href="/admin/login"
                  className="inline-flex min-h-11 items-center justify-center rounded-md border border-zinc-500 px-3.5 py-2 text-sm font-medium text-foreground transition-colors hover:bg-zinc-100 active:bg-zinc-200 motion-reduce:transition-none dark:border-zinc-400 dark:hover:bg-zinc-800 dark:active:bg-zinc-700"
                >
                  Masuk Admin
                </Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-300 bg-background dark:border-zinc-700">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-6 text-sm sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="space-y-1">
            <p className="font-semibold text-foreground">SABER (Sisa Bermanfaat)</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Tahap prototipe: pembayaran berjalan dalam mode simulasi tanpa transfer uang nyata.
            </p>
          </div>
          <nav aria-label="Tautan Bawah" className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Login
            </Link>
            <Link
              href="/register/buyer"
              className="inline-flex min-h-11 items-center text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Sign Up
            </Link>
            <Link
              href="/register/seller"
              className="inline-flex min-h-11 items-center text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Jadi Penjual
            </Link>
            <Link
              href="/admin/login"
              className="inline-flex min-h-11 items-center text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Masuk Admin
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

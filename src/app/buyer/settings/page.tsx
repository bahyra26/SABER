"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";

export default function BuyerSettingsPage() {
  const router = useRouter();
  const { api, sessionUser, sellerSessionVerified, isMock } = useApp();

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/login");
  }

  const isSeller = sessionUser?.role === "seller";

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Pengaturan Akun Pembeli" description="Pengelolaan profil, akses mode Penjual, dan sesi akun." />

      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Akun masuk</p>
          <p className="font-medium">
            {sessionUser?.name} ({sessionUser?.email})
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/buyer/profile"
            className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 font-medium dark:border-zinc-400"
          >
            Edit Profil & Alamat
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 font-medium text-background"
          >
            Keluar
          </button>
        </div>

        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          {isMock
            ? "Fitur ganti kata sandi akan tersedia setelah penyedia autentikasi nyata terpasang."
            : "Pengaturan akun mengikuti penyedia autentikasi aktif."}
        </p>
      </section>

      <section className="space-y-3 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Mode Penjual (UMKM)</h2>
          <p className="text-zinc-600 dark:text-zinc-400">
            {isSeller
              ? `Akun Pembeli Anda sudah terhubung dengan toko ${sessionUser?.businessName || "UMKM"}. Verifikasi ulang akun Pembeli untuk masuk ke dashboard Penjual.`
              : "Ingin menyalurkan bahan sisa produksi UMKM? Verifikasi ulang akun Pembeli Anda dan isi nama toko untuk mengaktifkan peran Penjual."}
          </p>
        </div>
        <Link
          href={isSeller && sellerSessionVerified ? "/seller/dashboard" : "/register/seller"}
          className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 font-medium text-background"
        >
          {isSeller
            ? sellerSessionVerified
              ? "Buka Dashboard Penjual"
              : "Verifikasi & Masuk Mode Penjual"
            : "Daftar & Aktifkan Toko Penjual"}
        </Link>
      </section>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";

export default function SellerSettingsPage() {
  const router = useRouter();
  const { api, sessionUser, isMock } = useApp();

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Pengaturan Penjual" description="Pengelolaan akun dan sesi penjual." />

      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">Akun masuk</p>
          <p className="font-medium">
            {sessionUser?.name} ({sessionUser?.email})
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/seller/profile"
            className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 font-medium dark:border-zinc-400"
          >
            Edit Profil UMKM
          </Link>
          <Link
            href="/buyer/marketplace"
            className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 font-medium dark:border-zinc-400"
          >
            Kembali ke Mode Pembeli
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
            ? "Pengaturan ubah kata sandi nyata menunggu integrasi penyedia autentikasi backend."
            : "Pengaturan keamanan mengikuti penyedia autentikasi yang dikonfigurasi."}
        </p>
      </section>
    </div>
  );
}

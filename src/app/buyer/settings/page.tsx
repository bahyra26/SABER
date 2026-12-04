"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";

export default function BuyerSettingsPage() {
  const router = useRouter();
  const { api, sessionUser, isMock } = useApp();

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/login");
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Pengaturan Akun Pembeli" description="Pengelolaan profil dan sesi pembeli." />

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
            className="rounded-lg border border-zinc-400 px-4 py-2 font-medium"
          >
            Edit Profil & Alamat
          </Link>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="rounded-lg bg-foreground px-4 py-2 font-medium text-background"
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
    </div>
  );
}

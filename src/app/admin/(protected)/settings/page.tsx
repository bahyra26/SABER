"use client";

import { useRouter } from "next/navigation";
import { Badge, PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";

export default function AdminSettingsPage() {
  const router = useRouter();
  const { api, sessionUser } = useApp();

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/admin/login");
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Pengaturan Admin"
        description="Placeholder P2 untuk konfigurasi panel admin."
      />
      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <Badge tone="neutral">Prioritas P2 — Belum Aktif</Badge>
        <p>
          Masuk sebagai <strong>{sessionUser?.name}</strong> ({sessionUser?.email}). Pengaturan lanjutan admin (manajemen allowlist moderator & parameter global) dikelola langsung melalui environment server Convex.
        </p>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="rounded-lg bg-foreground px-4 py-2 font-medium text-background"
        >
          Keluar
        </button>
      </section>
    </div>
  );
}

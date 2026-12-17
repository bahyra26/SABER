"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge, ErrorState, PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

export default function AdminSettingsPage() {
  const router = useRouter();
  const { api, mode, sessionUser } = useApp();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setNotice("");

    if (newPassword.length < 8) {
      setError({ code: "VALIDATION", message: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setError({ code: "VALIDATION", message: "Konfirmasi kata sandi baru tidak cocok." });
      return;
    }

    setBusy(true);
    try {
      await api.auth.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Kata sandi admin berhasil diperbarui.");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/admin/login");
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Pengaturan Akun & Keamanan Admin"
        description="Kelola kredensial admin SABER dan tinjau status perlindungan sistem."
      />

      {error && <ErrorState error={error} />}
      {notice && (
        <p
          role="status"
          className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm font-medium text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          {notice}
        </p>
      )}

      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold">Profil Sesi Admin</h2>
          <Badge tone={mode === "real" ? "success" : "warning"}>
            {mode === "real" ? "Convex Cloud (Real)" : "Mode Mock Demo"}
          </Badge>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Nama</dt>
            <dd className="font-medium">{sessionUser?.name ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Email</dt>
            <dd className="font-medium">{sessionUser?.email ?? "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Status Akun</dt>
            <dd className="font-medium capitalize">{sessionUser?.status ?? "active"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Keamanan Sesi</dt>
            <dd className="font-medium">Cookie HttpOnly + SameSite Lax</dd>
          </div>
        </dl>
      </section>

      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <h2 className="text-base font-semibold">Ubah Kata Sandi Admin</h2>
        <form onSubmit={(e) => void handleChangePassword(e)} className="space-y-3">
          <label className="block space-y-1 text-xs font-medium">
            <span>Kata Sandi Saat Ini *</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Kata Sandi Baru (minimal 8 karakter) *</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Konfirmasi Kata Sandi Baru *</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className={inputClass}
            />
          </label>
          <button
            type="submit"
            disabled={busy}
            className="min-h-11 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
          </button>
        </form>
      </section>

      <section className="space-y-3 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <h2 className="text-base font-semibold">Ringkasan Kontrol Sistem</h2>
        <ul className="list-disc space-y-1 pl-5 text-xs text-zinc-700 dark:text-zinc-300">
          <li>Moderasi manual aktif: setiap pendaftaran penjual baru dan setiap listing bahan wajib disetujui admin.</li>
          <li>Guardrail B3 aktif: daftar hitam 6 kategori berbahaya diblokir otomatis pada backend Convex dan layanan Gemini AI.</li>
          <li>Manajemen variabel rahasia (GEMINI_API_KEY, RESEND_API_KEY, ALLOW_DEMO_AUTH) dikelola melalui environment Convex Cloud &amp; Vercel.</li>
        </ul>
        <div className="pt-2">
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="min-h-11 rounded-lg border border-red-500 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
          >
            Keluar dari Panel Admin
          </button>
        </div>
      </section>
    </div>
  );
}

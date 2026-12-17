"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge, ErrorState, PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground dark:border-zinc-400";

export default function BuyerSettingsPage() {
  const router = useRouter();
  const { api, sessionUser, sellerSessionVerified, isMock } = useApp();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState<ServiceError | null>(null);

  async function handleLogout() {
    await api.auth.signOut();
    router.push("/login");
  }

  async function handleChangePassword(event: FormEvent) {
    event.preventDefault();
    if (savingPassword) return;
    if (newPassword.length < 8) {
      setPasswordError({ code: "VALIDATION", message: "Kata sandi baru minimal 8 karakter." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError({ code: "VALIDATION", message: "Konfirmasi kata sandi baru tidak sama." });
      return;
    }
    setSavingPassword(true);
    setPasswordError(null);
    setPasswordMessage("");
    try {
      await api.auth.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordMessage("Kata sandi berhasil diperbarui. Sesi perangkat lain telah dicabut.");
    } catch (err) {
      setPasswordError(toServiceError(err));
    } finally {
      setSavingPassword(false);
    }
  }

  const isSeller = sessionUser?.role === "seller";
  const emailVerified = sessionUser?.emailVerified ?? isMock;

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader title="Pengaturan Akun Pembeli" description="Pengelolaan profil, verifikasi email, keamanan kata sandi, dan akses mode Penjual." />

      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">Akun masuk</p>
            <p className="font-medium">
              {sessionUser?.name} ({sessionUser?.email})
            </p>
          </div>
          {emailVerified ? (
            <Badge tone="success">Email Terverifikasi</Badge>
          ) : (
            <Badge tone="warning">Email Belum Diverifikasi</Badge>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <Link
            href="/buyer/profile"
            className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 font-medium dark:border-zinc-400"
          >
            Edit Profil & Alamat
          </Link>
          {!emailVerified && (
            <Link
              href="/verifikasi-email"
              className="inline-flex min-h-11 items-center rounded-lg border border-amber-500 bg-amber-50 px-4 py-2 font-medium text-amber-950 dark:border-amber-600 dark:bg-amber-950/40 dark:text-amber-200"
            >
              Verifikasi Email Sekarang
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 font-medium text-background"
          >
            Keluar
          </button>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div className="space-y-1">
          <h2 className="text-base font-semibold">Ubah Kata Sandi</h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Mengubah kata sandi akan otomatis mengeluarkan sesi aktif di perangkat lain.
          </p>
        </div>

        <form onSubmit={handleChangePassword} className="space-y-3">
          <label className="block space-y-1 font-medium">
            <span>Kata sandi saat ini *</span>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className={inputClass}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 font-medium">
              <span>Kata sandi baru (min. 8 karakter) *</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1 font-medium">
              <span>Konfirmasi kata sandi baru *</span>
              <input
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className={inputClass}
              />
            </label>
          </div>
          {passwordError && <ErrorState error={passwordError} />}
          {passwordMessage && (
            <p
              role="status"
              className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              {passwordMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={savingPassword}
            className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 font-medium text-background disabled:opacity-50"
          >
            {savingPassword ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
          </button>
        </form>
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

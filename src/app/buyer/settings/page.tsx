"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge, ErrorState, PageHeader } from "@/components/shared/ui-states";
import {
  SABER_ALERT_SUCCESS,
  SABER_BTN_DARK,
  SABER_BTN_PRIMARY,
  SABER_BTN_SECONDARY,
  SABER_CARD_COMPACT,
  SABER_INPUT,
} from "@/lib/ui/saber-ui";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError } from "@/types/domain";

const inputClass = SABER_INPUT;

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

      <section className={`space-y-4 text-sm ${SABER_CARD_COMPACT}`}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-[#5c5a52]">Akun masuk</p>
            <p className="font-semibold text-[#24231d]">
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
            className={SABER_BTN_SECONDARY}
          >
            Edit Profil & Alamat
          </Link>
          {!emailVerified && (
            <Link
              href="/verifikasi-email"
              className="inline-flex min-h-11 items-center rounded-full border border-[#d4be74] bg-[#fbf4da] px-4 py-2 text-sm font-semibold text-[#5c4911] transition-colors hover:bg-[#f5e7b8]"
            >
              Verifikasi Email Sekarang
            </Link>
          )}
          <button
            type="button"
            onClick={() => void handleLogout()}
            className={SABER_BTN_DARK}
          >
            Keluar
          </button>
        </div>
      </section>

      <section className={`space-y-4 text-sm ${SABER_CARD_COMPACT}`}>
        <div className="space-y-1">
          <h2 className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">Ubah Kata Sandi</h2>
          <p className="text-xs text-[#5c5a52]">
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
              className={`${SABER_ALERT_SUCCESS} text-xs`}
            >
              {passwordMessage}
            </p>
          )}
          <button
            type="submit"
            disabled={savingPassword}
            className={SABER_BTN_PRIMARY}
          >
            {savingPassword ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
          </button>
        </form>
      </section>

      <section className={`space-y-3 text-sm ${SABER_CARD_COMPACT}`}>
        <div className="space-y-1">
          <h2 className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">Mode Penjual (UMKM)</h2>
          <p className="text-[#5c5a52]">
            {isSeller
              ? `Akun Pembeli Anda sudah terhubung dengan toko ${sessionUser?.businessName || "UMKM"}. Verifikasi ulang akun Pembeli untuk masuk ke dashboard Penjual.`
              : "Ingin menyalurkan bahan sisa produksi UMKM? Verifikasi ulang akun Pembeli Anda dan isi nama toko untuk mengaktifkan peran Penjual."}
          </p>
        </div>
        <Link
          href={isSeller && sellerSessionVerified ? "/seller/dashboard" : "/register/seller"}
          className={SABER_BTN_PRIMARY}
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

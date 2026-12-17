"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import {
  AppServiceError,
  toServiceError,
  type ServiceError,
  type UserVM,
} from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-500 bg-background px-3 py-2 text-sm text-foreground dark:border-zinc-400";

export default function RegisterSellerPage() {
  const { hydrated, sessionUser, isMock } = useApp();

  if (!hydrated) {
    return (
      <main lang="id" className="mx-auto my-12 w-full max-w-lg px-4">
        <LoadingState message="Memeriksa status akun pembeli..." />
      </main>
    );
  }

  if (!sessionUser) {
    return (
      <main lang="id" className="mx-auto my-8 w-full max-w-lg px-4 sm:my-12">
        <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/"
              className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Beranda SABER
            </Link>
            <Badge tone="warning">Wajib Akun Pembeli</Badge>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Masuk sebagai Pembeli terlebih dahulu
            </h1>
            <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              Setiap Penjual (Seller) di SABER wajib memiliki dan masuk ke akun Pembeli (Buyer) terlebih dahulu. Setelah masuk sebagai Pembeli, Anda dapat memverifikasi ulang akun dan mengisi data toko untuk menjadi Penjual.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background"
            >
              Login sebagai Pembeli
            </Link>
            <Link
              href="/register/buyer"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-500 px-4 py-2.5 text-sm font-medium dark:border-zinc-400"
            >
              Sign Up Pembeli Baru
            </Link>
          </div>
        </section>
      </main>
    );
  }

  if (sessionUser.role === "admin") {
    return (
      <main lang="id" className="mx-auto my-8 w-full max-w-lg px-4 sm:my-12">
        <section className="space-y-4 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
          <Badge tone="danger">Akses Dibatasi</Badge>
          <h1 className="text-xl font-semibold">Akun Admin tidak dapat menjadi Penjual</h1>
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            Akun yang sedang aktif adalah Admin / Moderator. Keluar terlebih dahulu lalu masuk menggunakan akun Pembeli untuk mendaftar sebagai Penjual.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/admin/dashboard"
              className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
            >
              Kembali ke Dashboard Admin
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
            >
              Beranda SABER
            </Link>
          </div>
        </section>
      </main>
    );
  }

  const buyerProfileDone =
    sessionUser.buyerProfileCompleted ??
    (sessionUser.role === "seller" ? true : sessionUser.profileCompleted);

  if (!buyerProfileDone) {
    return (
      <main lang="id" className="mx-auto my-8 w-full max-w-lg px-4 sm:my-12">
        <section className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/"
              className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              Beranda SABER
            </Link>
            <Badge tone="warning">Lengkapi Profil Pembeli</Badge>
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Selesaikan profil Pembeli dahulu
            </h1>
            <p className="text-sm leading-relaxed text-zinc-700 dark:text-zinc-300">
              Akun <strong>{sessionUser.email}</strong> belum menyelesaikan profil Pembeli. Lengkapi data domisili Pembeli terlebih dahulu sebelum memverifikasi akun dan membuka toko Penjual.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/buyer/onboarding"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background"
            >
              Lengkapi Profil Pembeli
            </Link>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-zinc-500 px-4 py-2.5 text-sm font-medium dark:border-zinc-400"
            >
              Kembali ke Area Pembeli
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return <SellerAccessForm key={sessionUser.id} user={sessionUser} isMock={isMock} />;
}

function SellerAccessForm({ user, isMock }: { user: UserVM; isMock: boolean }) {
  const router = useRouter();
  const { api } = useApp();

  const alreadyConfiguredSeller =
    user.role === "seller" &&
    Boolean(user.sellerProfileCompleted ?? user.profileCompleted) &&
    Boolean(user.businessName) &&
    (user.sellerApprovalStatus ?? "approved") === "approved";

  const isPendingApproval =
    user.role !== "seller" && user.sellerApprovalStatus === "pending";
  const isRejectedApproval =
    user.role !== "seller" && user.sellerApprovalStatus === "rejected";

  const [email, setEmail] = useState(user.email);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [businessName, setBusinessName] = useState(user.businessName ?? "");
  const [picName, setPicName] = useState(user.picName ?? user.name ?? "");
  const [businessType, setBusinessType] = useState(user.businessType ?? "");
  const [phone, setPhone] = useState(user.phone ?? "");
  const [city, setCity] = useState(user.city ?? "Surabaya");
  const [address, setAddress] = useState(user.address ?? "");
  const [pickupLocation, setPickupLocation] = useState(user.pickupLocation ?? "");
  const [operationalHours, setOperationalHours] = useState(
    user.operationalHours ?? "Senin-Sabtu 08.00-16.00 WIB",
  );
  const [description, setDescription] = useState(user.description ?? "");
  const [acceptedTerms, setAcceptedTerms] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  async function handleReverifySeller(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.auth.verifySellerSession(email, password);
      router.push("/seller/dashboard");
    } catch (err) {
      const normalized = err instanceof AppServiceError ? err : toServiceError(err);
      setError(normalized);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleActivateSeller(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    if (!acceptedTerms) {
      setError({
        code: "VALIDATION",
        message: "Anda wajib menyetujui ketentuan Penjual SABER sebelum mengaktifkan toko.",
      });
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const updated = await api.auth.activateSeller({
        email,
        password,
        businessName,
        picName,
        businessType,
        phone,
        city,
        address,
        pickupLocation,
        operationalHours,
        description,
        avatarUrl: user.avatarUrl,
      });
      if (updated.role === "seller") {
        router.push("/seller/dashboard");
      } else {
        setPassword("");
      }
    } catch (err) {
      const normalized = err instanceof AppServiceError ? err : toServiceError(err);
      setError(normalized);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main lang="id" className="mx-auto my-8 w-full max-w-2xl px-4 sm:my-12">
      <section className="space-y-6 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Link
              href="/buyer/marketplace"
              className="text-sm font-semibold text-zinc-700 underline underline-offset-4 hover:text-foreground dark:text-zinc-300 dark:hover:text-foreground"
            >
              ← Kembali ke Area Pembeli
            </Link>
            <div className="flex flex-wrap gap-1.5">
              <Badge tone="success">Akun Pembeli Terverifikasi</Badge>
              {alreadyConfiguredSeller && <Badge tone="info">Penjual Disetujui Admin</Badge>}
              {isPendingApproval && <Badge tone="warning">Menunggu Tinjauan Admin</Badge>}
              {isRejectedApproval && <Badge tone="danger">Perlu Perbaikan Data</Badge>}
              {isMock && <Badge tone="warning">DEMO / MOCK DATA</Badge>}
            </div>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight">
            {alreadyConfiguredSeller
              ? "Verifikasi Login Ulang Penjual"
              : isPendingApproval
                ? "Pengajuan Penjual Sedang Ditinjau Admin"
                : isRejectedApproval
                  ? "Perbaiki & Ajukan Ulang Toko Penjual"
                  : "Ajukan Verifikasi Akun Penjual (UMKM)"}
          </h1>
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {alreadyConfiguredSeller
              ? "Akun Pembeli Anda sudah disetujui sebagai Penjual UMKM. Silakan verifikasi ulang email dan kata sandi akun Pembeli untuk masuk ke mode Penjual."
              : isPendingApproval
                ? "Data toko UMKM Anda sudah masuk ke antrean admin SABER untuk diperiksa kelengkapannya. Setelah disetujui, Anda dapat masuk ke Dashboard Penjual."
                : "Validasi ulang akun Pembeli Anda lalu lengkapi data UMKM. Setiap pendaftar Penjual baru akan ditinjau dan disetujui terlebih dahulu oleh admin SABER."}
          </p>
        </div>

        <div className="rounded-lg border border-zinc-300 bg-zinc-50 p-4 text-sm dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-xs font-semibold uppercase tracking-wide text-zinc-600 dark:text-zinc-400">
            Identitas Pembeli Aktif
          </p>
          <p className="mt-1 font-medium text-foreground">
            {user.name} ({user.email})
          </p>
          {alreadyConfiguredSeller && (
            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
              Toko terdaftar: <strong className="text-foreground">{user.businessName}</strong>
              {user.city ? ` • ${user.city}` : ""}
              {user.pickupLocation ? ` • Pickup: ${user.pickupLocation}` : ""}
            </p>
          )}
        </div>

        {isRejectedApproval && user.sellerVerificationNote && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-200">
            <p className="font-semibold">Alasan Penolakan Admin:</p>
            <p className="mt-1">{user.sellerVerificationNote}</p>
          </div>
        )}

        {!alreadyConfiguredSeller && !isPendingApproval && user.emailVerified === false && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            <p className="font-semibold">Verifikasi email diperlukan sebelum mengajukan Penjual</p>
            <p className="mt-1">
              Selesaikan verifikasi OTP email Anda terlebih dahulu agar admin dapat memproses pengajuan toko UMKM.{" "}
              <Link href="/verifikasi-email" className="font-semibold underline underline-offset-4">
                Buka Verifikasi Email
              </Link>
            </p>
          </div>
        )}

        {isPendingApproval ? (
          <div className="space-y-4 rounded-xl border border-amber-300 bg-amber-50/40 p-5 text-sm dark:border-amber-800 dark:bg-amber-950/20">
            <p className="font-semibold text-amber-900 dark:text-amber-200">
              Ringkasan Data UMKM yang Sedang Ditinjau
            </p>
            <dl className="grid gap-3 text-xs sm:grid-cols-2">
              <div>
                <dt className="text-zinc-500">Nama UMKM</dt>
                <dd className="font-medium text-foreground">{user.businessName || "-"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Jenis Usaha</dt>
                <dd className="font-medium text-foreground">{user.businessType || "-"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Penanggung Jawab (PIC)</dt>
                <dd className="font-medium text-foreground">{user.picName || user.name}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Kontak / WhatsApp</dt>
                <dd className="font-medium text-foreground">{user.phone || "-"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Kota Usaha</dt>
                <dd className="font-medium text-foreground">{user.city || "-"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Jam Operasional</dt>
                <dd className="font-medium text-foreground">{user.operationalHours || "-"}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-zinc-500">Titik Pickup</dt>
                <dd className="font-medium text-foreground">{user.pickupLocation || "-"}</dd>
              </div>
              {user.description && (
                <div className="sm:col-span-2">
                  <dt className="text-zinc-500">Deskripsi</dt>
                  <dd className="font-medium text-foreground">{user.description}</dd>
                </div>
              )}
            </dl>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background"
              >
                Kembali ke Katalog Pembeli
              </Link>
              <Link
                href="/buyer/notifications"
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
              >
                Lihat Notifikasi
              </Link>
            </div>
          </div>
        ) : alreadyConfiguredSeller ? (
          <form onSubmit={handleReverifySeller} className="space-y-4">
            <fieldset className="space-y-4 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
              <legend className="px-1 text-sm font-semibold">
                Login Ulang Validasi Akun Pembeli
              </legend>

              <label className="block space-y-1 text-sm font-medium">
                <span>Email akun Pembeli *</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className={inputClass}
                />
              </label>

              <div className="space-y-1 text-sm font-medium">
                <label htmlFor="seller-relogin-password" className="block">
                  Kata sandi akun Pembeli *
                </label>
                <div className="flex gap-2">
                  <input
                    id="seller-relogin-password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={isMock ? "Kata sandi demo: demo1234" : "Masukkan kata sandi akun"}
                    className={inputClass}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="shrink-0 rounded-lg border border-zinc-500 px-3 py-2 text-xs font-medium dark:border-zinc-400"
                  >
                    {showPassword ? "Sembunyikan" : "Lihat"}
                  </button>
                </div>
                {isMock && (
                  <p className="text-xs font-normal text-zinc-600 dark:text-zinc-400">
                    Mode demo: gunakan kata sandi akun ini (akun bawaan memakai{" "}
                    <code className="font-mono font-semibold">demo1234</code>).
                  </p>
                )}
              </div>
            </fieldset>

            {error && <ErrorState error={error} />}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-50"
              >
                {submitting ? "Memverifikasi..." : "Verifikasi & Masuk Mode Penjual"}
              </button>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
              >
                Tetap di Area Pembeli
              </Link>
            </div>
          </form>
        ) : (
          <form onSubmit={handleActivateSeller} className="space-y-5">
            <fieldset className="space-y-4 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
              <legend className="px-1 text-sm font-semibold">
                1. Login Ulang Validasi Akun Pembeli
              </legend>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Masukkan kembali email dan kata sandi akun Pembeli Anda untuk memastikan pemilik akun yang sah mengaktifkan toko Penjual.
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Email akun Pembeli *</span>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className={inputClass}
                  />
                </label>

                <div className="space-y-1 text-sm font-medium">
                  <label htmlFor="seller-activate-password" className="block">
                    Kata sandi akun Pembeli *
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="seller-activate-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder={isMock ? "Kata sandi demo: demo1234" : "Kata sandi akun"}
                      className={inputClass}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="shrink-0 rounded-lg border border-zinc-500 px-3 py-2 text-xs font-medium dark:border-zinc-400"
                    >
                      {showPassword ? "Sembunyikan" : "Lihat"}
                    </button>
                  </div>
                </div>
              </div>
              {isMock && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Mode demo: masukkan kata sandi yang dipakai saat Sign Up, atau{" "}
                  <code className="font-mono font-semibold">demo1234</code> untuk akun bawaan.
                </p>
              )}
            </fieldset>

            <fieldset className="space-y-4 rounded-lg border border-zinc-300 p-4 dark:border-zinc-700">
              <legend className="px-1 text-sm font-semibold">
                2. Data Toko & Profil UMKM Penjual
              </legend>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Nama Toko / UMKM *</span>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(event) => setBusinessName(event.target.value)}
                    placeholder="Contoh: Konveksi Maju Jaya"
                    className={inputClass}
                  />
                </label>

                <label className="block space-y-1 text-sm font-medium">
                  <span>Nama penanggung jawab *</span>
                  <input
                    type="text"
                    required
                    value={picName}
                    onChange={(event) => setPicName(event.target.value)}
                    className={inputClass}
                  />
                </label>

                <label className="block space-y-1 text-sm font-medium">
                  <span>Jenis usaha *</span>
                  <input
                    type="text"
                    required
                    value={businessType}
                    onChange={(event) => setBusinessType(event.target.value)}
                    placeholder="Contoh: Konveksi / Mebel / Katering"
                    className={inputClass}
                  />
                </label>

                <label className="block space-y-1 text-sm font-medium">
                  <span>Kontak / WhatsApp Toko *</span>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    placeholder="0812xxxxxxxx"
                    className={inputClass}
                  />
                </label>

                <label className="block space-y-1 text-sm font-medium sm:col-span-2">
                  <span>Kota / kabupaten usaha *</span>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                    placeholder="Contoh: Surabaya"
                    className={inputClass}
                  />
                </label>
              </div>

              <label className="block space-y-1 text-sm font-medium">
                <span>Alamat lengkap toko / usaha *</span>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1 text-sm font-medium">
                <span>Lokasi titik pickup *</span>
                <input
                  type="text"
                  required
                  value={pickupLocation}
                  onChange={(event) => setPickupLocation(event.target.value)}
                  placeholder="Contoh: Gudang belakang workshop, pintu pagar biru"
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1 text-sm font-medium">
                <span>Jam operasional pickup</span>
                <input
                  type="text"
                  value={operationalHours}
                  onChange={(event) => setOperationalHours(event.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1 text-sm font-medium">
                <span>Deskripsi toko & jenis bahan sisa (opsional)</span>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  className={inputClass}
                />
              </label>
            </fieldset>

            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(event) => setAcceptedTerms(event.target.checked)}
                className="mt-1"
              />
              <span>
                Saya menyetujui ketentuan Penjual SABER dan memahami bahwa setiap pengajuan bahan sisa wajib menyertakan deklarasi bebas bahan terlarang serta ditinjau admin.
              </span>
            </label>

            {error && <ErrorState error={error} />}

            <div className="flex flex-wrap gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="min-h-11 rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-50"
              >
                {submitting
                  ? "Mengirim pengajuan verifikasi..."
                  : isRejectedApproval
                    ? "Ajukan Ulang Verifikasi Penjual"
                    : "Ajukan Verifikasi Penjual (Ditinjau Admin)"}
              </button>
              <Link
                href="/buyer/marketplace"
                className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium dark:border-zinc-400"
              >
                Batal
              </Link>
            </div>
          </form>
        )}
      </section>
    </main>
  );
}

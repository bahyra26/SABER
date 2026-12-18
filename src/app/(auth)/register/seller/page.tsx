"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AuthCardShell } from "@/components/auth/auth-card-shell";
import { Badge, ErrorState, LoadingState } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import {
  AppServiceError,
  toServiceError,
  type ServiceError,
  type UserVM,
} from "@/types/domain";

const inputClass =
  "min-h-11 w-full rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none";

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
      <AuthCardShell maxWidth="lg" topBadge={<Badge tone="warning">Wajib Akun Pembeli</Badge>}>
        <div className="space-y-2">
          <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
            Masuk sebagai Pembeli terlebih dahulu
          </h1>
          <p className="text-sm leading-relaxed text-[#5c5a52]">
            Setiap Penjual (Seller) di SABER wajib memiliki dan masuk ke akun Pembeli (Buyer) terlebih dahulu. Setelah masuk sebagai Pembeli, Anda dapat memverifikasi ulang akun dan mengisi data toko untuk menjadi Penjual.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            Masuk sebagai Pembeli
          </Link>
          <Link
            href="/register/buyer"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2.5 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Daftar Pembeli Baru
          </Link>
        </div>
      </AuthCardShell>
    );
  }

  if (sessionUser.role === "admin") {
    return (
      <AuthCardShell maxWidth="lg" topBadge={<Badge tone="danger">Akses Dibatasi</Badge>}>
        <h1 className="font-[family-name:var(--font-montserrat)] text-xl font-bold text-[#24231d]">
          Akun Admin tidak dapat menjadi Penjual
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          Akun yang sedang aktif adalah Admin / Moderator. Keluar terlebih dahulu lalu masuk menggunakan akun Pembeli untuk mendaftar sebagai Penjual.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/admin/dashboard"
            className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            Kembali ke Dashboard Admin
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Beranda SABER
          </Link>
        </div>
      </AuthCardShell>
    );
  }

  const buyerProfileDone =
    sessionUser.buyerProfileCompleted ??
    (sessionUser.role === "seller" ? true : sessionUser.profileCompleted);

  if (!buyerProfileDone) {
    return (
      <AuthCardShell maxWidth="lg" topBadge={<Badge tone="warning">Lengkapi Profil Pembeli</Badge>}>
        <div className="space-y-2">
          <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
            Selesaikan profil Pembeli dahulu
          </h1>
          <p className="text-sm leading-relaxed text-[#5c5a52]">
            Akun <strong className="text-[#24231d]">{sessionUser.email}</strong> belum menyelesaikan profil Pembeli. Lengkapi data domisili Pembeli terlebih dahulu sebelum memverifikasi akun dan membuka toko Penjual.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/buyer/onboarding"
            className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#807d4a] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
          >
            Lengkapi Profil Pembeli
          </Link>
          <Link
            href="/buyer/marketplace"
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2.5 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Kembali ke Area Pembeli
          </Link>
        </div>
      </AuthCardShell>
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
    <AuthCardShell
      maxWidth="lg"
      topBadge={
        <>
          <Link
            href="/buyer/marketplace"
            className="text-sm font-semibold text-[#5c5a52] underline underline-offset-4 hover:text-[#807d4a]"
          >
            ← Kembali ke Area Pembeli
          </Link>
          <div className="flex flex-wrap gap-1.5">
            <Badge tone="success">Akun Pembeli Terverifikasi</Badge>
            {alreadyConfiguredSeller && <Badge tone="info">Penjual Disetujui Admin</Badge>}
            {isPendingApproval && <Badge tone="warning">Menunggu Tinjauan Admin</Badge>}
            {isRejectedApproval && <Badge tone="danger">Perlu Perbaikan Data</Badge>}
            {isMock && <Badge tone="warning">Mode Demo</Badge>}
          </div>
        </>
      }
    >
      <div className="space-y-2">
        <h1 className="font-[family-name:var(--font-montserrat)] text-2xl font-bold tracking-tight text-[#24231d]">
          {alreadyConfiguredSeller
            ? "Verifikasi Login Ulang Penjual"
            : isPendingApproval
              ? "Pengajuan Penjual Sedang Ditinjau Admin"
              : isRejectedApproval
                ? "Perbaiki & Ajukan Ulang Toko Penjual"
                : "Ajukan Verifikasi Akun Penjual (UMKM)"}
        </h1>
        <p className="text-sm leading-relaxed text-[#5c5a52]">
          {alreadyConfiguredSeller
            ? "Akun Pembeli Anda sudah disetujui sebagai Penjual UMKM. Silakan verifikasi ulang email dan kata sandi akun Pembeli untuk masuk ke mode Penjual."
            : isPendingApproval
              ? "Data toko UMKM Anda sudah masuk ke antrean admin SABER untuk diperiksa kelengkapannya. Setelah disetujui, Anda dapat masuk ke Dashboard Penjual."
              : "Validasi ulang akun Pembeli Anda lalu lengkapi data UMKM. Setiap pendaftar Penjual baru akan ditinjau dan disetujui terlebih dahulu oleh admin SABER."}
        </p>
      </div>

      <div className="rounded-2xl border border-[#e5e2d7] bg-[#fbf7e8] p-4 text-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#807d4a]">
          Identitas Pembeli Aktif
        </p>
        <p className="mt-1 font-semibold text-[#24231d]">
          {user.name} ({user.email})
        </p>
        {alreadyConfiguredSeller && (
          <p className="mt-1 text-xs text-[#5c5a52]">
            Toko terdaftar: <strong className="text-[#24231d]">{user.businessName}</strong>
            {user.city ? ` · ${user.city}` : ""}
            {user.pickupLocation ? ` · Pickup: ${user.pickupLocation}` : ""}
          </p>
        )}
      </div>

      {isRejectedApproval && user.sellerVerificationNote && (
        <div className="rounded-2xl border border-[#d9a69b] bg-[#fdf2f0] p-4 text-sm text-[#713d2f]">
          <p className="font-semibold">Alasan Penolakan Admin:</p>
          <p className="mt-1">{user.sellerVerificationNote}</p>
        </div>
      )}

      {!alreadyConfiguredSeller && !isPendingApproval && user.emailVerified === false && (
        <div className="rounded-2xl border border-[#d4be74] bg-[#fbf7e8] p-4 text-sm text-[#80651f]">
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
        <div className="space-y-4 rounded-2xl border border-[#d4be74] bg-[#fbf7e8] p-5 text-sm">
          <p className="font-semibold text-[#80651f]">
            Ringkasan Data UMKM yang Sedang Ditinjau
          </p>
          <dl className="grid gap-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[#5c5a52]">Nama UMKM</dt>
              <dd className="font-semibold text-[#24231d]">{user.businessName || "-"}</dd>
            </div>
            <div>
              <dt className="text-[#5c5a52]">Jenis Usaha</dt>
              <dd className="font-semibold text-[#24231d]">{user.businessType || "-"}</dd>
            </div>
            <div>
              <dt className="text-[#5c5a52]">Penanggung Jawab (PIC)</dt>
              <dd className="font-semibold text-[#24231d]">{user.picName || user.name}</dd>
            </div>
            <div>
              <dt className="text-[#5c5a52]">Kontak / WhatsApp</dt>
              <dd className="font-semibold text-[#24231d]">{user.phone || "-"}</dd>
            </div>
            <div>
              <dt className="text-[#5c5a52]">Kota Usaha</dt>
              <dd className="font-semibold text-[#24231d]">{user.city || "-"}</dd>
            </div>
            <div>
              <dt className="text-[#5c5a52]">Jam Operasional</dt>
              <dd className="font-semibold text-[#24231d]">{user.operationalHours || "-"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[#5c5a52]">Titik Pickup</dt>
              <dd className="font-semibold text-[#24231d]">{user.pickupLocation || "-"}</dd>
            </div>
            {user.description && (
              <div className="sm:col-span-2">
                <dt className="text-[#5c5a52]">Deskripsi</dt>
                <dd className="font-semibold text-[#24231d]">{user.description}</dd>
              </div>
            )}
          </dl>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e]"
            >
              Kembali ke Katalog Pembeli
            </Link>
            <Link
              href="/buyer/notifications"
              className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Lihat Notifikasi
            </Link>
          </div>
        </div>
      ) : alreadyConfiguredSeller ? (
        <form onSubmit={handleReverifySeller} className="space-y-4">
          <fieldset className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-[#fbf7e8]/60 p-4">
            <legend className="px-1 text-sm font-semibold text-[#24231d]">
              Login Ulang Validasi Akun Pembeli
            </legend>

            <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

            <div className="space-y-1.5 text-sm font-medium text-[#24231d]">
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
                  className="shrink-0 rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
                >
                  {showPassword ? "Sembunyikan" : "Lihat"}
                </button>
              </div>
              {isMock && (
                <p className="text-xs font-normal text-[#5c5a52]">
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
              className="min-h-11 rounded-xl bg-[#807d4a] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
            >
              {submitting ? "Memverifikasi..." : "Verifikasi & Masuk Mode Penjual"}
            </button>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Tetap di Area Pembeli
            </Link>
          </div>
        </form>
      ) : (
        <form onSubmit={handleActivateSeller} className="space-y-5">
          <fieldset className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-[#fbf7e8]/60 p-4">
            <legend className="px-1 text-sm font-semibold text-[#24231d]">
              1. Login Ulang Validasi Akun Pembeli
            </legend>
            <p className="text-xs text-[#5c5a52]">
              Masukkan kembali email dan kata sandi akun Pembeli Anda untuk memastikan pemilik akun yang sah mengaktifkan toko Penjual.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

              <div className="space-y-1.5 text-sm font-medium text-[#24231d]">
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
                    className="shrink-0 rounded-xl border border-[#c9c7bf] bg-white px-3.5 py-2 text-xs font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
                  >
                    {showPassword ? "Sembunyikan" : "Lihat"}
                  </button>
                </div>
              </div>
            </div>
            {isMock && (
              <p className="text-xs text-[#5c5a52]">
                Mode demo: masukkan kata sandi yang dipakai saat Sign Up, atau{" "}
                <code className="font-mono font-semibold">demo1234</code> untuk akun bawaan.
              </p>
            )}
          </fieldset>

          <fieldset className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-[#fbf7e8]/60 p-4">
            <legend className="px-1 text-sm font-semibold text-[#24231d]">
              2. Data Toko &amp; Profil UMKM Penjual
            </legend>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

              <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
                <span>Nama penanggung jawab *</span>
                <input
                  type="text"
                  required
                  value={picName}
                  onChange={(event) => setPicName(event.target.value)}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

              <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

              <label className="block space-y-1.5 text-sm font-medium text-[#24231d] sm:col-span-2">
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

            <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
              <span>Alamat lengkap toko / usaha *</span>
              <textarea
                rows={2}
                required
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                className={inputClass}
              />
            </label>

            <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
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

            <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
              <span>Jam operasional pickup</span>
              <input
                type="text"
                value={operationalHours}
                onChange={(event) => setOperationalHours(event.target.value)}
                className={inputClass}
              />
            </label>

            <label className="block space-y-1.5 text-sm font-medium text-[#24231d]">
              <span>Deskripsi toko &amp; jenis bahan sisa (opsional)</span>
              <textarea
                rows={2}
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className={inputClass}
              />
            </label>
          </fieldset>

          <label className="flex items-start gap-2.5 text-sm text-[#45433b]">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(event) => setAcceptedTerms(event.target.checked)}
              className="mt-1 accent-[#807d4a]"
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
              className="min-h-11 rounded-xl bg-[#807d4a] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
            >
              {submitting
                ? "Mengirim pengajuan verifikasi..."
                : isRejectedApproval
                  ? "Ajukan Ulang Verifikasi Penjual"
                  : "Ajukan Verifikasi Penjual (Ditinjau Admin)"}
            </button>
            <Link
              href="/buyer/marketplace"
              className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
            >
              Batal
            </Link>
          </div>
        </form>
      )}
    </AuthCardShell>
  );
}

"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { ErrorState, PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError, type UserVM } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

export default function SellerOnboardingPage() {
  const { sessionUser } = useApp();
  return <SellerOnboardingForm key={sessionUser?.id ?? "guest"} initialUser={sessionUser} />;
}

function SellerOnboardingForm({ initialUser }: { initialUser: UserVM | null }) {
  const router = useRouter();
  const { api } = useApp();
  const [businessName, setBusinessName] = useState(initialUser?.businessName ?? "");
  const [picName, setPicName] = useState(initialUser?.picName ?? initialUser?.name ?? "");
  const [businessType, setBusinessType] = useState(initialUser?.businessType ?? "");
  const [phone, setPhone] = useState(initialUser?.phone ?? "");
  const [city, setCity] = useState(initialUser?.city ?? "Surabaya");
  const [address, setAddress] = useState(initialUser?.address ?? "");
  const [pickupLocation, setPickupLocation] = useState(initialUser?.pickupLocation ?? "");
  const [operationalHours, setOperationalHours] = useState(
    initialUser?.operationalHours ?? "Senin–Sabtu 08.00–16.00 WIB",
  );
  const [description, setDescription] = useState(initialUser?.description ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(initialUser?.avatarUrl);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError({ code: "VALIDATION", message: "Pilih foto JPEG/PNG/WebP maksimal 2 MiB." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAvatarUrl(reader.result);
        setError(null);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.profiles.completeSellerProfile({
        businessName,
        picName,
        businessType,
        phone,
        city,
        address,
        pickupLocation,
        operationalHours,
        description,
        avatarUrl,
      });
      router.push("/seller/dashboard");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Lengkapi Profil UMKM Penjual"
        description="Kota usaha dan lokasi pickup wajib diisi untuk menentukan kelayakan pickup serta pengiriman lokal satu kota."
      />

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-2">
          <label htmlFor="seller-onboard-photo" className="block text-sm font-medium">
            Foto atau logo UMKM (opsional)
          </label>
          <div className="flex flex-wrap items-center gap-4">
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                alt="Pratinjau foto usaha"
                unoptimized
                width={64}
                height={64}
                className="h-16 w-16 rounded-lg border border-zinc-300 object-cover"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-zinc-400 text-xs text-zinc-500">
                UMKM
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <input
                id="seller-onboard-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarChange}
                className="text-xs file:mr-2 file:rounded-lg file:border file:border-zinc-400 file:px-3 file:py-1.5"
              />
              {avatarUrl && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl(undefined)}
                  className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
                >
                  Hapus Foto
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama UMKM *</span>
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
            <span>Kontak / WhatsApp *</span>
            <input
              type="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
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
              placeholder="Contoh: Surabaya (kota demo; kota pilot resmi belum ditetapkan)"
              className={inputClass}
            />
            <span className="block text-xs font-normal text-zinc-600 dark:text-zinc-400">
              Kota ini bebas diisi sesuai domisili usaha. Kota pilot resmi belum dikunci pada kebijakan produk.
            </span>
          </label>
        </div>

        <label className="block space-y-1 text-sm font-medium">
          <span>Alamat lengkap usaha *</span>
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
          <span>Deskripsi usaha & jenis bahan sisa (opsional)</span>
          <textarea
            rows={2}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={inputClass}
          />
        </label>

        {error && <ErrorState error={error} />}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-50"
        >
          {submitting ? "Menyimpan profil…" : "Simpan & Lanjut ke Dashboard"}
        </button>
      </form>
    </div>
  );
}

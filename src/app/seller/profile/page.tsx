"use client";

import Image from "next/image";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { ErrorState, PageHeader } from "@/components/shared/ui-states";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError, type UserVM } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

export default function SellerProfilePage() {
  const { sessionUser } = useApp();
  return <SellerProfileForm key={sessionUser?.id ?? "guest"} initialUser={sessionUser} />;
}

function SellerProfileForm({ initialUser }: { initialUser: UserVM | null }) {
  const { api } = useApp();
  const [businessName, setBusinessName] = useState(initialUser?.businessName ?? "");
  const [businessType, setBusinessType] = useState(initialUser?.businessType ?? "");
  const [picName, setPicName] = useState(initialUser?.picName ?? initialUser?.name ?? "");
  const [phone, setPhone] = useState(initialUser?.phone ?? "");
  const [city, setCity] = useState(initialUser?.city ?? "");
  const [address, setAddress] = useState(initialUser?.address ?? "");
  const [pickupLocation, setPickupLocation] = useState(initialUser?.pickupLocation ?? "");
  const [operationalHours, setOperationalHours] = useState(initialUser?.operationalHours ?? "");
  const [description, setDescription] = useState(initialUser?.description ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(initialUser?.avatarUrl);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ServiceError | null>(null);

  function handlePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 2 * 1024 * 1024) {
      setError({ code: "VALIDATION", message: "Foto harus JPEG/PNG/WebP maksimal 2 MiB." });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setAvatarUrl(reader.result);
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setNotice("");
    try {
      await api.profiles.updateSeller({
        businessName,
        businessType,
        picName,
        phone,
        city,
        address,
        pickupLocation,
        operationalHours,
        description,
        avatarUrl,
      });
      setNotice(
        "Profil UMKM berhasil diperbarui. Bila kota atau lokasi pickup berubah pada listing yang sudah tayang, perbarui juga data listing agar ditinjau ulang kelayakan pengirimannya.",
      );
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Profil UMKM Penjual"
        description="Informasi lokasi umum dan jam operasional membantu pembeli mengatur pickup."
      />

      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="flex flex-wrap items-center gap-4">
          {avatarUrl ? (
            <Image
              src={avatarUrl}
              alt="Logo atau foto UMKM"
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
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handlePhoto}
              className="text-xs file:mr-2 file:rounded-lg file:border file:border-zinc-400 file:px-3 file:py-1.5"
            />
            {avatarUrl && (
              <button
                type="button"
                onClick={() => setAvatarUrl(undefined)}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs"
              >
                Hapus Foto
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama usaha UMKM *</span>
            <input
              required
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Jenis usaha</span>
            <input
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value)}
              placeholder="Contoh: Konveksi / Pertukangan"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama penanggung jawab *</span>
            <input
              required
              value={picName}
              onChange={(e) => setPicName(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Nomor kontak</span>
            <input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Kota *</span>
            <input
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className={inputClass}
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm font-medium">
          <span>Alamat workshop / pickup *</span>
          <textarea
            rows={2}
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block space-y-1 text-sm font-medium">
          <span>Patokan lokasi pickup</span>
          <input
            value={pickupLocation}
            onChange={(e) => setPickupLocation(e.target.value)}
            placeholder="Contoh: Gudang B pintu pagar biru"
            className={inputClass}
          />
        </label>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Perubahan lokasi pada listing aktif harus ditinjau ulang agar kesesuaian pengiriman lokal tetap valid.
        </p>

        <label className="block space-y-1 text-sm font-medium">
          <span>Jam operasional pickup</span>
          <input
            value={operationalHours}
            onChange={(e) => setOperationalHours(e.target.value)}
            className={inputClass}
          />
        </label>

        <label className="block space-y-1 text-sm font-medium">
          <span>Deskripsi usaha & jenis sisa produksi</span>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </label>

        {error && <ErrorState error={error} />}
        {notice && <p role="status" className="text-sm font-medium">{notice}</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-50"
        >
          {saving ? "Menyimpan…" : "Simpan Profil"}
        </button>
      </form>
    </div>
  );
}

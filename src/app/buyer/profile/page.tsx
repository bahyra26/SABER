"use client";

import Image from "next/image";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { ErrorState, PageHeader } from "@/components/shared/ui-states";
import { materialCategories, type MaterialCategory } from "@/lib/materials";
import {
  SABER_ALERT_SUCCESS,
  SABER_BTN_PRIMARY,
  SABER_BTN_SECONDARY,
  SABER_CARD,
  SABER_FILE_INPUT,
  SABER_INPUT,
  SABER_SUBCARD,
} from "@/lib/ui/saber-ui";
import { buyerTypeLabels, categoryLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type BuyerType, type ServiceError, type UserVM } from "@/types/domain";

const inputClass = SABER_INPUT;

export default function BuyerProfilePage() {
  const { sessionUser } = useApp();
  return <BuyerProfileForm key={sessionUser?.id ?? "guest"} initialUser={sessionUser} />;
}

function BuyerProfileForm({ initialUser }: { initialUser: UserVM | null }) {
  const { api } = useApp();
  const [name, setName] = useState(initialUser?.name ?? "");
  const [phone, setPhone] = useState(initialUser?.phone ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(initialUser?.avatarUrl);
  const [buyerType, setBuyerType] = useState<BuyerType>(initialUser?.buyerType ?? "individu");
  const [businessName, setBusinessName] = useState(initialUser?.businessName ?? "");
  const [city, setCity] = useState(initialUser?.city ?? "");
  const [address, setAddress] = useState(initialUser?.address ?? "");
  const [interests, setInterests] = useState<MaterialCategory[]>(
    initialUser?.materialInterests ?? [],
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<ServiceError | null>(null);

  function handleAvatar(event: ChangeEvent<HTMLInputElement>) {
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
      await api.profiles.updateBuyer({
        name,
        phone,
        avatarUrl: avatarUrl ?? "",
        buyerType,
        businessName,
        city,
        address,
        materialInterests: interests,
      });
      setNotice("Profil pembeli berhasil diperbarui.");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title="Profil & Alamat Pembeli"
        description="Kota pada profil digunakan untuk memvalidasi pengiriman kurir lokal satu kota."
      />

      <form onSubmit={handleSubmit} className={`space-y-5 ${SABER_CARD}`}>
        <div className={`flex flex-wrap items-center gap-4 ${SABER_SUBCARD}`}>
          {avatarUrl ? (
            <Image
              src={avatarUrl}
              alt="Foto profil pembeli"
              unoptimized
              width={64}
              height={64}
              className="h-16 w-16 rounded-full border-2 border-[#d4d0c3] bg-white object-cover shadow-xs"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-[#b2aea0] bg-white text-xs font-semibold text-[#75736c]">
              Foto
            </div>
          )}
          <div className="flex flex-1 flex-wrap items-center gap-2.5">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatar}
              className={SABER_FILE_INPUT}
            />
            {avatarUrl && (
              <button
                type="button"
                onClick={() => setAvatarUrl(undefined)}
                className={`${SABER_BTN_SECONDARY} min-h-9 px-3.5 py-1.5 text-xs`}
              >
                Hapus Foto
              </button>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama lengkap *</span>
            <input required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Nomor telepon *</span>
            <input required value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Jenis pembeli *</span>
            <select
              value={buyerType}
              onChange={(e) => setBuyerType(e.target.value as BuyerType)}
              className={inputClass}
            >
              {Object.entries(buyerTypeLabels).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-sm font-medium">
            <span>Nama usaha (opsional)</span>
            <input
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-sm font-medium sm:col-span-2">
            <span>Kota *</span>
            <input required value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} />
          </label>
        </div>

        <label className="block space-y-1 text-sm font-medium">
          <span>Alamat lengkap *</span>
          <textarea
            rows={3}
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            className={inputClass}
          />
        </label>

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-semibold text-[#24231d]">Minat kategori material</legend>
          <div className="flex flex-wrap gap-2 text-sm">
            {materialCategories.map((cat) => {
              const checked = interests.includes(cat);
              return (
                <label
                  key={cat}
                  className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                    checked
                      ? "border-[#807d4a] bg-[#807d4a] text-white"
                      : "border-[#d4d0c3] bg-[#fbf7e8]/75 text-[#24231d] hover:border-[#807d4a]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setInterests((prev) =>
                        prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
                      )
                    }
                    className="sr-only"
                  />
                  <span>{categoryLabels[cat]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error && <ErrorState error={error} />}
        {notice && <p role="status" className={SABER_ALERT_SUCCESS}>{notice}</p>}

        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className={SABER_BTN_PRIMARY}
          >
            {saving ? "Menyimpan…" : "Simpan Perubahan"}
          </button>
        </div>
      </form>
    </div>
  );
}

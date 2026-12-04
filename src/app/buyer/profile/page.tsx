"use client";

import Image from "next/image";
import { useState, type ChangeEvent, type FormEvent } from "react";
import { ErrorState, PageHeader } from "@/components/shared/ui-states";
import { materialCategories, type MaterialCategory } from "@/lib/materials";
import { buyerTypeLabels, categoryLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type BuyerType, type ServiceError, type UserVM } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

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

      <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="flex flex-wrap items-center gap-4">
          {avatarUrl ? (
            <Image
              src={avatarUrl}
              alt="Foto profil pembeli"
              unoptimized
              width={64}
              height={64}
              className="h-16 w-16 rounded-full border border-zinc-300 object-cover"
            />
          ) : (
            <div className="flex h-16 w-16 items-center justify-center rounded-full border border-dashed border-zinc-400 text-xs text-zinc-500">
              Foto
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleAvatar}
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

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Minat kategori material</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            {materialCategories.map((cat) => (
              <label key={cat} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={interests.includes(cat)}
                  onChange={() =>
                    setInterests((prev) =>
                      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
                    )
                  }
                />
                <span>{categoryLabels[cat]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {error && <ErrorState error={error} />}
        {notice && <p role="status" className="text-sm font-medium">{notice}</p>}

        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-50"
        >
          {saving ? "Menyimpan…" : "Simpan Perubahan"}
        </button>
      </form>
    </div>
  );
}

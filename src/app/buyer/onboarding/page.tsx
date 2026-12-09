"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type ChangeEvent, type FormEvent } from "react";
import { ErrorState, LoadingState, PageHeader } from "@/components/shared/ui-states";
import { materialCategories, type MaterialCategory } from "@/lib/materials";
import { sanitizeNextPath } from "@/lib/utils/auth-redirect";
import { buyerTypeLabels, categoryLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type BuyerType, type ServiceError, type UserVM } from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

function BuyerOnboardingRoute() {
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get("next"));
  const { sessionUser } = useApp();
  return (
    <OnboardingForm
      key={sessionUser?.id ?? "guest"}
      initialUser={sessionUser}
      nextPath={nextPath}
    />
  );
}

export default function BuyerOnboardingPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat formulir profil pembeli..." />}>
      <BuyerOnboardingRoute />
    </Suspense>
  );
}

function OnboardingForm({
  initialUser,
  nextPath,
}: {
  initialUser: UserVM | null;
  nextPath: string | null;
}) {
  const router = useRouter();
  const { api } = useApp();
  const [name, setName] = useState(initialUser?.name ?? "");
  const [phone, setPhone] = useState(initialUser?.phone ?? "");
  const [avatarUrl, setAvatarUrl] = useState<string | undefined>(initialUser?.avatarUrl);
  const [buyerType, setBuyerType] = useState<BuyerType>(initialUser?.buyerType ?? "individu");
  const [businessName, setBusinessName] = useState(initialUser?.businessName ?? "");
  const [city, setCity] = useState(initialUser?.city ?? "Semarang");
  const [address, setAddress] = useState(initialUser?.address ?? "");
  const [interests, setInterests] = useState<MaterialCategory[]>(
    initialUser?.materialInterests ?? [],
  );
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

  function toggleInterest(category: MaterialCategory) {
    setInterests((prev) =>
      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category],
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.profiles.completeBuyerProfile({
        name,
        phone,
        avatarUrl,
        buyerType,
        businessName,
        city,
        address,
        materialInterests: interests,
      });
      router.push(nextPath ?? "/buyer/marketplace");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Lengkapi Profil Pembeli"
        description="Data kota dan alamat digunakan untuk menyaring pengiriman pickup atau kurir lokal satu kota."
      />

      <form onSubmit={handleSubmit} className="space-y-5 rounded-xl border border-zinc-300 p-6 dark:border-zinc-700">
        <div className="space-y-2">
          <label htmlFor="buyer-avatar" className="block text-sm font-medium">
            Foto profil (opsional)
          </label>
          <div className="flex flex-wrap items-center gap-4">
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                alt="Pratinjau foto profil"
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
                id="buyer-avatar"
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
            <span>Nama lengkap *</span>
            <input
              type="text"
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Nomor telepon *</span>
            <input
              type="tel"
              required
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium">
            <span>Jenis pembeli *</span>
            <select
              value={buyerType}
              onChange={(event) => setBuyerType(event.target.value as BuyerType)}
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
            <span>Nama usaha / komunitas (opsional)</span>
            <input
              type="text"
              value={businessName}
              onChange={(event) => setBusinessName(event.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm font-medium sm:col-span-2">
            <span>Kota domisili *</span>
            <input
              type="text"
              required
              value={city}
              onChange={(event) => setCity(event.target.value)}
              className={inputClass}
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm font-medium">
          <span>Alamat lengkap *</span>
          <textarea
            rows={3}
            required
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            className={inputClass}
          />
        </label>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Minat material (opsional)</legend>
          <div className="flex flex-wrap gap-3 text-sm">
            {materialCategories.map((cat) => (
              <label key={cat} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={interests.includes(cat)}
                  onChange={() => toggleInterest(cat)}
                />
                <span>{categoryLabels[cat]}</span>
              </label>
            ))}
          </div>
        </fieldset>

        {error && <ErrorState error={error} />}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-foreground px-5 py-2.5 text-sm font-medium text-background disabled:opacity-50"
        >
          {submitting ? "Menyimpan profil…" : "Simpan & Lanjut"}
        </button>
      </form>
    </div>
  );
}

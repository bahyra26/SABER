"use client";

import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type ChangeEvent, type FormEvent } from "react";
import { ErrorState, LoadingState, PageHeader } from "@/components/shared/ui-states";
import { materialCategories, type MaterialCategory } from "@/lib/materials";
import {
  SABER_BTN_PRIMARY,
  SABER_BTN_SECONDARY,
  SABER_CARD,
  SABER_FILE_INPUT,
  SABER_INPUT,
  SABER_SUBCARD,
} from "@/lib/ui/saber-ui";
import { sanitizeNextPath } from "@/lib/utils/auth-redirect";
import { buyerTypeLabels, categoryLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type BuyerType, type ServiceError, type UserVM } from "@/types/domain";

const inputClass = SABER_INPUT;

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

      <form onSubmit={handleSubmit} className={`space-y-5 ${SABER_CARD}`}>
        <div className="space-y-2">
          <label htmlFor="buyer-avatar" className="block text-sm font-semibold text-[#24231d]">
            Foto profil (opsional)
          </label>
          <div className={`flex flex-wrap items-center gap-4 ${SABER_SUBCARD}`}>
            {avatarUrl ? (
              <Image
                src={avatarUrl}
                alt="Pratinjau foto profil"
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
                id="buyer-avatar"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarChange}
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

        <fieldset className="space-y-2.5">
          <legend className="text-sm font-semibold text-[#24231d]">Minat material (opsional)</legend>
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
                    onChange={() => toggleInterest(cat)}
                    className="sr-only"
                  />
                  <span>{categoryLabels[cat]}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error && <ErrorState error={error} />}

        <button
          type="submit"
          disabled={submitting}
          className={SABER_BTN_PRIMARY}
        >
          {submitting ? "Menyimpan profil…" : "Simpan & Lanjut"}
        </button>
      </form>
    </div>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { AppTopHeader } from "@/components/layouts/app-top-header";
import type { UpcyclingAnalyzeResult } from "@/lib/ai/upcycling-analyze";
import type { MaterialCategory } from "@/lib/materials";
import {
  UPCYCLING_CATEGORY_PRESETS,
  type UpcyclingCategoryPreset,
  type UpcyclingProductIdea,
} from "@/lib/static/figma-hifi-data";
import { categoryLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";

const CATEGORY_OPTIONS: ReadonlyArray<{ value: MaterialCategory; label: string }> = [
  { value: "wood", label: categoryLabels.wood },
  { value: "textile", label: categoryLabels.textile },
  { value: "plastic", label: categoryLabels.plastic },
  { value: "paper", label: categoryLabels.paper },
  { value: "organic", label: categoryLabels.organic },
];

const CONDITION_OPTIONS = ["Kering", "Bersih", "Campur", "Segar / Lembap"] as const;

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

type AnalyzeDisplayState = {
  source: "example" | "gemini";
  model?: string;
  safetyStatus: "safe" | "blocked";
  safetyWarning: string | null;
  category: MaterialCategory;
  analysisSummary: string;
  materialType: string;
  characteristics: string;
  potential: string;
  recommendationsSubtitle: string;
  ideas: UpcyclingProductIdea[];
};

function presetToDisplayState(preset: UpcyclingCategoryPreset): AnalyzeDisplayState {
  return {
    source: "example",
    safetyStatus: "safe",
    safetyWarning: null,
    category: preset.category,
    analysisSummary: preset.analysisSummary,
    materialType: preset.materialType,
    characteristics: preset.characteristics,
    potential: preset.potential,
    recommendationsSubtitle: preset.recommendationsSubtitle,
    ideas: [...preset.ideas],
  };
}

async function downscalePhotoForAnalyze(file: File, maxDimension = 1280): Promise<File> {
  if (typeof document === "undefined") return file;
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource | null = null;
    let cleanup: (() => void) | undefined;

    if (typeof createImageBitmap === "function") {
      const bitmap = await createImageBitmap(file);
      sourceWidth = bitmap.width;
      sourceHeight = bitmap.height;
      drawSource = bitmap;
      cleanup = () => bitmap.close();
    } else {
      const url = URL.createObjectURL(file);
      cleanup = () => URL.revokeObjectURL(url);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new window.Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Gagal memuat gambar."));
        el.src = url;
      });
      sourceWidth = img.naturalWidth || img.width;
      sourceHeight = img.naturalHeight || img.height;
      drawSource = img;
    }

    try {
      const longest = Math.max(sourceWidth, sourceHeight);
      if (longest <= maxDimension && file.size <= 3.5 * 1024 * 1024) {
        return file;
      }
      const scale = longest > maxDimension ? maxDimension / longest : 1;
      const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
      const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

      const canvas = document.createElement("canvas");
      canvas.width = targetWidth;
      canvas.height = targetHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx || !drawSource) return file;
      ctx.drawImage(drawSource, 0, 0, targetWidth, targetHeight);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.82),
      );
      if (!blob || blob.size <= 0) return file;
      const baseName = file.name.replace(/\.[^.]+$/, "") || "material";
      return new File([blob], `${baseName}.jpg`, { type: "image/jpeg" });
    } finally {
      cleanup?.();
    }
  } catch {
    return file;
  }
}

export default function StandaloneAiUpcyclingPage() {
  const { hydrated, sessionUser } = useApp();
  const initialPreset = UPCYCLING_CATEGORY_PRESETS.wood;

  const [category, setCategory] = useState<MaterialCategory>("wood");
  const [materialName, setMaterialName] = useState(initialPreset.defaultName);
  const [quantity, setQuantity] = useState(initialPreset.defaultQuantity);
  const [condition, setCondition] = useState<string>(initialPreset.defaultCondition);
  const [photoSrc, setPhotoSrc] = useState(initialPreset.defaultPhoto);
  const [photoFileName, setPhotoFileName] = useState(initialPreset.defaultFileName);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [hasCustomPhoto, setHasCustomPhoto] = useState(false);

  const [analysis, setAnalysis] = useState<AnalyzeDisplayState>(() =>
    presetToDisplayState(initialPreset),
  );
  const [selectedIdeaId, setSelectedIdeaId] = useState(initialPreset.ideas[0].id);
  const [activeTab, setActiveTab] = useState<"ide" | "cara">("ide");
  const [analyzing, setAnalyzing] = useState(false);
  const [generatedImages, setGeneratedImages] = useState<Record<string, string>>({});
  const [generatingImageIds, setGeneratingImageIds] = useState<Record<string, boolean>>({});
  const [imageErrors, setImageErrors] = useState<Record<string, string>>({});
  const [analyzeError, setAnalyzeError] = useState<{
    message: string;
    actionHref?: string;
    actionLabel?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const generatedBlobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const blobUrls = generatedBlobUrlsRef.current;
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      for (const url of blobUrls) {
        URL.revokeObjectURL(url);
      }
      blobUrls.clear();
    };
  }, []);

  async function generateIdeaVisual(
    idea: UpcyclingProductIdea,
    ctx: { materialName: string; category: MaterialCategory },
  ) {
    setGeneratingImageIds((prev) => ({ ...prev, [idea.id]: true }));
    setImageErrors((prev) => {
      if (!prev[idea.id]) return prev;
      const next = { ...prev };
      delete next[idea.id];
      return next;
    });

    try {
      const response = await fetch("/api/ai/upcycling-image", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: idea.title,
          description: idea.description,
          materialName: ctx.materialName,
          category: ctx.category,
          imagePrompt: idea.imagePrompt,
        }),
      });

      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as {
          code?: string;
          message?: string;
        };
        const fallbackMsg =
          response.status === 401
            ? "Masuk dengan akun SABER untuk membuat visual AI."
            : response.status === 403
              ? "Verifikasi email terlebih dahulu untuk membuat visual AI."
              : errPayload.message || "Visual AI belum tersedia saat ini.";
        setImageErrors((prev) => ({ ...prev, [idea.id]: fallbackMsg }));
        return;
      }

      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        setImageErrors((prev) => ({
          ...prev,
          [idea.id]: "Gambar dari layanan AI kosong. Coba lagi.",
        }));
        return;
      }

      const nextUrl = URL.createObjectURL(blob);
      generatedBlobUrlsRef.current.add(nextUrl);
      setGeneratedImages((prev) => {
        const oldUrl = prev[idea.id];
        if (oldUrl && oldUrl.startsWith("blob:")) {
          URL.revokeObjectURL(oldUrl);
          generatedBlobUrlsRef.current.delete(oldUrl);
        }
        return { ...prev, [idea.id]: nextUrl };
      });
    } catch {
      setImageErrors((prev) => ({
        ...prev,
        [idea.id]: "Koneksi ke layanan visual AI terputus.",
      }));
    } finally {
      setGeneratingImageIds((prev) => ({ ...prev, [idea.id]: false }));
    }
  }

  function handleCategoryChange(nextCategory: MaterialCategory) {
    setCategory(nextCategory);
    const nextPreset = UPCYCLING_CATEGORY_PRESETS[nextCategory];
    setMaterialName(nextPreset.defaultName);
    setQuantity(nextPreset.defaultQuantity);
    setCondition(nextPreset.defaultCondition);
    if (!hasCustomPhoto) {
      setPhotoSrc(nextPreset.defaultPhoto);
      setPhotoFileName(nextPreset.defaultFileName);
    }
  }

  function handlePhotoSelect(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setPhotoError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setPhotoError("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setPhotoError("Ukuran foto melebihi batas 10 MB.");
      return;
    }
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    objectUrlRef.current = nextUrl;
    setPhotoSrc(nextUrl);
    setPhotoFileName(file.name);
    setPhotoFile(file);
    setHasCustomPhoto(true);
  }

  async function handleAnalyze(event: FormEvent) {
    event.preventDefault();
    setAnalyzeError(null);

    const cleanedName = materialName.trim();
    if (!cleanedName) {
      setAnalyzeError({ message: "Nama material wajib diisi sebelum dianalisis." });
      return;
    }

    if (hydrated && !sessionUser) {
      setAnalyzeError({
        message: "Masuk dengan akun SABER terverifikasi untuk menjalankan analisis SABER AI secara langsung.",
        actionHref: "/login?next=/upcycling&reason=ai",
        actionLabel: "Masuk Sekarang",
      });
      return;
    }

    if (hydrated && sessionUser && sessionUser.role !== "admin" && sessionUser.emailVerified === false) {
      setAnalyzeError({
        message: "Verifikasi email akun Anda terlebih dahulu sebelum menggunakan layanan AI Upcycling.",
        actionHref: "/verifikasi-email",
        actionLabel: "Verifikasi Email",
      });
      return;
    }

    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append("materialName", cleanedName);
      formData.append("category", category);
      formData.append("quantity", quantity.trim());
      formData.append("condition", condition);

      if (photoFile) {
        const preparedPhoto = await downscalePhotoForAnalyze(photoFile);
        formData.append("photo", preparedPhoto);
      }

      const fetchController = new AbortController();
      const fetchTimer = window.setTimeout(() => fetchController.abort(), 35_000);
      let response: Response;
      try {
        response = await fetch("/api/ai/upcycling-analyze", {
          method: "POST",
          credentials: "same-origin",
          body: formData,
          signal: fetchController.signal,
        });
      } finally {
        window.clearTimeout(fetchTimer);
      }

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        model?: string;
        message?: string;
        result?: UpcyclingAnalyzeResult;
      };

      if (!response.ok || !payload.ok || !payload.result) {
        if (response.status === 401 || payload.code === "UNAUTHENTICATED") {
          setAnalyzeError({
            message:
              payload.message ||
              "Silakan masuk terlebih dahulu untuk menggunakan analisis SABER AI.",
            actionHref: "/login?next=/upcycling&reason=ai",
            actionLabel: "Masuk Sekarang",
          });
        } else if (response.status === 403 && payload.code === "EMAIL_UNVERIFIED") {
          setAnalyzeError({
            message:
              payload.message ||
              "Verifikasi email akun Anda terlebih dahulu sebelum menggunakan AI Upcycling.",
            actionHref: "/verifikasi-email",
            actionLabel: "Verifikasi Email",
          });
        } else {
          setAnalyzeError({
            message:
              payload.message ||
              "Analisis AI sedang tidak tersedia. Coba lagi beberapa saat lagi.",
          });
        }
        return;
      }

      const res = payload.result;
      const presetImages = UPCYCLING_CATEGORY_PRESETS[res.detectedCategory].ideas.map(
        (item) => item.image,
      );
      const ideasWithImages: UpcyclingProductIdea[] = res.ideas.map((idea, idx) => ({
        ...idea,
        image: presetImages[idx % presetImages.length] ?? UPCYCLING_CATEGORY_PRESETS.wood.ideas[0].image,
      }));

      setAnalysis({
        source: "gemini",
        model: payload.model,
        safetyStatus: res.safetyStatus,
        safetyWarning: res.safetyWarning,
        category: res.detectedCategory,
        analysisSummary: res.analysisSummary,
        materialType: res.materialType,
        characteristics: res.characteristics,
        potential: res.potential,
        recommendationsSubtitle: res.recommendationsSubtitle,
        ideas: ideasWithImages,
      });
      if (ideasWithImages[0]) {
        setSelectedIdeaId(ideasWithImages[0].id);
        setActiveTab("ide");
      }
      if (res.safetyStatus === "safe" && ideasWithImages.length > 0) {
        void Promise.allSettled(
          ideasWithImages.map((idea) =>
            generateIdeaVisual(idea, {
              materialName: cleanedName,
              category: res.detectedCategory,
            }),
          ),
        );
      }
      document
        .getElementById("hasil-analisis-section")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    } catch {
      setAnalyzeError({
        message: "Koneksi ke server AI terputus. Periksa jaringan Anda lalu coba lagi.",
      });
    } finally {
      setAnalyzing(false);
    }
  }

  const activeIdea =
    analysis.ideas.find((idea) => idea.id === selectedIdeaId) ?? analysis.ideas[0] ?? null;

  return (
    <div
      lang="id"
      className="flex min-h-full flex-1 flex-col font-[family-name:var(--font-montserrat)] text-[#24231d]"
      style={{
        backgroundImage:
          "linear-gradient(90deg, rgba(251, 247, 232, 0.44) 0%, rgba(251, 247, 232, 0.44) 100%), linear-gradient(90deg, rgb(255, 255, 255) 0%, rgb(255, 255, 255) 100%)",
      }}
    >
      <AppTopHeader />
      <main className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 px-4 pt-6 pb-16 sm:gap-10 sm:px-8 sm:pt-10 lg:px-20 lg:pb-[72px]">
        {/* Page Header Banner (Figma 218:144) */}
        <header className="flex flex-wrap items-start justify-between gap-4 rounded-[28px] bg-[#24231d] px-6 py-6 sm:px-9 sm:py-[29px]">
          <div className="flex items-start gap-4 sm:gap-[22px]">
            <Link
              href="/buyer/marketplace"
              aria-label="Kembali ke Katalog"
              className="mt-1 inline-flex size-[46px] shrink-0 items-center justify-center rounded-full bg-[#ebd67b] transition-[background-color,transform] duration-150 hover:bg-[#f2e5ae] active:scale-[0.97]"
            >
              <Image
                src="/images/upcycling/icon-arrow-left.svg"
                alt=""
                width={24}
                height={24}
                unoptimized
                className="size-6 shrink-0"
              />
            </Link>
            <div className="flex flex-col gap-1.5 sm:gap-2">
              <h1 className="text-3xl font-semibold leading-[1.08] tracking-[-0.04em] text-[#fbf7e8] sm:text-5xl lg:text-[62px]">
                AI Upcycling
              </h1>
              <p className="text-sm font-medium leading-relaxed text-[#fbf7e8]/82 sm:text-lg lg:text-[19px]">
                Temukan cara baru untuk memanfaatkan bahan sisa.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center self-center rounded-full border border-[#ebd67b]/40 bg-[#ebd67b]/15 px-3.5 py-1.5 text-xs font-semibold text-[#fbf7e8]">
            {analysis.source === "gemini" ? "SABER AI Aktif" : "Didukung SABER AI"}
          </span>
        </header>

        {/* Section 1: Unggah Material (Figma 218:145) */}
        <section aria-labelledby="unggah-material-heading" className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <h2
              id="unggah-material-heading"
              className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-[#24231d] sm:text-[34px]"
            >
              Unggah Material
            </h2>
            <p className="text-base font-medium leading-relaxed text-[#514f48] sm:text-[20px]">
              Tambahkan foto dan informasi bahan yang ingin kamu olah.
            </p>
          </div>

          <form
            onSubmit={handleAnalyze}
            className="flex flex-col gap-6 rounded-[26px] border border-[#c9c7bf]/50 bg-white p-5 sm:p-[22px] lg:flex-row lg:items-start lg:gap-7"
          >
            {/* Left Photo Column (Figma 218:161) */}
            <div className="flex w-full shrink-0 flex-col gap-2.5 lg:w-[544px]">
              <p className="text-base font-semibold text-[#24231d] sm:text-[18px]">Foto Material</p>

              <div className="relative h-[220px] w-full overflow-hidden rounded-[16px] bg-[#e9e8d9] sm:h-[271px]">
                <Image
                  src={photoSrc}
                  alt={`Foto material ${materialName}`}
                  unoptimized
                  fill
                  sizes="(min-width: 1024px) 544px, 100vw"
                  className="object-cover"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#24231d] sm:text-[15px]">
                    {photoFileName}
                  </p>
                  <p className="text-xs font-medium text-[#514f48] sm:text-[13px]">
                    JPG, PNG, atau WebP, maks. 10 MB
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoSelect}
                  className="sr-only"
                  aria-label="Unggah foto material"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#f1f0ea] px-4 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9] sm:text-[15px]"
                >
                  <Image
                    src="/images/upcycling/icon-gallery-add.svg"
                    alt=""
                    width={24}
                    height={24}
                    unoptimized
                    className="size-6 shrink-0"
                  />
                  <span>Ganti Foto</span>
                </button>
              </div>

              {photoError && (
                <p role="alert" className="text-xs font-medium text-[#713d2f]">
                  {photoError}
                </p>
              )}
            </div>

            {/* Right Fields Column (Figma 218:179) */}
            <div className="flex min-w-0 flex-1 flex-col gap-3.5">
              <label className="flex flex-col gap-1.5">
                <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                  Nama Material
                </span>
                <input
                  type="text"
                  value={materialName}
                  onChange={(e) => setMaterialName(e.target.value)}
                  placeholder="Contoh: Sisa Potongan Kayu Jati Belanda & Mahoni"
                  className="h-[52px] w-full rounded-[11px] border border-[#c9c7bf]/50 bg-[#fbf7e8]/60 px-4 text-base font-medium text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:bg-[#fbf7e8] focus:outline-none sm:text-[18px]"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                  Kategori
                </span>
                <div className="relative">
                  <select
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value as MaterialCategory)}
                    className="h-[52px] w-full appearance-none rounded-[11px] border border-[#c9c7bf]/50 bg-[#fbf7e8]/60 pl-4 pr-12 text-base font-medium text-[#24231d] focus:border-[#807d4a] focus:bg-[#fbf7e8] focus:outline-none sm:text-[18px]"
                  >
                    {CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <Image
                    src="/images/upcycling/icon-arrow-down.svg"
                    alt=""
                    width={24}
                    height={24}
                    unoptimized
                    className="pointer-events-none absolute top-1/2 right-4 size-6 -translate-y-1/2"
                  />
                </div>
              </label>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5">
                  <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                    Jumlah
                  </span>
                  <input
                    type="text"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    placeholder="Contoh: 1 ikat (5 kg)"
                    className="h-[52px] w-full rounded-[11px] border border-[#c9c7bf]/50 bg-[#fbf7e8]/60 px-4 text-base font-medium text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:bg-[#fbf7e8] focus:outline-none sm:text-[18px]"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                    Kondisi
                  </span>
                  <div className="relative">
                    <select
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      className="h-[52px] w-full appearance-none rounded-[11px] border border-[#c9c7bf]/50 bg-[#fbf7e8]/60 pl-4 pr-12 text-base font-medium text-[#24231d] focus:border-[#807d4a] focus:bg-[#fbf7e8] focus:outline-none sm:text-[18px]"
                    >
                      {CONDITION_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                    <Image
                      src="/images/upcycling/icon-arrow-down.svg"
                      alt=""
                      width={24}
                      height={24}
                      unoptimized
                      className="pointer-events-none absolute top-1/2 right-4 size-6 -translate-y-1/2"
                    />
                  </div>
                </label>
              </div>

              {analyzeError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[13px] border border-[#713d2f]/40 bg-[#fdf3f0] px-4 py-3 text-sm font-medium text-[#713d2f]"
                >
                  <span>{analyzeError.message}</span>
                  {analyzeError.actionHref && analyzeError.actionLabel && (
                    <Link
                      href={analyzeError.actionHref}
                      className="inline-flex min-h-10 items-center rounded-full bg-[#24231d] px-4 py-1.5 text-xs font-semibold text-[#fbf7e8] hover:bg-[#3a382f]"
                    >
                      {analyzeError.actionLabel}
                    </Link>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={analyzing}
                className="mt-1 inline-flex h-[56px] w-full items-center justify-center gap-2.5 rounded-[13px] bg-[#ebd67b] px-6 text-lg font-semibold text-[#24231d] transition-[background-color,transform] duration-150 hover:bg-[#e2c95e] active:scale-[0.99] disabled:opacity-60 sm:text-[20px]"
              >
                <Image
                  src="/images/upcycling/icon-magic-star.svg"
                  alt=""
                  width={24}
                  height={24}
                  unoptimized
                  className="size-6 shrink-0"
                />
                <span>{analyzing ? "Menganalisis dengan SABER AI..." : "Analisis Material"}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Section 2: Hasil Analisis Material (Figma 218:146) */}
        <section
          id="hasil-analisis-section"
          aria-labelledby="hasil-analisis-heading"
          className={`rounded-[26px] border px-5 py-6 sm:px-[26px] sm:py-6 ${
            analysis.safetyStatus === "blocked"
              ? "border-[#713d2f] bg-[#fdf3f0]"
              : "border-[#807d4a] bg-[#e9e8d9]"
          }`}
        >
          <div className="flex flex-col gap-[18px]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="inline-flex shrink-0 items-center justify-center rounded-[12px] bg-[#ebd67b] p-2.5">
                  <Image
                    src="/images/upcycling/icon-magic-star.svg"
                    alt=""
                    width={24}
                    height={24}
                    unoptimized
                    className="size-6 shrink-0"
                  />
                </div>
                <h2
                  id="hasil-analisis-heading"
                  className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-[#24231d] sm:text-[34px]"
                >
                  Hasil Analisis Material
                </h2>
              </div>

              <span className="inline-flex items-center gap-2 rounded-full border border-[#807d4a] bg-white px-3 py-1.5 text-sm font-semibold text-[#24231d] sm:text-[16px]">
                <Image
                  src="/images/upcycling/icon-tick-circle.svg"
                  alt=""
                  width={24}
                  height={24}
                  unoptimized
                  className="size-6 shrink-0"
                />
                <span>
                  {analyzing
                    ? "Memproses SABER AI..."
                    : analysis.safetyStatus === "blocked"
                      ? "Diblokir kebijakan keselamatan"
                      : analysis.source === "gemini"
                        ? "Analisis SABER AI selesai"
                        : "Contoh hasil analisis"}
                </span>
              </span>
            </div>

            {analysis.safetyStatus === "blocked" && analysis.safetyWarning ? (
              <div
                role="alert"
                className="rounded-[14px] border border-[#713d2f]/40 bg-white px-4 py-3.5 text-sm font-medium leading-relaxed text-[#713d2f] sm:text-base"
              >
                <p className="font-semibold text-[#713d2f]">
                  Material Tidak Aman untuk Upcycling
                </p>
                <p className="mt-1">{analysis.safetyWarning}</p>
              </div>
            ) : null}

            <p className="text-base font-medium leading-relaxed text-[#514f48] sm:text-[20px]">
              {analysis.analysisSummary}
            </p>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              <div className="flex flex-col gap-1 rounded-[12px] bg-white px-4 py-3.5">
                <span className="text-sm font-medium text-[#514f48] sm:text-[15px]">
                  Jenis Material
                </span>
                <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                  {analysis.materialType}
                </span>
              </div>
              <div className="flex flex-col gap-1 rounded-[12px] bg-white px-4 py-3.5">
                <span className="text-sm font-medium text-[#514f48] sm:text-[15px]">
                  Karakteristik
                </span>
                <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                  {analysis.characteristics}
                </span>
              </div>
              <div className="flex flex-col gap-1 rounded-[12px] bg-white px-4 py-3.5">
                <span className="text-sm font-medium text-[#514f48] sm:text-[15px]">
                  Potensi Pengolahan
                </span>
                <span className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                  {analysis.potential}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Upcycling Results (Figma 218:147) */}
        {analysis.safetyStatus === "safe" && activeIdea && (
          <section aria-label="Hasil rekomendasi dan panduan pengolahan" className="flex flex-col gap-7">
            {/* Pill Tabs (Figma 218:249) */}
            <div
              role="tablist"
              aria-label="Bagian hasil upcycling"
              className="inline-flex w-fit items-center gap-1 rounded-full bg-[#e9e8d9] p-[5px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "ide"}
                onClick={() => setActiveTab("ide")}
                className={`min-h-11 rounded-full px-5 py-2 text-base tracking-[-0.01em] transition-colors sm:text-[18px] ${
                  activeTab === "ide"
                    ? "border border-[#807d4a] bg-white font-semibold text-[#24231d]"
                    : "font-medium text-[#514f48] hover:text-[#24231d]"
                }`}
              >
                Ide Produk
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "cara"}
                onClick={() => {
                  setActiveTab("cara");
                  document
                    .getElementById("cara-pengolahan-section")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className={`min-h-11 rounded-full px-5 py-2 text-base tracking-[-0.01em] transition-colors sm:text-[18px] ${
                  activeTab === "cara"
                    ? "border border-[#807d4a] bg-white font-semibold text-[#24231d]"
                    : "font-medium text-[#514f48] hover:text-[#24231d]"
                }`}
              >
                Cara Pengolahan
              </button>
            </div>

            {/* Rekomendasi Produk (Figma 218:258) */}
            {activeTab === "ide" && (
              <div className="flex flex-col gap-[18px]">
                <div className="flex flex-col gap-1.5">
                  <h2 className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-[#24231d] sm:text-[34px]">
                    Rekomendasi Produk
                  </h2>
                  <p className="text-base font-medium leading-relaxed text-[#514f48] sm:text-[20px]">
                    {analysis.recommendationsSubtitle}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                  {analysis.ideas.map((idea) => {
                    const isSelected = idea.id === activeIdea.id;
                    const generatedUrl = generatedImages[idea.id];
                    const isGeneratingImage = Boolean(generatingImageIds[idea.id]);
                    const imageError = imageErrors[idea.id];
                    return (
                      <article
                        key={idea.id}
                        className={`group flex flex-col justify-between rounded-[23px] border bg-white p-2.5 text-left transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 ${
                          isSelected
                            ? "border-[#807d4a] ring-1 ring-[#807d4a]/40 shadow-[0_12px_28px_-12px_rgba(128,125,74,0.28)]"
                            : "border-[#c9c7bf]/50 hover:border-[#807d4a]/60"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedIdeaId(idea.id)}
                          aria-pressed={isSelected}
                          className="flex w-full flex-col items-start text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#807d4a]"
                        >
                          <div className="relative h-[210px] w-full overflow-hidden rounded-[15px] bg-[#e9e8d9] sm:h-[231px]">
                            <Image
                              src={generatedUrl ?? idea.image}
                              alt={idea.title}
                              unoptimized
                              fill
                              sizes="(min-width: 768px) 400px, 100vw"
                              className="object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                            />
                            {generatedUrl && !isGeneratingImage && (
                              <span className="absolute top-2.5 right-2.5 inline-flex items-center rounded-full bg-[#24231d]/85 px-2.5 py-1 text-[11px] font-semibold text-[#ebd67b] backdrop-blur-xs">
                                Visual AI
                              </span>
                            )}
                            {isGeneratingImage && (
                              <div className="absolute inset-0 flex items-end bg-[#fbf7e8]/60 p-3 backdrop-blur-[1px]">
                                <span className="inline-flex items-center gap-2 rounded-full bg-[#24231d] px-3 py-1.5 text-xs font-semibold text-[#ebd67b]">
                                  <span
                                    aria-hidden="true"
                                    className="size-2 animate-pulse rounded-full bg-[#ebd67b]"
                                  />
                                  Membuat visual AI...
                                </span>
                              </div>
                            )}
                          </div>

                          <div className="flex w-full flex-col items-start gap-2 p-[13px]">
                            <span
                              className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold text-[#24231d] sm:text-[14px] ${
                                idea.difficulty === "Sedang" ? "bg-[#ebd67b]" : "bg-[#e9e8d9]"
                              }`}
                            >
                              {idea.difficulty}
                            </span>
                            <h3 className="text-xl font-semibold leading-snug text-[#24231d] sm:text-[24px]">
                              {idea.title}
                            </h3>
                            <p className="text-sm font-medium leading-relaxed text-[#514f48] sm:text-[17px]">
                              {idea.description}
                            </p>
                          </div>
                        </button>

                        <div className="flex flex-col gap-1.5 px-[13px] pt-1 pb-2.5">
                          <button
                            type="button"
                            disabled={isGeneratingImage}
                            onClick={() =>
                              void generateIdeaVisual(idea, {
                                materialName: materialName.trim() || analysis.materialType,
                                category: analysis.category,
                              })
                            }
                            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-[11px] border border-[#807d4a]/45 bg-[#fbf7e8] px-3 py-2 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9] disabled:opacity-60 sm:text-sm"
                          >
                            {isGeneratingImage
                              ? "Membuat Visual AI..."
                              : generatedUrl
                                ? "Buat Ulang Visual AI"
                                : "Buat Visual AI"}
                          </button>
                          {imageError && (
                            <p className="text-xs leading-snug text-[#713d2f]">{imageError}</p>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Processing Guide (Figma 218:284) */}
            <div id="cara-pengolahan-section" className="flex flex-col gap-5 pt-1">
              {activeTab === "ide" && <div className="h-px w-full bg-[#c9c7bf]" />}

              <div className="flex flex-col gap-1.5">
                <h2 className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-[#24231d] sm:text-[34px]">
                  Cara Pengolahan
                </h2>
                <p className="text-base font-medium leading-relaxed text-[#514f48] sm:text-[20px]">
                  {activeIdea.guideSubtitle}
                </p>
              </div>

              <div className="flex flex-col items-start gap-6 lg:flex-row">
                {/* Left 4 Steps Card (Figma 218:290) */}
                <ol className="flex w-full flex-1 flex-col gap-4 rounded-[22px] border border-[#c9c7bf]/50 bg-white p-5 sm:p-6">
                  {activeIdea.steps.map((step, idx) => (
                    <li key={`${activeIdea.id}-step-${idx}`} className="flex flex-col gap-4">
                      {idx > 0 && <div className="h-px w-full bg-[#c9c7bf]" />}
                      <div className="flex items-start gap-3.5">
                        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-[#e9e8d9] text-base font-semibold text-[#24231d] sm:text-[18px]">
                          {idx + 1}
                        </span>
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <h3 className="text-lg font-semibold leading-snug text-[#24231d] sm:text-[20px]">
                            {step.title}
                          </h3>
                          <p className="text-sm font-medium leading-relaxed text-[#514f48] sm:text-[17px]">
                            {step.detail}
                          </p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>

                {/* Right Tools & Estimated Time Card (Figma 218:318) */}
                <aside className="flex w-full shrink-0 flex-col gap-3.5 rounded-[22px] border border-[#807d4a] bg-[#fbf7e8] p-5 sm:p-6 lg:w-[352px]">
                  <div className="flex items-center gap-2.5">
                    <Image
                      src="/images/upcycling/icon-setting.svg"
                      alt=""
                      width={24}
                      height={24}
                      unoptimized
                      className="size-6 shrink-0"
                    />
                    <h3 className="text-lg font-semibold text-[#24231d] sm:text-[19px]">
                      Alat yang Dibutuhkan
                    </h3>
                  </div>

                  <ul className="space-y-2.5 text-base font-medium text-[#514f48] sm:text-[17px]">
                    {activeIdea.tools.map((tool, toolIdx) => (
                      <li key={`${activeIdea.id}-tool-${toolIdx}`} className="flex items-start gap-2">
                        <span aria-hidden="true">•</span>
                        <span>{tool}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="my-1 h-px w-full bg-[#ebd67b]" />

                  <div className="flex items-center gap-2.5">
                    <Image
                      src="/images/upcycling/icon-clock.svg"
                      alt=""
                      width={24}
                      height={24}
                      unoptimized
                      className="size-6 shrink-0"
                    />
                    <h3 className="text-lg font-semibold text-[#24231d] sm:text-[19px]">
                      Estimasi Waktu
                    </h3>
                  </div>

                  <p className="text-base font-semibold text-[#24231d] sm:text-[18px]">
                    {activeIdea.estimatedTime}
                  </p>
                  <p className="text-sm font-medium leading-relaxed text-[#514f48] sm:text-[15px]">
                    {activeIdea.timeNote}
                  </p>
                </aside>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

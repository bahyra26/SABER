"use client";

import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api as convexApi } from "../../../../../convex/_generated/api";
import type { FunctionArgs } from "convex/server";
import { ConvexClientProvider } from "../../../convex-client-provider";
import { MaterialAnalysisCard, type AnalysisState } from "@/components/ai/material-analysis-card";
import { Badge, ConfirmDialog, ErrorState } from "@/components/shared/ui-states";
import {
  assessMaterialIntelligence,
  conditionLabels,
  materialFromReports,
  riskIndicators,
  type ConditionLabel,
  type MaterialIntelligenceResult,
  type MaterialReport,
  type RiskIndicator,
} from "@/lib/ai";
import {
  categoryNames,
  materialPhotoTypes,
  maxMaterialPhotoBytes,
  type SellerCategory,
} from "@/lib/materials";
import {
  conditionLabelNames,
  riskIndicatorLabels,
  safetyStatusLabels,
  suitabilityProfileLabels,
  suitabilityStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type DeliveryMethod, type MaterialVM, type ServiceError } from "@/types/domain";

type ConvexSubmit = (args: FunctionArgs<typeof convexApi.materials.submit>) => Promise<unknown>;
type ObservationStatus = "observed" | "not_observed" | "unknown" | "not_observable";
type TriStateRisk = "unknown" | "false" | "true";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";
const initialAnalysis = { status: "idle" } as const;

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Gagal membaca berkas foto."));
    };
    reader.onerror = () => reject(new Error("Gagal membaca berkas foto."));
    reader.readAsDataURL(file);
  });
}

function initialRisks(existing?: MaterialReport): Record<RiskIndicator, TriStateRisk> {
  const out = {} as Record<RiskIndicator, TriStateRisk>;
  for (const key of riskIndicators) {
    const val = existing?.risks?.[key];
    out[key] = val === true ? "true" : val === false ? "false" : "unknown";
  }
  return out;
}

function initialObservations(existing?: MaterialReport): Record<ConditionLabel, ObservationStatus> {
  const out = {} as Record<ConditionLabel, ObservationStatus>;
  for (const label of conditionLabels) {
    out[label] = existing?.observations?.[label] ?? "unknown";
  }
  return out;
}

export function SellerMaterialForm({
  aiEnabled,
  existingMaterial,
}: {
  aiEnabled: boolean;
  existingMaterial?: MaterialVM;
}) {
  const { isMock, sessionUser } = useApp();
  if (!isMock && process.env.NEXT_PUBLIC_CONVEX_URL && !existingMaterial) {
    return (
      <ConvexClientProvider>
        <ConnectedForm aiEnabled={aiEnabled} />
      </ConvexClientProvider>
    );
  }
  const canMockSave = isMock && sessionUser?.role === "seller";
  return (
    <MaterialForm
      aiEnabled={aiEnabled}
      existingMaterial={existingMaterial}
      canSubmitMock={canMockSave}
    />
  );
}

function ConnectedForm({ aiEnabled }: { aiEnabled: boolean }) {
  const viewer = useQuery(convexApi.materials.viewer);
  const submit = useMutation(convexApi.materials.submit);
  const listings = useQuery(convexApi.materials.listMine, viewer?.signedIn ? {} : "skip");
  return (
    <>
      <MaterialForm aiEnabled={aiEnabled} saveConvex={viewer?.signedIn ? submit : undefined} />
      {listings && listings.length > 0 && (
        <section
          lang="id"
          className="mx-auto mb-12 mt-8 w-full max-w-2xl"
          aria-labelledby="seller-listings"
        >
          <h2 id="seller-listings" className="mb-3 text-lg font-semibold">
            Listing terbaru Anda
          </h2>
          <ul className="divide-y divide-zinc-300 dark:divide-zinc-700">
            {listings.map((listing) => (
              <li key={listing._id} className="py-2 text-sm">
                <strong>{listing.title}</strong> · {categoryNames[listing.category]} ·{" "}
                {
                  {
                    pending_review: "Menunggu peninjauan",
                    approved: "Disetujui",
                    rejected: "Ditolak",
                  }[listing.status]
                }
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function MaterialForm({
  aiEnabled,
  saveConvex,
  canSubmitMock = false,
  existingMaterial,
}: {
  aiEnabled: boolean;
  saveConvex?: ConvexSubmit;
  canSubmitMock?: boolean;
  existingMaterial?: MaterialVM;
}) {
  const router = useRouter();
  const { api, sessionUser } = useApp();
  const isEditing = Boolean(existingMaterial);
  const categoryLocked =
    existingMaterial?.status === "pending_review" && Boolean(existingMaterial.reviewerReport);

  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState(existingMaterial?.imageUrls[0] ?? "");
  const [extraImages, setExtraImages] = useState<string[]>(
    existingMaterial?.imageUrls.slice(1) ?? [],
  );
  const [photoReady, setPhotoReady] = useState(Boolean(existingMaterial?.imageUrls[0]));
  const [analysis, setAnalysis] = useState<AnalysisState>(
    existingMaterial?.analysis ?? initialAnalysis,
  );
  const [category, setCategory] = useState<SellerCategory | "">(
    existingMaterial?.category ?? "",
  );
  const [title, setTitle] = useState(existingMaterial?.name ?? "");
  const [materialName, setMaterialName] = useState(existingMaterial?.subtype ?? "");
  const [condition, setCondition] = useState(existingMaterial?.conditionNote ?? "");
  const [location, setLocation] = useState(
    existingMaterial?.pickupAddress ?? sessionUser?.address ?? "",
  );
  const [city, setCity] = useState(existingMaterial?.city ?? sessionUser?.city ?? "Semarang");
  const [availableHours, setAvailableHours] = useState(
    existingMaterial?.availableHours ?? sessionUser?.operationalHours ?? "Senin–Sabtu 08.00–16.00 WIB",
  );
  const [expiresDays, setExpiresDays] = useState<string>("14");
  const [quantity, setQuantity] = useState(
    existingMaterial ? String(existingMaterial.quantity) : "",
  );
  const [unit, setUnit] = useState(existingMaterial?.unit ?? "kg");
  const [price, setPrice] = useState(
    existingMaterial ? String(existingMaterial.pricePerUnit) : "",
  );
  const [minimumOrder, setMinimumOrder] = useState(
    existingMaterial ? String(existingMaterial.minimumOrder) : "1",
  );
  const [description, setDescription] = useState(existingMaterial?.description ?? "");
  const [pickup, setPickup] = useState(
    existingMaterial ? existingMaterial.deliveryMethods.includes("pickup") : true,
  );
  const [localDelivery, setLocalDelivery] = useState(
    existingMaterial ? existingMaterial.deliveryMethods.includes("local_courier") : false,
  );

  // Structured MaterialReport fields
  const [origin, setOrigin] = useState(existingMaterial?.sellerReport?.origin ?? "");
  const [originUnknown, setOriginUnknown] = useState(
    existingMaterial?.sellerReport?.origin === null,
  );
  const [moisture, setMoisture] = useState<"unknown" | "dry" | "damp" | "wet">(
    existingMaterial?.sellerReport?.moisture ?? "unknown",
  );
  const [storageConditions, setStorageConditions] = useState<"unknown" | "protected" | "exposed">(
    existingMaterial?.sellerReport?.storageConditions ?? "unknown",
  );
  const [storageDays, setStorageDays] = useState(
    existingMaterial?.sellerReport?.storageDays !== null &&
      existingMaterial?.sellerReport?.storageDays !== undefined
      ? String(existingMaterial.sellerReport.storageDays)
      : "",
  );
  const [chemicalTreatment, setChemicalTreatment] = useState<TriStateRisk>(
    existingMaterial?.sellerReport?.chemicalTreatment === true
      ? "true"
      : existingMaterial?.sellerReport?.chemicalTreatment === false
        ? "false"
        : "unknown",
  );
  const [previousPlasticUse, setPreviousPlasticUse] = useState<
    "unknown" | "ordinary" | "chemical" | "medical"
  >(existingMaterial?.sellerReport?.previousPlasticUse ?? "unknown");
  const [observations, setObservations] = useState<Record<ConditionLabel, ObservationStatus>>(
    () => initialObservations(existingMaterial?.sellerReport),
  );
  const [risks, setRisks] = useState<Record<RiskIndicator, TriStateRisk>>(() =>
    initialRisks(existingMaterial?.sellerReport),
  );
  const [intendedUse, setIntendedUse] = useState(
    existingMaterial?.intendedUse ?? "textile_craft",
  );
  const [assessmentPreview, setAssessmentPreview] = useState<MaterialIntelligenceResult | null>(
    null,
  );

  const [photoError, setPhotoError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [serviceError, setServiceError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [cancelConfirmOpen, setCancelConfirmOpen] = useState(false);

  const uploadInput = useRef<HTMLInputElement>(null);
  const currentPhoto = useRef<AbortController | null>(null);
  const previewUrl = useRef("");
  const requestId = useRef("");
  const sending = useRef(false);

  const canSave = Boolean(saveConvex) || canSubmitMock;

  useEffect(() => () => {
    currentPhoto.current?.abort();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  function buildSellerReport(): MaterialReport {
    const mappedRisks = Object.fromEntries(
      riskIndicators.map((key) => [
        key,
        risks[key] === "true" ? true : risks[key] === "false" ? false : null,
      ]),
    ) as NonNullable<MaterialReport["risks"]>;

    const parsedDays = storageDays.trim() === "" ? null : Number(storageDays);
    return {
      origin: originUnknown ? null : origin.trim() || null,
      materialSubtype: materialName.trim() || null,
      moisture: moisture === "unknown" ? null : moisture,
      storageConditions: storageConditions === "unknown" ? null : storageConditions,
      storageDays:
        parsedDays !== null && Number.isSafeInteger(parsedDays) && parsedDays >= 0
          ? parsedDays
          : null,
      ...(category === "wood" && {
        chemicalTreatment:
          chemicalTreatment === "true" ? true : chemicalTreatment === "false" ? false : null,
      }),
      ...(category === "plastic" && {
        previousPlasticUse: previousPlasticUse === "unknown" ? null : previousPlasticUse,
      }),
      observations,
      risks: mappedRisks,
    };
  }

  function clearImage() {
    currentPhoto.current?.abort();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = "";
    setPreview("");
    setFile(undefined);
    setPhotoReady(false);
    setPhotoError("");
    setCategory("");
    setAnalysis(initialAnalysis);
  }

  async function analyze(photo: File, signal: AbortSignal) {
    if (!aiEnabled) {
      setAnalysis({ status: "unavailable" });
      return;
    }
    setAnalysis({ status: "loading_model" });
    try {
      const { analyzeMaterial } = await import("@/lib/ai/browser");
      if (signal.aborted) return;
      const result = await analyzeMaterial(
        photo,
        () => {
          if (!signal.aborted) setAnalysis({ status: "analyzing" });
        },
        signal,
      );
      if (!signal.aborted) setAnalysis(result);
    } catch {
      if (!signal.aborted) setAnalysis({ status: "unavailable" });
    }
  }

  async function selectPhoto(photo?: File) {
    clearImage();
    setDirty(true);
    if (!photo) return;
    if (
      !materialPhotoTypes.some((type) => type === photo.type) ||
      !photo.size ||
      photo.size > maxMaterialPhotoBytes
    ) {
      setPhotoError("Pilih foto JPEG, PNG, atau WebP dengan ukuran maksimal 5 MiB.");
      return;
    }
    const controller = new AbortController();
    currentPhoto.current = controller;
    const url = URL.createObjectURL(photo);
    previewUrl.current = url;
    const decoded = new window.Image();
    decoded.src = url;
    try {
      await decoded.decode();
    } catch {
      if (!controller.signal.aborted) {
        clearImage();
        setPhotoError("Foto gagal dibuka. Pilih file gambar yang valid.");
      }
      return;
    }
    if (controller.signal.aborted) return;
    setFile(photo);
    setPreview(url);
    setPhotoReady(true);
    await analyze(photo, controller.signal);
  }

  async function selectExtraPhotos(files: FileList | null) {
    if (!files || !files.length) return;
    const urls: string[] = [];
    for (const item of Array.from(files).slice(0, 3)) {
      if (!materialPhotoTypes.some((t) => t === item.type) || item.size > maxMaterialPhotoBytes) {
        setPhotoError("Foto tambahan harus JPEG/PNG/WebP maksimal 5 MiB.");
        return;
      }
      urls.push(await fileToDataUrl(item));
    }
    setExtraImages((prev) => [...prev, ...urls].slice(0, 4));
    setDirty(true);
  }

  function runFeasibilityCheck() {
    setSubmitError("");
    try {
      const report = buildSellerReport();
      const provenance = {
        source: "seller" as const,
        reportId: existingMaterial?.id ?? "local-preview",
        reportedAt: new Date().toISOString(),
      };
      const material = materialFromReports(
        {
          materialCategory: (category || "unknown") as SellerCategory,
          materialName: materialName.trim() || title.trim() || "Material belum dinamai",
          materialProvenance: provenance,
        },
        [{ report, provenance }],
      );
      const qtyNum = Number(quantity) > 0 ? Number(quantity) : 1;
      const result = assessMaterialIntelligence({
        material,
        quantity: { value: qtyNum, unit: unit.trim() || "kg" },
        intendedUse,
        classification: "analyzedAt" in analysis ? analysis : undefined,
      });
      setAssessmentPreview(result);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Gagal memeriksa kelayakan.");
    }
  }

  async function collectImagesForMock(): Promise<string[]> {
    const main = file
      ? await fileToDataUrl(file)
      : preview
        ? preview
        : [];
    const mainList = typeof main === "string" ? [main] : main;
    return [...mainList, ...extraImages];
  }

  async function handleSaveDraft() {
    if (!canSubmitMock || saving) return;
    setSaving(true);
    setSubmitError("");
    setServiceError(null);
    setNotice("");
    try {
      const deliveryMethods: DeliveryMethod[] = [
        ...(pickup ? (["pickup"] as const) : []),
        ...(localDelivery ? (["local_courier"] as const) : []),
      ];
      const imageUrls = await collectImagesForMock();
      const expiresAt =
        expiresDays === "none" ? null : Date.now() + Number(expiresDays || 14) * 86_400_000;
      const saved = await api.materials.saveDraft({
        id: existingMaterial?.id,
        name: title.trim() || "Draf Material",
        description: description.trim(),
        category: (category || "unknown") as SellerCategory,
        subtype: materialName.trim() || undefined,
        imageUrls,
        quantity: Number(quantity) || 1,
        unit: unit.trim() || "kg",
        pricePerUnit: Math.max(0, Math.round(Number(price) || 0)),
        minimumOrder: Math.max(1, Number(minimumOrder) || 1),
        city: city.trim() || "Semarang",
        pickupAddress: location.trim(),
        availableHours: availableHours.trim(),
        deliveryMethods: deliveryMethods.length ? deliveryMethods : ["pickup"],
        expiresAt,
        conditionNote: condition.trim(),
        intendedUse,
        analysis: "analyzedAt" in analysis ? analysis : undefined,
        sellerReport: buildSellerReport(),
        expectedVersion: existingMaterial?.version,
      });
      setDirty(false);
      setNotice("Draf material tersimpan.");
      if (!existingMaterial) {
        router.push(`/seller/materials/${saved.id}`);
      }
    } catch (err) {
      setServiceError(toServiceError(err));
    } finally {
      setSaving(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canSave || (!file && !preview) || !photoReady || !category || sending.current) return;

    sending.current = true;
    setSaving(true);
    setSubmitError("");
    setServiceError(null);
    setNotice("");

    try {
      requestId.current ||= crypto.randomUUID();
      if (saveConvex && file) {
        await saveConvex({
          requestId: requestId.current,
          photo: await file.arrayBuffer(),
          title,
          description,
          category,
          materialName,
          condition,
          quantity: Number(quantity),
          unit,
          price: Number(price),
          location,
          pickup,
          localDelivery,
          analysis: "analyzedAt" in analysis ? analysis : undefined,
          sellerReport: buildSellerReport(),
        });
        requestId.current = "";
        clearImage();
        setNotice("Listing terkirim dan menunggu peninjauan.");
      } else if (canSubmitMock) {
        const deliveryMethods: DeliveryMethod[] = [
          ...(pickup ? (["pickup"] as const) : []),
          ...(localDelivery ? (["local_courier"] as const) : []),
        ];
        const imageUrls = await collectImagesForMock();
        const expiresAt =
          expiresDays === "none" ? null : Date.now() + Number(expiresDays || 14) * 86_400_000;
        const payload = {
          id: existingMaterial?.id,
          name: title,
          description,
          category,
          subtype: materialName || undefined,
          imageUrls,
          quantity: Number(quantity),
          unit,
          pricePerUnit: Number(price),
          minimumOrder: Number(minimumOrder) || 1,
          city,
          pickupAddress: location,
          availableHours,
          deliveryMethods,
          expiresAt,
          conditionNote: condition,
          intendedUse,
          analysis: "analyzedAt" in analysis ? analysis : undefined,
          sellerReport: buildSellerReport(),
          expectedVersion: existingMaterial?.version,
        };
        const saved = isEditing && existingMaterial
          ? await api.materials.update(existingMaterial.id, payload)
          : await api.materials.createAndSubmit(payload, requestId.current);
        requestId.current = "";
        setDirty(false);
        setNotice("Listing terkirim dan menunggu peninjauan.");
        router.push(`/seller/materials/${saved.id}`);
      }
    } catch (error) {
      if (error instanceof ConvexError && typeof error.data === "string") {
        setSubmitError(error.data);
      } else {
        setServiceError(toServiceError(error));
        setSubmitError("Listing belum terkirim. Periksa data lalu coba lagi.");
      }
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  return (
    <div lang="id" className="mx-auto w-full max-w-2xl px-1 py-4 font-sans sm:px-4">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight">
          {isEditing ? "Edit material" : "Tambah material"}
        </h1>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Unggah satu foto sisa produksi untuk membantu pembeli mengenali material.
        </p>
        {existingMaterial?.status === "published" && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Perhatian: mengubah data material yang sudah tayang akan mengirim ulang listing ke antrean peninjauan admin.
          </p>
        )}
      </div>

      <form className="mt-6 space-y-6" onSubmit={submit}>
        <fieldset disabled={saving} className="min-w-0 space-y-6">
          {/* 1. Foto & AI */}
          <section className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">1. Foto & Analisis Kategori AI</h2>
            <div className="space-y-2">
              <label htmlFor="seller-photo" className="block text-sm font-medium">
                Foto material
              </label>
              <input
                id="seller-photo"
                ref={uploadInput}
                type="file"
                accept={materialPhotoTypes.join(",")}
                required={!existingMaterial}
                aria-describedby="photo-help"
                onChange={(event) => {
                  void selectPhoto(event.currentTarget.files?.[0]);
                }}
                className="block max-w-full text-sm file:mr-3 file:rounded-lg file:border file:border-zinc-500 file:px-3 file:py-2"
              />
              <p id="photo-help" className="text-sm text-zinc-700 dark:text-zinc-300">
                JPEG, PNG, atau WebP. Maksimal 5 MiB.
              </p>
              {photoError && (
                <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                  {photoError}
                </p>
              )}
              {preview && (
                <Image
                  src={preview}
                  alt="Pratinjau foto material"
                  unoptimized
                  width={640}
                  height={360}
                  className="h-auto max-h-72 w-full rounded-xl bg-zinc-100 object-contain dark:bg-zinc-900"
                />
              )}
              {preview && (
                <button
                  type="button"
                  className="text-sm underline underline-offset-4"
                  onClick={() => {
                    if (uploadInput.current) uploadInput.current.value = "";
                    clearImage();
                    setDirty(true);
                  }}
                >
                  Hapus foto
                </button>
              )}
            </div>

            <div className="space-y-2">
              <label htmlFor="seller-extra-photos" className="block text-sm font-medium">
                Foto tambahan (opsional)
              </label>
              <input
                id="seller-extra-photos"
                type="file"
                multiple
                accept={materialPhotoTypes.join(",")}
                onChange={(event) => void selectExtraPhotos(event.currentTarget.files)}
                className="block max-w-full text-xs file:mr-2 file:rounded-lg file:border file:border-zinc-400 file:px-2.5 file:py-1.5"
              />
              {extraImages.length > 0 && (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {extraImages.length} foto tambahan dipilih.{" "}
                  <button
                    type="button"
                    onClick={() => setExtraImages([])}
                    className="underline underline-offset-2"
                  >
                    Hapus foto tambahan
                  </button>
                </p>
              )}
            </div>

            {aiEnabled && (
              <MaterialAnalysisCard
                state={analysis}
                onConfirm={(predicted) => {
                  if (!categoryLocked) {
                    setCategory(predicted);
                    setDirty(true);
                  }
                }}
                onRetry={() => {
                  if (file && currentPhoto.current) void analyze(file, currentPhoto.current.signal);
                }}
              />
            )}
          </section>

          {/* 2. Identitas, Stok, Harga, Lokasi */}
          <section className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">2. Identitas, Stok, Harga & Pengiriman</h2>
            <label className="block space-y-2 text-sm font-medium">
              <span>Kategori material</span>
              <select
                required
                disabled={categoryLocked}
                className={inputClass}
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as SellerCategory | "");
                  setDirty(true);
                }}
              >
                <option value="">Pilih kategori</option>
                {Object.entries(categoryNames).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {categoryLocked && (
                <span className="block text-xs text-amber-700 dark:text-amber-300">
                  Kategori dikunci karena moderator sudah mencatat observasi.
                </span>
              )}
            </label>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2 text-sm font-medium">
                <span>Judul listing</span>
                <input
                  name="title"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => {
                    setTitle(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Nama spesifik material</span>
                <input
                  name="materialName"
                  required
                  maxLength={100}
                  placeholder="Contoh: katun, denim, PET, pinus, kaca"
                  value={materialName}
                  onChange={(e) => {
                    setMaterialName(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Kondisi menurut penjual</span>
                <input
                  name="condition"
                  required
                  maxLength={240}
                  value={condition}
                  onChange={(e) => {
                    setCondition(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Lokasi</span>
                <input
                  name="location"
                  required
                  maxLength={160}
                  value={location}
                  onChange={(e) => {
                    setLocation(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Jumlah</span>
                <input
                  name="quantity"
                  type="number"
                  required
                  min="0.01"
                  max="1000000000"
                  step="any"
                  value={quantity}
                  onChange={(e) => {
                    setQuantity(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Satuan</span>
                <input
                  name="unit"
                  required
                  maxLength={20}
                  value={unit}
                  onChange={(e) => {
                    setUnit(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Harga (Rp)</span>
                <input
                  name="price"
                  type="number"
                  required
                  min="0"
                  max="1000000000000"
                  step="1"
                  value={price}
                  onChange={(e) => {
                    setPrice(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Minimum pembelian</span>
                <input
                  name="minimumOrder"
                  type="number"
                  required
                  min="0.01"
                  step="any"
                  value={minimumOrder}
                  onChange={(e) => {
                    setMinimumOrder(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Kota (untuk filter kurir lokal)</span>
                <input
                  name="city"
                  required
                  maxLength={60}
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                <span>Masa aktif listing</span>
                <select
                  value={expiresDays}
                  onChange={(e) => {
                    setExpiresDays(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                >
                  <option value="3">3 hari (organik/cepat rusak)</option>
                  <option value="7">7 hari</option>
                  <option value="14">14 hari</option>
                  <option value="30">30 hari</option>
                  <option value="none">Tanpa batas waktu</option>
                </select>
              </label>
            </div>

            <label className="block space-y-2 text-sm font-medium">
              <span>Jam tersedia pengambilan</span>
              <input
                name="availableHours"
                maxLength={120}
                value={availableHours}
                onChange={(e) => {
                  setAvailableHours(e.target.value);
                  setDirty(true);
                }}
                className={inputClass}
              />
            </label>

            <label className="block space-y-2 text-sm font-medium">
              <span>Deskripsi</span>
              <textarea
                name="description"
                rows={3}
                required
                maxLength={2000}
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setDirty(true);
                }}
                className={inputClass}
              />
            </label>

            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="pickup"
                  checked={pickup}
                  onChange={(e) => {
                    setPickup(e.target.checked);
                    setDirty(true);
                  }}
                />
                <span>Bisa diambil</span>
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  name="localDelivery"
                  checked={localDelivery}
                  onChange={(e) => {
                    setLocalDelivery(e.target.checked);
                    setDirty(true);
                  }}
                />
                <span>Bisa dikirim lokal</span>
              </label>
            </div>
          </section>

          {/* 3. Bukti Kondisi & Risiko (MaterialReport) */}
          <section className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">3. Bukti Kondisi & Deklarasi Risiko</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Pilih &quot;Belum diketahui&quot; bila Anda tidak yakin; jangan menandai aman jika tidak pasti.
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Asal bahan sisa produksi</span>
                  <input
                    type="text"
                    disabled={originUnknown}
                    value={origin}
                    onChange={(e) => {
                      setOrigin(e.target.value);
                      setDirty(true);
                    }}
                    placeholder="Contoh: sisa potong konveksi kemeja"
                    className={inputClass}
                  />
                </label>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={originUnknown}
                    onChange={(e) => {
                      setOriginUnknown(e.target.checked);
                      setDirty(true);
                    }}
                  />
                  <span>Asal bahan belum diketahui (unknown)</span>
                </label>
              </div>

              <label className="block space-y-1 text-sm font-medium">
                <span>Kelembapan</span>
                <select
                  value={moisture}
                  onChange={(e) => {
                    setMoisture(e.target.value as typeof moisture);
                    setDirty(true);
                  }}
                  className={inputClass}
                >
                  <option value="unknown">Belum diketahui</option>
                  <option value="dry">Kering</option>
                  <option value="damp">Lembap</option>
                  <option value="wet">Basah</option>
                </select>
              </label>

              <label className="block space-y-1 text-sm font-medium">
                <span>Kondisi penyimpanan</span>
                <select
                  value={storageConditions}
                  onChange={(e) => {
                    setStorageConditions(e.target.value as typeof storageConditions);
                    setDirty(true);
                  }}
                  className={inputClass}
                >
                  <option value="unknown">Belum diketahui</option>
                  <option value="protected">Tertutup / terlindung</option>
                  <option value="exposed">Terbuka</option>
                </select>
              </label>

              <label className="block space-y-1 text-sm font-medium">
                <span>Durasi penyimpanan (hari, kosongkan jika tidak tahu)</span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={storageDays}
                  onChange={(e) => {
                    setStorageDays(e.target.value);
                    setDirty(true);
                  }}
                  className={inputClass}
                />
              </label>

              {category === "wood" && (
                <label className="block space-y-1 text-sm font-medium">
                  <span>Perlakuan kimia kayu (cat/anti-rayap)</span>
                  <select
                    value={chemicalTreatment}
                    onChange={(e) => {
                      setChemicalTreatment(e.target.value as TriStateRisk);
                      setDirty(true);
                    }}
                    className={inputClass}
                  >
                    <option value="unknown">Belum diketahui</option>
                    <option value="false">Tidak ada perlakuan kimia</option>
                    <option value="true">Ada perlakuan kimia</option>
                  </select>
                </label>
              )}

              {category === "plastic" && (
                <label className="block space-y-1 text-sm font-medium">
                  <span>Riwayat penggunaan plastik sebelumnya</span>
                  <select
                    value={previousPlasticUse}
                    onChange={(e) => {
                      setPreviousPlasticUse(e.target.value as typeof previousPlasticUse);
                      setDirty(true);
                    }}
                    className={inputClass}
                  >
                    <option value="unknown">Belum diketahui</option>
                    <option value="ordinary">Penggunaan biasa (non-kimia/non-medis)</option>
                    <option value="chemical">Pernah berisi bahan kimia</option>
                    <option value="medical">Pernah untuk keperluan medis</option>
                  </select>
                </label>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="text-sm font-medium">Observasi kondisi fisik (penjual)</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {conditionLabels.map((label) => (
                  <label key={label} className="block space-y-1 text-xs font-medium">
                    <span>{conditionLabelNames[label]}</span>
                    <select
                      value={observations[label]}
                      onChange={(e) => {
                        setObservations((prev) => ({
                          ...prev,
                          [label]: e.target.value as ObservationStatus,
                        }));
                        setDirty(true);
                      }}
                      className={inputClass}
                    >
                      <option value="unknown">Belum diketahui</option>
                      <option value="not_observed">Tidak terlihat</option>
                      <option value="observed">Terlihat</option>
                      <option value="not_observable">Tidak dapat diamati</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Deklarasi indikator risiko</h3>
                <button
                  type="button"
                  onClick={() => {
                    setRisks(
                      Object.fromEntries(riskIndicators.map((k) => [k, "false"])) as Record<
                        RiskIndicator,
                        TriStateRisk
                      >,
                    );
                    setDirty(true);
                  }}
                  className="rounded-md border border-zinc-400 px-2.5 py-1 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  Tandai semua tidak ada (deklarasi penjual)
                </button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {riskIndicators.map((risk) => (
                  <label key={risk} className="block space-y-1 text-xs font-medium">
                    <span>{riskIndicatorLabels[risk]}</span>
                    <select
                      value={risks[risk]}
                      onChange={(e) => {
                        setRisks((prev) => ({
                          ...prev,
                          [risk]: e.target.value as TriStateRisk,
                        }));
                        setDirty(true);
                      }}
                      className={inputClass}
                    >
                      <option value="unknown">Belum diketahui</option>
                      <option value="false">Tidak terindikasi</option>
                      <option value="true">Ada indikasi</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>
          </section>

          {/* 4. Tujuan Penggunaan & Preview Kelayakan Phase 8 */}
          <section className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">4. Tujuan Penggunaan & Pratinjau Kelayakan</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-0 flex-1 space-y-1 text-sm font-medium">
                <span>Tujuan penggunaan untuk simulasi kelayakan</span>
                <select
                  value={intendedUse}
                  onChange={(e) => setIntendedUse(e.target.value)}
                  className={inputClass}
                >
                  {Object.entries(suitabilityProfileLabels).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                onClick={runFeasibilityCheck}
                className="rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                Periksa Kelayakan
              </button>
            </div>

            {assessmentPreview && (
              <div className="space-y-2 rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-sm dark:border-zinc-700 dark:bg-zinc-900">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    tone={
                      assessmentPreview.safety.status === "blocked"
                        ? "danger"
                        : assessmentPreview.safety.status === "needs_review"
                          ? "warning"
                          : "success"
                    }
                  >
                    {safetyStatusLabels[assessmentPreview.safety.status]}
                  </Badge>
                  {assessmentPreview.suitability && (
                    <Badge tone="neutral">
                      {suitabilityStatusLabels[assessmentPreview.suitability.status]}
                    </Badge>
                  )}
                </div>
                <p>
                  Skor kecocokan untuk{" "}
                  <strong>{suitabilityProfileLabels[intendedUse] ?? intendedUse}</strong>:{" "}
                  <strong>
                    {assessmentPreview.suitability?.score === null ||
                    assessmentPreview.suitability?.score === undefined
                      ? "Belum cukup informasi"
                      : `${assessmentPreview.suitability.score}/100`}
                  </strong>
                </p>
                {assessmentPreview.missingInformation.length > 0 && (
                  <details>
                    <summary className="cursor-pointer font-medium">
                      Informasi yang masih kurang ({assessmentPreview.missingInformation.length})
                    </summary>
                    <ul className="mt-1 list-disc pl-5 text-xs">
                      {assessmentPreview.missingInformation.map((item, idx) => (
                        <li key={`${item.field}-${idx}`}>{item.message}</li>
                      ))}
                    </ul>
                  </details>
                )}
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Pratinjau ini bersifat lokal. Keputusan verifikasi & publikasi akhir ditetapkan oleh admin dan guardrail server.
                </p>
              </div>
            )}
          </section>
        </fieldset>

        {!canSave && (
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            Penyimpanan memerlukan akun penjual yang terhubung.{" "}
            <Link href="/login" className="underline underline-offset-4">
              Masuk sebagai penjual
            </Link>
            .
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canSave || saving || !photoReady || !category}
            className="rounded-full bg-foreground px-5 py-3 text-sm font-medium text-background disabled:opacity-50"
          >
            {saving ? "Mengirim listing…" : "Kirim untuk ditinjau"}
          </button>

          {canSubmitMock && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveDraft()}
              className="rounded-full border border-zinc-500 px-5 py-3 text-sm font-medium disabled:opacity-50"
            >
              Simpan Draft
            </button>
          )}

          {canSubmitMock && (
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                if (dirty) setCancelConfirmOpen(true);
                else router.push("/seller/materials");
              }}
              className="rounded-full border border-zinc-400 px-4 py-3 text-sm"
            >
              Batal
            </button>
          )}
        </div>

        {submitError && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {submitError}
          </p>
        )}
        {serviceError && <ErrorState error={serviceError} />}
        {notice && (
          <p role="status" className="text-sm font-medium">
            {notice}
          </p>
        )}
      </form>

      <ConfirmDialog
        open={cancelConfirmOpen}
        title="Batalkan perubahan?"
        description="Perubahan pada form yang belum disimpan akan hilang."
        confirmLabel="Ya, Tinggalkan"
        onCancel={() => setCancelConfirmOpen(false)}
        onConfirm={() => {
          setCancelConfirmOpen(false);
          router.push("/seller/materials");
        }}
      />
    </div>
  );
}

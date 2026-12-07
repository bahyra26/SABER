"use client";

import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { api as convexApi } from "../../../../../convex/_generated/api";
import type { FunctionArgs } from "convex/server";
import { ConvexClientProvider } from "../../../convex-client-provider";
import { MaterialAnalysisCard, type AnalysisState } from "@/components/ai/material-analysis-card";
import { Badge, ConfirmDialog, ErrorState } from "@/components/shared/ui-states";
import {
  assessMaterialIntelligence,
  conditionLabels,
  materialCapabilities,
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
  MANDATORY_SELLER_DECLARATION_TEXT,
  MOCK_REVISED_POLICY_CONFIG,
  REVISED_BLACKLIST_ITEMS,
  detectProhibitedHazardSignals,
  evaluateRevisedPolicyOverlay,
} from "@/lib/policy/mock-revised-policy";
import {
  conditionLabelNames,
  deliveryMethodLabels,
  materialCharacteristicsLabels,
  riskIndicatorLabels,
  safetyStatusLabels,
  suitabilityProfileLabels,
  suitabilityStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type BlacklistKey,
  type BlacklistSignalState,
  type MaterialVM,
  type RevisedBlacklistChecklist,
  type ServiceError,
} from "@/types/domain";

type ConvexSubmit = (args: FunctionArgs<typeof convexApi.materials.submit>) => Promise<unknown>;
type ObservationStatus = "observed" | "not_observed" | "unknown" | "not_observable";
type TriStateRisk = "unknown" | "false" | "true";

type ExtraPhotoItem = {
  id: string;
  url: string;
  file?: File;
};

function nextPhotoId(): string {
  return `extra-${crypto.randomUUID()}`;
}

function nowMs(): number {
  return Date.now();
}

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

function toDateTimeLocalString(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function fromDateTimeLocalString(val: string): number | null {
  if (!val.trim()) return null;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : null;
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

function initialChecklist(
  existing?: RevisedBlacklistChecklist,
): Record<BlacklistKey, BlacklistSignalState> {
  const out = {} as Record<BlacklistKey, BlacklistSignalState>;
  for (const item of REVISED_BLACKLIST_ITEMS) {
    out[item.key] = existing?.[item.key] ?? "suspected_or_unknown";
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
  const [extraPhotos, setExtraPhotos] = useState<ExtraPhotoItem[]>(() =>
    (existingMaterial?.imageUrls.slice(1) ?? []).map((url, idx) => ({
      id: `existing-${idx}`,
      url,
    })),
  );
  const [photoReady, setPhotoReady] = useState(Boolean(existingMaterial?.imageUrls[0]));
  const [analysis, setAnalysis] = useState<AnalysisState>(
    existingMaterial?.analysis ?? initialAnalysis,
  );
  const [category, setCategory] = useState<SellerCategory | "">(
    existingMaterial?.category ?? "",
  );
  const [editingCategoryFromAi, setEditingCategoryFromAi] = useState(
    Boolean(existingMaterial?.sellerCorrected),
  );
  const [title, setTitle] = useState(existingMaterial?.name ?? "");
  const [materialName, setMaterialName] = useState(existingMaterial?.subtype ?? "");
  const [generatedAtStr, setGeneratedAtStr] = useState(
    existingMaterial?.generatedAt ? toDateTimeLocalString(existingMaterial.generatedAt) : "",
  );
  const [condition, setCondition] = useState(existingMaterial?.conditionNote ?? "");
  const [location, setLocation] = useState(
    existingMaterial?.pickupAddress ??
      sessionUser?.pickupLocation ??
      sessionUser?.address ??
      "",
  );
  const [city, setCity] = useState(
    existingMaterial?.city ?? sessionUser?.city ?? MOCK_REVISED_POLICY_CONFIG.demoCityPlaceholder,
  );
  const [availableHours, setAvailableHours] = useState(
    existingMaterial?.availableHours ?? sessionUser?.operationalHours ?? "Senin–Sabtu 08.00–16.00 WIB",
  );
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
  const [blacklistChecklist, setBlacklistChecklist] = useState<
    Record<BlacklistKey, BlacklistSignalState>
  >(() => initialChecklist(existingMaterial?.sellerBlacklistChecklist));
  // Never auto-check mandatory seller declaration
  const [declaredFree, setDeclaredFree] = useState(
    existingMaterial?.declaredFreeOfProhibitedMaterials ?? false,
  );
  const [blacklistModalOpen, setBlacklistModalOpen] = useState(false);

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
  const extraUploadInput = useRef<HTMLInputElement>(null);
  const currentPhoto = useRef<AbortController | null>(null);
  const previewUrl = useRef("");
  const requestId = useRef("");
  const sending = useRef(false);
  const categoryRevision = useRef(0);

  const canSave = Boolean(saveConvex) || canSubmitMock;

  useEffect(() => () => {
    currentPhoto.current?.abort();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  function buildSellerReportSnapshot(): MaterialReport {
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

  // Live automatic policy preview (no Date.now inside render: uses static reference ISO string for provenance)
  const policyPreview = useMemo(() => {
    const report = {
      origin: originUnknown ? null : origin.trim() || null,
      materialSubtype: materialName.trim() || null,
      moisture: moisture === "unknown" ? null : moisture,
      storageConditions: storageConditions === "unknown" ? null : storageConditions,
      observations,
      risks: Object.fromEntries(
        riskIndicators.map((key) => [
          key,
          risks[key] === "true" ? true : risks[key] === "false" ? false : null,
        ]),
      ) as NonNullable<MaterialReport["risks"]>,
      ...(category === "wood" && {
        chemicalTreatment:
          chemicalTreatment === "true" ? true : chemicalTreatment === "false" ? false : null,
      }),
      ...(category === "plastic" && {
        previousPlasticUse: previousPlasticUse === "unknown" ? null : previousPlasticUse,
      }),
    };
    const provenance = {
      source: "seller" as const,
      reportId: "local-preview",
      reportedAt: "2026-12-04T00:00:00.000Z",
    };
    const mat = materialFromReports(
      {
        materialCategory: (category || "unknown") as SellerCategory,
        materialName: materialName.trim() || title.trim() || "Material",
        materialProvenance: provenance,
      },
      [{ report, provenance }],
    );
    const intel = assessMaterialIntelligence({
      material: mat,
      quantity: { value: Number(quantity) > 0 ? Number(quantity) : 1, unit: unit.trim() || "kg" },
      classification: "analyzedAt" in analysis ? analysis : undefined,
    });
    return evaluateRevisedPolicyOverlay({
      category: (category || "unknown") as SellerCategory,
      city,
      pickupAddress: location,
      declaredFreeOfProhibitedMaterials: declaredFree,
      generatedAt: fromDateTimeLocalString(generatedAtStr),
      materialText: {
        name: title,
        subtype: materialName,
        description,
        conditionNote: condition,
        origin: originUnknown ? null : origin,
      },
      sellerReport: report,
      sellerBlacklistChecklist: blacklistChecklist,
      intelligence: intel,
    });
  }, [
    analysis,
    blacklistChecklist,
    category,
    chemicalTreatment,
    city,
    condition,
    declaredFree,
    description,
    generatedAtStr,
    location,
    materialName,
    moisture,
    observations,
    origin,
    originUnknown,
    previousPlasticUse,
    quantity,
    risks,
    storageConditions,
    title,
    unit,
  ]);

  const anyBlacklistConfirmed = Object.values(blacklistChecklist).some((v) => v === "present");
  const anyRiskConfirmed = Object.values(risks).some((v) => v === "true");
  const textHazardDetected =
    detectProhibitedHazardSignals({
      name: title,
      subtype: materialName,
      description,
      conditionNote: condition,
      origin: originUnknown ? null : origin,
    }).length > 0;
  const nonVisualPolicyBlocked = anyBlacklistConfirmed || anyRiskConfirmed || textHazardDetected;

  function jumpToSection(sectionId: string) {
    if (typeof document === "undefined") return;
    document.getElementById(sectionId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearImage() {
    currentPhoto.current?.abort();
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = "";
    setPreview("");
    setFile(undefined);
    setPhotoReady(false);
    setPhotoError("");
    if (!categoryLocked) {
      categoryRevision.current++;
      setCategory("");
    }
    setAnalysis(initialAnalysis);
  }

  async function analyzeAllPhotos(
    mainFile: File | undefined,
    extras: readonly ExtraPhotoItem[],
    options?: { bypassCache?: boolean },
  ) {
    currentPhoto.current?.abort();
    const targets: { file: File; photoIndex: number; photoLabel: string }[] = [];
    if (mainFile) {
      targets.push({ file: mainFile, photoIndex: 0, photoLabel: "Foto 1 (Utama)" });
    }
    extras.forEach((entry, idx) => {
      if (entry.file) {
        targets.push({
          file: entry.file,
          photoIndex: idx + 1,
          photoLabel: `Foto ${idx + 2}`,
        });
      }
    });
    if (targets.length === 0) {
      setAnalysis(initialAnalysis);
      return;
    }
    if (!aiEnabled) {
      setAnalysis({ status: "unavailable" });
      return;
    }
    const controller = new AbortController();
    currentPhoto.current = controller;
    const { signal } = controller;
    setAnalysis({
      status: "loading_model",
      progressText:
        targets.length > 1
          ? `Menyiapkan analisis ${targets.length} foto...`
          : "Menyiapkan analisis foto...",
    });
    const revision = categoryRevision.current;
    try {
      const { analyzeMaterialPhotos } = await import("@/lib/ai/browser");
      if (signal.aborted) return;
      const result = await analyzeMaterialPhotos(
        targets,
        ({ stage, current, total }) => {
          if (signal.aborted) return;
          if (stage === "loading_model") {
            setAnalysis({
              status: "loading_model",
              progressText:
                total > 1
                  ? `Menyiapkan analisis ${total} foto...`
                  : "Menyiapkan analisis foto...",
            });
          } else {
            setAnalysis({
              status: "analyzing",
              progressText:
                total > 1
                  ? `Sedang menganalisis foto ${current} dari ${total}...`
                  : "Sedang menganalisis foto...",
            });
          }
        },
        signal,
        options,
      );
      if (!signal.aborted) {
        setAnalysis(result);
        const visualBlocked = result.visualSafetySummary?.verdict === "hazardous_b3";
        const visualUnsupported = result.visualSafetySummary?.verdict === "uncertain_or_unsupported";
        if (
          !visualBlocked &&
          !visualUnsupported &&
          result.status === "completed" &&
          result.consistency !== "inconsistent" &&
          result.consistency !== "partial_error" &&
          result.consistency !== "hazardous_photo" &&
          !nonVisualPolicyBlocked &&
          !categoryLocked &&
          revision === categoryRevision.current
        ) {
          setCategory(result.predictedCategory);
          setEditingCategoryFromAi(false);
          setDirty(true);
        } else if (visualBlocked && !categoryLocked && revision === categoryRevision.current) {
          setEditingCategoryFromAi(false);
        }
      }
    } catch {
      if (!signal.aborted) setAnalysis({ status: "unavailable" });
    }
  }

  async function selectPhoto(photo?: File) {
    clearImage();
    setDirty(true);
    if (!photo) {
      if (extraPhotos.some((item) => Boolean(item.file))) {
        void analyzeAllPhotos(undefined, extraPhotos);
      }
      return;
    }
    if (
      !materialPhotoTypes.some((type) => type === photo.type) ||
      !photo.size ||
      photo.size > maxMaterialPhotoBytes
    ) {
      setPhotoError("Pilih foto JPEG, PNG, atau WebP dengan ukuran maksimal 5 MiB.");
      return;
    }
    const url = URL.createObjectURL(photo);
    previewUrl.current = url;
    const decoded = new window.Image();
    decoded.src = url;
    try {
      await decoded.decode();
    } catch {
      clearImage();
      setPhotoError("Foto gagal dibuka. Pilih file gambar yang valid.");
      return;
    }
    setFile(photo);
    setPreview(url);
    setPhotoReady(true);
    await analyzeAllPhotos(photo, extraPhotos);
  }

  async function selectExtraPhotos(files: FileList | null) {
    if (!files || !files.length) return;
    setPhotoError("");
    const remainingSlots = Math.max(0, 4 - extraPhotos.length);
    if (remainingSlots === 0) {
      setPhotoError("Maksimal 4 foto tambahan (total 5 foto termasuk foto utama).");
      return;
    }
    const added: ExtraPhotoItem[] = [];
    for (const item of Array.from(files).slice(0, remainingSlots)) {
      if (!materialPhotoTypes.some((t) => t === item.type) || !item.size || item.size > maxMaterialPhotoBytes) {
        setPhotoError("Foto tambahan harus JPEG, PNG, atau WebP maksimal 5 MiB.");
        return;
      }
      const url = await fileToDataUrl(item);
      added.push({
        id: nextPhotoId(),
        url,
        file: item,
      });
    }
    const nextExtras = [...extraPhotos, ...added].slice(0, 4);
    setExtraPhotos(nextExtras);
    if (extraUploadInput.current) extraUploadInput.current.value = "";
    setDirty(true);
    await analyzeAllPhotos(file, nextExtras);
  }

  async function removeExtraPhoto(id: string) {
    const nextExtras = extraPhotos.filter((item) => item.id !== id);
    setExtraPhotos(nextExtras);
    setDirty(true);
    await analyzeAllPhotos(file, nextExtras);
  }

  async function clearAllExtraPhotos() {
    setExtraPhotos([]);
    if (extraUploadInput.current) extraUploadInput.current.value = "";
    setDirty(true);
    await analyzeAllPhotos(file, []);
  }

  function runFeasibilityCheck() {
    setSubmitError("");
    try {
      const report = buildSellerReportSnapshot();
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
    const main = file ? await fileToDataUrl(file) : preview ? preview : [];
    const mainList = typeof main === "string" ? [main] : main;
    return [...mainList, ...extraPhotos.map((item) => item.url)];
  }

  async function handleSaveDraft() {
    if (!canSubmitMock || saving) return;
    setSaving(true);
    setSubmitError("");
    setServiceError(null);
    setNotice("");
    try {
      const imageUrls = await collectImagesForMock();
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
        city: city.trim() || MOCK_REVISED_POLICY_CONFIG.demoCityPlaceholder,
        pickupAddress: location.trim(),
        availableHours: availableHours.trim(),
        generatedAt: fromDateTimeLocalString(generatedAtStr),
        conditionNote: condition.trim(),
        intendedUse,
        analysis: "analyzedAt" in analysis ? analysis : undefined,
        sellerReport: buildSellerReportSnapshot(),
        sellerBlacklistChecklist: blacklistChecklist,
        declaredFreeOfProhibitedMaterials: declaredFree,
        declarationPolicyVersion: MOCK_REVISED_POLICY_CONFIG.policyVersion,
        expectedVersion: existingMaterial?.version,
      });
      setDirty(false);
      setNotice("Draf material tersimpan (boleh disimpan tanpa deklarasi sebelum pengajuan).");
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
    if (policyPreview.status === "blocked") {
      setSubmitError("Pengajuan ditahan karena ada risiko atau bahan terlarang. Simpan draf untuk diperiksa bersama admin.");
      return;
    }

    if (canSubmitMock) {
      const parsedGen = fromDateTimeLocalString(generatedAtStr);
      if (parsedGen === null || parsedGen > nowMs()) {
        setSubmitError(
          "Tanggal dan jam bahan dihasilkan wajib diisi dan tidak boleh di masa depan.",
        );
        return;
      }
      if (!declaredFree) {
        setSubmitError(
          "Wajib menyetujui pernyataan bebas bahan terlarang sesuai kebijakan SABER sebelum mengajukan verifikasi.",
        );
        return;
      }
    }

    sending.current = true;
    setSaving(true);
    setSubmitError("");
    setServiceError(null);
    setNotice("");

    try {
      requestId.current ||= crypto.randomUUID();
      if (saveConvex && file) {
        const pickup = policyPreview.allowedDeliveryMethods.includes("pickup");
        const localDelivery = policyPreview.allowedDeliveryMethods.some((m) => m !== "pickup");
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
          sellerReport: buildSellerReportSnapshot(),
        });
        requestId.current = "";
        clearImage();
        setNotice("Listing terkirim dan menunggu peninjauan.");
      } else if (canSubmitMock) {
        const imageUrls = await collectImagesForMock();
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
          generatedAt: fromDateTimeLocalString(generatedAtStr),
          conditionNote: condition,
          intendedUse,
          analysis: "analyzedAt" in analysis ? analysis : undefined,
          sellerReport: buildSellerReportSnapshot(),
          sellerBlacklistChecklist: blacklistChecklist,
          declaredFreeOfProhibitedMaterials: declaredFree,
          declarationPolicyVersion: MOCK_REVISED_POLICY_CONFIG.policyVersion,
          expectedVersion: existingMaterial?.version,
        };
        const saved =
          isEditing && existingMaterial
            ? await api.materials.update(existingMaterial.id, payload)
            : await api.materials.createAndSubmit(payload, requestId.current);
        requestId.current = "";
        setDirty(false);
        setNotice("Listing terkirim ke antrean peninjauan admin (tidak langsung tayang).");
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
      <div className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">
          {isEditing ? "Edit material" : "Tambah material"}
        </h1>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          Unggah foto sisa produksi, lengkapi bukti kondisi & risiko, dan ajukan ke admin. Semua listing ditinjau sebelum dapat tayang.
        </p>

        {/* Three-layer check explanation + honest AI limits */}
        <div className="space-y-1.5 rounded-xl border border-zinc-300 bg-zinc-50 p-3 text-xs dark:border-zinc-700 dark:bg-zinc-900">
          <p className="font-semibold">3 Lapis Pemeriksaan SABER:</p>
          <p>
            (1) Saran & flag AI lokal → (2) Bukti kondisi & deklarasi wajib penjual → (3) Keputusan publikasi oleh admin.
          </p>
          <p className="text-zinc-600 dark:text-zinc-400">
            Catatan AI: Deteksi kondisi visual otomatis ({materialCapabilities.visualConditionClassification.status}), limbah B3/medis, benda tajam, atau jamur belum tersedia pada model AI. Keyakinan (confidence) kategori AI bukan bukti keamanan maupun kualitas.
          </p>
        </div>

        {existingMaterial?.status === "published" && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
            Perhatian: mengubah data material yang sudah tayang akan mengirim ulang listing ke antrean peninjauan admin. Masa tayang dari waktu upload pertama tidak diperpanjang.
          </p>
        )}
      </div>

      <form className="mt-6 space-y-6" onSubmit={submit}>
        <fieldset disabled={saving} className="min-w-0 space-y-6">
          {/* 1. Foto & AI */}
          <section id="sec-photo-ai" className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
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

            <div className="space-y-3">
              <div className="space-y-1">
                <label htmlFor="seller-extra-photos" className="block text-sm font-medium">
                  Foto tambahan (opsional, maks. 4 foto)
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Foto tambahan ikut dianalisis AI untuk mengecek konsistensi kategori dan ditampilkan di galeri review admin.
                </p>
              </div>
              <input
                ref={extraUploadInput}
                id="seller-extra-photos"
                type="file"
                multiple
                accept={materialPhotoTypes.join(",")}
                onChange={(event) => void selectExtraPhotos(event.currentTarget.files)}
                className="block max-w-full text-xs file:mr-2 file:rounded-lg file:border file:border-zinc-500 file:px-2.5 file:py-1.5"
              />
              {extraPhotos.length > 0 && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <span>{extraPhotos.length} dari 4 foto tambahan dipilih.</span>
                    <button
                      type="button"
                      onClick={() => void clearAllExtraPhotos()}
                      className="underline underline-offset-2 hover:text-foreground"
                    >
                      Hapus semua foto tambahan
                    </button>
                  </div>
                  <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {extraPhotos.map((entry, idx) => {
                      const photoIndex = idx + 1;
                      const perPhoto =
                        "photoAnalyses" in analysis
                          ? analysis.photoAnalyses?.find((p) => p.photoIndex === photoIndex)
                          : undefined;
                      const perPhotoHazard =
                        perPhoto?.visualSafety?.verdict === "hazardous_b3";
                      const perPhotoUnsupported =
                        perPhoto?.visualSafety?.verdict === "uncertain_or_unsupported";
                      const differs =
                        perPhoto &&
                        perPhoto.status !== "error" &&
                        "predictedCategory" in analysis &&
                        perPhoto.predictedCategory !== analysis.predictedCategory;
                      const perPhotoFlagged =
                        !perPhotoHazard &&
                        (Boolean(differs) ||
                          perPhotoUnsupported ||
                          perPhoto?.status === "error" ||
                          perPhoto?.status === "needs_review");
                      return (
                        <li
                          key={entry.id}
                          className={`space-y-1.5 rounded-lg border p-2 text-xs ${
                            perPhotoHazard
                              ? "border-red-500 bg-red-50 dark:border-red-700 dark:bg-red-950/40"
                              : perPhotoFlagged
                                ? "border-amber-400 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30"
                                : "border-zinc-300 dark:border-zinc-700"
                          }`}
                        >
                          <Image
                            src={entry.url}
                            alt={`Foto tambahan ${idx + 2}`}
                            unoptimized
                            width={180}
                            height={120}
                            className="h-24 w-full rounded bg-zinc-100 object-cover dark:bg-zinc-900"
                          />
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-medium">Foto {idx + 2}</span>
                            <button
                              type="button"
                              onClick={() => void removeExtraPhoto(entry.id)}
                              className="underline underline-offset-2 text-zinc-700 hover:text-foreground dark:text-zinc-300"
                            >
                              Hapus
                            </button>
                          </div>
                          {perPhoto && (
                            <p
                              className={`text-[11px] ${
                                perPhotoHazard
                                  ? "font-semibold text-red-800 dark:text-red-300"
                                  : "text-zinc-700 dark:text-zinc-300"
                              }`}
                            >
                              {perPhotoHazard
                                ? `Merah: B3${perPhoto.visualSafety?.detectedObject ? ` (${perPhoto.visualSafety.detectedObject})` : ""}`
                                : perPhoto.status === "error"
                                  ? "Tidak terdeteksi (gagal)"
                                  : perPhotoUnsupported
                                    ? "Kuning: Di luar 5 kategori"
                                    : perPhoto.status === "needs_review"
                                      ? `Tidak terdeteksi pasti (${(perPhoto.confidence * 100).toFixed(0)}%)`
                                      : `${categoryNames[perPhoto.predictedCategory]} (${(perPhoto.confidence * 100).toFixed(0)}%)`}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>

            {aiEnabled && (
              <MaterialAnalysisCard
                state={analysis}
                safetyStatus={policyPreview.status}
                blockedReasons={policyPreview.blockedReasons}
                categoryLocked={categoryLocked}
                onConfirm={(predicted) => {
                  if (!categoryLocked) {
                    categoryRevision.current++;
                    setCategory(predicted);
                    setEditingCategoryFromAi(predicted === "unknown");
                    setDirty(true);
                  }
                }}
                onRetry={() => {
                  void analyzeAllPhotos(file, extraPhotos, { bypassCache: true });
                }}
              />
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => jumpToSection("sec-identity")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Lanjut ke Identitas & Stok
              </button>
            </div>
          </section>

          {/* 2. Identitas, Tanggal Produksi, Stok & Harga */}
          <section id="sec-identity" className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">2. Identitas, Waktu Dihasilkan, Stok & Harga</h2>
            <div className="block space-y-2 text-sm font-medium">
              {(() => {
                const aiSuggestedCategory =
                  "predictedCategory" in analysis && analysis.status === "completed"
                    ? analysis.predictedCategory
                    : null;
                const isAiAutofillActive = aiSuggestedCategory !== null && !categoryLocked;
                const sellerEditedFromAi =
                  aiSuggestedCategory !== null &&
                  category !== "" &&
                  category !== aiSuggestedCategory;
                const lockForAutofill =
                  isAiAutofillActive && !editingCategoryFromAi && category === aiSuggestedCategory;
                return (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="material-category">Kategori / tipe material</label>
                      {aiSuggestedCategory && (
                        <Badge tone={sellerEditedFromAi ? "warning" : "success"}>
                          Edit dari AI: {sellerEditedFromAi ? "Ya (Cek ulang admin)" : "Tidak (Sesuai AI)"}
                        </Badge>
                      )}
                    </div>
                    <select
                      id="material-category"
                      aria-describedby="material-category-help"
                      required
                      disabled={categoryLocked || lockForAutofill}
                      className={`${inputClass} disabled:opacity-80`}
                      value={category}
                      onChange={(event) => {
                        categoryRevision.current++;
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

                    {isAiAutofillActive && (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs ${
                          sellerEditedFromAi
                            ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"
                            : "border-zinc-300 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300"
                        }`}
                      >
                        <div className="space-y-0.5 font-normal">
                          {lockForAutofill ? (
                            <p>
                              Diisi otomatis oleh AI: <strong>{categoryNames[aiSuggestedCategory]}</strong>. Jika sudah sesuai, biarkan saja. Jika tidak sesuai, klik tombol edit.
                            </p>
                          ) : sellerEditedFromAi ? (
                            <p>
                              <strong>Edit dari AI: Ya</strong> (AI: {categoryNames[aiSuggestedCategory]}, diubah ke{" "}
                              <strong>{categoryNames[category as SellerCategory]}</strong>). Perubahan ini akan dicek ulang oleh admin.
                            </p>
                          ) : (
                            <p>
                              Pilih tipe/jenis yang sesuai pada daftar di atas, atau kembalikan ke mode sesuai autofill AI.
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {lockForAutofill ? (
                            <button
                              type="button"
                              onClick={() => setEditingCategoryFromAi(true)}
                              className="min-h-11 rounded-md border border-zinc-500 px-3 py-1.5 font-medium text-foreground hover:bg-zinc-200 dark:border-zinc-400 dark:hover:bg-zinc-800"
                            >
                              Tidak sesuai, edit tipe/jenis
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                categoryRevision.current++;
                                setCategory(aiSuggestedCategory);
                                setEditingCategoryFromAi(false);
                                setDirty(true);
                              }}
                              className="min-h-11 rounded-md border border-zinc-500 px-3 py-1.5 font-medium text-foreground hover:bg-zinc-200 dark:border-zinc-400 dark:hover:bg-zinc-800"
                            >
                              Biarkan sesuai AI ({categoryNames[aiSuggestedCategory]})
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <span id="material-category-help" className="block text-xs font-normal text-zinc-600 dark:text-zinc-400">
                      AI mengisi kategori otomatis dari foto jika hasilnya yakin dan konsisten. Jika diedit manual, admin akan mengecek ulang kecocokannya.
                    </span>
                    {categoryLocked && (
                      <span className="block text-xs text-amber-700 dark:text-amber-300">
                        Kategori dikunci karena moderator sudah mencatat observasi.
                      </span>
                    )}
                  </>
                );
              })()}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2 text-sm font-medium">
                <span>Judul listing *</span>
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
                <span>Nama spesifik material *</span>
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

              <div className="space-y-1 sm:col-span-2">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Tanggal &amp; jam bahan dihasilkan * (WIB, bukan waktu upload)</span>
                  <div className="flex flex-wrap gap-2">
                    <input
                      name="generatedAt"
                      type="datetime-local"
                      required={canSubmitMock}
                      value={generatedAtStr}
                      onChange={(e) => {
                        setGeneratedAtStr(e.target.value);
                        setDirty(true);
                      }}
                      className={`${inputClass} flex-1`}
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setGeneratedAtStr(toDateTimeLocalString(Date.now()));
                        setDirty(true);
                      }}
                      className="rounded-lg border border-zinc-400 px-3 py-2 text-xs font-medium"
                    >
                      Isi Waktu Saat Ini
                    </button>
                  </div>
                </label>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  Wajib diisi untuk pengajuan bahan sisa (terutama bahan cepat rusak). Server memvalidasi agar tidak berada di masa depan.
                </p>
              </div>

              <label className="block space-y-2 text-sm font-medium">
                <span>Kondisi menurut penjual *</span>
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
                <span>Jumlah *</span>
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
                <span>Satuan *</span>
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
                <span>Harga per satuan (Rp) *</span>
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
                <span>Minimum pembelian *</span>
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
            </div>

            <label className="block space-y-2 text-sm font-medium">
              <span>Deskripsi *</span>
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

            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={() => jumpToSection("sec-photo-ai")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => jumpToSection("sec-condition")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Lanjut ke Bukti Kondisi &amp; Risiko
              </button>
            </div>
          </section>

          {/* 3. Bukti Kondisi & Risiko + Daftar Hitam + Deklarasi */}
          <section id="sec-condition" className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">3. Bukti Kondisi, Risiko &amp; Deklarasi Wajib</h2>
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
                <h3 className="text-sm font-medium">Deklarasi indikator risiko (Phase 8)</h3>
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
                  Tandai semua tidak ada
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

            {/* Revised Blacklist 6 items */}
            <div className="space-y-3 border-t border-zinc-200 pt-3 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-medium">Pemeriksaan 6 Daftar Hitam Revisi</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setBlacklistModalOpen(true)}
                    className="rounded-md border border-zinc-500 px-2.5 py-1 text-xs font-medium underline underline-offset-2"
                  >
                    Lihat Daftar Bahan Terlarang
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setBlacklistChecklist(
                        Object.fromEntries(
                          REVISED_BLACKLIST_ITEMS.map((item) => [item.key, "absent"]),
                        ) as Record<BlacklistKey, BlacklistSignalState>,
                      );
                      setDirty(true);
                    }}
                    className="rounded-md border border-zinc-400 px-2.5 py-1 text-xs font-medium"
                  >
                    Tandai semua tidak ditemukan
                  </button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {REVISED_BLACKLIST_ITEMS.map((item) => (
                  <label key={item.key} className="block space-y-1 text-xs font-medium">
                    <span>{item.title}</span>
                    <select
                      value={blacklistChecklist[item.key]}
                      onChange={(e) => {
                        setBlacklistChecklist((prev) => ({
                          ...prev,
                          [item.key]: e.target.value as BlacklistSignalState,
                        }));
                        setDirty(true);
                      }}
                      className={inputClass}
                    >
                      <option value="suspected_or_unknown">Belum diketahui / perlu tinjauan</option>
                      <option value="absent">Tidak mengandung</option>
                      <option value="present">Terkonfirmasi mengandung</option>
                    </select>
                  </label>
                ))}
              </div>
            </div>

            {(anyBlacklistConfirmed || anyRiskConfirmed) && (
              <div role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
                Peringatan: Anda menandai adanya risiko atau bahan terlarang. Jangan membuat pernyataan palsu. Simpan sebagai draf atau batalkan pengajuan jika material mengandung bahan terlarang.
              </div>
            )}

            {/* Mandatory unchecked checkbox */}
            <div className="space-y-1 rounded-lg border border-zinc-400 bg-zinc-50 p-3 dark:border-zinc-600 dark:bg-zinc-900">
              <label className="flex items-start gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={declaredFree}
                  required={canSubmitMock}
                  onChange={(e) => {
                    setDeclaredFree(e.target.checked);
                    setDirty(true);
                  }}
                  className="mt-1"
                />
                <span>{MANDATORY_SELLER_DECLARATION_TEXT} *</span>
              </label>
              <p className="pl-6 text-xs text-zinc-600 dark:text-zinc-400">
                Wajib dicentang oleh penjual untuk pengajuan verifikasi (kebijakan {MOCK_REVISED_POLICY_CONFIG.policyVersion}). Simpan Draft tetap diizinkan tanpa centang ini.
              </p>
            </div>

            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={() => jumpToSection("sec-identity")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => jumpToSection("sec-locality")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Lanjut ke Lokasi &amp; Aturan Otomatis
              </button>
            </div>
          </section>

          {/* 4. Lokasi & Aturan Masa Tayang / Pengiriman Otomatis */}
          <section id="sec-locality" className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">
              4. Lokasi Pickup &amp; Pratinjau Aturan Otomatis (Read-Only)
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-1 text-sm font-medium">
                <span>Kota usaha / pickup *</span>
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
              <label className="block space-y-1 text-sm font-medium">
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
              <label className="block space-y-1 text-sm font-medium sm:col-span-2">
                <span>Lokasi * (Alamat atau patokan pickup)</span>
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
            </div>

            <div className="space-y-2 rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-xs dark:border-zinc-700 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">
                  Pratinjau Masa Tayang &amp; Pengiriman Otomatis (Read-Only)
                </span>
                <Badge tone="warning">Simulasi Aturan Demo (Otoritas Server)</Badge>
              </div>
              <dl className="grid gap-2 sm:grid-cols-2">
                <div>
                  <dt className="text-zinc-500">Karakteristik Terdeteksi dari Bukti</dt>
                  <dd className="font-medium">
                    {materialCharacteristicsLabels[policyPreview.characteristics]}
                  </dd>
                </div>
                <div>
                  <dt className="text-zinc-500">Masa Tayang Otomatis (WIB)</dt>
                  <dd className="font-medium">{policyPreview.autoExpiryLabel}</dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-zinc-500">Opsi Pengiriman yang Akan Aktif</dt>
                  <dd className="font-medium">
                    {policyPreview.allowedDeliveryMethods.length > 0
                      ? policyPreview.allowedDeliveryMethods
                          .map((m) => deliveryMethodLabels[m])
                          .join(", ")
                      : "Belum tersedia (menunggu kelengkapan karakteristik/lokasi atau diblokir)"}
                  </dd>
                </div>
              </dl>
              <p className="text-zinc-600 dark:text-zinc-400">{policyPreview.deliveryPolicyReason}</p>
              {category === "organic" && (
                <p className="font-medium text-amber-800 dark:text-amber-200">
                  Catatan khusus organik: Bahan organik hanya untuk olahan nonpangan/kompos dan tidak untuk konsumsi.
                </p>
              )}
            </div>

            <div className="flex justify-between gap-2">
              <button
                type="button"
                onClick={() => jumpToSection("sec-condition")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Kembali
              </button>
              <button
                type="button"
                onClick={() => jumpToSection("sec-suitability")}
                className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
              >
                Lanjut ke Pratinjau Kelayakan
              </button>
            </div>
          </section>

          {/* 5. Tujuan Penggunaan & Preview Kelayakan Phase 8 */}
          <section id="sec-suitability" className="space-y-4 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
            <h2 className="text-base font-semibold">5. Tujuan Penggunaan &amp; Ringkasan Kelayakan</h2>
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
                      assessmentPreview.safety.status === "blocked" ||
                      policyPreview.status === "blocked"
                        ? "danger"
                        : assessmentPreview.safety.status === "needs_review" ||
                            policyPreview.status === "needs_review"
                          ? "warning"
                          : "success"
                    }
                  >
                    {policyPreview.status === "blocked"
                      ? "Diblokir oleh kebijakan revisi"
                      : safetyStatusLabels[assessmentPreview.safety.status]}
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
                {policyPreview.blockedReasons.length > 0 && (
                  <ul className="list-disc pl-5 text-xs text-red-700 dark:text-red-300">
                    {policyPreview.blockedReasons.map((r, idx) => (
                      <li key={idx}>{r}</li>
                    ))}
                  </ul>
                )}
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
                  Pratinjau ini bersifat lokal. Keputusan verifikasi &amp; publikasi akhir ditetapkan oleh admin dan guardrail server (pengajuan akan masuk ke antrean peninjauan).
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
            disabled={!canSave || saving || !photoReady || !category || policyPreview.status === "blocked"}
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

      {blacklistModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="blacklist-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="max-h-[85vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-zinc-300 bg-background p-5 shadow-lg dark:border-zinc-700">
            <h2 id="blacklist-modal-title" className="text-lg font-semibold">
              Daftar Bahan Terlarang SABER (Dokumen Revisi)
            </h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Material yang termasuk dalam daftar berikut dilarang diperdagangkan dan akan ditahan publikasinya oleh admin:
            </p>
            <ul className="space-y-2 text-xs">
              {REVISED_BLACKLIST_ITEMS.map((item) => (
                <li key={item.key} className="rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-800">
                  <p className="font-semibold">{item.title}</p>
                  <p className="text-zinc-600 dark:text-zinc-400">{item.examples}</p>
                </li>
              ))}
            </ul>
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              Catatan penting: Bahan organik di SABER tidak ditujukan untuk konsumsi manusia/pangan.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setBlacklistModalOpen(false)}
                className="rounded-lg bg-foreground px-4 py-2 text-xs font-medium text-background"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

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

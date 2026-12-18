"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { UpcyclingChatbot } from "@/components/ai/upcycling-chatbot";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/shared/ui-states";
import {
  type ConsultationRequest,
  type ConsultationResult,
  type EconomicEstimate,
  type EstimateInput,
  type Process,
  type RecommendationResult,
  type Skill,
} from "@/lib/ai";
import {
  categoryLabels,
  formatIdr,
  processLabels,
  recommendationModeLabels,
  safetyStatusLabels,
  skillLabels,
  suitabilityProfileLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type MaterialVM, type PublicSellerVM, type ServiceError } from "@/types/domain";

const inputClass =
  "min-h-11 w-full rounded-[11px] border border-[#c9c7bf]/60 bg-[#fbf7e8]/60 px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:bg-[#fbf7e8] focus:outline-none";

const commonTools = [
  "gunting kain",
  "mesin jahit",
  "jarum jahit",
  "penggaris",
  "amplas",
  "klem",
  "gunting kerajinan",
  "pelubang",
  "komposter aerobik",
  "wadah vermikompos",
];

type SupportedConsultKind = Exclude<ConsultationRequest["kind"], "unsupported">;
const skillOptions = Object.keys(skillLabels) as Skill[];
const processOptions = Object.keys(processLabels) as Process[];

function BuyerUpcyclingContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated, isMock, sessionUser } = useApp();
  const [activeView, setActiveView] = useState<"chat" | "tools">("chat");
  const [material, setMaterial] = useState<MaterialVM | null>(null);
  const [seller, setSeller] = useState<PublicSellerVM | null>(null);
  const [result, setResult] = useState<RecommendationResult | null>(null);
  const [consultResult, setConsultResult] = useState<ConsultationResult | null>(null);
  const [economicsResult, setEconomicsResult] = useState<EconomicEstimate | null>(null);

  const [intendedUse, setIntendedUse] = useState("");
  const [skill, setSkill] = useState<Skill | "">("");
  const [selectedTools, setSelectedTools] = useState<string[]>([]);
  const [customTools, setCustomTools] = useState("");
  const [availableMinutes, setAvailableMinutes] = useState("");
  const [budgetIdr, setBudgetIdr] = useState("");
  const [excludedProcesses, setExcludedProcesses] = useState<Process[]>([]);
  const [simulateStockConfirm, setSimulateStockConfirm] = useState(false);

  const [consultKind, setConsultKind] = useState<SupportedConsultKind>("products");
  const [consultUse, setConsultUse] = useState("textile_craft");
  const [consultRecipeId, setConsultRecipeId] = useState("fabric-ties");

  // Economic simulation inputs
  const [yieldUnit, setYieldUnit] = useState<"pcs" | "kg">("pcs");
  const [matMin, setMatMin] = useState("");
  const [matMax, setMatMax] = useState("");
  const [addMin, setAddMin] = useState("");
  const [addMax, setAddMax] = useState("");
  const [procMin, setProcMin] = useState("");
  const [procMax, setProcMax] = useState("");
  const [packMin, setPackMin] = useState("");
  const [packMax, setPackMax] = useState("");
  const [laborMin, setLaborMin] = useState("");
  const [laborMax, setLaborMax] = useState("");
  const [yieldMin, setYieldMin] = useState("");
  const [yieldMax, setYieldMax] = useState("");
  const [sellMin, setSellMin] = useState("");
  const [sellMax, setSellMax] = useState("");

  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const [recipeImages, setRecipeImages] = useState<Record<string, string>>({});
  const [recipeImageLoading, setRecipeImageLoading] = useState<Record<string, boolean>>({});
  const [recipeImageErrors, setRecipeImageErrors] = useState<Record<string, string>>({});
  const recipeBlobUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const blobUrls = recipeBlobUrlsRef.current;
    return () => {
      for (const url of blobUrls) {
        URL.revokeObjectURL(url);
      }
      blobUrls.clear();
    };
  }, []);

  async function handleGenerateRecipeImage(rec: { id: string; productName: string; description: string }) {
    if (!material) return;
    setRecipeImageLoading((prev) => ({ ...prev, [rec.id]: true }));
    setRecipeImageErrors((prev) => {
      if (!prev[rec.id]) return prev;
      const next = { ...prev };
      delete next[rec.id];
      return next;
    });
    try {
      const response = await fetch("/api/ai/upcycling-image", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: rec.productName,
          description: rec.description,
          materialName: material.name,
          category: material.category,
        }),
      });
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { message?: string };
        const msg =
          response.status === 401
            ? "Masuk dengan akun SABER untuk membuat visual AI."
            : response.status === 403
              ? "Verifikasi email akun terlebih dahulu untuk membuat visual AI."
              : errPayload.message || "Visual AI belum tersedia saat ini.";
        setRecipeImageErrors((prev) => ({ ...prev, [rec.id]: msg }));
        return;
      }
      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        setRecipeImageErrors((prev) => ({
          ...prev,
          [rec.id]: "Gambar dari layanan AI kosong. Coba lagi.",
        }));
        return;
      }
      const nextUrl = URL.createObjectURL(blob);
      recipeBlobUrlsRef.current.add(nextUrl);
      setRecipeImages((prev) => {
        const oldUrl = prev[rec.id];
        if (oldUrl && oldUrl.startsWith("blob:")) {
          URL.revokeObjectURL(oldUrl);
          recipeBlobUrlsRef.current.delete(oldUrl);
        }
        return { ...prev, [rec.id]: nextUrl };
      });
    } catch {
      setRecipeImageErrors((prev) => ({
        ...prev,
        [rec.id]: "Koneksi ke layanan visual AI terputus.",
      }));
    } finally {
      setRecipeImageLoading((prev) => ({ ...prev, [rec.id]: false }));
    }
  }

  const buildPreferences = useCallback(
    (activeResult?: RecommendationResult | null) => {
      const mergedTools = [
        ...selectedTools,
        ...customTools
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      ];
      const confirmedIds =
        simulateStockConfirm && activeResult
          ? activeResult.recommendations.map((r) => r.id)
          : simulateStockConfirm
            ? [
                "fabric-ties",
                "patchwork-tote",
                "fabric-coaster",
                "textile-feedstock",
                "wood-mosaic",
                "wood-coaster",
                "recycle-pet",
                "pet-pen-holder",
                "produce-compost",
                "coffee-compost",
              ]
            : [];

      return {
        ...(intendedUse ? { intendedUse } : {}),
        ...(skill ? { skill } : {}),
        ...(mergedTools.length ? { tools: mergedTools } : {}),
        ...(availableMinutes.trim() ? { availableMinutes: Number(availableMinutes) } : {}),
        ...(budgetIdr.trim() ? { budgetIdr: Number(budgetIdr) } : {}),
        ...(excludedProcesses.length ? { excludedProcesses } : {}),
        ...(confirmedIds.length ? { confirmedRecipeIds: confirmedIds } : {}),
      };
    },
    [
      intendedUse,
      skill,
      selectedTools,
      customTools,
      availableMinutes,
      budgetIdr,
      excludedProcesses,
      simulateStockConfirm,
    ],
  );

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const mat = await api.materials.getMaterialForBuyerView(params.id);
      setMaterial(mat);
      if (mat) {
        if (mat.intendedUse) setConsultUse(mat.intendedUse);
        const [rec, pubSeller] = await Promise.all([
          api.ai.getRecommendations(mat.id),
          api.profiles.getPublicSeller(mat.sellerId).catch(() => null),
        ]);
        setResult(rec);
        setSeller(pubSeller);
        if (rec.recommendations[0]) {
          setConsultRecipeId(rec.recommendations[0].id);
          setYieldUnit(rec.recommendations[0].economics.yieldUnit);
        }
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, params.id]);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadInitial();
    });
    return () => {
      active = false;
    };
  }, [hydrated, loadInitial]);

  async function handleGenerate(event?: FormEvent) {
    event?.preventDefault();
    if (!material || running) return;
    setRunning(true);
    setError(null);
    try {
      const rec = await api.ai.getRecommendations(material.id, buildPreferences(result));
      setResult(rec);
      if (rec.recommendations[0]) {
        setConsultRecipeId(rec.recommendations[0].id);
        setYieldUnit(rec.recommendations[0].economics.yieldUnit);
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setRunning(false);
    }
  }

  function handleResetPrefs() {
    setIntendedUse("");
    setSkill("");
    setSelectedTools([]);
    setCustomTools("");
    setAvailableMinutes("");
    setBudgetIdr("");
    setExcludedProcesses([]);
    setSimulateStockConfirm(false);
    setConsultResult(null);
    void loadInitial();
  }

  async function handleConsult() {
    if (!material || running) return;
    setRunning(true);
    setError(null);
    try {
      const req: ConsultationRequest =
        consultKind === "suitability"
          ? { kind: "suitability", intendedUse: consultUse }
          : consultKind === "additional_materials"
            ? { kind: "additional_materials", recipeId: consultRecipeId }
            : { kind: consultKind };
      const res = await api.ai.consult(material.id, req, buildPreferences(result));
      setConsultResult(res);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setRunning(false);
    }
  }

  function parseRange(minStr: string, maxStr: string, basis: string): EstimateInput | undefined {
    if (!minStr.trim() && !maxStr.trim()) return undefined;
    const min = Number(minStr || maxStr);
    const max = Number(maxStr || minStr);
    return { min, max, source: "user", basis };
  }

  async function handleEstimateEconomics(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const est = await api.ai.estimateBatchEconomics({
        yieldUnit,
        materialPriceIdr: parseRange(matMin, matMax, "Input simulasi bahan pembeli"),
        additionalMaterialsIdr: parseRange(addMin, addMax, "Input simulasi bahan tambahan"),
        processingIdr: parseRange(procMin, procMax, "Input simulasi proses"),
        packagingIdr: parseRange(packMin, packMax, "Input simulasi kemasan"),
        laborIdr: parseRange(laborMin, laborMax, "Input simulasi tenaga kerja"),
        saleableYield: parseRange(yieldMin, yieldMax, "Input simulasi hasil produk"),
        sellingPriceIdrPerUnit: parseRange(sellMin, sellMax, "Input simulasi harga jual"),
      });
      setEconomicsResult(est);
    } catch (err) {
      setError(toServiceError(err));
    }
  }

  function handleOpenEconomicCalculator() {
    if (material && !matMin && !matMax) {
      const batchCost = String(material.pricePerUnit * material.minimumOrder);
      setMatMin(batchCost);
      setMatMax(batchCost);
    }
    setActiveView("tools");
    window.setTimeout(() => {
      document.getElementById("economic-simulator-section")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    }, 60);
  }

  function fillExampleEconomics() {
    setMatMin(String(material?.pricePerUnit ?? 10000));
    setMatMax(String(material?.pricePerUnit ?? 10000));
    setAddMin("2000");
    setAddMax("2000");
    setProcMin("3000");
    setProcMax("4000");
    setPackMin("1000");
    setPackMax("1500");
    setLaborMin("5000");
    setLaborMax("5000");
    setYieldMin("2");
    setYieldMax("3");
    setSellMin("15000");
    setSellMax("22000");
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
        <LoadingState message="Memuat mesin rekomendasi upcycling..." />
      </div>
    );
  }
  if (error && !material) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
        <ErrorState error={error} onRetry={() => void loadInitial()} />
      </div>
    );
  }
  if (!material) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
        <EmptyState
          title="Material tidak ditemukan"
          description="Material tidak tersedia untuk evaluasi upcycling."
          actionLabel="Kembali ke Marketplace"
          actionHref="/buyer/marketplace"
        />
      </div>
    );
  }

  return (
    <div
      className="min-h-full flex-1 font-[family-name:var(--font-montserrat)] text-[#24231d]"
      style={{
        backgroundImage:
          "linear-gradient(90deg, rgba(251, 247, 232, 0.44) 0%, rgba(251, 247, 232, 0.44) 100%), linear-gradient(90deg, rgb(255, 255, 255) 0%, rgb(255, 255, 255) 100%)",
      }}
    >
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-7 px-4 pt-6 pb-16 sm:px-8 sm:pt-10 lg:px-20 lg:pb-20">
        {/* Figma 218:144 Dark Rounded Banner Header */}
        <header className="flex flex-wrap items-start justify-between gap-4 rounded-[28px] bg-[#24231d] px-6 py-6 sm:px-9 sm:py-[29px]">
          <div className="flex items-start gap-4 sm:gap-[22px]">
            <Link
              href={`/buyer/marketplace/${material.id}`}
              aria-label="Kembali ke Detail Material"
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
            <div className="flex flex-col gap-1.5">
              <h1 className="text-2xl font-semibold leading-tight tracking-[-0.03em] text-[#fbf7e8] sm:text-4xl lg:text-[46px]">
                AI Upcycling: {material.name}
              </h1>
              <p className="text-sm font-medium text-[#fbf7e8]/82 sm:text-base lg:text-[18px]">
                {categoryLabels[material.category]} · {material.quantity} {material.unit} ·{" "}
                {formatIdr(material.pricePerUnit)}/{material.unit}
              </p>
            </div>
          </div>

          <Link
            href={`/buyer/marketplace/${material.id}`}
            className="inline-flex min-h-11 items-center justify-center self-center rounded-[13px] bg-[#ebd67b] px-5 py-2.5 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f2e5ae]"
          >
            Lihat Detail &amp; Beli
          </Link>
        </header>

        {error && <ErrorState error={error} />}

        {/* Figma 218:249 Pill Tab Bar */}
        <div
          role="tablist"
          aria-label="Mode AI Upcycling"
          className="inline-flex w-fit flex-wrap items-center gap-1 rounded-full bg-[#e9e8d9] p-[5px]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeView === "chat"}
            onClick={() => setActiveView("chat")}
            className={`min-h-11 rounded-full px-5 py-2 text-sm sm:text-base transition-colors ${
              activeView === "chat"
                ? "border border-[#807d4a] bg-white font-semibold text-[#24231d]"
                : "font-medium text-[#514f48] hover:text-[#24231d]"
            }`}
          >
            Diskusi AI (Chatbot)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeView === "tools"}
            onClick={() => setActiveView("tools")}
            className={`min-h-11 rounded-full px-5 py-2 text-sm sm:text-base transition-colors ${
              activeView === "tools"
                ? "border border-[#807d4a] bg-white font-semibold text-[#24231d]"
                : "font-medium text-[#514f48] hover:text-[#24231d]"
            }`}
          >
            Rekomendasi Cepat &amp; Simulasi Ekonomi
          </button>
        </div>

      {activeView === "chat" ? (
        <UpcyclingChatbot
          material={material}
          seller={seller}
          recommendation={result}
          userId={sessionUser?.id}
          onOpenEconomicCalculator={handleOpenEconomicCalculator}
          buyer={
            sessionUser
              ? {
                  buyerType: sessionUser.buyerType,
                  city: sessionUser.city,
                }
              : undefined
          }
        />
      ) : (
        <div className="space-y-6">
      {/* Preferences Form */}
      <form
        onSubmit={handleGenerate}
        className="space-y-4 rounded-[26px] border border-[#c9c7bf]/60 bg-white p-5 text-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-[#24231d]">
            Preferensi &amp; Keterbatasan Pembeli (Opsional)
          </h2>
          <button
            type="button"
            onClick={handleResetPrefs}
            className="min-h-10 rounded-full border border-[#807d4a] px-4 py-1.5 text-xs font-semibold text-[#24231d] hover:bg-[#e9e8d9]"
          >
            Reset Preferensi
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block space-y-1 text-xs font-medium">
            <span>Tujuan penggunaan</span>
            <select
              value={intendedUse}
              onChange={(e) => setIntendedUse(e.target.value)}
              className={inputClass}
            >
              <option value="">Semua tujuan yang relevan</option>
              {Object.entries(suitabilityProfileLabels).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-medium">
            <span>Tingkat keterampilan</span>
            <select
              value={skill}
              onChange={(e) => setSkill(e.target.value as Skill | "")}
              className={inputClass}
            >
              <option value="">Belum dinyatakan</option>
              {skillOptions.map((s) => (
                <option key={s} value={s}>
                  {skillLabels[s]}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-xs font-medium">
            <span>Waktu tersedia (menit)</span>
            <input
              type="number"
              min={0}
              value={availableMinutes}
              onChange={(e) => setAvailableMinutes(e.target.value)}
              placeholder="Contoh: 60"
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-xs font-medium">
            <span>Anggaran maks satu batch (Rp)</span>
            <input
              type="number"
              min={0}
              value={budgetIdr}
              onChange={(e) => setBudgetIdr(e.target.value)}
              placeholder="Contoh: 50000"
              className={inputClass}
            />
          </label>
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium">Alat yang dimiliki</p>
          <div className="flex flex-wrap gap-2">
            {commonTools.map((tool) => {
              const checked = selectedTools.includes(tool);
              return (
                <label
                  key={tool}
                  className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    checked
                      ? "border-[#807d4a] bg-[#807d4a] text-white"
                      : "border-[#c9c7bf] bg-[#fbf7e8] text-[#24231d] hover:border-[#807d4a]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedTools((prev) =>
                        prev.includes(tool) ? prev.filter((t) => t !== tool) : [...prev, tool],
                      )
                    }
                    className="sr-only"
                  />
                  <span>{tool}</span>
                </label>
              );
            })}
          </div>
          <input
            type="text"
            value={customTools}
            onChange={(e) => setCustomTools(e.target.value)}
            placeholder="Alat tambahan lain (pisahkan koma)"
            className={inputClass}
          />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium">Proses yang dihindari</p>
          <div className="flex flex-wrap gap-3 text-xs">
            {processOptions.map((proc) => (
              <label key={proc} className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={excludedProcesses.includes(proc)}
                  onChange={() =>
                    setExcludedProcesses((prev) =>
                      prev.includes(proc) ? prev.filter((p) => p !== proc) : [...prev, proc],
                    )
                  }
                />
                <span>{processLabels[proc]}</span>
              </label>
            ))}
          </div>
        </div>

        {isMock && (
          <label className="flex items-center gap-2 text-xs text-[#514f48]">
            <input
              type="checkbox"
              checked={simulateStockConfirm}
              onChange={(e) => setSimulateStockConfirm(e.target.checked)}
            />
            <span>
              Simulasikan konfirmasi kecocokan fisik stok resep (demo: agar opsi layak dapat menampilkan langkah kerja di mode ordinary)
            </span>
          </label>
        )}

        <button
          type="submit"
          disabled={running}
          className="inline-flex min-h-11 items-center justify-center rounded-[13px] bg-[#ebd67b] px-5 py-2.5 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#e2c95e] disabled:opacity-50"
        >
          {running ? "Menganalisis..." : "Generate Rekomendasi"}
        </button>
      </form>

      {/* Recommendations Output */}
      {result && (
        <section className="space-y-4 rounded-[26px] border border-[#807d4a] bg-[#e9e8d9]/75 p-5 text-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Hasil Rekomendasi Upcycling</h2>
            <div className="flex flex-wrap gap-2">
              <Badge
                tone={
                  result.recommendationMode === "blocked"
                    ? "danger"
                    : result.recommendationMode === "review_only"
                      ? "warning"
                      : "success"
                }
              >
                {recommendationModeLabels[result.recommendationMode]}
              </Badge>
              <Badge tone="neutral">{safetyStatusLabels[result.safetyStatus]}</Badge>
            </div>
          </div>

          {result.nextAction && (
            <p className="rounded-lg border border-[#d4be74] bg-[#fbf4da] p-3 text-xs text-[#5c4911]">
              {result.nextAction}
            </p>
          )}

          {result.safetyConcerns.length > 0 && (
            <div className="space-y-1 text-xs">
              <h3 className="font-semibold text-[#713d2f]">Peringatan Keselamatan & Kebijakan</h3>
              <ul className="list-disc pl-5">
                {result.safetyConcerns.map((c, idx) => (
                  <li key={`${c.field}-${idx}`}>{c.message}</li>
                ))}
              </ul>
            </div>
          )}

          {result.requiredInformation.length > 0 && (
            <div className="space-y-1 text-xs">
              <h3 className="font-semibold">Informasi yang Masih Kurang / Perlu Konfirmasi</h3>
              <ul className="list-disc pl-5">
                {result.requiredInformation.map((gap, idx) => (
                  <li key={`${gap.field}-${idx}`}>{gap.message}</li>
                ))}
              </ul>
            </div>
          )}

          {result.recommendationMode === "blocked" ? (
            <p className="text-sm font-medium text-[#713d2f]">
              Mode diblokir: 0 rekomendasi pemrosesan ditampilkan. Ikuti arahan penghentian pemrosesan di atas.
            </p>
          ) : result.recommendations.length === 0 ? (
            <p className="text-xs text-[#514f48]">
              Belum ada ide resep yang dapat ditampilkan dengan kombinasi preferensi dan bukti material saat ini.
            </p>
          ) : (
            <div className="space-y-3">
              {result.recommendations.map((rec) => (
                <details
                  key={rec.id}
                  open={rec.eligibility === "eligible"}
                  className="rounded-[20px] border border-[#c9c7bf]/60 bg-white p-4"
                >
                  <summary className="cursor-pointer list-none">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#24231d]">
                          {rec.rank ? `#${rec.rank} · ` : ""}
                          {rec.productName}
                        </span>
                        <p className="text-xs text-[#514f48]">{rec.description}</p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={rec.eligibility === "eligible" ? "success" : "warning"}>
                          {rec.eligibility === "eligible" ? "Layak (Eligible)" : "Bersyarat (Conditional)"}
                        </Badge>
                        <Badge tone="neutral">
                          Kecocokan:{" "}
                          {rec.suitabilityScore === null
                            ? "Belum cukup informasi"
                            : `${rec.suitabilityScore}/100`}
                        </Badge>
                      </div>
                    </div>
                  </summary>

                  <div className="mt-3 space-y-3 border-t border-[#d8d5c8] pt-3 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={Boolean(recipeImageLoading[rec.id])}
                        onClick={() => void handleGenerateRecipeImage(rec)}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#807d4a]/50 bg-[#fbf7e8] px-3.5 py-2 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9] disabled:opacity-60"
                      >
                        {recipeImageLoading[rec.id]
                          ? "Membuat Visual AI..."
                          : recipeImages[rec.id]
                            ? "Buat Ulang Visual AI"
                            : "Visualisasikan Produk (AI)"}
                      </button>
                      {recipeImageErrors[rec.id] && (
                        <span className="text-xs text-[#713d2f]">{recipeImageErrors[rec.id]}</span>
                      )}
                    </div>

                    {recipeImages[rec.id] && (
                      <div className="space-y-1.5">
                        <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-[#807d4a]/40 bg-[#efede1]">
                          <Image
                            src={recipeImages[rec.id]}
                            alt={rec.productName}
                            width={640}
                            height={400}
                            unoptimized
                            className="aspect-[16/10] w-full object-cover"
                          />
                          <span className="absolute top-2.5 right-2.5 rounded-full bg-[#24231d]/85 px-2.5 py-1 text-[11px] font-semibold text-[#ebd67b]">
                            Visual Konsep AI
                          </span>
                        </div>
                      </div>
                    )}

                    <dl className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <dt className="text-[#6a685f]">Kesulitan</dt>
                        <dd className="font-medium text-[#24231d]">{skillLabels[rec.difficulty]}</dd>
                      </div>
                      <div>
                        <dt className="text-[#6a685f]">Alat</dt>
                        <dd className="text-[#24231d]">{rec.tools.length ? rec.tools.join(", ") : "Tanpa alat khusus"}</dd>
                      </div>
                      <div>
                        <dt className="text-[#6a685f]">Bahan Tambahan</dt>
                        <dd className="text-[#24231d]">
                          {rec.additionalMaterials.length ? rec.additionalMaterials.join(", ") : "Tidak ada"}
                        </dd>
                      </div>
                    </dl>

                    {rec.reasons.length > 0 && (
                      <div>
                        <p className="font-semibold">Alasan Penilaian:</p>
                        <ul className="list-disc pl-5">
                          {rec.reasons.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {rec.processingOverview.length > 0 ? (
                      <div>
                        <p className="font-semibold">Gambaran Proses (Sesuai Ketentuan):</p>
                        <ol className="list-decimal pl-5">
                          {rec.processingOverview.map((step, idx) => (
                            <li key={idx}>{step}</li>
                          ))}
                        </ol>
                      </div>
                    ) : (
                      <p className="text-[#5c4911]">
                        Instruksi proses ditahan hingga syarat stok atau bukti yang kurang terpenuhi.
                      </p>
                    )}

                    {rec.processingConstraints.length > 0 && (
                      <div>
                        <p className="font-semibold">Syarat & Batasan:</p>
                        <ul className="list-disc pl-5">
                          {rec.processingConstraints.map((c, idx) => (
                            <li key={idx}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {rec.requiredInformation.length > 0 && (
                      <div>
                        <p className="font-semibold">Bukti yang Dibutuhkan:</p>
                        <ul className="list-disc pl-5">
                          {rec.requiredInformation.map((req, idx) => (
                            <li key={`${req.field}-${idx}`}>{req.message}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </details>
              ))}
            </div>
          )}

          <p className="text-xs text-[#514f48]">
            {result.limitations.join(" ")} (KB {result.knowledgeBaseVersion} · 25 opsi sementara)
          </p>
        </section>
      )}

      {/* Structured Consultation */}
      <section className="space-y-3 rounded-[26px] border border-[#c9c7bf]/60 bg-white p-5 text-sm sm:p-6">
        <h2 className="text-lg font-semibold text-[#24231d]">Konsultasi Terstruktur</h2>
        <p className="text-xs text-[#514f48]">
          Pilih topik terstruktur untuk menanyakan kelayakan, alat, atau kesesuaian anggaran tanpa mengarang resep di luar engine.
        </p>

        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-48 flex-1 space-y-1 text-xs font-medium">
            <span>Topik pertanyaan</span>
            <select
              value={consultKind}
              onChange={(e) => setConsultKind(e.target.value as SupportedConsultKind)}
              className={inputClass}
            >
              <option value="products">Ide produk yang paling sesuai</option>
              <option value="easiest">Opsi termudah (tingkat pemula)</option>
              <option value="fewest_tools">Kebutuhan alat paling sedikit</option>
              <option value="budget">Kesesuaian anggaran</option>
              <option value="missing_information">Informasi yang masih kurang</option>
              <option value="suitability">Kecocokan untuk tujuan tertentu</option>
              <option value="additional_materials">Bahan tambahan untuk ide tertentu</option>
            </select>
          </label>

          {consultKind === "suitability" && (
            <label className="min-w-48 flex-1 space-y-1 text-xs font-medium">
              <span>Tujuan</span>
              <select
                value={consultUse}
                onChange={(e) => setConsultUse(e.target.value)}
                className={inputClass}
              >
                {Object.entries(suitabilityProfileLabels).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {consultKind === "additional_materials" && result?.recommendations.length ? (
            <label className="min-w-48 flex-1 space-y-1 text-xs font-medium">
              <span>Resep target</span>
              <select
                value={consultRecipeId}
                onChange={(e) => setConsultRecipeId(e.target.value)}
                className={inputClass}
              >
                {result.recommendations.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.productName}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          <button
            type="button"
            disabled={running}
            onClick={() => void handleConsult()}
            className="min-h-11 rounded-[13px] border border-[#807d4a] bg-[#fbf7e8] px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#e9e8d9] disabled:opacity-50"
          >
            Tanyakan Konsultasi
          </button>
        </div>

        {consultResult && (
          <div className="space-y-1 rounded-[16px] border border-[#807d4a]/40 bg-[#fbf7e8] p-3.5 text-xs text-[#24231d]">
            <p className="font-semibold">Jawaban ({consultResult.status}):</p>
            <p>{consultResult.message}</p>
            {consultResult.status !== "unsupported" && consultResult.focusedRecommendation && (
              <p>
                Fokus: <strong>{consultResult.focusedRecommendation.productName}</strong>, Alat:{" "}
                {consultResult.focusedRecommendation.tools.join(", ") || "tanpa alat khusus"}; Bahan tambahan:{" "}
                {consultResult.focusedRecommendation.additionalMaterials.join(", ") || "tidak ada"}.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Economic Simulator */}
      <form
        id="economic-simulator-section"
        onSubmit={handleEstimateEconomics}
        className="space-y-4 rounded-[26px] border border-[#c9c7bf]/60 bg-white p-5 text-sm sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-[#24231d]">
              Hitung Ekonomi Batch (Simulasi)
            </h2>
            <p className="text-xs text-[#514f48]">
              Nilai simulasi menggunakan asumsi input Anda, bukan harga pasar ataupun jaminan keuntungan.
            </p>
          </div>
          <button
            type="button"
            onClick={fillExampleEconomics}
            className="min-h-10 rounded-full border border-[#807d4a] bg-[#fbf7e8] px-4 py-1.5 text-xs font-semibold text-[#24231d] hover:bg-[#e9e8d9]"
          >
            Isi Contoh Simulasi
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <RangePair label="Biaya bahan (Rp)" min={matMin} max={matMax} setMin={setMatMin} setMax={setMatMax} />
          <RangePair label="Bahan tambahan (Rp)" min={addMin} max={addMax} setMin={setAddMin} setMax={setAddMax} />
          <RangePair label="Biaya proses (Rp)" min={procMin} max={procMax} setMin={setProcMin} setMax={setProcMax} />
          <RangePair label="Kemasan (Rp)" min={packMin} max={packMax} setMin={setPackMin} setMax={setPackMax} />
          <RangePair label="Tenaga kerja (Rp)" min={laborMin} max={laborMax} setMin={setLaborMin} setMax={setLaborMax} />
          <RangePair label={`Jumlah hasil (${yieldUnit})`} min={yieldMin} max={yieldMax} setMin={setYieldMin} setMax={setYieldMax} />
          <RangePair label={`Harga jual/${yieldUnit} (Rp)`} min={sellMin} max={sellMax} setMin={setSellMin} setMax={setSellMax} />
          <label className="block space-y-1 text-xs font-medium">
            <span>Satuan hasil</span>
            <select
              value={yieldUnit}
              onChange={(e) => setYieldUnit(e.target.value as "pcs" | "kg")}
              className={inputClass}
            >
              <option value="pcs">pcs</option>
              <option value="kg">kg</option>
            </select>
          </label>
        </div>

        <button
          type="submit"
          className="inline-flex min-h-11 items-center justify-center rounded-[13px] bg-[#ebd67b] px-5 py-2.5 text-sm font-semibold text-[#24231d] hover:bg-[#e2c95e]"
        >
          Hitung Ekonomi
        </button>

        {economicsResult && (
          <div className="space-y-2 rounded-[16px] border border-[#807d4a]/40 bg-[#fbf7e8] p-4 text-xs text-[#24231d]">
            <Badge tone={economicsResult.status === "complete" ? "success" : "warning"}>
              {economicsResult.status === "complete"
                ? "Simulasi Lengkap (Asumsi)"
                : "Simulasi Belum Lengkap"}
            </Badge>
            <dl className="grid gap-2 pt-1 sm:grid-cols-2">
              <div>
                <dt className="text-zinc-500">Total Biaya (Simulasi)</dt>
                <dd className="font-medium">
                  {economicsResult.cost
                    ? `${formatIdr(economicsResult.cost.min)} – ${formatIdr(economicsResult.cost.max)}`
                    : "Belum cukup asumsi"}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Perkiraan Pendapatan (Simulasi)</dt>
                <dd className="font-medium">
                  {economicsResult.revenue
                    ? `${formatIdr(economicsResult.revenue.min)} – ${formatIdr(economicsResult.revenue.max)}`
                    : "Belum cukup asumsi"}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Surplus Kotor (Simulasi)</dt>
                <dd className="font-medium">
                  {economicsResult.grossSurplus
                    ? `${formatIdr(economicsResult.grossSurplus.min)} – ${formatIdr(economicsResult.grossSurplus.max)}`
                    : "Belum cukup asumsi"}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Margin (Simulasi)</dt>
                <dd className="font-medium">
                  {economicsResult.marginPercent
                    ? `${economicsResult.marginPercent.min.toFixed(1)}% – ${economicsResult.marginPercent.max.toFixed(1)}%`
                    : "Belum cukup asumsi"}
                </dd>
              </div>
            </dl>
            <p className="text-zinc-600 dark:text-zinc-400">{economicsResult.limitations}</p>
          </div>
        )}
      </form>
        </div>
      )}
      </div>
    </div>
  );
}

function RangePair({
  label,
  min,
  max,
  setMin,
  setMax,
}: {
  label: string;
  min: string;
  max: string;
  setMin: (v: string) => void;
  setMax: (v: string) => void;
}) {
  return (
    <div className="space-y-1 text-xs font-medium">
      <span>{label}</span>
      <div className="grid grid-cols-2 gap-1.5">
        <input
          type="number"
          min={0}
          placeholder="Min"
          value={min}
          onChange={(e) => setMin(e.target.value)}
          className={inputClass}
        />
        <input
          type="number"
          min={0}
          placeholder="Maks"
          value={max}
          onChange={(e) => setMax(e.target.value)}
          className={inputClass}
        />
      </div>
    </div>
  );
}

export default function BuyerUpcyclingPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat rekomendasi upcycling…" />}>
      <BuyerUpcyclingContent />
    </Suspense>
  );
}

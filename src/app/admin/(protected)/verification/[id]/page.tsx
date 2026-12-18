"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import { MaterialPhotoGallery } from "@/components/shared/material-photo-gallery";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import {
  conditionLabels,
  materialCapabilities,
  riskIndicators,
  type ConditionLabel,
  type MaterialReport,
  type RiskIndicator,
} from "@/lib/ai";
import {
  REVISED_BLACKLIST_ITEMS,
  evaluateAdminSafetyVerdict,
} from "@/lib/policy/mock-revised-policy";
import {
  categoryLabels,
  conditionLabelNames,
  deliveryMethodLabels,
  formatDate,
  formatDateTime,
  formatExpiryCountdown,
  formatIdr,
  isMaterialExpired,
  listingStatusLabels,
  materialCharacteristicsLabels,
  riskIndicatorLabels,
  safetyStatusLabels,
  suitabilityProfileLabels,
  suitabilityStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type AuditLogVM,
  type BlacklistKey,
  type BlacklistSignalState,
  type MaterialVM,
  type ServiceError,
} from "@/types/domain";

type ObsStatus = "observed" | "not_observed" | "unknown" | "not_observable";
type TriState = "unknown" | "false" | "true";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

function AdminReviewDetailContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated, isMock, revision } = useApp();
  const [item, setItem] = useState<MaterialVM | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogVM[]>([]);
  const [checkedAt, setCheckedAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  // Reviewer observation form
  const [origin, setOrigin] = useState("");
  const [subtype, setSubtype] = useState("");
  const [moisture, setMoisture] = useState<"unknown" | "dry" | "damp" | "wet">("unknown");
  const [storageConditions, setStorageConditions] = useState<"unknown" | "protected" | "exposed">(
    "unknown",
  );
  const [storageDays, setStorageDays] = useState("");
  const [chemicalTreatment, setChemicalTreatment] = useState<TriState>("unknown");
  const [previousPlasticUse, setPreviousPlasticUse] = useState<
    "unknown" | "ordinary" | "chemical" | "medical"
  >("unknown");
  const [observations, setObservations] = useState<Record<ConditionLabel, ObsStatus>>(() =>
    Object.fromEntries(conditionLabels.map((l) => [l, "unknown"])) as Record<
      ConditionLabel,
      ObsStatus
    >,
  );
  const [risks, setRisks] = useState<Record<RiskIndicator, TriState>>(() =>
    Object.fromEntries(riskIndicators.map((r) => [r, "unknown"])) as Record<
      RiskIndicator,
      TriState
    >,
  );
  const [blacklistChecklist, setBlacklistChecklist] = useState<
    Record<BlacklistKey, BlacklistSignalState>
  >(
    () =>
      Object.fromEntries(
        REVISED_BLACKLIST_ITEMS.map((i) => [i.key, "suspected_or_unknown"]),
      ) as Record<BlacklistKey, BlacklistSignalState>,
  );
  const [reviewNotes, setReviewNotes] = useState("");

  const [dialog, setDialog] = useState<"approve" | "revision" | "reject" | null>(null);

  const syncFormFromItem = useCallback((mat: MaterialVM) => {
    const src = mat.reviewerReport?.report;
    setOrigin(src?.origin ?? "");
    setSubtype(src?.materialSubtype ?? mat.subtype ?? "");
    setMoisture(src?.moisture ?? "unknown");
    setStorageConditions(src?.storageConditions ?? "unknown");
    setStorageDays(
      src?.storageDays !== null && src?.storageDays !== undefined ? String(src.storageDays) : "",
    );
    setChemicalTreatment(
      src?.chemicalTreatment === true ? "true" : src?.chemicalTreatment === false ? "false" : "unknown",
    );
    setPreviousPlasticUse(src?.previousPlasticUse ?? "unknown");
    setObservations(
      Object.fromEntries(
        conditionLabels.map((l) => [l, src?.observations?.[l] ?? "unknown"]),
      ) as Record<ConditionLabel, ObsStatus>,
    );
    setRisks(
      Object.fromEntries(
        riskIndicators.map((r) => {
          const val = src?.risks?.[r];
          return [r, val === true ? "true" : val === false ? "false" : "unknown"];
        }),
      ) as Record<RiskIndicator, TriState>,
    );
    setBlacklistChecklist(
      Object.fromEntries(
        REVISED_BLACKLIST_ITEMS.map((entry) => [
          entry.key,
          mat.reviewerBlacklistChecklist?.[entry.key] ??
            mat.sellerBlacklistChecklist?.[entry.key] ??
            "suspected_or_unknown",
        ]),
      ) as Record<BlacklistKey, BlacklistSignalState>,
    );
    setReviewNotes(mat.reviewerReport?.notes ?? mat.adminNote ?? "");
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const mat = await api.admin.getMaterialReview(params.id);
      setItem(mat);
      setCheckedAt(Date.now());
      if (mat) {
        syncFormFromItem(mat);
        const logs = await api.admin.listAuditLogs(mat.id).catch(() => ({ items: [] }));
        setAuditLogs(logs.items);
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, params.id, syncFormFromItem]);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [hydrated, load, revision]);

  async function handleSaveObservation(event: FormEvent) {
    event.preventDefault();
    if (!item || busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      const parsedDays = storageDays.trim() === "" ? null : Number(storageDays);
      const report: MaterialReport = {
        ...(origin.trim() ? { origin: origin.trim() } : {}),
        ...(subtype.trim() ? { materialSubtype: subtype.trim() } : {}),
        ...(moisture !== "unknown" ? { moisture } : {}),
        ...(storageConditions !== "unknown" ? { storageConditions } : {}),
        ...(parsedDays !== null && Number.isSafeInteger(parsedDays) && parsedDays >= 0
          ? { storageDays: parsedDays }
          : {}),
        ...(item.category === "wood" && chemicalTreatment !== "unknown"
          ? { chemicalTreatment: chemicalTreatment === "true" }
          : {}),
        ...(item.category === "plastic" && previousPlasticUse !== "unknown"
          ? { previousPlasticUse }
          : {}),
        observations,
        risks: Object.fromEntries(
          riskIndicators.map((k) => [
            k,
            risks[k] === "true" ? true : risks[k] === "false" ? false : null,
          ]),
        ) as NonNullable<MaterialReport["risks"]>,
      };
      const updated = await api.admin.saveReviewEvidence({
        materialId: item.id,
        report,
        blacklistChecklist,
        notes: reviewNotes,
        expectedVersion: item.version,
      });
      setItem(updated);
      setNotice("Observasi reviewer tersimpan dan guardrail dihitung ulang.");
      const logs = await api.admin.listAuditLogs(item.id).catch(() => ({ items: [] }));
      setAuditLogs(logs.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleModerationConfirm(reason: string) {
    if (!item || !dialog || busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      let updated: MaterialVM;
      if (dialog === "approve") {
        updated = await api.admin.approveMaterial({
          materialId: item.id,
          notes: reviewNotes,
          expectedVersion: item.version,
        });
        setNotice(
          isMock
            ? "Material disetujui untuk penayangan pada mode demo."
            : "Material disetujui dan diterbitkan ke katalog SABER.",
        );
      } else if (dialog === "revision") {
        updated = await api.admin.requestRevision({
          materialId: item.id,
          reason,
        });
        setNotice("Permintaan perbaikan dikirim ke penjual.");
      } else {
        updated = await api.admin.rejectMaterial({
          materialId: item.id,
          reason,
        });
        setNotice("Material ditolak.");
      }
      setItem(updated);
      setDialog(null);
      const logs = await api.admin.listAuditLogs(item.id).catch(() => ({ items: [] }));
      setAuditLogs(logs.items);
    } catch (err) {
      setError(toServiceError(err));
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState message="Memuat detail review material…" />;
  if (error && !item) return <ErrorState error={error} onRetry={() => void load()} />;
  if (!item) {
    return (
      <EmptyState
        title="Material tidak ditemukan"
        description="Listing tidak tersedia di antrean."
        actionLabel="Kembali ke Antrean"
        actionHref="/admin/verification"
      />
    );
  }

  const expiredNow = isMaterialExpired(item, checkedAt || item.updatedAt);
  const verdict = evaluateAdminSafetyVerdict(item, checkedAt || item.updatedAt);
  const blocked = verdict.level === "danger";
  const hasRealReviewNote = Boolean(reviewNotes.trim() || item.adminNote?.trim());
  const needsReview = isMock
    ? item.intelligence.manualReviewRequired ||
      item.intelligence.safety.status === "needs_review" ||
      item.policyOverlay.status !== "eligible" ||
      item.characteristics === "unknown" ||
      !item.declaredFreeOfProhibitedMaterials ||
      item.generatedAt === null
    : !item.declaredFreeOfProhibitedMaterials ||
      (item.intelligence.safety.status === "needs_review" && !hasRealReviewNote);
  const canApprove = item.status === "pending_review" && !expiredNow && !blocked && !needsReview;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Review: ${item.name}`}
        description={`Penjual: ${item.sellerName} · Diajukan ${formatDateTime(item.createdAt)}`}
        backHref="/admin/verification"
        backLabel="Antrean Verifikasi"
        actions={
          <Link
            href="/admin/audit-logs"
            className="rounded-lg border border-zinc-400 px-3 py-2 text-sm font-medium"
          >
            Lihat Riwayat Audit
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={verdict.level}>Indikator Admin: {verdict.badgeLabel}</Badge>
        <Badge tone={item.status === "published" ? "success" : "warning"}>
          Status: {listingStatusLabels[item.status]}
        </Badge>
        <Badge
          tone={
            blocked ? "danger" : needsReview ? "warning" : "success"
          }
        >
          Guardrail &amp; Revisi:{" "}
          {blocked
            ? "Diblokir Kebijakan"
            : safetyStatusLabels[item.intelligence.safety.status]}
        </Badge>
        {expiredNow && <Badge tone="danger">Masa Tayang Habis Sebelum Review</Badge>}
      </div>

      <section
        role={verdict.level === "danger" ? "alert" : "status"}
        className={`space-y-2 rounded-xl border p-4 text-sm ${
          verdict.level === "danger"
            ? "border-red-400 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
            : verdict.level === "warning"
              ? "border-amber-400 bg-amber-50 text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
              : "border-emerald-400 bg-emerald-50 text-emerald-950 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-100"
        }`}
      >
        <h2 className="text-base font-semibold">{verdict.headline}</h2>
        <p>{verdict.summary}</p>
        {verdict.reasons.length > 0 && (
          <ul className="list-disc pl-5 text-xs">
            {verdict.reasons.map((reason, idx) => (
              <li key={idx}>{reason}</li>
            ))}
          </ul>
        )}
      </section>

      {error && <ErrorState error={error} />}
      {notice && (
        <p role="status" className="rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900">
          {notice}
        </p>
      )}

      {/* Action decision bar */}
      <section className="space-y-3 rounded-2xl border border-[#e5e2d7] bg-white p-5">
        <h2 className="text-base font-semibold">Keputusan Moderasi</h2>
        {blocked && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            Listing diblokir oleh guardrail keselamatan atau daftar hitam revisi dan tidak diizinkan untuk disetujui atau dipublikasikan.
          </p>
        )}
        {!blocked && expiredNow && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            Masa tayang otomatis (dihitung sejak waktu upload pertama) telah kedaluwarsa sebelum review selesai. Tolak atau minta pembaruan bukti dari penjual; persetujuan tidak memperpanjang masa tayang.
          </p>
        )}
        {!blocked && !expiredNow && needsReview && (
          <p className="text-sm text-amber-800 dark:text-amber-200">
            Persetujuan ditahan: masih ada bukti kritis yang belum lengkap, deklarasi/waktu produksi belum terisi, karakteristik belum diketahui, atau konflik laporan penjual &amp; reviewer.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog("revision")}
            className="rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium disabled:opacity-50"
          >
            Minta Perbaikan
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog("reject")}
            className="rounded-lg border border-red-500 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300 disabled:opacity-50"
          >
            Tolak
          </button>
          <button
            type="button"
            disabled={busy || !canApprove}
            onClick={() => setDialog("approve")}
            className="inline-flex min-h-10 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            Setujui &amp; Publikasikan
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Left: Evidence & Assessment */}
        <section className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-white p-5 text-sm">
          <h2 className="text-base font-semibold">Data Penjual, Prediksi AI & Provenance</h2>
          <MaterialPhotoGallery
            imageUrls={item.imageUrls}
            alt={item.name}
            analysis={item.analysis}
            showAiDetails
            safetyLevel={verdict.level}
            blockedReasons={item.policyOverlay.blockedReasons}
          />
          <dl className="grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Kategori Dikonfirmasi</dt>
              <dd className="font-medium">{categoryLabels[item.category]}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Saran AI Awal</dt>
              <dd className="font-medium">
                {item.analysis && item.analysis.status !== "error"
                  ? `${categoryLabels[item.analysis.predictedCategory]} (${(item.analysis.confidence * 100).toFixed(1)}%)${
                      item.analysis.photoCount && item.analysis.photoCount > 1
                        ? ` · ${item.analysis.photoCount} foto${
                            item.analysis.consistency === "inconsistent" ? " (Tidak konsisten)" : ""
                          }`
                        : ""
                    }`
                  : "Manual / Tidak tersedia"}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Diedit Penjual dari Autofill AI</dt>
              <dd
                className={
                  item.sellerCorrected === true
                    ? "font-semibold text-amber-900 dark:text-amber-200"
                    : "font-medium"
                }
              >
                {item.sellerCorrected === true
                  ? `Ya (AI: ${
                      item.analysis && item.analysis.status !== "error"
                        ? categoryLabels[item.analysis.predictedCategory]
                        : "-"
                    } -> Penjual: ${categoryLabels[item.category]}) · Wajib dicek ulang admin`
                  : item.sellerCorrected === false
                    ? "Tidak (Dibiarkan sesuai autofill AI)"
                    : "Input manual (tidak memakai autofill AI)"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Jenis Spesifik</dt>
              <dd>{item.subtype || "-"}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Stok & Harga</dt>
              <dd>
                {item.quantity} {item.unit} · {formatIdr(item.pricePerUnit)}/{item.unit}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Karakteristik Otomatis</dt>
              <dd className="font-medium">{materialCharacteristicsLabels[item.characteristics]}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Waktu Bahan Dihasilkan</dt>
              <dd>{formatDateTime(item.generatedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Waktu Upload Pertama</dt>
              <dd>{formatDateTime(item.uploadedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Masa Aktif &amp; Hitung Mundur</dt>
              <dd>
                {formatDate(item.expiresAt)} ·{" "}
                {formatExpiryCountdown(item.expiresAt, checkedAt || item.updatedAt)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Deklarasi Bebas Bahan Terlarang Penjual</dt>
              <dd className="font-medium">
                {item.declaredFreeOfProhibitedMaterials
                  ? `Sudah dinyatakan (${formatDateTime(item.declaredAt)} · ${item.declarationPolicyVersion ?? "-"})`
                  : "Belum ada deklarasi penjual"}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Pengiriman Otomatis</dt>
              <dd>
                {item.deliveryMethods.length > 0
                  ? item.deliveryMethods.map((m) => deliveryMethodLabels[m]).join(", ")
                  : "Tidak tersedia untuk checkout"}
              </dd>
            </div>
          </dl>

          <div className="space-y-1">
            <h3 className="text-xs text-zinc-600 dark:text-zinc-400">Deskripsi & Kondisi Penjual</h3>
            <p>{item.description}</p>
            <p className="text-xs text-zinc-700 dark:text-zinc-300">Catatan kondisi: {item.conditionNote}</p>
          </div>

          <div className="space-y-2 rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
            <h3 className="font-semibold">Penilaian Guardrail, Daftar Hitam Revisi &amp; Kelayakan</h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Catatan kapabilitas AI: Deteksi kondisi visual otomatis ({materialCapabilities.visualConditionClassification.status}), B3, benda tajam, dan jamur belum tersedia di model AI sehingga pemeriksaan bertumpu pada bukti penjual &amp; observasi reviewer.
            </p>
            {item.policyOverlay.blockedReasons.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                  Blokir Daftar Hitam Revisi ({item.policyOverlay.version}):
                </p>
                <ul className="list-disc pl-5 text-xs text-red-700 dark:text-red-300">
                  {item.policyOverlay.blockedReasons.map((msg, idx) => (
                    <li key={idx}>{msg}</li>
                  ))}
                </ul>
              </div>
            )}
            {item.policyOverlay.rulesetDiffNotes.length > 0 && (
              <div className="rounded border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
                {item.policyOverlay.rulesetDiffNotes.map((diff, idx) => (
                  <p key={idx}>{diff}</p>
                ))}
              </div>
            )}
            {item.intelligence.suitability && (
              <p>
                Tujuan{" "}
                <strong>
                  {suitabilityProfileLabels[item.intelligence.suitability.intendedUse] ??
                    item.intelligence.suitability.intendedUse}
                </strong>
                : {suitabilityStatusLabels[item.intelligence.suitability.status]} · Skor:{" "}
                <strong>
                  {item.intelligence.suitability.score === null
                    ? "Belum cukup informasi"
                    : `${item.intelligence.suitability.score}/100`}
                </strong>
              </p>
            )}
            {item.intelligence.safety.triggers.length > 0 && (
              <div>
                <p className="text-xs font-medium">Pemicu Kebijakan:</p>
                <ul className="list-disc pl-5 text-xs">
                  {item.intelligence.safety.triggers.map((t, idx) => (
                    <li key={`${t.rule}-${idx}`}>{t.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {item.intelligence.conflicts.length > 0 && (
              <p className="text-xs text-red-700 dark:text-red-300">
                Konflik laporan penjual vs reviewer: {item.intelligence.conflicts.join(", ")}
              </p>
            )}
            {item.intelligence.missingInformation.length > 0 && (
              <div>
                <p className="text-xs font-medium">Informasi Belum Lengkap:</p>
                <ul className="list-disc pl-5 text-xs">
                  {item.intelligence.missingInformation.map((m, idx) => (
                    <li key={`${m.field}-${idx}`}>{m.message}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* Right: Reviewer Observation Form */}
        <form
          onSubmit={handleSaveObservation}
          className="space-y-4 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700"
        >
          <h2 className="text-base font-semibold">Observasi Reviewer (Provenance: human_review)</h2>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Bedakan antara Terlihat (present), Tidak terlihat (absent), Belum diketahui (unknown), dan Tidak dapat diamati (not_observable).
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs font-medium">
              <span>Asal bahan (verifikasi reviewer)</span>
              <input
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                placeholder="Kosongkan jika tidak menambahkan"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Jenis spesifik / polimer</span>
              <input
                value={subtype}
                onChange={(e) => setSubtype(e.target.value)}
                className={inputClass}
              />
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Kelembapan</span>
              <select
                value={moisture}
                onChange={(e) => setMoisture(e.target.value as typeof moisture)}
                className={inputClass}
              >
                <option value="unknown">Tidak mengubah / unknown</option>
                <option value="dry">Kering</option>
                <option value="damp">Lembap</option>
                <option value="wet">Basah</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Penyimpanan</span>
              <select
                value={storageConditions}
                onChange={(e) => setStorageConditions(e.target.value as typeof storageConditions)}
                className={inputClass}
              >
                <option value="unknown">Tidak mengubah / unknown</option>
                <option value="protected">Terlindung</option>
                <option value="exposed">Terbuka</option>
              </select>
            </label>
            <label className="block space-y-1 text-xs font-medium">
              <span>Durasi simpan (hari)</span>
              <input
                type="number"
                min={0}
                value={storageDays}
                onChange={(e) => setStorageDays(e.target.value)}
                className={inputClass}
              />
            </label>
            {item.category === "wood" && (
              <label className="block space-y-1 text-xs font-medium">
                <span>Perlakuan kimia kayu</span>
                <select
                  value={chemicalTreatment}
                  onChange={(e) => setChemicalTreatment(e.target.value as TriState)}
                  className={inputClass}
                >
                  <option value="unknown">Unknown</option>
                  <option value="false">Tidak ada</option>
                  <option value="true">Ada perlakuan kimia</option>
                </select>
              </label>
            )}
            {item.category === "plastic" && (
              <label className="block space-y-1 text-xs font-medium">
                <span>Riwayat plastik sebelumnya</span>
                <select
                  value={previousPlasticUse}
                  onChange={(e) => setPreviousPlasticUse(e.target.value as typeof previousPlasticUse)}
                  className={inputClass}
                >
                  <option value="unknown">Unknown</option>
                  <option value="ordinary">Biasa (ordinary)</option>
                  <option value="chemical">Bahan kimia (chemical)</option>
                  <option value="medical">Medis (medical)</option>
                </select>
              </label>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold">Observasi Kondisi Fisik</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {conditionLabels.map((label) => (
                <label key={label} className="block space-y-1 text-xs">
                  <span>{conditionLabelNames[label]}</span>
                  <select
                    value={observations[label]}
                    onChange={(e) =>
                      setObservations((prev) => ({
                        ...prev,
                        [label]: e.target.value as ObsStatus,
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="unknown">Unknown (belum diketahui)</option>
                    <option value="not_observed">Absent / tidak terlihat</option>
                    <option value="observed">Present / terlihat</option>
                    <option value="not_observable">Uncertain / tidak dapat diamati</option>
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold">Observasi Indikator Risiko</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {riskIndicators.map((risk) => (
                <label key={risk} className="block space-y-1 text-xs">
                  <span>{riskIndicatorLabels[risk]}</span>
                  <select
                    value={risks[risk]}
                    onChange={(e) =>
                      setRisks((prev) => ({ ...prev, [risk]: e.target.value as TriState }))
                    }
                    className={inputClass}
                  >
                    <option value="unknown">Unknown</option>
                    <option value="false">Absent / tidak terindikasi</option>
                    <option value="true">Present / ada indikasi</option>
                  </select>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold">Verifikasi 6 Daftar Hitam Dokumen Revisi</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {REVISED_BLACKLIST_ITEMS.map((entry) => (
                <label key={entry.key} className="block space-y-1 text-xs">
                  <span>{entry.title}</span>
                  <select
                    value={blacklistChecklist[entry.key]}
                    onChange={(e) =>
                      setBlacklistChecklist((prev) => ({
                        ...prev,
                        [entry.key]: e.target.value as BlacklistSignalState,
                      }))
                    }
                    className={inputClass}
                  >
                    <option value="suspected_or_unknown">Dugaan / belum dipastikan</option>
                    <option value="absent">Tidak ditemukan</option>
                    <option value="present">Terkonfirmasi ada (Blokir)</option>
                  </select>
                </label>
              ))}
            </div>
          </div>

          <label className="block space-y-1 text-xs font-medium">
            <span>Catatan Review</span>
            <textarea
              rows={2}
              value={reviewNotes}
              onChange={(e) => setReviewNotes(e.target.value)}
              className={inputClass}
            />
          </label>

          <button
            type="submit"
            disabled={busy}
            className="rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50"
          >
            {busy ? "Menyimpan…" : "Simpan Observasi"}
          </button>
        </form>
      </div>

      {auditLogs.length > 0 && (
        <section className="space-y-2 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
          <h2 className="text-base font-semibold">Riwayat Tindakan Material Ini</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {auditLogs.map((log) => (
              <li key={log.id} className="py-2 text-xs">
                <strong>{log.action}</strong> oleh {log.actorName} · {formatDateTime(log.createdAt)}
                {log.reason ? ` — ${log.reason}` : ""}
              </li>
            ))}
          </ul>
        </section>
      )}

      <ConfirmDialog
        open={Boolean(dialog)}
        title={
          dialog === "approve"
            ? "Setujui & Publikasikan Listing?"
            : dialog === "revision"
              ? "Minta Perbaikan ke Penjual"
              : "Tolak Listing Material"
        }
        description={
          dialog === "approve"
            ? "Pada mode demo, listing yang lolos guardrail akan tayang di marketplace pembeli."
            : dialog === "revision"
              ? "Penjual akan diminta melengkapi atau memperbaiki data material."
              : "Listing akan ditandai ditolak beserta alasan untuk penjual."
        }
        confirmLabel={
          dialog === "approve"
            ? "Ya, Setujui & Publikasikan"
            : dialog === "revision"
              ? "Kirim Permintaan Perbaikan"
              : "Ya, Tolak"
        }
        requireReason={dialog === "revision" || dialog === "reject"}
        reasonLabel={dialog === "revision" ? "Catatan perbaikan wajib" : "Alasan penolakan wajib"}
        busy={busy}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => void handleModerationConfirm(reason)}
      />
    </div>
  );
}

export default function AdminVerificationDetailPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat detail review material…" />}>
      <AdminReviewDetailContent />
    </Suspense>
  );
}

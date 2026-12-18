"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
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
  SABER_ALERT_WARNING,
  SABER_BTN_DANGER,
  SABER_BTN_PRIMARY,
  SABER_BTN_SECONDARY,
  SABER_CARD_COMPACT,
} from "@/lib/ui/saber-ui";
import {
  categoryLabels,
  deliveryMethodLabels,
  formatDate,
  formatDateTime,
  formatExpiryCountdown,
  formatIdr,
  listingStatusLabels,
  materialCharacteristicsLabels,
  safetyStatusLabels,
  suitabilityProfileLabels,
  suitabilityStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type MaterialVM, type ServiceError } from "@/types/domain";

function SellerMaterialDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { api, hydrated, revision } = useApp();
  const [item, setItem] = useState<MaterialVM | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmAction, setConfirmAction] = useState<"deactivate" | "delete" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.materials.getMine(params.id);
      setItem(data);
      setCheckedAt(Date.now());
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
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [hydrated, load, revision]);

  async function handleResubmit() {
    if (!item || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.materials.submitForReview(item.id, crypto.randomUUID());
      setItem(updated);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmed() {
    if (!item || !confirmAction || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (confirmAction === "delete") {
        await api.materials.removeDraft(item.id);
        router.push("/seller/materials");
      } else {
        const updated = await api.materials.deactivate(item.id);
        setItem(updated);
      }
      setConfirmAction(null);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState message="Memuat detail material…" />;
  if (error) return <ErrorState error={error} onRetry={() => void load()} />;
  if (!item) {
    return (
      <EmptyState
        title="Material tidak ditemukan"
        description="Material mungkin telah dihapus atau bukan milik akun Anda."
        actionLabel="Kembali ke Material Saya"
        actionHref="/seller/materials"
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={item.name}
        description={`Diperbarui ${formatDateTime(item.updatedAt)}`}
        backHref="/seller/materials"
        backLabel="Material Saya"
        actions={
          <>
            <Link href={`/seller/materials/${item.id}/edit`} className={SABER_BTN_SECONDARY}>
              Edit
            </Link>
            {["draft", "revision_required", "rejected", "inactive"].includes(item.status) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResubmit()}
                className={SABER_BTN_PRIMARY}
              >
                Ajukan Ulang
              </button>
            )}
            {item.status === "published" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmAction("deactivate")}
                className={SABER_BTN_SECONDARY}
              >
                Nonaktifkan
              </button>
            )}
            {item.status === "draft" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmAction("delete")}
                className={SABER_BTN_DANGER}
              >
                Hapus Draft
              </button>
            )}
          </>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge
          tone={
            item.status === "published"
              ? "success"
              : item.status === "rejected" || item.intelligence.safety.status === "blocked"
                ? "danger"
                : "warning"
          }
        >
          {listingStatusLabels[item.status]}
        </Badge>
        <Badge tone={item.intelligence.safety.status === "blocked" ? "danger" : "info"}>
          {safetyStatusLabels[item.intelligence.safety.status]}
        </Badge>
      </div>

      {(item.rejectionReason || item.adminNote) && (
        <section className={SABER_ALERT_WARNING}>
          <h2 className="font-semibold">Catatan Moderator / Admin</h2>
          <p className="mt-1">{item.rejectionReason || item.adminNote}</p>
          {item.intelligence.safety.status === "blocked" && (
            <p className="mt-2 text-xs">
              Listing yang diblokir oleh guardrail keselamatan tidak dapat dipublikasikan. Perbaiki sumber/risiko bila terjadi kesalahan input lalu ajukan ulang, atau kelola sesuai prosedur limbah.
            </p>
          )}
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className={`space-y-4 ${SABER_CARD_COMPACT}`}>
          <h2 className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">Informasi Material</h2>
          <MaterialPhotoGallery
            imageUrls={item.imageUrls}
            alt={item.name}
            analysis={item.analysis}
            showAiDetails
            safetyLevel={
              item.policyOverlay.status === "blocked" ||
              item.intelligence.safety.status === "blocked"
                ? "danger"
                : item.policyOverlay.status === "eligible"
                  ? "success"
                  : "warning"
            }
            blockedReasons={item.policyOverlay.blockedReasons}
          />
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-[#5c5a52]">Kategori Penjual</dt>
              <dd className="font-medium">{categoryLabels[item.category]}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Prediksi AI Awal</dt>
              <dd className="font-medium">
                {item.analysis && item.analysis.status !== "error"
                  ? `${categoryLabels[item.analysis.predictedCategory]} (${(item.analysis.confidence * 100).toFixed(1)}%)${
                      item.analysis.photoCount && item.analysis.photoCount > 1
                        ? ` · ${item.analysis.photoCount} foto${
                            item.analysis.consistency === "inconsistent" ? " (Tidak konsisten)" : ""
                          }`
                        : ""
                    }`
                  : "Input manual / tidak dijalankan"}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-[#5c5a52]">Diedit dari Autofill AI</dt>
              <dd className="font-medium">
                {item.sellerCorrected === true
                  ? "Ya (Diubah penjual, akan dicek ulang oleh admin)"
                  : item.sellerCorrected === false
                    ? "Tidak (Mengikuti autofill AI)"
                    : "Input manual"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Jenis Spesifik</dt>
              <dd className="font-medium">{item.subtype || "-"}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Stok & Min. Order</dt>
              <dd className="font-medium">
                {item.quantity} {item.unit} (min. {item.minimumOrder} {item.unit})
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Harga</dt>
              <dd className="font-medium">
                {formatIdr(item.pricePerUnit)} / {item.unit}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Karakteristik Otomatis</dt>
              <dd className="font-medium">{materialCharacteristicsLabels[item.characteristics]}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Waktu Bahan Dihasilkan</dt>
              <dd className="font-medium">{formatDateTime(item.generatedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Waktu Upload Pertama</dt>
              <dd className="font-medium">{formatDateTime(item.uploadedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#5c5a52]">Masa Aktif &amp; Hitung Mundur</dt>
              <dd className="font-medium">
                {formatDate(item.expiresAt)} · {formatExpiryCountdown(item.expiresAt, checkedAt || item.updatedAt)}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-[#5c5a52]">Deklarasi Bebas Bahan Terlarang</dt>
              <dd>
                {item.declaredFreeOfProhibitedMaterials
                  ? `Disetujui penjual (${formatDateTime(item.declaredAt)} · ${item.declarationPolicyVersion ?? "-"})`
                  : "Belum disetujui"}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-[#5c5a52]">Lokasi &amp; Jam Tersedia</dt>
              <dd>
                {item.city} — {item.pickupAddress} ({item.availableHours})
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-xs text-[#5c5a52]">Pengiriman Otomatis</dt>
              <dd>
                {item.deliveryMethods.length > 0
                  ? item.deliveryMethods.map((m) => deliveryMethodLabels[m]).join(", ")
                  : "Belum ditetapkan / diblokir"}
              </dd>
            </div>
          </dl>
          <div className="space-y-1 text-sm">
            <h3 className="text-xs text-[#5c5a52]">Deskripsi</h3>
            <p>{item.description}</p>
          </div>
          <div className="space-y-1 text-sm">
            <h3 className="text-xs text-[#5c5a52]">Kondisi Penjual</h3>
            <p>{item.conditionNote}</p>
          </div>
        </section>

        <section className={`space-y-4 ${SABER_CARD_COMPACT}`}>
          <h2 className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">Hasil Penilaian Keselamatan & Kecocokan</h2>
          <dl className="space-y-2 text-sm">
            <div>
              <dt className="text-xs text-[#5c5a52]">Status Keselamatan</dt>
              <dd className="font-medium">{safetyStatusLabels[item.intelligence.safety.status]}</dd>
            </div>
            {item.intelligence.suitability && (
              <div>
                <dt className="text-xs text-[#5c5a52]">
                  Kecocokan ({suitabilityProfileLabels[item.intelligence.suitability.intendedUse] ?? item.intelligence.suitability.intendedUse})
                </dt>
                <dd className="font-medium">
                  {suitabilityStatusLabels[item.intelligence.suitability.status]} · Skor:{" "}
                  {item.intelligence.suitability.score === null
                    ? "Belum cukup informasi"
                    : `${item.intelligence.suitability.score}/100`}
                </dd>
              </div>
            )}
          </dl>

            {item.policyOverlay.blockedReasons.length > 0 && (
              <div className="space-y-1 text-sm">
                <h3 className="font-semibold text-[#713d2f]">Alasan Blokir Daftar Hitam Revisi</h3>
                <ul className="list-disc pl-5 text-xs text-[#713d2f]">
                  {item.policyOverlay.blockedReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}

            {item.intelligence.safety.triggers.length > 0 && (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Pemicu Kebijakan / Peninjauan</h3>
              <ul className="list-disc pl-5 text-xs">
                {item.intelligence.safety.triggers.map((tr, i) => (
                  <li key={`${tr.rule}-${i}`}>{tr.message}</li>
                ))}
              </ul>
            </div>
          )}

          {item.intelligence.missingInformation.length > 0 && (
            <div className="space-y-1 text-sm">
              <h3 className="font-medium">Informasi Belum Lengkap</h3>
              <ul className="list-disc pl-5 text-xs">
                {item.intelligence.missingInformation.map((gap, i) => (
                  <li key={`${gap.field}-${i}`}>{gap.message}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        title={confirmAction === "delete" ? "Hapus draf?" : "Nonaktifkan listing?"}
        description={
          confirmAction === "delete"
            ? "Draf material ini akan dihapus."
            : "Listing tidak akan tampil di marketplace setelah dinonaktifkan."
        }
        confirmLabel={confirmAction === "delete" ? "Hapus Draft" : "Nonaktifkan"}
        busy={busy}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => void handleConfirmed()}
      />
    </div>
  );
}

export default function SellerMaterialDetailPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat detail material…" />}>
      <SellerMaterialDetailContent />
    </Suspense>
  );
}

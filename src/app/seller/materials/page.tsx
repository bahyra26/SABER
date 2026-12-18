"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import {
  SABER_BTN_DANGER,
  SABER_BTN_PRIMARY,
  SABER_BTN_SECONDARY,
  SABER_CARD_COMPACT,
  SABER_INPUT,
  SABER_TABLE_HEAD,
  SABER_TABLE_WRAP,
} from "@/lib/ui/saber-ui";
import {
  categoryLabels,
  formatDate,
  formatIdr,
  listingStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type ListingStatus,
  type MaterialVM,
  type ServiceError,
} from "@/types/domain";

export default function SellerMaterialsPage() {
  const { api, hydrated, revision } = useApp();
  const [items, setItems] = useState<MaterialVM[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<ListingStatus | "all">("all");
  const [sort, setSort] = useState<"newest" | "price_asc" | "price_desc" | "expiry_asc">("newest");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [actionTarget, setActionTarget] = useState<{
    kind: "delete" | "deactivate";
    item: MaterialVM;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.materials.listMine({ search, status, sort, limit: 50 });
      setItems(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, search, status, sort]);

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

  async function handleResubmit(item: MaterialVM) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.materials.submitForReview(item.id, crypto.randomUUID());
      await load();
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirmedAction() {
    if (!actionTarget || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (actionTarget.kind === "delete") {
        await api.materials.removeDraft(actionTarget.item.id);
      } else {
        await api.materials.deactivate(actionTarget.item.id);
      }
      setActionTarget(null);
      await load();
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Material Saya"
        description="Kelola draf, pengajuan verifikasi, status tayang, dan masa aktif bahan sisa."
        actions={
          <Link href="/seller/materials/new" className={SABER_BTN_PRIMARY}>
            Tambah Material
          </Link>
        }
      />

      <div className={`grid gap-3 sm:grid-cols-3 ${SABER_CARD_COMPACT}`}>
        <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
          <span>Cari nama / jenis material</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari…"
            className={SABER_INPUT}
          />
        </label>
        <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
          <span>Filter status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ListingStatus | "all")}
            className={SABER_INPUT}
          >
            <option value="all">Semua status</option>
            {Object.entries(listingStatusLabels).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
          <span>Urutkan</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as typeof sort)}
            className={SABER_INPUT}
          >
            <option value="newest">Terbaru</option>
            <option value="price_asc">Harga terendah</option>
            <option value="price_desc">Harga tertinggi</option>
            <option value="expiry_asc">Kedaluwarsa terdekat</option>
          </select>
        </label>
      </div>

      {loading && <LoadingState message="Memuat daftar material…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="Belum ada material yang sesuai"
          description="Tambahkan bahan sisa produksi baru atau ubah kata kunci pencarian Anda."
          actionLabel="Tambah Material"
          actionHref="/seller/materials/new"
        />
      )}

      {!loading && !error && items.length > 0 && (
        <div className={SABER_TABLE_WRAP}>
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className={SABER_TABLE_HEAD}>
              <tr>
                <th className="p-3">Material</th>
                <th className="p-3">Kategori</th>
                <th className="p-3">Stok & Harga</th>
                <th className="p-3">Status</th>
                <th className="p-3">Masa Aktif</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5e2d7]">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      {item.imageUrls[0] && (
                        <Image
                          src={item.imageUrls[0]}
                          alt={item.name}
                          unoptimized
                          width={48}
                          height={48}
                          className="h-12 w-12 shrink-0 rounded-xl border border-[#e5e2d7] object-cover"
                        />
                      )}
                      <div className="min-w-0">
                        <Link
                          href={`/seller/materials/${item.id}`}
                          className="font-semibold text-[#24231d] underline-offset-4 hover:text-[#807d4a] hover:underline"
                        >
                          {item.name}
                        </Link>
                        {item.subtype && (
                          <p className="text-xs text-[#5c5a52]">{item.subtype}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="p-3">{categoryLabels[item.category]}</td>
                  <td className="p-3">
                    <p className="font-medium text-[#24231d]">
                      {item.quantity} {item.unit}
                    </p>
                    <p className="text-xs text-[#5c5a52]">
                      {formatIdr(item.pricePerUnit)}/{item.unit}
                    </p>
                  </td>
                  <td className="p-3">
                    <Badge
                      tone={
                        item.status === "published"
                          ? "success"
                          : item.status === "rejected"
                            ? "danger"
                            : "warning"
                      }
                    >
                      {listingStatusLabels[item.status]}
                    </Badge>
                  </td>
                  <td className="p-3 text-xs text-[#5c5a52]">{formatDate(item.expiresAt)}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-1.5 text-xs">
                      <Link
                        href={`/seller/materials/${item.id}`}
                        className={`${SABER_BTN_SECONDARY} min-h-8 px-3 py-1 text-xs`}
                      >
                        Detail
                      </Link>
                      <Link
                        href={`/seller/materials/${item.id}/edit`}
                        className={`${SABER_BTN_SECONDARY} min-h-8 px-3 py-1 text-xs`}
                      >
                        Edit
                      </Link>
                      {item.status === "draft" && (
                        <button
                          type="button"
                          onClick={() => setActionTarget({ kind: "delete", item })}
                          className={`${SABER_BTN_DANGER} min-h-8 px-3 py-1 text-xs`}
                        >
                          Hapus Draft
                        </button>
                      )}
                      {item.status === "published" && (
                        <button
                          type="button"
                          onClick={() => setActionTarget({ kind: "deactivate", item })}
                          className={`${SABER_BTN_SECONDARY} min-h-8 px-3 py-1 text-xs`}
                        >
                          Nonaktifkan
                        </button>
                      )}
                      {["draft", "revision_required", "rejected", "inactive"].includes(item.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleResubmit(item)}
                          className={`${SABER_BTN_PRIMARY} min-h-8 px-3 py-1 text-xs`}
                        >
                          Ajukan Ulang
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(actionTarget)}
        title={actionTarget?.kind === "delete" ? "Hapus draf material?" : "Nonaktifkan listing?"}
        description={
          actionTarget?.kind === "delete"
            ? `Draf "${actionTarget.item.name}" akan dihapus permanen.`
            : `Listing "${actionTarget?.item.name}" akan disembunyikan dari marketplace.`
        }
        confirmLabel={actionTarget?.kind === "delete" ? "Hapus Draft" : "Nonaktifkan"}
        busy={busy}
        onCancel={() => setActionTarget(null)}
        onConfirm={() => void handleConfirmedAction()}
      />
    </div>
  );
}

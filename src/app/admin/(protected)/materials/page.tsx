"use client";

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
  categoryLabels,
  formatDate,
  formatIdr,
  listingStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type Category,
  type ListingStatus,
  type MaterialVM,
  type ServiceError,
} from "@/types/domain";

export default function AdminMaterialsPage() {
  const { api, hydrated, revision } = useApp();
  const [items, setItems] = useState<MaterialVM[]>([]);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [status, setStatus] = useState<ListingStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<MaterialVM | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.admin.listAllMaterials({ search, category, status, limit: 50 });
      setItems(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, search, category, status]);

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

  async function handleDeactivate(reason: string) {
    if (!deactivateTarget || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.admin.deactivateMaterial(deactivateTarget.id, reason);
      setDeactivateTarget(null);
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
        title="Kelola Seluruh Listing Material"
        description="Pantau seluruh listing dan nonaktifkan listing yang melanggar kebijakan."
      />

      <div className="grid gap-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700 sm:grid-cols-3">
        <label className="block space-y-1 text-xs font-medium">
          <span>Cari</span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Kategori</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value as Category | "all")}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="all">Semua</option>
            {Object.entries(categoryLabels).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium">
          <span>Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as ListingStatus | "all")}
            className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm"
          >
            <option value="all">Semua</option>
            {Object.entries(listingStatusLabels).map(([val, label]) => (
              <option key={val} value={val}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading && <LoadingState message="Memuat listing…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && items.length === 0 && (
        <EmptyState title="Listing kosong" description="Tidak ada listing yang cocok dengan filter." />
      )}

      {!loading && !error && items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-300 dark:border-zinc-700">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-zinc-300 bg-zinc-50 text-xs uppercase dark:border-zinc-700 dark:bg-zinc-900">
              <tr>
                <th className="p-3">Material</th>
                <th className="p-3">Penjual</th>
                <th className="p-3">Stok & Harga</th>
                <th className="p-3">Status</th>
                <th className="p-3">Kedaluwarsa</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="p-3 font-medium">
                    <Link href={`/admin/verification/${item.id}`} className="underline underline-offset-4">
                      {item.name}
                    </Link>
                    <p className="text-xs font-normal text-zinc-600 dark:text-zinc-400">
                      {categoryLabels[item.category]}
                    </p>
                  </td>
                  <td className="p-3">{item.sellerName}</td>
                  <td className="p-3">
                    {item.quantity} {item.unit} · {formatIdr(item.pricePerUnit)}
                  </td>
                  <td className="p-3">
                    <Badge tone={item.status === "published" ? "success" : "warning"}>
                      {listingStatusLabels[item.status]}
                    </Badge>
                  </td>
                  <td className="p-3 text-xs">{formatDate(item.expiresAt)}</td>
                  <td className="p-3">
                    <div className="flex flex-wrap gap-2 text-xs">
                      <Link
                        href={`/admin/verification/${item.id}`}
                        className="rounded border border-zinc-400 px-2.5 py-1 font-medium"
                      >
                        Detail
                      </Link>
                      {item.status !== "inactive" && (
                        <button
                          type="button"
                          onClick={() => setDeactivateTarget(item)}
                          className="rounded border border-red-400 px-2.5 py-1 font-medium text-red-700 dark:text-red-300"
                        >
                          Nonaktifkan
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
        open={Boolean(deactivateTarget)}
        title="Nonaktifkan listing?"
        description={`Listing "${deactivateTarget?.name}" akan diturunkan dan tercatat dalam audit log.`}
        confirmLabel="Nonaktifkan"
        requireReason
        reasonLabel="Alasan penonaktifan (wajib)"
        busy={busy}
        onCancel={() => setDeactivateTarget(null)}
        onConfirm={(reason) => void handleDeactivate(reason)}
      />
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { categoryLabels, formatIdr, listingStatusLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type MaterialVM, type ServiceError } from "@/types/domain";

type FavoriteEntry = { materialId: string; material: MaterialVM | null; available: boolean };

export default function BuyerFavoritesPage() {
  const { api, hydrated, revision } = useApp();
  const [items, setItems] = useState<FavoriteEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.favorites.listMine());
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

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

  async function removeFavorite(materialId: string) {
    try {
      await api.favorites.toggle(materialId);
      await load();
    } catch (err) {
      setError(toServiceError(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Material Favorit"
        description="Daftar material yang Anda simpan; listing yang sudah kedaluwarsa atau habis ditandai tidak tersedia."
      />

      {loading && <LoadingState message="Memuat favorit…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="Belum ada favorit"
          description="Simpan material dari halaman marketplace agar mudah dibuka kembali."
          actionLabel="Jelajahi Marketplace"
          actionHref="/buyer/marketplace"
        />
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((entry) => (
            <li
              key={entry.materialId}
              className="flex flex-col gap-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">
                    {entry.material?.name ?? `Listing ${entry.materialId}`}
                  </span>
                  <Badge tone={entry.available ? "success" : "danger"}>
                    {entry.available
                      ? "Tersedia"
                      : entry.material
                        ? `Tidak tersedia (${listingStatusLabels[entry.material.status]})`
                        : "Sudah tidak tersedia"}
                  </Badge>
                </div>
                {entry.material && (
                  <p className="text-xs text-zinc-600 dark:text-zinc-400">
                    {categoryLabels[entry.material.category]} · {formatIdr(entry.material.pricePerUnit)}/
                    {entry.material.unit} · Stok {entry.material.quantity} {entry.material.unit}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {entry.material && (
                  <>
                    <Link
                      href={`/buyer/marketplace/${entry.material.id}`}
                      className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
                    >
                      Lihat Detail
                    </Link>
                    <Link
                      href={`/buyer/upcycling/${entry.material.id}`}
                      className="inline-flex min-h-11 items-center rounded-lg border border-zinc-500 px-3 py-1.5 text-xs font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
                    >
                      AI Upcycling
                    </Link>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => void removeFavorite(entry.materialId)}
                  className="inline-flex min-h-11 items-center rounded-lg border border-red-400 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-950/30"
                >
                  Hapus Favorit
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

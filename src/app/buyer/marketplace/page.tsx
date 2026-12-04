"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { materialCategories } from "@/lib/materials";
import {
  categoryLabels,
  deliveryMethodLabels,
  formatDate,
  formatIdr,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type Category,
  type DeliveryMethod,
  type MaterialVM,
  type ServiceError,
} from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

export default function BuyerMarketplacePage() {
  const { api, hydrated, isMock, revision } = useApp();
  const [items, setItems] = useState<MaterialVM[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "all">("all");
  const [city, setCity] = useState("");
  const [conditionKeyword, setConditionKeyword] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minStock, setMinStock] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | "all">("all");
  const [sort, setSort] = useState<"newest" | "price_asc" | "price_desc" | "expiry_asc">("newest");

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(
    async (appendCursor?: string | null) => {
      if (appendCursor) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        const page = await api.materials.listPublished({
          search,
          category,
          city,
          conditionKeyword,
          maxPrice: maxPrice.trim() ? Number(maxPrice) : undefined,
          minStock: minStock.trim() ? Number(minStock) : undefined,
          deliveryMethod,
          sort,
          limit: 6,
          cursor: appendCursor ?? null,
        });
        setItems((prev) => (appendCursor ? [...prev, ...page.items] : page.items));
        setNextCursor(page.nextCursor);

        const favs = await api.favorites.listMine().catch(() => []);
        setFavoriteIds(new Set(favs.map((f) => f.materialId)));
      } catch (err) {
        setError(toServiceError(err));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [api, search, category, city, conditionKeyword, maxPrice, minStock, deliveryMethod, sort],
  );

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

  function resetFilters() {
    setSearch("");
    setCategory("all");
    setCity("");
    setConditionKeyword("");
    setMaxPrice("");
    setMinStock("");
    setDeliveryMethod("all");
    setSort("newest");
  }

  async function toggleFavorite(id: string) {
    try {
      const res = await api.favorites.toggle(id);
      setFavoriteIds((prev) => {
        const next = new Set(prev);
        if (res.favorited) next.add(id);
        else next.delete(id);
        return next;
      });
    } catch (err) {
      setError(toServiceError(err));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Marketplace Bahan Sisa Produksi"
        description="Hanya menampilkan material yang lolos verifikasi kebijakan, belum kedaluwarsa, dan memiliki stok tersedia."
      />

      <section className="space-y-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Cari & Filter Material</h2>
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-lg border border-zinc-400 px-3 py-1 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Reset Filter
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block space-y-1 text-xs font-medium">
            <span>Kata kunci</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Katun, kayu, PET…"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Kategori</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Category | "all")}
              className={inputClass}
            >
              <option value="all">Semua kategori</option>
              {materialCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {categoryLabels[cat]}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Kota</span>
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Contoh: Semarang"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Kondisi</span>
            <input
              type="text"
              value={conditionKeyword}
              onChange={(e) => setConditionKeyword(e.target.value)}
              placeholder="Contoh: kering, bersih"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Harga maks (Rp)</span>
            <input
              type="number"
              min={0}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Stok min</span>
            <input
              type="number"
              min={0}
              value={minStock}
              onChange={(e) => setMinStock(e.target.value)}
              className={inputClass}
            />
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Pengiriman</span>
            <select
              value={deliveryMethod}
              onChange={(e) => setDeliveryMethod(e.target.value as DeliveryMethod | "all")}
              className={inputClass}
            >
              <option value="all">Semua metode</option>
              {Object.entries(deliveryMethodLabels).map(([val, label]) => (
                <option key={val} value={val}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs font-medium">
            <span>Urutkan</span>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className={inputClass}
            >
              <option value="newest">Terbaru</option>
              <option value="price_asc">Harga terendah</option>
              <option value="price_desc">Harga tertinggi</option>
              <option value="expiry_asc">Masa aktif terdekat</option>
            </select>
          </label>
        </div>
      </section>

      {isMock && (
        <details className="rounded-xl border border-dashed border-zinc-400 p-3 text-xs">
          <summary className="cursor-pointer font-medium">
            Tautan Uji Kasus Khusus Demo (Dev Only: Kedaluwarsa / Stok Habis / Diblokir / Review)
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href="/buyer/marketplace/mat-expired-1" className="underline">
              Uji Kedaluwarsa (mat-expired-1)
            </Link>
            <Link href="/buyer/marketplace/mat-soldout-1" className="underline">
              Uji Stok Habis (mat-soldout-1)
            </Link>
            <Link href="/buyer/upcycling/mat-pending-incomplete" className="underline">
              Uji Upcycling review_only (mat-pending-incomplete)
            </Link>
            <Link href="/buyer/upcycling/mat-blocked-1" className="underline">
              Uji Upcycling blocked (mat-blocked-1)
            </Link>
          </div>
        </details>
      )}

      {loading && <LoadingState message="Memuat listing material…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && items.length === 0 && (
        <EmptyState
          title="Belum ada material yang sesuai"
          description="Coba atur ulang filter atau periksa kembali nanti setelah admin memverifikasi listing."
          actionLabel="Reset Filter"
          onAction={resetFilters}
        />
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => {
              const fav = favoriteIds.has(item.id);
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700"
                >
                  <div className="space-y-3">
                    {item.imageUrls[0] && (
                      <Image
                        src={item.imageUrls[0]}
                        alt={item.name}
                        unoptimized
                        width={400}
                        height={240}
                        className="h-44 w-full rounded-lg bg-zinc-100 object-cover dark:bg-zinc-900"
                      />
                    )}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Badge tone="neutral">{categoryLabels[item.category]}</Badge>
                      <span className="text-xs text-zinc-600 dark:text-zinc-400">
                        {item.city}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-base font-semibold">
                        <Link
                          href={`/buyer/marketplace/${item.id}`}
                          className="underline-offset-4 hover:underline"
                        >
                          {item.name}
                        </Link>
                      </h2>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400">
                        {item.sellerName}
                      </p>
                    </div>
                    <dl className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <dt className="text-zinc-500">Harga</dt>
                        <dd className="text-sm font-semibold">
                          {formatIdr(item.pricePerUnit)}/{item.unit}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-zinc-500">Stok tersedia</dt>
                        <dd className="font-medium">
                          {item.quantity} {item.unit}
                        </dd>
                      </div>
                      <div className="col-span-2">
                        <dt className="text-zinc-500">Masa aktif hingga</dt>
                        <dd>{formatDate(item.expiresAt)}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                    <Link
                      href={`/buyer/marketplace/${item.id}`}
                      className="flex-1 rounded-lg bg-foreground px-3 py-2 text-center text-xs font-medium text-background"
                    >
                      Detail
                    </Link>
                    <Link
                      href={`/buyer/upcycling/${item.id}`}
                      className="rounded-lg border border-zinc-400 px-3 py-2 text-xs font-medium"
                    >
                      AI Upcycling
                    </Link>
                    <button
                      type="button"
                      onClick={() => void toggleFavorite(item.id)}
                      className="rounded-lg border border-zinc-400 px-3 py-2 text-xs font-medium"
                    >
                      {fav ? "Tersimpan" : "Favorit"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {nextCursor && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void load(nextCursor)}
                className="rounded-lg border border-zinc-500 px-5 py-2 text-sm font-medium disabled:opacity-50"
              >
                {loadingMore ? "Memuat…" : "Muat Lebih Banyak"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

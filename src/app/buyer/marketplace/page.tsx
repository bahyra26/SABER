"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ErrorState, LoadingState } from "@/components/shared/ui-states";
import { materialCategories } from "@/lib/materials";
import { buildAuthHref } from "@/lib/utils/auth-redirect";
import { categoryPlaceholderImages } from "@/lib/utils/placeholders";
import {
  categoryLabels,
  deliveryMethodLabels,
  formatDate,
  formatExpiryCountdown,
  formatIdr,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type Category,
  type DeliveryMethod,
  type MaterialVM,
  type PublicExpiredMaterialVM,
  type ServiceError,
} from "@/types/domain";

const filterInputClass =
  "min-h-11 w-full rounded-[14px] border border-[#c9c7bf] bg-white px-3.5 py-2 text-sm text-[#24231d] placeholder:text-[#89877f] focus:border-[#807d4a] focus:outline-none";

const catalogCategoryTabs: ReadonlyArray<{ id: Category | "all"; label: string }> = [
  { id: "all", label: "Semua" },
  { id: "textile", label: "Kain & Tekstil" },
  { id: "wood", label: "Kayu & Mebel" },
  { id: "plastic", label: "Plastik" },
  { id: "paper", label: "Kardus & Kertas" },
  { id: "organic", label: "Organik" },
];

function parseCategoryParam(raw: string | null): Category | "all" {
  if (!raw) return "all";
  return (materialCategories as readonly string[]).includes(raw) ? (raw as Category) : "all";
}

function BuyerMarketplaceContent({
  initialCategory,
}: {
  initialCategory: Category | "all";
}) {
  const router = useRouter();
  const { api, hydrated, isMock, revision, sessionUser } = useApp();
  const [activeTab, setActiveTab] = useState<"active" | "expired">("active");
  const [filterOpen, setFilterOpen] = useState(false);
  const [items, setItems] = useState<MaterialVM[]>([]);
  const [expiredItems, setExpiredItems] = useState<PublicExpiredMaterialVM[]>([]);
  const [checkedAt, setCheckedAt] = useState(0);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());

  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Category | "all">(initialCategory);
  const [city, setCity] = useState("");
  const [conditionKeyword, setConditionKeyword] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minStock, setMinStock] = useState("");
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod | "all">("all");
  const [sort, setSort] = useState<
    "featured" | "newest" | "price_asc" | "price_desc" | "expiry_asc"
  >("featured");
  const shuffleSeedRef = useRef<number>(0);

  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(
    async (appendCursor?: string | null) => {
      if (appendCursor) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      try {
        if (!shuffleSeedRef.current) {
          shuffleSeedRef.current = Math.floor(Math.random() * 2_147_483_647) + 1;
        }
        const filters = {
          search,
          category,
          city,
          conditionKeyword,
          maxPrice: maxPrice.trim() ? Number(maxPrice) : undefined,
          minStock: minStock.trim() ? Number(minStock) : undefined,
          deliveryMethod,
          sort,
          shuffleSeed: shuffleSeedRef.current,
          limit: 12,
          cursor: appendCursor ?? null,
        };
        if (activeTab === "active") {
          const page = await api.materials.listPublished(filters);
          setItems((prev) => (appendCursor ? [...prev, ...page.items] : page.items));
          setNextCursor(page.nextCursor);
        } else {
          const expPage = await api.materials.listExpiredPublic({ ...filters, limit: 24 });
          setExpiredItems(expPage.items);
          setNextCursor(expPage.nextCursor);
        }
        setCheckedAt(Date.now());

        if (sessionUser) {
          const favs = await api.favorites.listMine().catch(() => []);
          setFavoriteIds(new Set(favs.map((f) => f.materialId)));
        } else {
          setFavoriteIds(new Set());
        }
      } catch (err) {
        setError(toServiceError(err));
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [
      api,
      activeTab,
      search,
      category,
      city,
      conditionKeyword,
      maxPrice,
      minStock,
      deliveryMethod,
      sort,
      sessionUser,
    ],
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
    setActiveTab("active");
    setSearch("");
    setCategory("all");
    setCity("");
    setConditionKeyword("");
    setMaxPrice("");
    setMinStock("");
    setDeliveryMethod("all");
    setSort("featured");
  }

  const catalogReturnPath =
    category !== "all"
      ? `/buyer/marketplace?category=${encodeURIComponent(category)}`
      : "/buyer/marketplace";

  const activeAdvancedFilterCount =
    (activeTab === "expired" ? 1 : 0) +
    (city.trim() ? 1 : 0) +
    (conditionKeyword.trim() ? 1 : 0) +
    (maxPrice.trim() ? 1 : 0) +
    (minStock.trim() ? 1 : 0) +
    (deliveryMethod !== "all" ? 1 : 0) +
    (sort !== "featured" ? 1 : 0);

  async function toggleFavorite(id: string) {
    if (!sessionUser) {
      router.push(buildAuthHref("/login", catalogReturnPath, "favorite"));
      return;
    }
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
    <div className="relative min-h-full overflow-x-clip bg-white font-[family-name:var(--font-montserrat)] text-[#24231d]">
      {/* Exact Figma 59:788 diffused top butter-yellow and bottom olive glows */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden select-none">
        <div className="relative mx-auto h-full w-full max-w-[1440px]">
          <div className="absolute left-[calc(8.33%+49px)] top-[-334px] flex h-[497px] w-[1082px] items-center justify-center">
            <div className="flex-none -rotate-[0.59deg]">
              <div className="relative h-[486px] w-[1077px]">
                <div className="absolute inset-[-102.81%_-46.43%]">
                  <Image
                    src="/images/catalog/glow-top.svg"
                    alt=""
                    width={2077}
                    height={1486}
                    unoptimized
                    className="block size-full max-w-none"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="absolute left-[calc(25%+118px)] top-[626px] flex h-[497px] w-[1082px] items-center justify-center">
            <div className="flex-none -rotate-[0.59deg]">
              <div className="relative h-[486px] w-[1077px]">
                <div className="absolute inset-[-102.81%_-46.43%]">
                  <Image
                    src="/images/catalog/glow-bottom.svg"
                    alt=""
                    width={2077}
                    height={1486}
                    unoptimized
                    className="block size-full max-w-none"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 pt-6 pb-16 sm:px-8 sm:pt-9 lg:px-20 lg:pt-[45px] lg:pb-24">
        {/* Top Row: Figma 63px circular back button + guest auth pills when logged out */}
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Kembali ke Beranda"
            className="inline-flex size-12 items-center justify-center rounded-full bg-[#f1f0ea] shadow-[0_2px_10px_rgba(36,35,29,0.06)] transition-[background-color,transform] duration-200 hover:bg-[#e9e8d9] active:scale-[0.97] sm:size-[63px]"
          >
            <Image
              src="/images/catalog/icon-arrow-left.svg"
              alt=""
              width={24}
              height={24}
              unoptimized
              className="size-6 shrink-0"
            />
          </Link>

          <nav aria-label="Akses Cepat Katalog" className="flex flex-wrap items-center gap-2.5">
            <Link
              href="/dampak"
              className="inline-flex min-h-11 items-center justify-center rounded-full border-[0.5px] border-[#c9c7bf] bg-white/85 px-5 py-2 text-sm font-semibold text-[#24231d] shadow-[0_2px_8px_rgba(36,35,29,0.05)] transition-colors hover:border-[#807d4a] hover:bg-[#fbf7e8]"
            >
              Dampak
            </Link>
            <Link
              href="/upcycling"
              className="inline-flex min-h-11 items-center justify-center rounded-full border-[0.5px] border-[#b69b42] bg-[#fbf7e8] px-5 py-2 text-sm font-semibold text-[#80651f] shadow-[0_2px_8px_rgba(36,35,29,0.05)] transition-colors hover:bg-[#f2e5ae]"
            >
              AI Upcycling
            </Link>
            {!sessionUser && (
              <>
                <Link
                  href={buildAuthHref("/register/buyer", catalogReturnPath)}
                  className="inline-flex min-h-11 items-center justify-center rounded-full border-[0.5px] border-[#807d4a] bg-white/80 px-5 py-2 text-sm font-semibold text-[#24231d] shadow-[0_2px_8px_rgba(36,35,29,0.05)] backdrop-blur-xs transition-colors hover:bg-[#fbf7e8]"
                >
                  Daftar
                </Link>
                <Link
                  href={buildAuthHref("/login", catalogReturnPath)}
                  className="inline-flex min-h-11 items-center justify-center rounded-full bg-[#807d4a] px-6 py-2 text-sm font-semibold text-white shadow-[0_4px_14px_rgba(128,125,74,0.28)] transition-colors hover:bg-[#6d6a3e]"
                >
                  Masuk
                </Link>
              </>
            )}
          </nav>
        </div>

        {/* Title + Search & Filter Bar (Figma 69:311) */}
        <header className="mt-7 flex flex-col gap-6 lg:mt-[44px] lg:flex-row lg:items-center lg:justify-between lg:gap-[74px]">
          <div className="flex max-w-[737px] flex-col gap-2">
            <h1 className="text-3xl leading-[1.15] tracking-[-0.01em] text-[#24231d] sm:text-[40px] lg:text-[48px]">
              <span className="font-medium">Temukan Bahan</span>{" "}
              <span className="font-bold text-[#b69b42]">Bernilai</span>
            </h1>
            <p className="text-base font-medium leading-relaxed text-[#75736c] sm:text-xl lg:text-[24px] lg:leading-[32px]">
              Jelajahi bahan sisa berkualitas dari UMKM lokal dan temukan potensi baru di setiap material.
            </p>
          </div>

          <div className="flex w-full items-center gap-3 lg:w-[469px] lg:shrink-0">
            <label className="relative flex flex-1 items-center rounded-[20px] border border-[#c9c7bf] bg-white/65 shadow-[0_6px_20px_-6px_rgba(36,35,29,0.08)] backdrop-blur-[2.5px] transition-colors focus-within:border-[#807d4a]">
              <span className="sr-only">Cari bahan sisa</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari bahanmu disini..."
                className="h-[58px] w-full bg-transparent pl-5 pr-12 text-base font-normal text-[#24231d] placeholder:text-[#89877f] focus:outline-none sm:h-[66px] sm:pl-6 sm:pr-14 lg:h-[72px] lg:text-[18px]"
              />
              <Image
                src="/images/catalog/icon-search.svg"
                alt=""
                width={24}
                height={24}
                unoptimized
                className="pointer-events-none absolute right-5 size-6 shrink-0 sm:right-6"
              />
            </label>

            <button
              type="button"
              aria-label="Buka filter lanjutan"
              aria-expanded={filterOpen}
              aria-controls="catalog-filter-panel"
              onClick={() => setFilterOpen((prev) => !prev)}
              className={`relative inline-flex size-[58px] shrink-0 items-center justify-center rounded-[18px] border border-[#b69b42] backdrop-blur-[2.5px] shadow-[0_6px_18px_-4px_rgba(182,155,66,0.34)] transition-[background-color,transform] duration-200 active:scale-[0.97] sm:size-[66px] lg:size-[72px] ${
                filterOpen || activeAdvancedFilterCount > 0
                  ? "bg-[#ebd67b]"
                  : "bg-[#f2e5ae] hover:bg-[#ebd67b]"
              }`}
            >
              <Image
                src="/images/catalog/icon-filter.svg"
                alt=""
                width={24}
                height={24}
                unoptimized
                className="size-6 shrink-0"
              />
              {activeAdvancedFilterCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#807d4a] px-1 text-[11px] font-bold text-white shadow-sm">
                  {activeAdvancedFilterCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Category Pills (Figma 70:258) */}
        <div
          role="tablist"
          aria-label="Filter kategori material"
          className="mt-8 flex flex-wrap items-center gap-2.5 sm:gap-3 lg:mt-[43px]"
        >
          {catalogCategoryTabs.map((tab) => {
            const selected = category === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setCategory(tab.id)}
                className={`inline-flex min-h-11 items-center justify-center rounded-[24px] px-5 py-2 text-sm whitespace-nowrap transition-[background-color,color,border-color,box-shadow] duration-200 sm:px-6 sm:py-2.5 sm:text-base lg:text-[18px] ${
                  selected
                    ? "border-[0.5px] border-[#aaa77d] bg-[#aaa77d] font-semibold text-white shadow-[0_4px_14px_rgba(128,125,74,0.24)]"
                    : "border-[0.5px] border-[#89877f] bg-white/75 font-medium text-[#6e6c65] hover:border-[#807d4a] hover:bg-[#fbf7e8] hover:text-[#24231d]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Collapsible Advanced Filter Drawer (triggered by Figma yellow filter button) */}
        {filterOpen && (
          <section
            id="catalog-filter-panel"
            aria-label="Filter lanjutan katalog"
            className="mt-5 space-y-4 rounded-[24px] border-[0.5px] border-[#80651f]/60 bg-[#fbf7e8]/95 p-5 shadow-[0_12px_32px_-8px_rgba(128,101,31,0.16)] backdrop-blur-xs"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("active")}
                  className={`min-h-11 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                    activeTab === "active"
                      ? "bg-[#807d4a] text-white"
                      : "border border-[#c9c7bf] bg-white text-[#24231d] hover:bg-[#e9e8d9]"
                  }`}
                >
                  Listing Aktif
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("expired")}
                  className={`min-h-11 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                    activeTab === "expired"
                      ? "bg-[#807d4a] text-white"
                      : "border border-[#c9c7bf] bg-white text-[#24231d] hover:bg-[#e9e8d9]"
                  }`}
                >
                  Tidak Aktif / Kedaluwarsa
                </button>
                {sessionUser?.city && (
                  <button
                    type="button"
                    onClick={() => setCity(city === sessionUser.city ? "" : (sessionUser.city ?? ""))}
                    className={`min-h-11 rounded-full px-4 py-2 text-xs font-semibold transition-colors ${
                      city === sessionUser.city
                        ? "bg-[#b69b42] text-white"
                        : "border border-[#c9c7bf] bg-white text-[#24231d] hover:bg-[#e9e8d9]"
                    }`}
                  >
                    {city === sessionUser.city
                      ? "Tampilkan Semua Kota"
                      : `Satu Kota (${sessionUser.city})`}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={resetFilters}
                className="min-h-11 rounded-full border border-[#807d4a] px-4 py-2 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9]"
              >
                Reset Filter
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
                <span>Kota</span>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Contoh: Jepara"
                  className={filterInputClass}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
                <span>Kondisi</span>
                <input
                  type="text"
                  value={conditionKeyword}
                  onChange={(e) => setConditionKeyword(e.target.value)}
                  placeholder="Kering, bersih"
                  className={filterInputClass}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
                <span>Harga maks (Rp)</span>
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="100000"
                  className={filterInputClass}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
                <span>Stok min</span>
                <input
                  type="number"
                  min={0}
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  placeholder="1"
                  className={filterInputClass}
                />
              </label>
              <label className="block space-y-1 text-xs font-semibold text-[#24231d]">
                <span>Pengiriman</span>
                <select
                  value={deliveryMethod}
                  onChange={(e) => setDeliveryMethod(e.target.value as DeliveryMethod | "all")}
                  className={filterInputClass}
                >
                  <option value="all">Semua metode</option>
                  {Object.entries(deliveryMethodLabels).map(([val, label]) => (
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
                  className={filterInputClass}
                >
                  <option value="featured">Acak &amp; Beragam (Default)</option>
                  <option value="newest">Terbaru</option>
                  <option value="price_asc">Harga terendah</option>
                  <option value="price_desc">Harga tertinggi</option>
                  <option value="expiry_asc">Masa aktif terdekat</option>
                </select>
              </label>
            </div>
          </section>
        )}

        {isMock && (
          <details className="mt-5 rounded-[18px] border border-dashed border-[#807d4a]/60 bg-[#fbf7e8]/70 px-4 py-2.5 text-xs text-[#24231d]">
            <summary className="cursor-pointer font-semibold">
              Tautan Uji Kasus Khusus Demo (Dev Only: Kedaluwarsa / Stok Habis / Diblokir / Review)
            </summary>
            <div className="mt-2 flex flex-wrap gap-3">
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
              <Link href="/buyer/upcycling/mat-blocked-mold" className="underline">
                Uji Busuk/Jamur vs Kompos (mat-blocked-mold)
              </Link>
              <Link href="/buyer/upcycling/mat-blocked-packaging" className="underline">
                Uji Kemasan Berbahaya (mat-blocked-packaging)
              </Link>
            </div>
          </details>
        )}

        {/* Data States */}
        <div className="mt-8">
          {loading && <LoadingState message="Memuat katalog bahan sisa..." />}
          {error && <ErrorState error={error} onRetry={() => void load()} />}

          {!loading && !error && activeTab === "active" && items.length === 0 && (
            <section className="rounded-[26px] border-[0.5px] border-[#80651f]/60 bg-[#fbf7e8] p-8 text-center shadow-[0_8px_24px_-8px_rgba(128,101,31,0.12)]">
              <h2 className="text-lg font-semibold text-[#24231d]">
                Belum ada material yang sesuai
              </h2>
              <p className="mt-1.5 text-sm text-[#75736c]">
                Coba ganti kategori, ubah kata kunci pencarian, atau atur ulang filter lanjutan.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={resetFilters}
                  className="inline-flex min-h-11 items-center justify-center rounded-[12px] bg-[#807d4a] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(128,125,74,0.24)] hover:bg-[#6d6a3e]"
                >
                  Reset Filter
                </button>
                <Link
                  href="/buyer/marketplace/pratinjau"
                  className="inline-flex min-h-11 items-center justify-center rounded-[12px] border border-[#b69b42] bg-white px-5 py-2.5 text-sm font-semibold text-[#80651f] hover:bg-[#f2e5ae]/50"
                >
                  Pratinjau Detail Produk
                </Link>
              </div>
            </section>
          )}

          {!loading && !error && activeTab === "expired" && expiredItems.length === 0 && (
            <section className="rounded-[26px] border-[0.5px] border-[#80651f]/60 bg-[#fbf7e8] p-8 text-center shadow-[0_8px_24px_-8px_rgba(128,101,31,0.12)]">
              <h2 className="text-lg font-semibold text-[#24231d]">
                Belum ada listing kedaluwarsa
              </h2>
              <p className="mt-1.5 text-sm text-[#75736c]">
                Ringkasan listing nonaktif yang melewati masa tayang akan tampil di sini.
              </p>
            </section>
          )}

          {/* Expired Cards Grid */}
          {!loading && !error && activeTab === "expired" && expiredItems.length > 0 && (
            <div className="space-y-4">
              <p className="text-xs font-medium text-[#75736c]">
                Menampilkan ringkasan listing yang pernah disetujui namun sudah melewati masa tayang. Listing tidak aktif tidak dapat dibeli.
              </p>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                {expiredItems.map((item) => (
                  <article
                    key={item.id}
                    className="flex flex-col gap-3 overflow-hidden rounded-[26px] border-[0.5px] border-[#80651f]/50 bg-[#fbf7e8]/80 p-[18px] opacity-85 shadow-[0_8px_22px_-8px_rgba(128,101,31,0.1)] sm:flex-row"
                  >
                    {item.imageUrls[0] && (
                      <div className="relative h-48 w-full shrink-0 overflow-hidden rounded-[16px] bg-[#e9e8d9] sm:h-auto sm:min-h-[210px] sm:w-[46%] xl:w-[189px]">
                        <Image
                          src={item.imageUrls[0]}
                          alt={item.name}
                          unoptimized
                          width={378}
                          height={440}
                          onError={(event) => {
                            const fallback = categoryPlaceholderImages[item.category];
                            if (event.currentTarget.src.endsWith(fallback)) return;
                            event.currentTarget.src = fallback;
                          }}
                          className="h-full w-full object-cover grayscale-[25%]"
                        />
                      </div>
                    )}
                    <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                      <div className="flex flex-col items-start gap-1.5">
                        <span className="inline-flex items-center rounded-[24px] bg-red-100 px-2.5 py-1 text-[10px] font-semibold text-red-900">
                          Kedaluwarsa • {formatDate(item.expiresAt)}
                        </span>
                        <h2 className="line-clamp-3 text-[16px] font-semibold leading-snug text-[#24231d]">
                          {item.name}
                        </h2>
                        <p className="line-clamp-2 text-[12px] font-semibold text-[#75736c]">
                          {categoryLabels[item.category]} • {item.sellerName} • {item.city}
                        </p>
                      </div>
                      <Link
                        href={`/buyer/marketplace/${item.id}`}
                        className="inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border-[0.5px] border-[#807d4a] px-3 py-2 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9]"
                      >
                        Lihat Ringkasan
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* Active Catalog Cards Grid (Exact Figma 59:788 3-column horizontal card design) */}
          {!loading && !error && activeTab === "active" && items.length > 0 && (
            <>
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => {
                  const fav = favoriteIds.has(item.id);
                  const upcyclingHref = sessionUser
                    ? `/buyer/upcycling/${item.id}`
                    : buildAuthHref("/login", `/buyer/upcycling/${item.id}`, "ai");
                  return (
                    <article
                      key={item.id}
                      className="group flex flex-col gap-3 overflow-hidden rounded-[26px] border-[0.5px] border-[#80651f] bg-[#fbf7e8] p-[18px] shadow-[0_10px_26px_-8px_rgba(128,101,31,0.14),0_2px_6px_rgba(36,35,29,0.05)] transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-10px_rgba(128,101,31,0.24),0_4px_10px_rgba(36,35,29,0.06)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:flex-row"
                    >
                      {/* Left Photo Frame (Figma 70:132: 189px wide, rounded-[16px], self-stretch) */}
                      <div className="relative h-52 w-full shrink-0 overflow-hidden rounded-[16px] bg-[#e9e8d9] shadow-[inset_0_0_0_1px_rgba(36,35,29,0.06)] sm:h-auto sm:min-h-[234px] sm:w-[48%] xl:w-[189px]">
                        {item.imageUrls[0] && (
                          <Link
                            href={`/buyer/marketplace/${item.id}`}
                            aria-label={`Lihat detail ${item.name}`}
                            className="block size-full"
                          >
                            <Image
                              src={item.imageUrls[0]}
                              alt={item.name}
                              unoptimized
                              width={378}
                              height={468}
                              onError={(event) => {
                                const fallback = categoryPlaceholderImages[item.category];
                                if (event.currentTarget.src.endsWith(fallback)) return;
                                event.currentTarget.src = fallback;
                              }}
                              className="h-full w-full object-cover transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover:scale-[1.03] motion-reduce:transition-none"
                            />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => void toggleFavorite(item.id)}
                          aria-label={fav ? `Hapus ${item.name} dari favorit` : `Simpan ${item.name} ke favorit`}
                          aria-pressed={fav}
                          className={`absolute top-2.5 left-2.5 inline-flex size-11 items-center justify-center rounded-full border backdrop-blur-xs shadow-[0_2px_8px_rgba(36,35,29,0.16)] transition-colors xl:size-9 ${
                            fav
                              ? "border-[#807d4a] bg-[#807d4a] text-white"
                              : "border-white/70 bg-[#fbf7e8]/90 text-[#24231d] hover:bg-white"
                          }`}
                        >
                          <svg
                            aria-hidden="true"
                            width="16"
                            height="16"
                            viewBox="0 0 24 24"
                            fill={fav ? "currentColor" : "none"}
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
                          </svg>
                        </button>
                      </div>

                      {/* Right Info & Actions Column (Figma 70:133) */}
                      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                        <div className="flex flex-col items-start gap-1.5">
                          <span className="inline-flex max-w-full items-center truncate rounded-[24px] bg-[#e9e8d9] px-2.5 py-1 text-[10px] font-semibold text-[#24231d]">
                            {item.quantity} {item.unit} •{" "}
                            {formatExpiryCountdown(item.expiresAt, checkedAt || item.createdAt)}
                          </span>

                          <div className="flex w-full flex-col gap-1.5">
                            <h2 className="line-clamp-3 text-[16px] font-semibold leading-[1.28] text-[#24231d]">
                              <Link
                                href={`/buyer/marketplace/${item.id}`}
                                className="transition-colors hover:text-[#807d4a]"
                              >
                                {item.name}
                              </Link>
                            </h2>
                            <p className="line-clamp-2 text-[12px] font-semibold leading-snug text-[#75736c]">
                              {item.sellerName} • {item.city}
                            </p>
                          </div>
                        </div>

                        <div className="flex w-full flex-col gap-2.5">
                          <p className="text-right font-semibold leading-tight text-[#24231d]">
                            <span className="text-[14px]">{formatIdr(item.pricePerUnit)}</span>{" "}
                            <span className="text-[11px] font-medium text-[#75736c]">
                              / {item.unit}
                            </span>
                          </p>

                          <div className="flex w-full flex-col gap-2">
                            <Link
                              href={`/buyer/marketplace/${item.id}`}
                              className="inline-flex min-h-11 w-full items-center justify-center rounded-[10px] bg-[#807d4a] px-3 py-2 text-[11px] font-semibold text-white shadow-[0_3px_10px_rgba(128,125,74,0.24)] transition-[background-color,transform] duration-150 hover:bg-[#6d6a3e] active:scale-[0.98] motion-reduce:active:scale-100 xl:min-h-[34px]"
                            >
                              Lihat Detail
                            </Link>
                            <Link
                              href={upcyclingHref}
                              className="inline-flex min-h-11 w-full items-center justify-center rounded-[10px] border-[0.5px] border-[#807d4a] bg-transparent px-3 py-2 text-[11px] font-semibold text-[#24231d] transition-[background-color,transform] duration-150 hover:bg-[#e9e8d9]/80 active:scale-[0.98] motion-reduce:active:scale-100 xl:min-h-[34px]"
                            >
                              AI Upcycling
                            </Link>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              {nextCursor && (
                <div className="mt-10 flex justify-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void load(nextCursor)}
                    className="inline-flex min-h-11 items-center justify-center rounded-[18px] border border-[#807d4a] bg-[#fbf7e8] px-6 py-2.5 text-sm font-semibold text-[#24231d] shadow-[0_4px_14px_rgba(128,101,31,0.12)] transition-colors hover:bg-[#e9e8d9] disabled:opacity-50"
                  >
                    {loadingMore ? "Memuat..." : "Muat Lebih Banyak"}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function BuyerMarketplaceRoute() {
  const searchParams = useSearchParams();
  const urlCategory = parseCategoryParam(searchParams.get("category"));
  return <BuyerMarketplaceContent key={urlCategory} initialCategory={urlCategory} />;
}

export default function BuyerMarketplacePage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat katalog bahan sisa..." />}>
      <BuyerMarketplaceRoute />
    </Suspense>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/shared/ui-states";
import {
  DETAIL_PREVIEW_SLUG,
  STATIC_PREVIEW_MATERIAL,
  STATIC_PREVIEW_SELLER,
  type DetailMaterialView,
} from "@/lib/static/figma-hifi-data";
import { buildAuthHref } from "@/lib/utils/auth-redirect";
import {
  categoryLabels,
  deliveryMethodLabels,
  formatDate,
  formatDateTime,
  formatExpiryCountdown,
  formatIdr,
  listingStatusLabels,
  materialCharacteristicsLabels,
} from "@/lib/utils/format";
import { categoryPlaceholderImages } from "@/lib/utils/placeholders";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type DeliveryMethod,
  type ListingReviewsSummaryVM,
  type PublicSellerVM,
  type ServiceError,
} from "@/types/domain";

type DetailTabId = "deskripsi" | "spesifikasi" | "penjual" | "ulasan";

const detailTabs: ReadonlyArray<{ id: DetailTabId; label: string }> = [
  { id: "deskripsi", label: "Deskripsi Produk" },
  { id: "spesifikasi", label: "Spesifikasi Material" },
  { id: "penjual", label: "Informasi Penjual & Pengiriman" },
  { id: "ulasan", label: "Ulasan" },
];

function GoldStars({ size = 22, rating = 5 }: { size?: number; rating?: number }) {
  const filledCount = Math.min(5, Math.max(0, Math.round(rating)));
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((index) => {
        const filled = index < filledCount;
        return (
          <svg
            key={index}
            width={size}
            height={size}
            viewBox="0 0 24 24"
            fill={filled ? "#f2c94c" : "#e9e8d9"}
            stroke={filled ? "#d4a72c" : "#c9c7bf"}
            strokeWidth="1.2"
            strokeLinejoin="round"
          >
            <path d="M12 2.5l2.92 5.92 6.53.95-4.73 4.61 1.12 6.51L12 17.42 6.16 20.49l1.12-6.51-4.73-4.61 6.53-.95L12 2.5z" />
          </svg>
        );
      })}
    </span>
  );
}

function formatMonthYearId(ts?: number | null): string {
  if (!ts) return "Mitra UMKM SABER";
  try {
    return `Bergabung sejak ${new Intl.DateTimeFormat("id-ID", {
      month: "long",
      year: "numeric",
    }).format(new Date(ts))}`;
  } catch {
    return "Mitra UMKM SABER";
  }
}

function getConciseCondition(conditionNote: string): string {
  const trimmed = conditionNote.trim();
  if (!trimmed) return "Terverifikasi";
  if (trimmed.length <= 22) return trimmed;
  const firstSegment = trimmed.split(/[.,;]/)[0]?.trim() || trimmed;
  return firstSegment.length <= 26 ? firstSegment : `${firstSegment.slice(0, 24)}...`;
}

function buildCharacteristicBullets(item: DetailMaterialView): string[] {
  if (item.id === DETAIL_PREVIEW_SLUG) {
    return [
      "Berupa potongan kayu dengan ukuran bervariasi.",
      "Memiliki tekstur dan serat kayu alami.",
      "Kondisi kering dan siap untuk diolah lebih lanjut.",
    ];
  }
  const bullets: string[] = [];
  if (item.subtype) {
    bullets.push(`Jenis material tercatat: ${item.subtype} (${categoryLabels[item.category]}).`);
  } else {
    bullets.push(`Masuk kategori ${categoryLabels[item.category]} dari sisa produksi UMKM lokal.`);
  }
  bullets.push(
    `Kondisi dilaporkan: ${item.conditionNote || "Siap dimanfaatkan sesuai spesifikasi"}.`,
  );
  bullets.push(
    `Karakteristik penyimpanan: ${materialCharacteristicsLabels[item.characteristics]} (masa aktif s.d. ${formatDate(item.expiresAt)}).`,
  );
  return bullets;
}

function getDeliveryMethodDescription(method: DeliveryMethod): string {
  switch (method) {
    case "pickup":
      return "Pembeli dapat mengambil material langsung di lokasi penjual dengan kesepakatan sebelumnya.";
    case "local_courier":
    case "instant_local":
    case "same_day_local":
      return "Material diantar oleh kurir lokal dalam kota agar kondisi bahan tetap terjaga.";
    case "intercity_expedition":
      return "Material dikirim melalui jasa ekspedisi sesuai berat, ukuran, dan lokasi tujuan.";
    default:
      return "Metode pengiriman mengikuti kesepakatan pesanan di SABER.";
  }
}

function getPackagingSummary(category: DetailMaterialView["category"]): string {
  switch (category) {
    case "wood":
      return "Diikat dan dilapisi pelindung";
    case "textile":
      return "Dilipat rapi dalam karung atau plastik bersih";
    case "paper":
      return "Ditumpuk rata dan diikat kering";
    case "plastic":
      return "Dikemas dalam karung terpilah bersih";
    case "organic":
      return "Dikemas wadah tertutup untuk pengiriman cepat";
    default:
      return "Dikemas aman sesuai jenis material";
  }
}

function BuyerMaterialDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { api, hydrated, revision, sessionUser } = useApp();
  const isStaticPreview = params.id === DETAIL_PREVIEW_SLUG;
  const detailPath = `/buyer/marketplace/${params.id}`;

  const [item, setItem] = useState<DetailMaterialView | null>(
    isStaticPreview ? STATIC_PREVIEW_MATERIAL : null,
  );
  const [seller, setSeller] = useState<PublicSellerVM | null>(
    isStaticPreview ? STATIC_PREVIEW_SELLER : null,
  );
  const [reviewsSummary, setReviewsSummary] = useState<ListingReviewsSummaryVM | null>(null);
  const [favorited, setFavorited] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [activeTab, setActiveTab] = useState<DetailTabId>("deskripsi");
  const [loading, setLoading] = useState(!isStaticPreview);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);

  const load = useCallback(async () => {
    if (isStaticPreview) {
      setItem(STATIC_PREVIEW_MATERIAL);
      setSeller(STATIC_PREVIEW_SELLER);
      setQuantity(STATIC_PREVIEW_MATERIAL.minimumOrder);
      setCheckedAt(Date.now());
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const mat = await api.materials.getMaterialForBuyerView(params.id);
      setItem(mat);
      setSelectedPhotoIdx(0);
      setCheckedAt(Date.now());
      if (mat) {
        setQuantity(mat.minimumOrder);
        const [pubSeller, isFav, revSummary] = await Promise.all([
          api.profiles.getPublicSeller(mat.sellerId),
          sessionUser ? api.favorites.isFavorited(mat.id) : Promise.resolve(false),
          api.reviews.listByListing(mat.id, 30),
        ]);
        setSeller(pubSeller);
        setFavorited(isFav);
        setReviewsSummary(revSummary);
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, isStaticPreview, params.id, sessionUser]);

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

  async function handleAddToCart(redirectToCheckout: boolean) {
    if (!item || busy) return;
    if (isStaticPreview) {
      setNotice(
        "Ini adalah halaman pratinjau statis desain Hi-Fi. Pilih material aktif di Katalog untuk melakukan transaksi.",
      );
      return;
    }
    if (!sessionUser) {
      router.push(buildAuthHref("/login", detailPath, "buy"));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await api.cart.addItem(item.id, quantity);
      if (redirectToCheckout) {
        const draft = await api.checkout.createDraft(item.sellerId, item.id);
        router.push(`/buyer/checkout?draftId=${draft.id}`);
      } else {
        setNotice("Material ditambahkan ke keranjang.");
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFavorite() {
    if (!item) return;
    if (isStaticPreview) {
      setFavorited((prev) => !prev);
      setNotice("Status favorit diperbarui pada pratinjau lokal.");
      return;
    }
    if (!sessionUser) {
      router.push(buildAuthHref("/login", detailPath, "favorite"));
      return;
    }
    try {
      const res = await api.favorites.toggle(item.id);
      setFavorited(res.favorited);
    } catch (err) {
      setError(toServiceError(err));
    }
  }

  async function handleShare() {
    if (typeof window === "undefined") return;
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Tautan material disalin ke papan klip.");
    } catch {
      setNotice(`Tautan material: ${window.location.href}`);
    }
  }

  async function handleReport(reason: string) {
    if (!item || busy || isStaticPreview) return;
    setBusy(true);
    setError(null);
    try {
      await api.reports.create({
        targetType: "material",
        targetId: item.id,
        targetLabel: item.name,
        reason,
      });
      setReportOpen(false);
      setNotice("Laporan Anda telah dicatat untuk ditinjau admin.");
    } catch (err) {
      setError(toServiceError(err));
      setReportOpen(false);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
        <LoadingState message="Memuat detail material..." />
      </div>
    );
  }
  if (error && !item) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
        <ErrorState error={error} onRetry={() => void load()} />
      </div>
    );
  }
  if (!item) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
        <EmptyState
          title="Material tidak ditemukan"
          description="Listing tidak tersedia atau telah dihapus."
          actionLabel="Kembali ke Marketplace"
          actionHref="/buyer/marketplace"
        />
      </div>
    );
  }

  const galleryImages =
    item.imageUrls.length > 0 ? item.imageUrls : [categoryPlaceholderImages[item.category]];
  const safePhotoIndex = selectedPhotoIdx < galleryImages.length ? selectedPhotoIdx : 0;
  const activePhotoUrl = galleryImages[safePhotoIndex] ?? categoryPlaceholderImages[item.category];

  const eligible = item.canPurchase;
  const expiredNow =
    !isStaticPreview &&
    (item.status === "expired" ||
      (item.expiresAt !== null && item.expiresAt <= (checkedAt || item.createdAt)));
  const unavailableReason =
    !isStaticPreview && !eligible
      ? expiredNow
        ? "Material sudah melewati masa aktif (kedaluwarsa)."
        : item.quantity <= 0 || item.status === "sold_out"
          ? "Stok material sudah habis."
          : `Status listing (${listingStatusLabels[item.status]}) belum tersedia untuk transaksi.`
      : null;

  const upcyclingHref = isStaticPreview
    ? "/upcycling"
    : sessionUser
      ? `/buyer/upcycling/${item.id}`
      : buildAuthHref("/login", `/buyer/upcycling/${item.id}`, "ai");

  const sellerDisplayName = seller?.businessName || item.sellerName;
  const sellerLocation = seller?.city || item.city;
  const sellerInitial = sellerDisplayName.trim().charAt(0).toUpperCase() || "S";
  const bullets = buildCharacteristicBullets(item);
  const effectiveCanInteractQty = isStaticPreview || eligible;
  const displayRating = isStaticPreview
    ? 4.9
    : (reviewsSummary?.averageRating ?? item.averageRating ?? null);
  const displayReviewCount = isStaticPreview
    ? 28
    : (reviewsSummary?.reviewCount ?? item.reviewCount ?? 0);
  const displaySoldCount = isStaticPreview ? 132 : (item.soldCount ?? 0);

  return (
    <div className="relative min-h-full overflow-x-clip bg-white font-[family-name:var(--font-montserrat)] text-[#24231d]">
      {/* Soft ambient warm Figma glow behind lower tab section */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 top-[760px] overflow-hidden select-none"
      >
        <div className="relative mx-auto h-full w-full max-w-[1440px]">
          {activeTab === "deskripsi" ? (
            <div className="absolute left-[calc(50%-6px)] top-[100px] flex h-[1033px] w-[804px] items-center justify-center opacity-85">
              <div className="flex-none -rotate-[67.17deg]">
                <Image
                  src="/images/detail/glow-detail.svg"
                  alt=""
                  width={1916}
                  height={1486}
                  unoptimized
                  className="block max-w-none"
                />
              </div>
            </div>
          ) : (
            <div className="absolute left-[calc(8.33%+77px)] bottom-[-260px] flex h-[419px] w-[934px] items-center justify-center opacity-80">
              <div className="flex-none -rotate-[3.01deg]">
                <Image
                  src="/images/detail/glow-bottom.svg"
                  alt=""
                  width={1916}
                  height={1372}
                  unoptimized
                  className="block max-w-none"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="relative z-10 mx-auto w-full max-w-[1440px] px-4 pt-6 pb-20 sm:px-8 sm:pt-9 lg:px-20 lg:pt-[45px] lg:pb-28">
        {/* Top Row: Figma 63px circular back button + action pills */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/buyer/marketplace"
              aria-label="Kembali ke Katalog"
              className="inline-flex size-12 items-center justify-center rounded-full bg-[#f1f0ea] shadow-[0_2px_10px_rgba(36,35,29,0.06)] transition-[background-color,transform] duration-200 hover:bg-[#e9e8d9] active:scale-[0.97] sm:size-[63px]"
            >
              <Image
                src="/images/detail/icon-arrow-left.svg"
                alt=""
                width={24}
                height={24}
                unoptimized
                className="size-6 shrink-0"
              />
            </Link>
            {isStaticPreview && (
              <span className="inline-flex items-center rounded-full border border-[#b69b42] bg-[#fbf7e8] px-3.5 py-1.5 text-xs font-semibold text-[#80651f]">
                Pratinjau Statis Desain Hi-Fi
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleToggleFavorite()}
              aria-pressed={favorited}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                favorited
                  ? "border-[#807d4a] bg-[#807d4a] text-white"
                  : "border-[#c9c7bf] bg-white/90 text-[#24231d] hover:border-[#b69b42] hover:bg-[#fbf7e8]"
              }`}
            >
              <svg
                aria-hidden="true"
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill={favorited ? "currentColor" : "none"}
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
              <span>{favorited ? "Tersimpan" : "Favorit"}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="inline-flex min-h-11 items-center rounded-full border border-[#c9c7bf] bg-white/90 px-4 py-2 text-sm font-medium text-[#24231d] transition-colors hover:border-[#b69b42] hover:bg-[#fbf7e8]"
            >
              Bagikan
            </button>
            {!isStaticPreview && (
              <button
                type="button"
                onClick={() => {
                  if (!sessionUser) {
                    router.push(buildAuthHref("/login", detailPath, "report"));
                    return;
                  }
                  setReportOpen(true);
                }}
                className="inline-flex min-h-11 items-center rounded-full border border-[#c9c7bf] bg-white/90 px-4 py-2 text-sm font-medium text-[#514f48] transition-colors hover:border-[#713d2f] hover:text-[#713d2f]"
              >
                Laporkan
              </button>
            )}
            {!sessionUser && (
              <Link
                href={buildAuthHref("/login", detailPath)}
                className="inline-flex min-h-11 items-center rounded-full bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6d6a3e]"
              >
                Masuk
              </Link>
            )}
          </div>
        </div>

        {/* Status / Error banners */}
        {(unavailableReason || error || notice) && (
          <div className="mt-5 space-y-3">
            {unavailableReason && (
              <div
                role="alert"
                className="rounded-[18px] border border-[#713d2f]/35 bg-[#fdf2ef] px-5 py-3.5 text-sm font-medium text-[#713d2f]"
              >
                {unavailableReason}
              </div>
            )}
            {error && <ErrorState error={error} />}
            {notice && (
              <p
                role="status"
                className="rounded-[18px] border border-[#807d4a]/40 bg-[#fbf7e8] px-5 py-3 text-sm font-medium text-[#24231d]"
              >
                {notice}
              </p>
            )}
          </div>
        )}

        {/* Product Hero Section (Figma 84:732 + 131:46 + 132:101 + 132:177) */}
        <section className="mt-8 grid grid-cols-1 items-start gap-8 lg:mt-[64px] lg:grid-cols-[minmax(0,628px)_minmax(0,1fr)] xl:gap-[108px]">
          {/* Left: Vertical Thumbnails + Main Tall Photo */}
          <div className="flex flex-col-reverse gap-4 sm:flex-row sm:gap-6">
            {galleryImages.length > 1 && (
              <div
                role="group"
                aria-label="Galeri foto material"
                className="grid grid-cols-3 gap-3 sm:flex sm:h-[560px] sm:w-[156px] sm:shrink-0 sm:flex-col sm:gap-6 xl:h-[613px] xl:w-[193px]"
              >
                {galleryImages.slice(0, 4).map((url, idx) => {
                  const selected = idx === safePhotoIndex;
                  return (
                    <button
                      key={`${idx}-${url.slice(0, 32)}`}
                      type="button"
                      aria-label={`Lihat foto ${idx + 1}`}
                      aria-pressed={selected}
                      onClick={() => setSelectedPhotoIdx(idx)}
                      className={`relative aspect-square w-full overflow-hidden rounded-[20px] bg-[#e9e8d9] transition-all sm:min-h-0 sm:flex-1 sm:aspect-auto sm:rounded-[24px] ${
                        selected
                          ? "ring-[4px] ring-[#b69b42] ring-offset-0"
                          : "opacity-85 hover:opacity-100"
                      }`}
                    >
                      <Image
                        src={url}
                        alt={`${item.name} - pratinjau ${idx + 1}`}
                        unoptimized
                        fill
                        sizes="193px"
                        onError={(event) => {
                          const fallback = categoryPlaceholderImages[item.category];
                          if (event.currentTarget.src.endsWith(fallback)) return;
                          event.currentTarget.src = fallback;
                        }}
                        className="object-cover"
                      />
                    </button>
                  );
                })}
              </div>
            )}

            <div className="relative h-[380px] w-full flex-1 overflow-hidden rounded-[28px] bg-[#e9e8d9] sm:h-[560px] sm:rounded-[32px] xl:h-[613px]">
              <Image
                src={activePhotoUrl}
                alt={`${item.name} - Foto ${safePhotoIndex + 1}`}
                unoptimized
                fill
                priority
                sizes="(min-width: 1024px) 420px, 100vw"
                onError={(event) => {
                  const fallback = categoryPlaceholderImages[item.category];
                  if (event.currentTarget.src.endsWith(fallback)) return;
                  event.currentTarget.src = fallback;
                }}
                className="object-cover"
              />
            </div>
          </div>

          {/* Right: Material Summary, Info Cards, Quantity & Actions */}
          <div className="flex flex-col gap-6 pt-0 lg:pt-3">
            <div className="flex flex-col items-start gap-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center justify-center rounded-[24px] bg-[#e9e8d9] px-[18px] py-[6px] text-sm font-semibold text-[#24231d] sm:text-[18px]">
                  {categoryLabels[item.category]}
                </span>
                {!isStaticPreview && (
                  <span
                    className={`inline-flex items-center rounded-[24px] px-3.5 py-1.5 text-xs font-semibold ${
                      eligible
                        ? "bg-[#fbf7e8] text-[#807d4a] border border-[#807d4a]/40"
                        : "bg-[#fdf2ef] text-[#713d2f] border border-[#713d2f]/35"
                    }`}
                  >
                    {eligible
                      ? formatExpiryCountdown(item.expiresAt, checkedAt || item.createdAt)
                      : listingStatusLabels[item.status]}
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-semibold leading-[1.2] text-[#24231d] sm:text-3xl xl:text-[36px]">
                {item.name}
              </h1>

              {/* Rating & sales summary */}
              <button
                type="button"
                onClick={() => {
                  setActiveTab("ulasan");
                  document
                    .getElementById("detail-tabs-section")
                    ?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
                className="inline-flex flex-wrap items-center gap-3 rounded-xl py-1 text-left transition-opacity hover:opacity-80"
              >
                <GoldStars size={22} rating={displayRating ?? 0} />
                <span className="text-base font-medium text-[#75736c] sm:text-[22px]">
                  {isStaticPreview
                    ? "4.9 (132 terjual)"
                    : displayRating !== null
                      ? `${displayRating.toFixed(1)} (${displayReviewCount} ulasan · ${displaySoldCount} terjual)`
                      : displaySoldCount > 0
                        ? `Belum ada ulasan (${displaySoldCount} terjual)`
                        : "Baru di SABER · Belum ada ulasan"}
                </span>
              </button>

              <p className="leading-tight">
                <span className="text-3xl font-bold text-[#b69b42] sm:text-4xl xl:text-[52px]">
                  {formatIdr(item.pricePerUnit)}
                </span>{" "}
                <span className="text-lg font-medium text-[#75736c] sm:text-2xl xl:text-[30px]">
                  / {item.unit}
                </span>
              </p>
            </div>

            {/* Informasi Material (Figma 132:101) */}
            <div className="space-y-4 pt-1">
              <h2 className="text-lg font-medium text-[#24231d] sm:text-[24px]">
                Informasi Material
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(130px,auto)_minmax(120px,auto)_minmax(180px,1fr)]">
                <div className="flex flex-col justify-center gap-1 rounded-[18px] border border-[#b69b42] bg-[#fbf7e8] px-6 py-[18px]">
                  <span className="text-sm font-medium text-[#75736c] sm:text-[16px]">
                    Stok tersedia
                  </span>
                  <span className="text-base font-semibold text-[#24231d] sm:text-[20px]">
                    {item.quantity} {item.unit.split(" ")[0]}
                  </span>
                </div>
                <div className="flex flex-col justify-center gap-1 rounded-[18px] border border-[#b69b42] bg-[#fbf7e8] px-6 py-[18px]">
                  <span className="text-sm font-medium text-[#75736c] sm:text-[16px]">Kondisi</span>
                  <span className="text-base font-semibold text-[#24231d] sm:text-[20px]">
                    {getConciseCondition(item.conditionNote)}
                  </span>
                </div>
                <div className="flex flex-col justify-center gap-1 rounded-[18px] border border-[#b69b42] bg-[#fbf7e8] px-6 py-[18px]">
                  <span className="text-sm font-medium text-[#75736c] sm:text-[16px]">Lokasi</span>
                  <span className="text-base font-semibold text-[#24231d] sm:text-[20px]">
                    {sellerLocation}
                  </span>
                </div>
              </div>
            </div>

            {/* Jumlah Stepper (Figma 132:107 + 132:114) */}
            <div className="flex items-center justify-between gap-4 pt-2">
              <div>
                <label
                  htmlFor="detail-quantity-input"
                  className="text-lg font-medium text-[#24231d] sm:text-[24px]"
                >
                  Jumlah
                </label>
                {item.minimumOrder > 1 && (
                  <p className="text-xs font-medium text-[#75736c]">
                    Minimum pembelian {item.minimumOrder} {item.unit}
                  </p>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Kurangi jumlah"
                  disabled={!effectiveCanInteractQty || quantity <= item.minimumOrder}
                  onClick={() => setQuantity((q) => Math.max(item.minimumOrder, q - 1))}
                  className="inline-flex size-11 items-center justify-center rounded-[8px] bg-[#fbf7e8] text-xl font-medium text-[#514f48] transition-colors hover:bg-[#f2e5ae] disabled:opacity-45 sm:size-10"
                >
                  -
                </button>
                <input
                  id="detail-quantity-input"
                  type="number"
                  min={item.minimumOrder}
                  max={Math.max(item.minimumOrder, item.quantity)}
                  step={1}
                  disabled={!effectiveCanInteractQty}
                  value={quantity}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (!Number.isFinite(parsed)) return;
                    setQuantity(
                      Math.min(
                        Math.max(item.minimumOrder, Math.floor(parsed)),
                        Math.max(item.minimumOrder, item.quantity),
                      ),
                    );
                  }}
                  className="h-11 w-14 rounded-[8px] bg-[#f2e5ae] text-center text-lg font-medium text-[#24231d] focus:outline-none focus:ring-2 focus:ring-[#807d4a] sm:h-10 sm:text-[22px]"
                />
                <button
                  type="button"
                  aria-label="Tambah jumlah"
                  disabled={!effectiveCanInteractQty || quantity >= item.quantity}
                  onClick={() => setQuantity((q) => Math.min(item.quantity, q + 1))}
                  className="inline-flex size-11 items-center justify-center rounded-[8px] bg-[#fbf7e8] text-xl font-medium text-[#514f48] transition-colors hover:bg-[#f2e5ae] disabled:opacity-45 sm:size-10"
                >
                  +
                </button>
              </div>
            </div>

            {/* Action Buttons Row (Figma 132:177) */}
            <div className="flex flex-wrap items-stretch gap-3 pt-1 sm:flex-nowrap">
              <button
                type="button"
                aria-label="Tambah ke keranjang"
                disabled={(!isStaticPreview && !eligible) || busy}
                onClick={() => void handleAddToCart(false)}
                className="inline-flex h-[58px] w-[64px] shrink-0 items-center justify-center rounded-[16px] bg-[#ebd67b] transition-[background-color,transform] duration-150 hover:bg-[#e2c95e] active:scale-[0.98] disabled:opacity-50 sm:h-[64px]"
              >
                <Image
                  src="/images/detail/icon-shopping-cart.svg"
                  alt=""
                  width={24}
                  height={24}
                  unoptimized
                  className="size-6 shrink-0"
                />
              </button>

              <button
                type="button"
                disabled={(!isStaticPreview && !eligible) || busy}
                onClick={() => void handleAddToCart(true)}
                className="inline-flex h-[58px] min-w-[160px] flex-1 items-center justify-center rounded-[20px] bg-[#ebd67b] px-5 text-base font-semibold text-[#24231d] transition-[background-color,transform] duration-150 hover:bg-[#e2c95e] active:scale-[0.98] disabled:opacity-50 sm:h-[64px] sm:text-xl xl:text-[22px]"
              >
                Beli Sekarang
              </button>

              <Link
                href={upcyclingHref}
                className="inline-flex h-[58px] min-w-[160px] flex-1 items-center justify-center rounded-[20px] border border-[#b69b42] bg-white px-5 text-base font-semibold text-[#80651f] transition-[background-color,transform] duration-150 hover:bg-[#fbf7e8] active:scale-[0.98] sm:h-[64px] sm:text-xl xl:text-[22px]"
              >
                AI Upcycling
              </Link>
            </div>

            {!sessionUser && !isStaticPreview && (
              <p className="text-xs font-medium text-[#75736c]">
                Masuk atau daftar akun saat ingin membeli, menyimpan favorit, atau berdiskusi dengan
                AI Upcycling.
              </p>
            )}
          </div>
        </section>

        {/* 4-Tab Bar (Figma 169:109) */}
        <section id="detail-tabs-section" className="mt-14 lg:mt-[96px]">
          <div
            role="tablist"
            aria-label="Informasi detail produk"
            className="flex items-center justify-between gap-6 overflow-x-auto border-b border-[#e9e8d9] pb-px"
          >
            {detailTabs.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-controls={`panel-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative shrink-0 pb-5 text-base whitespace-nowrap transition-colors sm:text-xl lg:text-[24px] ${
                    selected
                      ? "font-semibold text-[#24231d]"
                      : "font-medium text-[#75736c] hover:text-[#24231d]"
                  }`}
                >
                  {tab.label}
                  {selected && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[4px] rounded-full bg-[#b69b42]"
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab Panel 1: Deskripsi Produk (Figma 70:581) */}
          {activeTab === "deskripsi" && (
            <div
              id="panel-deskripsi"
              role="tabpanel"
              aria-labelledby="tab-deskripsi"
              className="mt-10 space-y-10"
            >
              <div className="space-y-2.5">
                <h2 className="text-2xl font-semibold text-[#24231d] sm:text-[32px]">
                  Deskripsi Produk
                </h2>
                <p className="text-base font-medium text-[#75736c] sm:text-xl lg:text-[24px]">
                  Mengenal lebih jauh material yang akan kamu gunakan.
                </p>
              </div>

              <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,737px)_475px] xl:gap-16">
                <div className="space-y-8">
                  <div className="space-y-6">
                    <div className="inline-block bg-[#f2e5ae] px-4 py-2.5">
                      <h3 className="text-lg font-semibold text-[#24231d] sm:text-[22px] lg:text-[24px]">
                        {item.name}
                      </h3>
                    </div>
                    <p className="text-base font-medium leading-relaxed text-[#514f48] sm:text-xl lg:text-[22px]">
                      {item.description}
                    </p>
                  </div>

                  <div className="space-y-4">
                    <h4 className="text-lg font-semibold text-[#24231d] sm:text-[22px] lg:text-[24px]">
                      Karakteristik Material :
                    </h4>
                    <ol className="space-y-3.5">
                      {bullets.map((point, idx) => (
                        <li key={idx} className="flex items-center gap-4 sm:gap-6">
                          <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[#fbf7e8] text-lg font-semibold text-[#24231d] sm:size-12 sm:text-[22px]">
                            {idx + 1}.
                          </span>
                          <span className="text-base font-semibold leading-snug text-[#24231d] sm:text-[20px]">
                            {point}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>

                  <p className="rounded-[16px] border border-[#e9e8d9] bg-[#fbf7e8]/80 px-4 py-3 text-xs leading-relaxed text-[#514f48]">
                    Informasi kondisi berasal dari laporan penjual
                    {item.reviewerReport ? " serta catatan tinjauan admin" : ""} (dihasilkan{" "}
                    {formatDateTime(item.generatedAt)}) dan bukan sertifikasi keamanan pangan,
                    medis, atau struktural.
                    {item.category === "organic"
                      ? " Bahan organik pada SABER tidak ditujukan untuk konsumsi manusia."
                      : ""}
                  </p>
                </div>

                <div className="relative aspect-[475/546] w-full overflow-hidden rounded-[32px] bg-[#e9e8d9] lg:rounded-[42px]">
                  <Image
                    src={activePhotoUrl}
                    alt={`Tampilan material ${item.name}`}
                    unoptimized
                    fill
                    sizes="(min-width: 1024px) 475px, 100vw"
                    onError={(event) => {
                      const fallback = categoryPlaceholderImages[item.category];
                      if (event.currentTarget.src.endsWith(fallback)) return;
                      event.currentTarget.src = fallback;
                    }}
                    className="object-cover"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Tab Panel 2: Spesifikasi Material (Figma 172:162) */}
          {activeTab === "spesifikasi" && (
            <div
              id="panel-spesifikasi"
              role="tabpanel"
              aria-labelledby="tab-spesifikasi"
              className="mt-10 space-y-10"
            >
              <div className="space-y-2.5">
                <h2 className="text-2xl font-semibold text-[#24231d] sm:text-[32px]">
                  Spesifikasi Material
                </h2>
                <p className="text-base font-medium text-[#75736c] sm:text-xl lg:text-[24px]">
                  Informasi lengkap mengenai karakteristik dan kondisi material.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
                {/* Card 1: Informasi Material */}
                <article className="flex flex-col gap-7 rounded-[32px] border border-[#b69b42] bg-[#fbf7e8] p-7 sm:p-9 lg:rounded-[42px] lg:p-12">
                  <div className="space-y-5">
                    <h3 className="text-xl font-semibold text-[#24231d] lg:text-[24px]">
                      Informasi Material
                    </h3>
                    <div className="h-px w-full bg-[#d8d3be]" />
                  </div>
                  <dl className="space-y-6 text-lg font-medium lg:text-[22px]">
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Jenis Material</dt>
                      <dd className="text-[#24231d]">{item.subtype || item.name}</dd>
                    </div>
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Kategori</dt>
                      <dd className="text-[#24231d]">{categoryLabels[item.category]}</dd>
                    </div>
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Masa Aktif</dt>
                      <dd className="text-[#24231d]">{formatDate(item.expiresAt)}</dd>
                    </div>
                  </dl>
                </article>

                {/* Card 2: Karakteristik */}
                <article className="flex flex-col gap-7 rounded-[32px] border border-[#b69b42] bg-[#fbf7e8] p-7 sm:p-9 lg:rounded-[42px] lg:p-12">
                  <div className="space-y-5">
                    <h3 className="text-xl font-semibold text-[#24231d] lg:text-[24px]">
                      Karakteristik
                    </h3>
                    <div className="h-px w-full bg-[#d8d3be]" />
                  </div>
                  <dl className="space-y-6 text-lg font-medium lg:text-[22px]">
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Sifat Material</dt>
                      <dd className="text-[#24231d]">
                        {isStaticPreview
                          ? "Potongan"
                          : materialCharacteristicsLabels[item.characteristics]}
                      </dd>
                    </div>
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Kondisi</dt>
                      <dd className="text-[#24231d]">{item.conditionNote}</dd>
                    </div>
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Asal Material</dt>
                      <dd className="text-[#24231d]">
                        {isStaticPreview
                          ? "Sisa Produksi Furnitur"
                          : `Sisa Produksi ${sellerDisplayName}`}
                      </dd>
                    </div>
                  </dl>
                </article>

                {/* Card 3: Detail Fisik */}
                <article className="flex flex-col gap-7 rounded-[32px] border border-[#b69b42] bg-[#fbf7e8] p-7 sm:p-9 lg:rounded-[42px] lg:p-12">
                  <div className="space-y-5">
                    <h3 className="text-xl font-semibold text-[#24231d] lg:text-[24px]">
                      Detail Fisik
                    </h3>
                    <div className="h-px w-full bg-[#d8d3be]" />
                  </div>
                  <dl className="space-y-6 text-lg font-medium lg:text-[22px]">
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">Berat / Satuan</dt>
                      <dd className="text-[#24231d]">
                        {isStaticPreview ? "5 kg / ikat" : `${item.quantity} ${item.unit}`}
                      </dd>
                    </div>
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">
                        {isStaticPreview ? "Ukuran" : "Minimum Order"}
                      </dt>
                      <dd className="text-[#24231d]">
                        {isStaticPreview ? "Bervariasi" : `${item.minimumOrder} ${item.unit}`}
                      </dd>
                    </div>
                    <div className="space-y-2">
                      <dt className="text-base text-[#75736c] lg:text-[20px]">
                        {isStaticPreview ? "Tekstur" : "Lokasi"}
                      </dt>
                      <dd className="text-[#24231d]">
                        {isStaticPreview ? "Serat Kayu" : sellerLocation}
                      </dd>
                    </div>
                  </dl>
                </article>
              </div>
            </div>
          )}

          {/* Tab Panel 3: Informasi Penjual & Pengiriman (Figma 180:136) */}
          {activeTab === "penjual" && (
            <div
              id="panel-penjual"
              role="tabpanel"
              aria-labelledby="tab-penjual"
              className="mt-10 space-y-10"
            >
              <div className="space-y-2.5">
                <h2 className="text-2xl font-semibold text-[#24231d] sm:text-[32px]">
                  Informasi Penjual &amp; Pengiriman
                </h2>
                <p className="text-base font-medium text-[#75736c] sm:text-xl lg:text-[24px]">
                  Kenali penjual dan temukan informasi lengkap mengenai pengiriman material.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                {/* Notched Card 1: Informasi Penjual */}
                <article className="flex flex-col">
                  <div className="relative z-10 ml-6 -mb-8 inline-flex h-[68px] w-fit min-w-[250px] items-center justify-center rounded-[24px] border border-[#b69b42] bg-[#f2e5ae] px-8 ring-[8px] ring-white sm:ml-12 sm:h-[78px] sm:min-w-[320px]">
                    <h3 className="text-xl font-semibold text-[#24231d] sm:text-[24px]">
                      Informasi Penjual
                    </h3>
                  </div>

                  <div className="flex flex-1 flex-col gap-6 rounded-[36px] border border-[#b69b42] bg-[#fbf7e8] px-6 pt-16 pb-8 sm:px-12 sm:pt-[76px] sm:pb-10">
                    <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                      {isStaticPreview ? (
                        <div className="relative size-[96px] shrink-0 overflow-hidden rounded-[24px] bg-white sm:size-[114px]">
                          <Image
                            src="/images/detail/sample-seller-m.jpg"
                            alt={`Logo ${sellerDisplayName}`}
                            width={114}
                            height={117}
                            unoptimized
                            className="size-full object-cover"
                          />
                        </div>
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex size-[96px] shrink-0 items-center justify-center rounded-[24px] border border-[#e9e8d9] bg-white text-5xl font-black text-[#24231d] sm:size-[114px]"
                        >
                          {sellerInitial}
                        </div>
                      )}

                      <div className="space-y-2.5">
                        <p className="text-xl font-semibold text-[#24231d] sm:text-[24px]">
                          {sellerDisplayName}
                        </p>
                        <div className="flex items-center gap-2">
                          <Image
                            src="/images/detail/icon-shield-tick.svg"
                            alt=""
                            width={24}
                            height={24}
                            unoptimized
                            className="size-6 shrink-0"
                          />
                          <span className="text-sm font-medium text-[#3d8225] sm:text-[16px]">
                            {isStaticPreview || seller?.verifiedBadge
                              ? "UMKM Terverifikasi"
                              : "Penjual Terdaftar SABER"}
                          </span>
                        </div>
                        <span className="inline-flex items-center rounded-full bg-[#e9e8d9] px-4 py-2 text-xs font-medium text-[#514f48] sm:text-[15px]">
                          {isStaticPreview
                            ? "Bergabung sejak Januari 2025"
                            : formatMonthYearId(seller?.joinedAt)}
                        </span>
                      </div>
                    </div>

                    {/* 3 Store Metric Boxes */}
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-[18px] border border-[#b69b42] px-4 py-4">
                        <p className="text-lg font-semibold text-[#24231d] sm:text-[20px]">
                          {isStaticPreview
                            ? "4.9"
                            : seller?.averageRating != null
                              ? seller.averageRating.toFixed(1)
                              : "Baru"}
                        </p>
                        <p className="text-sm font-medium text-[#75736c]">Rating Toko</p>
                      </div>
                      <div className="rounded-[18px] border border-[#b69b42] px-4 py-4">
                        <p className="text-lg font-semibold text-[#24231d] sm:text-[20px]">
                          {isStaticPreview ? "132" : String(seller?.completedOrdersCount ?? 0)}
                        </p>
                        <p className="text-sm font-medium text-[#75736c]">
                          {isStaticPreview ? "Produk Terjual" : "Pesanan Selesai"}
                        </p>
                      </div>
                      <div className="rounded-[18px] border border-[#b69b42] px-4 py-4">
                        <p className="text-lg font-semibold text-[#24231d] sm:text-[20px]">
                          {isStaticPreview
                            ? "95%"
                            : seller?.successRatePercent != null
                              ? `${seller.successRatePercent}%`
                              : "Baru"}
                        </p>
                        <p className="text-sm font-medium text-[#75736c]">Pesanan Berhasil</p>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h4 className="text-lg font-semibold text-[#24231d] sm:text-[20px]">
                        Lokasi Usaha
                      </h4>
                      <div className="space-y-3">
                        <div className="flex items-center gap-3.5">
                          <Image
                            src="/images/detail/icon-map.svg"
                            alt=""
                            width={24}
                            height={24}
                            unoptimized
                            className="size-6 shrink-0"
                          />
                          <span className="text-base font-medium text-[#514f48] sm:text-[18px]">
                            {sellerLocation}
                          </span>
                        </div>
                        <div className="flex items-center gap-3.5">
                          <Image
                            src="/images/detail/icon-clock.svg"
                            alt=""
                            width={24}
                            height={24}
                            unoptimized
                            className="size-6 shrink-0"
                          />
                          <span className="text-base font-medium text-[#514f48] sm:text-[18px]">
                            Jam operasional:{" "}
                            {seller?.operationalHours || item.availableHours || "08.00-17.00 WIB"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>

                {/* Notched Card 2: Informasi Pengiriman */}
                <article className="flex flex-col">
                  <div className="relative z-10 ml-6 -mb-8 inline-flex h-[68px] w-fit min-w-[250px] items-center justify-center rounded-[24px] border border-[#b69b42] bg-[#f2e5ae] px-8 ring-[8px] ring-white sm:ml-12 sm:h-[78px] sm:min-w-[320px]">
                    <h3 className="text-xl font-semibold text-[#24231d] sm:text-[24px]">
                      Informasi Pengiriman
                    </h3>
                  </div>

                  <div className="flex flex-1 flex-col gap-7 rounded-[36px] border border-[#b69b42] bg-[#fbf7e8] px-6 pt-16 pb-8 sm:px-12 sm:pt-[76px] sm:pb-10">
                    <div className="space-y-4">
                      <h4 className="text-lg font-semibold text-[#24231d] sm:text-[20px]">
                        Metode Pengiriman
                      </h4>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        {item.deliveryMethods.map((method) => (
                          <div
                            key={method}
                            className="flex flex-col gap-2 rounded-[18px] border border-[#b69b42] px-5 py-4"
                          >
                            <p className="text-base font-semibold text-[#24231d]">
                              {method === "intercity_expedition"
                                ? "Pengiriman oleh Ekspedisi"
                                : method === "pickup"
                                  ? "Ambil di Tempat (Pickup)"
                                  : deliveryMethodLabels[method]}
                            </p>
                            <p className="text-sm font-medium leading-relaxed text-[#75736c]">
                              {getDeliveryMethodDescription(method)}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-4">
                      <h4 className="text-lg font-semibold text-[#24231d] sm:text-[20px]">
                        Detail Pengiriman
                      </h4>
                      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-[#75736c] sm:text-[16px]">
                            Lokasi Pengiriman
                          </p>
                          <p className="text-base font-semibold text-[#514f48] sm:text-[20px]">
                            {sellerLocation}
                          </p>
                        </div>
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-[#75736c] sm:text-[16px]">
                            Estimasi diproses
                          </p>
                          <p className="text-base font-semibold text-[#514f48] sm:text-[20px]">
                            {item.category === "organic" ? "Hari yang sama" : "1-2 hari kerja"}
                          </p>
                        </div>
                        <div className="space-y-1 sm:col-span-2">
                          <p className="text-sm font-medium text-[#75736c] sm:text-[16px]">
                            Pengemasan
                          </p>
                          <p className="text-base font-semibold text-[#514f48] sm:text-[20px]">
                            {getPackagingSummary(item.category)}
                          </p>
                          <p className="pt-1 text-xs font-medium text-[#75736c]">
                            Alamat presisi pickup diberikan setelah pesanan dibuat.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          )}

          {/* Tab Panel 4: Ulasan (Figma 185:445) */}
          {activeTab === "ulasan" && (
            <div
              id="panel-ulasan"
              role="tabpanel"
              aria-labelledby="tab-ulasan"
              className="mt-10 min-h-[340px] space-y-10"
            >
              <div className="space-y-2.5">
                <h2 className="text-2xl font-semibold text-[#24231d] sm:text-[32px]">
                  Ulasan Pembeli
                </h2>
                <p className="text-base font-medium text-[#75736c] sm:text-xl lg:text-[24px]">
                  Lihat pengalaman dan penilaian pembeli terhadap kualitas material dari UMKM lokal.
                </p>
              </div>

              {isStaticPreview ? (
                <div className="space-y-4 sm:pl-6">
                  <div className="flex items-baseline gap-3">
                    <span className="text-6xl font-semibold leading-none text-[#24231d] sm:text-[72px]">
                      4.9
                    </span>
                    <span className="text-xl font-medium text-[#75736c] sm:text-[24px]">dari 5</span>
                  </div>
                  <GoldStars size={30} rating={5} />
                  <p className="max-w-xl pt-3 text-sm font-medium text-[#75736c]">
                    Contoh tampilan pratinjau desain Hi-Fi. Pada halaman material aktif, ringkasan
                    rating dan ulasan pembeli terverifikasi ditampilkan langsung dari database SABER.
                  </p>
                </div>
              ) : reviewsSummary && reviewsSummary.reviewCount > 0 ? (
                <div className="grid grid-cols-1 gap-8 lg:grid-cols-[320px_minmax(0,1fr)]">
                  <div className="space-y-4 rounded-[28px] border border-[#b69b42] bg-[#fbf7e8] p-6 sm:p-8">
                    <div className="flex items-baseline gap-3">
                      <span className="text-6xl font-semibold leading-none text-[#24231d] sm:text-[68px]">
                        {(reviewsSummary.averageRating ?? 0).toFixed(1)}
                      </span>
                      <span className="text-lg font-medium text-[#75736c]">dari 5</span>
                    </div>
                    <GoldStars size={26} rating={reviewsSummary.averageRating ?? 0} />
                    <p className="text-sm font-medium text-[#514f48]">
                      Berdasarkan {reviewsSummary.reviewCount} ulasan pembelian terverifikasi
                    </p>
                    <div className="space-y-2 pt-2">
                      {([5, 4, 3, 2, 1] as const).map((star) => {
                        const count = reviewsSummary.distribution[star] ?? 0;
                        const pct = Math.round((count / reviewsSummary.reviewCount) * 100);
                        return (
                          <div key={star} className="flex items-center gap-2.5 text-xs font-medium text-[#514f48]">
                            <span className="w-10 shrink-0">{star} ★</span>
                            <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#e9e8d9]">
                              <div
                                className="h-full rounded-full bg-[#b69b42]"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <span className="w-7 text-right">{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  <ul className="space-y-4">
                    {reviewsSummary.items.map((rev) => (
                      <li
                        key={rev.id}
                        className="rounded-[24px] border border-[#e9e8d9] bg-white p-5 shadow-xs sm:p-6"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <span className="inline-flex size-10 items-center justify-center rounded-full bg-[#fbf7e8] text-sm font-bold text-[#24231d]">
                              {rev.buyerName.trim().charAt(0).toUpperCase() || "P"}
                            </span>
                            <div>
                              <p className="text-base font-semibold text-[#24231d]">
                                {rev.buyerName}
                              </p>
                              <p className="text-xs font-medium text-[#75736c]">
                                {formatDate(rev.createdAt)} · Pembelian Terverifikasi
                              </p>
                            </div>
                          </div>
                          <GoldStars size={18} rating={rev.rating} />
                        </div>
                        <p className="mt-3.5 text-sm font-medium leading-relaxed text-[#514f48] sm:text-base">
                          {rev.comment}
                        </p>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <div className="rounded-[28px] border border-[#e9e8d9] bg-[#fbf7e8]/60 p-8 text-center sm:p-10">
                  <div className="mx-auto flex justify-center">
                    <GoldStars size={26} rating={0} />
                  </div>
                  <p className="mt-4 text-lg font-semibold text-[#24231d]">
                    Belum ada ulasan pembeli untuk material ini
                  </p>
                  <p className="mx-auto mt-2 max-w-lg text-sm font-medium text-[#75736c]">
                    Pembeli yang telah menyelesaikan pesanan dapat memberikan penilaian dan ulasan
                    langsung dari halaman Detail Pesanan.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={reportOpen}
        title="Laporkan Material"
        description="Sampaikan ketidaksesuaian informasi atau kekhawatiran keselamatan untuk ditinjau moderator."
        confirmLabel="Kirim Laporan"
        requireReason
        reasonLabel="Alasan laporan (wajib)"
        busy={busy}
        onCancel={() => setReportOpen(false)}
        onConfirm={(reason) => void handleReport(reason)}
      />
    </div>
  );
}

export default function BuyerMaterialDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[1440px] px-4 py-12 sm:px-8 lg:px-20">
          <LoadingState message="Memuat detail material..." />
        </div>
      }
    >
      <BuyerMaterialDetailContent />
    </Suspense>
  );
}

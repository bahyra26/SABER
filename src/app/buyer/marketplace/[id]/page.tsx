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
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type MaterialVM,
  type PublicSellerVM,
  type ServiceError,
} from "@/types/domain";

function BuyerMaterialDetailContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { api, hydrated, revision, sessionUser } = useApp();
  const detailPath = `/buyer/marketplace/${params.id}`;
  const [item, setItem] = useState<MaterialVM | null>(null);
  const [seller, setSeller] = useState<PublicSellerVM | null>(null);
  const [favorited, setFavorited] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [checkedAt, setCheckedAt] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const mat = await api.materials.getMaterialForBuyerView(params.id);
      setItem(mat);
      setCheckedAt(Date.now());
      if (mat) {
        setQuantity(mat.minimumOrder);
        const [pubSeller, isFav] = await Promise.all([
          api.profiles.getPublicSeller(mat.sellerId),
          sessionUser ? api.favorites.isFavorited(mat.id) : Promise.resolve(false),
        ]);
        setSeller(pubSeller);
        setFavorited(isFav);
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, params.id, sessionUser]);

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
        const draft = await api.checkout.createDraft(item.sellerId);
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
    if (!item || busy) return;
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

  if (loading) return <LoadingState message="Memuat detail material…" />;
  if (error && !item) return <ErrorState error={error} onRetry={() => void load()} />;
  if (!item) {
    return (
      <EmptyState
        title="Material tidak ditemukan"
        description="Listing tidak tersedia atau telah dihapus."
        actionLabel="Kembali ke Marketplace"
        actionHref="/buyer/marketplace"
      />
    );
  }

  const eligible = item.canPurchase;
  const expiredNow =
    item.status === "expired" ||
    (item.expiresAt !== null && item.expiresAt <= (checkedAt || item.createdAt));
  const unavailableReason = !eligible
    ? expiredNow
      ? "Material sudah melewati masa aktif (kedaluwarsa)."
      : item.quantity <= 0 || item.status === "sold_out"
        ? "Stok material sudah habis."
        : `Status listing (${listingStatusLabels[item.status]}) belum tersedia untuk transaksi.`
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={item.name}
        description={`${categoryLabels[item.category]} · ${item.city}`}
        backHref="/buyer/marketplace"
        backLabel="Marketplace"
        actions={
          <>
            <button
              type="button"
              onClick={() => void handleToggleFavorite()}
              className="min-h-11 rounded-lg border border-zinc-400 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              {favorited ? "Hapus dari Favorit" : "Favorit"}
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              className="min-h-11 rounded-lg border border-zinc-400 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Bagikan
            </button>
            <button
              type="button"
              onClick={() => {
                if (!sessionUser) {
                  router.push(buildAuthHref("/login", detailPath, "report"));
                  return;
                }
                setReportOpen(true);
              }}
              className="min-h-11 rounded-lg border border-zinc-400 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              Laporkan
            </button>
          </>
        }
      />

      {unavailableReason && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          {unavailableReason}
        </div>
      )}

      {error && <ErrorState error={error} />}
      {notice && (
        <p role="status" className="rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900">
          {notice}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-4">
          <MaterialPhotoGallery imageUrls={item.imageUrls} alt={item.name} />

          <div className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
            <h2 className="text-base font-semibold">Deskripsi & Provenance Informasi</h2>
            <p>{item.description}</p>
            <dl className="grid grid-cols-2 gap-3 pt-2 text-xs">
              <div>
                <dt className="text-zinc-500">Jenis Spesifik</dt>
                <dd className="font-medium">{item.subtype || "-"}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Kondisi Dilaporkan</dt>
                <dd>{item.conditionNote}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Sumber Bukti</dt>
                <dd>
                  Laporan penjual
                  {item.reviewerReport ? " + observasi reviewer" : ""}
                </dd>
              </div>
              <div>
                <dt className="text-zinc-500">Karakteristik</dt>
                <dd>{materialCharacteristicsLabels[item.characteristics]}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Waktu Dihasilkan</dt>
                <dd>{formatDateTime(item.generatedAt)}</dd>
              </div>
              <div>
                <dt className="text-zinc-500">Masa Aktif &amp; Hitung Mundur</dt>
                <dd>
                  {formatDate(item.expiresAt)} ·{" "}
                  {formatExpiryCountdown(item.expiresAt, checkedAt || item.createdAt)}
                </dd>
              </div>
            </dl>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Catatan: informasi kondisi berasal dari laporan tercatat dan tidak menetapkan jaminan keamanan pangan, medis, atau kekuatan struktural. Bukan sertifikasi aman.
              {item.category === "organic"
                ? " Bahan organik di platform ini tidak ditujukan untuk konsumsi manusia/pangan."
                : ""}
            </p>
          </div>
        </section>

        <section className="space-y-5">
          <div className="space-y-4 rounded-xl border border-zinc-300 p-5 dark:border-zinc-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-2xl font-bold">
                {formatIdr(item.pricePerUnit)}{" "}
                <span className="text-sm font-normal text-zinc-600 dark:text-zinc-400">
                  / {item.unit}
                </span>
              </p>
              <Badge tone={eligible ? "success" : "danger"}>
                {eligible ? "Tersedia" : listingStatusLabels[item.status]}
              </Badge>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-zinc-500">Stok tersedia</dt>
                <dd className="font-medium">
                  {item.quantity} {item.unit}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Minimum order</dt>
                <dd className="font-medium">
                  {item.minimumOrder} {item.unit}
                </dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-zinc-500">Lokasi umum & metode pengiriman</dt>
                <dd>
                  {item.city} · {item.deliveryMethods.map((m) => deliveryMethodLabels[m]).join(", ")}
                </dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <label className="block text-sm font-medium">
                <span>Jumlah beli ({item.unit})</span>
                <div className="mt-1 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!eligible || quantity <= item.minimumOrder}
                    onClick={() => setQuantity((q) => Math.max(item.minimumOrder, q - 1))}
                    className="rounded-lg border border-zinc-400 px-3 py-1.5 text-sm disabled:opacity-50"
                  >
                    -
                  </button>
                  <input
                    type="number"
                    min={item.minimumOrder}
                    max={Math.max(item.minimumOrder, item.quantity)}
                    step="any"
                    disabled={!eligible}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value) || 1))}
                    className="w-28 rounded-lg border border-zinc-400 bg-background px-3 py-1.5 text-center text-sm"
                  />
                  <button
                    type="button"
                    disabled={!eligible || quantity >= item.quantity}
                    onClick={() => setQuantity((q) => Math.min(item.quantity, q + 1))}
                    className="rounded-lg border border-zinc-400 px-3 py-1.5 text-sm disabled:opacity-50"
                  >
                    +
                  </button>
                </div>
              </label>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                disabled={!eligible || busy}
                onClick={() => void handleAddToCart(false)}
                className="min-h-11 flex-1 rounded-lg border border-zinc-500 px-4 py-2.5 text-sm font-medium hover:bg-zinc-100 disabled:opacity-50 dark:hover:bg-zinc-800"
              >
                Tambah Keranjang
              </button>
              <button
                type="button"
                disabled={!eligible || busy}
                onClick={() => void handleAddToCart(true)}
                className="min-h-11 flex-1 rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background hover:opacity-90 disabled:opacity-50"
              >
                Beli Sekarang
              </button>
            </div>

            <Link
              href={
                sessionUser
                  ? `/buyer/upcycling/${item.id}`
                  : buildAuthHref("/login", `/buyer/upcycling/${item.id}`, "ai")
              }
              className="inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-zinc-500 px-4 py-2.5 text-center text-sm font-medium hover:bg-zinc-100 dark:border-zinc-400 dark:hover:bg-zinc-800"
            >
              Diskusi AI Upcycling & Ide Usaha
            </Link>

            {!sessionUser && (
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Masuk atau daftar akun saat ingin membeli, menyimpan favorit, atau memakai AI Upcycling.
              </p>
            )}
          </div>

          <div className="space-y-2 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
            <h2 className="text-base font-semibold">Profil Penjual Ringkas</h2>
            <p className="font-medium">{seller?.businessName || item.sellerName}</p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Kota: {seller?.city || item.city}
              {seller?.operationalHours ? ` · Jam: ${seller.operationalHours}` : ""}
            </p>
            {seller?.description && <p className="text-xs">{seller.description}</p>}
            <p className="text-xs text-zinc-500">
              Alamat presisi pickup akan diberikan setelah pemesanan dibuat.
            </p>
          </div>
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
    <Suspense fallback={<LoadingState message="Memuat detail material…" />}>
      <BuyerMaterialDetailContent />
    </Suspense>
  );
}

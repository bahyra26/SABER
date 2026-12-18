"use client";

import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { QrisPaymentModal } from "@/components/buyer/qris-payment-modal";
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import {
  deliveryMethodLabels,
  formatDateTime,
  formatIdr,
  orderStatusLabels,
  paymentStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type OrderVM,
  type ReviewVM,
  type ServiceError,
} from "@/types/domain";

function BuyerOrderDetailContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated, revision } = useApp();
  const [order, setOrder] = useState<OrderVM | null>(null);
  const [orderReview, setOrderReview] = useState<ReviewVM | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewBusy, setReviewBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"cancel" | "report" | null>(null);
  const [qrisOpen, setQrisOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [foundOrder, existingRev] = await Promise.all([
        api.orders.getBuyerOrder(params.id),
        api.reviews.getOrderReview(params.id).catch(() => null),
      ]);
      setOrder(foundOrder);
      setOrderReview(existingRev);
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

  async function runAction(fn: () => Promise<OrderVM>, message: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      setOrder(await fn());
      setNotice(message);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDialogConfirm(reason: string) {
    if (!order || !dialog || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (dialog === "cancel") {
        setOrder(await api.orders.cancel(order.id, reason));
        setNotice("Pesanan dibatalkan.");
      } else {
        await api.reports.create({
          targetType: "order",
          targetId: order.id,
          targetLabel: `Pesanan ${order.id}`,
          reason,
        });
        setNotice("Laporan masalah pesanan telah dikirim ke admin.");
      }
      setDialog(null);
    } catch (err) {
      setError(toServiceError(err));
      setDialog(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!order || reviewBusy) return;
    if (reviewComment.trim().length < 3) {
      setError({ code: "VALIDATION", message: "Tulis ulasan minimal 3 karakter." });
      return;
    }
    setReviewBusy(true);
    setError(null);
    setNotice("");
    try {
      const created = await api.reviews.create({
        orderId: order.id,
        rating: reviewRating,
        comment: reviewComment.trim(),
      });
      setOrderReview(created);
      setReviewComment("");
      setNotice("Terima kasih! Ulasan Anda sudah dipublikasikan pada halaman material.");
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setReviewBusy(false);
    }
  }

  if (loading) return <LoadingState message="Memuat detail pesanan…" />;
  if (error && !order) return <ErrorState error={error} onRetry={() => void load()} />;
  if (!order) {
    return (
      <EmptyState
        title="Pesanan tidak ditemukan"
        description="Pesanan tidak tersedia pada akun Anda."
        actionLabel="Kembali ke Pesanan"
        actionHref="/buyer/orders"
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Detail Pesanan ${order.id}`}
        description={`Penjual: ${order.sellerName} · ${formatDateTime(order.createdAt)}`}
        backHref="/buyer/orders"
        backLabel="Riwayat Pesanan"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={order.status === "completed" ? "success" : "info"}>
          Order: {orderStatusLabels[order.status]}
        </Badge>
        <Badge tone={order.paymentStatus === "paid" ? "success" : "warning"}>
          Pembayaran: {paymentStatusLabels[order.paymentStatus]}
        </Badge>
        <Badge tone="warning">Mode Demo Pembayaran</Badge>
      </div>

      {error && <ErrorState error={error} />}
      {notice && (
        <p role="status" className="rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900">
          {notice}
        </p>
      )}

      <section className="flex flex-wrap gap-2 rounded-2xl border border-[#e5e2d7] bg-white p-4">
        {order.status === "pending_payment" && order.paymentStatus === "pending" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setQrisOpen(true)}
            className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            Bayar dengan QRIS
          </button>
        )}
        {order.status === "handed_over" && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(
                () => api.orders.confirmReceived(order.id),
                "Pesanan dikonfirmasi selesai diterima.",
              )
            }
            className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#6e6b3e] disabled:opacity-50"
          >
            Konfirmasi Diterima
          </button>
        )}
        {order.status === "pending_payment" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog("cancel")}
            className="inline-flex min-h-11 items-center rounded-xl border border-[#d9a69b] bg-[#fdf2f0] px-4 py-2 text-sm font-semibold text-[#713d2f] hover:bg-[#fae5e0]"
          >
            Batalkan Pesanan
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => setDialog("report")}
          className="inline-flex min-h-11 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea]"
        >
          Laporkan Masalah
        </button>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-[#e5e2d7] bg-white p-5 text-sm">
          <h2 className="text-base font-semibold">Rincian Item & Pengiriman</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {order.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-2 py-2">
                <span>
                  {item.materialName} × {item.quantity} {item.unit}
                </span>
                <span className="font-medium">{formatIdr(item.quantity * item.pricePerUnit)}</span>
              </li>
            ))}
          </ul>
          <dl className="space-y-1 border-t border-zinc-200 pt-3 dark:border-zinc-800">
            <div className="flex justify-between">
              <dt>Subtotal</dt>
              <dd>{formatIdr(order.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Biaya pengiriman</dt>
              <dd>{formatIdr(order.deliveryFee)}</dd>
            </div>
            <div className="flex justify-between font-bold">
              <dt>Total</dt>
              <dd>{formatIdr(order.total)}</dd>
            </div>
          </dl>
          <div className="space-y-1 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-800">
            <p>
              <strong>Metode:</strong> {deliveryMethodLabels[order.deliveryMethod]} ({order.city})
            </p>
            <p>
              <strong>Pembayaran:</strong> {order.paymentMethodLabel} (Mode Demo Pembayaran)
            </p>
            {order.pickupSchedule && (
              <p>
                <strong>Jadwal Pickup:</strong> {order.pickupSchedule}
              </p>
            )}
            {order.deliveryAddress && (
              <p>
                <strong>Alamat Pengantaran / Pickup:</strong> {order.deliveryAddress}
              </p>
            )}
            {order.sellerWhatsapp && (
              <p>
                <strong>WhatsApp Penjual:</strong> {order.sellerWhatsapp}
              </p>
            )}
            {order.cancelReason && (
              <p className="text-red-700 dark:text-red-300">
                <strong>Alasan Batal:</strong> {order.cancelReason}
              </p>
            )}
            {order.rejectionReason && (
              <p className="text-red-700 dark:text-red-300">
                <strong>Alasan Ditolak Penjual:</strong> {order.rejectionReason}
              </p>
            )}
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-[#e5e2d7] bg-white p-5 text-sm">
          <h2 className="text-base font-semibold">Tracking Status Internal</h2>
          <ol className="space-y-2 border-l border-zinc-300 pl-4 dark:border-zinc-700">
            {order.timeline.map((ev, idx) => (
              <li key={`${ev.key}-${idx}`} className="space-y-0.5">
                <p className="font-medium">{ev.label}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {formatDateTime(ev.at)}
                  {ev.note ? ` · ${ev.note}` : ""}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      {order.status === "completed" && (
        <section className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-white p-5 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Ulasan Material &amp; Penjual</h2>
            {orderReview && <Badge tone="success">Ulasan Terkirim</Badge>}
          </div>

          {orderReview ? (
            <div className="space-y-2 rounded-lg border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  Penilaian: {"★".repeat(orderReview.rating)}
                  {"☆".repeat(Math.max(0, 5 - orderReview.rating))} ({orderReview.rating}/5)
                </p>
                <span className="text-xs text-zinc-600 dark:text-zinc-400">
                  {formatDateTime(orderReview.createdAt)}
                </span>
              </div>
              <p className="text-sm text-zinc-700 dark:text-zinc-300">{orderReview.comment}</p>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmitReview(e)} className="space-y-4">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Pesanan Anda telah selesai. Bagikan pengalaman tentang kondisi bahan sisa dan
                layanan penjual agar membantu pembeli lainnya.
              </p>

              <div className="space-y-1.5">
                <span className="block text-xs font-medium">Penilaian Bintang *</span>
                <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Pilih rating bintang">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      role="radio"
                      aria-checked={reviewRating === star}
                      aria-label={`${star} bintang`}
                      onClick={() => setReviewRating(star)}
                      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border px-3 text-base font-semibold transition-colors ${
                        star <= reviewRating
                          ? "border-amber-500 bg-amber-100 text-amber-800 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-300"
                          : "border-zinc-300 bg-background text-zinc-500 hover:border-zinc-400 dark:border-zinc-700"
                      }`}
                    >
                      ★ {star}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block space-y-1.5 text-xs font-medium">
                <span>Tulis Ulasan *</span>
                <textarea
                  required
                  minLength={3}
                  maxLength={1000}
                  rows={3}
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Contoh: Potongan kayu kering sesuai foto, penjual responsif saat pickup."
                  className="w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground"
                />
              </label>

              <button
                type="submit"
                disabled={reviewBusy}
                className="min-h-11 rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
              >
                {reviewBusy ? "Mengirim ulasan..." : "Kirim Ulasan"}
              </button>
            </form>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(dialog)}
        title={dialog === "cancel" ? "Batalkan pesanan?" : "Laporkan masalah pesanan"}
        description={
          dialog === "cancel"
            ? "Stok material akan dikembalikan. Bila pembayaran demo sudah dilakukan, status menjadi menunggu pengembalian dana."
            : "Sampaikan kendala pada pesanan ini agar dapat diperiksa admin."
        }
        confirmLabel={dialog === "cancel" ? "Ya, Batalkan" : "Kirim Laporan"}
        requireReason
        reasonLabel={dialog === "cancel" ? "Alasan pembatalan (wajib)" : "Deskripsi masalah (wajib)"}
        busy={busy}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => void handleDialogConfirm(reason)}
      />

      <QrisPaymentModal
        open={qrisOpen}
        order={order}
        onClose={() => setQrisOpen(false)}
        onConfirmPayment={async () => {
          const updated = await api.orders.simulatePayment(order.id);
          setOrder(updated);
          setNotice("Pembayaran QRIS berhasil diverifikasi (Mode Demo).");
          return updated;
        }}
        successActionLabel="Lihat Pesanan"
        onSuccessAction={() => setQrisOpen(false)}
      />
    </div>
  );
}

export default function BuyerOrderDetailPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat detail pesanan…" />}>
      <BuyerOrderDetailContent />
    </Suspense>
  );
}

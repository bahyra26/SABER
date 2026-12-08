"use client";

import { useParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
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
import { toServiceError, type OrderVM, type ServiceError } from "@/types/domain";

function BuyerOrderDetailContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated, revision } = useApp();
  const [order, setOrder] = useState<OrderVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const [notice, setNotice] = useState("");
  const [dialog, setDialog] = useState<"cancel" | "report" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOrder(await api.orders.getBuyerOrder(params.id));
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
        <Badge tone="warning">SIMULASI: tidak ada transfer uang</Badge>
      </div>

      {error && <ErrorState error={error} />}
      {notice && (
        <p role="status" className="rounded-lg border border-zinc-300 bg-zinc-50 p-3 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900">
          {notice}
        </p>
      )}

      <section className="flex flex-wrap gap-2 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
        {order.status === "pending_payment" && order.paymentStatus === "pending" && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void runAction(
                () => api.orders.simulatePayment(order.id),
                "Simulasi pembayaran demo berhasil dicatat.",
              )
            }
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            Simulasikan Pembayaran (Demo)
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
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            Konfirmasi Diterima
          </button>
        )}
        {order.status === "pending_payment" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setDialog("cancel")}
            className="rounded-lg border border-red-500 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300"
          >
            Batalkan Pesanan
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => setDialog("report")}
          className="rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium"
        >
          Laporkan Masalah
        </button>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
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
              <strong>Pembayaran:</strong> {order.paymentMethodLabel} (SIMULASI — tidak ada transfer uang)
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

        <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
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

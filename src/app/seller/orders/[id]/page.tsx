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

function SellerOrderDetailContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated, isMock, revision } = useApp();
  const [order, setOrder] = useState<OrderVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.orders.getSellerOrder(params.id);
      setOrder(res);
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

  async function runTransition(fn: () => Promise<OrderVM>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await fn();
      setOrder(updated);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState message="Memuat detail pesanan…" />;
  if (error) return <ErrorState error={error} onRetry={() => void load()} />;
  if (!order) {
    return (
      <EmptyState
        title="Pesanan tidak ditemukan"
        description="Pesanan tidak tersedia atau bukan milik toko Anda."
        actionLabel="Kembali ke Pesanan"
        actionHref="/seller/orders"
      />
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Pesanan ${order.id}`}
        description={`Dibuat ${formatDateTime(order.createdAt)}`}
        backHref="/seller/orders"
        backLabel="Pesanan Masuk"
      />

      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={order.status === "completed" ? "success" : "info"}>
          Order: {orderStatusLabels[order.status]}
        </Badge>
        <Badge tone={order.paymentStatus === "paid" ? "success" : "warning"}>
          Pembayaran (Server): {paymentStatusLabels[order.paymentStatus]}
        </Badge>
        <Badge tone="warning">SIMULASI: tidak ada transfer uang</Badge>
      </div>

      <section className="flex flex-wrap gap-2 rounded-xl border border-zinc-300 p-4 dark:border-zinc-700">
        {order.status === "paid" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runTransition(() => api.orders.accept(order.id))}
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            Terima Pesanan
          </button>
        )}
        {["pending_payment", "paid"].includes(order.status) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setRejectOpen(true)}
            className="rounded-lg border border-red-400 px-4 py-2 text-sm font-medium text-red-700 dark:text-red-300 disabled:opacity-50"
          >
            Tolak Pesanan
          </button>
        )}
        {order.status === "accepted" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runTransition(() => api.orders.markPreparing(order.id))}
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            Siapkan
          </button>
        )}
        {["accepted", "preparing"].includes(order.status) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runTransition(() => api.orders.markReady(order.id))}
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            {isMock ? "Siap Diambil / Dikirim" : "Siap Diambil / Diserahkan"}
          </button>
        )}
        {isMock && order.status === "ready" && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runTransition(() => api.orders.markHandedOver(order.id))}
            className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
          >
            Konfirmasi Penyerahan
          </button>
        )}
        {order.status === "pending_payment" && (
          <p className="w-full text-xs text-zinc-600 dark:text-zinc-400">
            Status pembayaran berasal dari server/simulasi pembeli; penjual tidak dapat menandai pembayaran lunas secara manual.
          </p>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
          <h2 className="text-base font-semibold">Ringkasan Item & Pengiriman</h2>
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
              <dt>Biaya pengantaran</dt>
              <dd>{formatIdr(order.deliveryFee)}</dd>
            </div>
            <div className="flex justify-between font-semibold">
              <dt>Total</dt>
              <dd>{formatIdr(order.total)}</dd>
            </div>
          </dl>
          <div className="space-y-1 border-t border-zinc-200 pt-3 text-xs dark:border-zinc-800">
            <p>
              <strong>Pembeli:</strong> {order.buyerName} ({order.buyerPhone})
            </p>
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
                <strong>Alamat Kurir Lokal:</strong> {order.deliveryAddress}
              </p>
            )}
          </div>
        </section>

        <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
          <h2 className="text-base font-semibold">Riwayat Status Pesanan</h2>
          <ol className="space-y-2 border-l border-zinc-300 pl-4 dark:border-zinc-700">
            {order.timeline.map((event, idx) => (
              <li key={`${event.key}-${idx}`} className="space-y-0.5">
                <p className="font-medium">{event.label}</p>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {formatDateTime(event.at)}
                  {event.note ? ` · ${event.note}` : ""}
                </p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <ConfirmDialog
        open={rejectOpen}
        title="Tolak pesanan?"
        description="Stok material akan dikembalikan dan status pembayaran akan ditandai menunggu pengembalian dana jika sudah terbayar."
        confirmLabel="Tolak Pesanan"
        requireReason
        reasonLabel="Alasan penolakan (wajib)"
        busy={busy}
        onCancel={() => setRejectOpen(false)}
        onConfirm={(reason) => {
          setRejectOpen(false);
          void runTransition(() => api.orders.reject(order.id, reason));
        }}
      />
    </div>
  );
}

export default function SellerOrderDetailPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat detail pesanan…" />}>
      <SellerOrderDetailContent />
    </Suspense>
  );
}

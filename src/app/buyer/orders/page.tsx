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
import {
  deliveryMethodLabels,
  formatDateTime,
  formatIdr,
  orderStatusLabels,
  paymentStatusLabels,
} from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type OrderStatus, type OrderVM, type ServiceError } from "@/types/domain";

export default function BuyerOrdersPage() {
  const { api, hydrated, revision } = useApp();
  const [orders, setOrders] = useState<OrderVM[]>([]);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.orders.listBuyer(statusFilter);
      setOrders(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, statusFilter]);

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

  return (
    <div className="space-y-6">
      <PageHeader
        title="Riwayat Pesanan Saya"
        description="Pantau status pembayaran, persiapan penjual, pickup, atau pengantaran lokal (SIMULASI — tidak ada transfer uang)."
      />

      <label className="block text-sm font-medium">
        Filter status:{" "}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as OrderStatus | "all")}
          className="ml-2 rounded-lg border border-zinc-400 bg-background px-3 py-1.5 text-sm"
        >
          <option value="all">Semua status</option>
          {Object.entries(orderStatusLabels).map(([val, label]) => (
            <option key={val} value={val}>
              {label}
            </option>
          ))}
        </select>
      </label>

      {loading && <LoadingState message="Memuat riwayat pesanan…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && orders.length === 0 && (
        <EmptyState
          title="Belum ada pesanan"
          description="Pesanan yang Anda buat melalui checkout akan tampil di sini."
          actionLabel="Jelajahi Marketplace"
          actionHref="/buyer/marketplace"
        />
      )}

      {!loading && !error && orders.length > 0 && (
        <ul className="space-y-3">
          {orders.map((order) => (
            <li
              key={order.id}
              className="flex flex-col gap-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/buyer/orders/${order.id}`} className="font-semibold underline underline-offset-4">
                    {order.id}
                  </Link>
                  <Badge tone={order.status === "completed" ? "success" : "info"}>
                    {orderStatusLabels[order.status]}
                  </Badge>
                  <Badge tone={order.paymentStatus === "paid" ? "success" : "warning"}>
                    {paymentStatusLabels[order.paymentStatus]}
                  </Badge>
                  <Badge tone="warning">SIMULASI — tidak ada transfer uang</Badge>
                </div>
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  {order.sellerName} · {deliveryMethodLabels[order.deliveryMethod]} ·{" "}
                  {formatDateTime(order.createdAt)}
                </p>
                <p className="text-xs">
                  {order.items.map((i) => `${i.materialName} (${i.quantity} ${i.unit})`).join(", ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{formatIdr(order.total)}</span>
                <Link
                  href={`/buyer/orders/${order.id}`}
                  className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
                >
                  Detail & Lacak
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

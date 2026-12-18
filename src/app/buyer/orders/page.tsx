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
import { SABER_INPUT } from "@/lib/ui/saber-ui";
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
        description="Pantau status pembayaran, persiapan penjual, pickup, atau pengiriman lokal (Mode Demo Pembayaran)."
      />

      <label className="block text-sm font-medium">
        Filter status:{" "}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as OrderStatus | "all")}
          className={`ml-2 inline-block !w-auto ${SABER_INPUT}`}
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
              className="flex flex-col gap-3 rounded-2xl border border-[#e5e2d7] bg-white p-5 text-sm shadow-[0_6px_24px_-14px_rgba(36,35,29,0.08)] sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/buyer/orders/${order.id}`} className="font-semibold text-[#24231d] underline underline-offset-4 hover:text-[#807d4a]">
                    {order.id}
                  </Link>
                  <Badge tone={order.status === "completed" ? "success" : "info"}>
                    {orderStatusLabels[order.status]}
                  </Badge>
                  <Badge tone={order.paymentStatus === "paid" ? "success" : "warning"}>
                    {paymentStatusLabels[order.paymentStatus]}
                  </Badge>
                  <Badge tone="warning">Mode Demo Pembayaran</Badge>
                </div>
                <p className="text-xs text-[#5c5a52]">
                  {order.sellerName} · {deliveryMethodLabels[order.deliveryMethod]} ·{" "}
                  {formatDateTime(order.createdAt)}
                </p>
                <p className="text-xs text-[#45433b]">
                  {order.items.map((i) => `${i.materialName} (${i.quantity} ${i.unit})`).join(", ")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-bold text-[#24231d]">{formatIdr(order.total)}</span>
                <Link
                  href={`/buyer/orders/${order.id}`}
                  className="inline-flex min-h-10 items-center rounded-xl border border-[#807d4a] bg-[#fbf7e8] px-3.5 py-1.5 text-xs font-semibold text-[#24231d] transition-colors hover:bg-[#e9e8d9]"
                >
                  Detail &amp; Lacak
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

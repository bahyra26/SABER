"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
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

function SellerOrdersContent() {
  const searchParams = useSearchParams();
  const initialStatus = (searchParams.get("status") as OrderStatus | null) ?? "all";
  const { api, hydrated, revision } = useApp();
  const [orders, setOrders] = useState<OrderVM[]>([]);
  const [statusFilter, setStatusFilter] = useState<OrderStatus | "all">(initialStatus);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.orders.listSeller(statusFilter);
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
        title="Pesanan Masuk"
        description="Kelola pesanan pembeli untuk pickup atau kurir lokal satu kota (pembayaran berlabel SIMULASI — tidak ada transfer uang)."
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium">
          Filter Status:{" "}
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
      </div>

      {loading && <LoadingState message="Memuat daftar pesanan…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && orders.length === 0 && (
        <EmptyState
          title="Belum ada pesanan"
          description="Pesanan dari pembeli akan tampil di daftar ini."
        />
      )}

      {!loading && !error && orders.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-300 dark:border-zinc-700">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className="border-b border-zinc-300 bg-zinc-50 text-xs uppercase dark:border-zinc-700 dark:bg-zinc-900">
              <tr>
                <th className="p-3">ID Pesanan</th>
                <th className="p-3">Pembeli</th>
                <th className="p-3">Material & Jumlah</th>
                <th className="p-3">Pengiriman</th>
                <th className="p-3">Total</th>
                <th className="p-3">Status</th>
                <th className="p-3">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="p-3 font-medium">
                    <Link href={`/seller/orders/${order.id}`} className="underline underline-offset-4">
                      {order.id}
                    </Link>
                    <p className="text-xs font-normal text-zinc-600 dark:text-zinc-400">
                      {formatDateTime(order.createdAt)}
                    </p>
                  </td>
                  <td className="p-3">{order.buyerName}</td>
                  <td className="p-3">
                    {order.items.map((i) => `${i.materialName} (${i.quantity} ${i.unit})`).join(", ")}
                  </td>
                  <td className="p-3 text-xs">{deliveryMethodLabels[order.deliveryMethod]}</td>
                  <td className="p-3 font-medium">{formatIdr(order.total)}</td>
                  <td className="p-3">
                    <div className="flex flex-col gap-1">
                      <Badge tone={order.status === "completed" ? "success" : "info"}>
                        {orderStatusLabels[order.status]}
                      </Badge>
                      <span className="text-xs text-zinc-600 dark:text-zinc-400">
                        {paymentStatusLabels[order.paymentStatus]} · SIMULASI — tidak ada transfer uang
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <Link
                      href={`/seller/orders/${order.id}`}
                      className="rounded border border-zinc-400 px-2.5 py-1 text-xs font-medium"
                    >
                      Detail
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function SellerOrdersPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat daftar pesanan…" />}>
      <SellerOrdersContent />
    </Suspense>
  );
}

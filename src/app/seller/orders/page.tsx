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
import { SABER_BTN_SECONDARY, SABER_INPUT, SABER_TABLE_HEAD, SABER_TABLE_WRAP } from "@/lib/ui/saber-ui";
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
        description="Kelola pesanan pembeli untuk pickup, kurir lokal, atau ekspedisi antarkota (Mode Demo Pembayaran)."
      />

      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm font-medium">
          Filter Status:{" "}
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
        <div className={SABER_TABLE_WRAP}>
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead className={SABER_TABLE_HEAD}>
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
            <tbody className="divide-y divide-[#e5e2d7]">
              {orders.map((order) => (
                <tr key={order.id}>
                  <td className="p-3 font-medium">
                    <Link href={`/seller/orders/${order.id}`} className="font-semibold text-[#24231d] underline underline-offset-4 hover:text-[#807d4a]">
                      {order.id}
                    </Link>
                    <p className="text-xs font-normal text-[#5c5a52]">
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
                      <span className="text-xs text-[#5c5a52]">
                        {paymentStatusLabels[order.paymentStatus]} · Mode Demo Pembayaran
                      </span>
                    </div>
                  </td>
                  <td className="p-3">
                    <Link
                      href={`/seller/orders/${order.id}`}
                      className={`${SABER_BTN_SECONDARY} min-h-8 px-3 py-1 text-xs`}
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

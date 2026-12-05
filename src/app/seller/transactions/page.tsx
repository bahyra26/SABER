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
import { formatDateTime, formatIdr } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError, type TransactionVM } from "@/types/domain";

export default function SellerTransactionsPage() {
  const { api, hydrated, isMock, revision } = useApp();
  const [items, setItems] = useState<TransactionVM[]>([]);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "settled" | "cancelled">("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.seller.listTransactions();
      setItems(page.items);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api]);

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

  const filtered = items.filter((t) => statusFilter === "all" || t.status === statusFilter);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Riwayat Transaksi Penjual"
        description={
          isMock
            ? "Catatan transaksi hasil simulasi demo (SIMULASI — tidak ada transfer uang nyata)."
            : "Catatan transaksi dari backend."
        }
      />

      <label className="block text-sm font-medium">
        Filter status:{" "}
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          className="ml-2 rounded-lg border border-zinc-400 bg-background px-3 py-1.5 text-sm"
        >
          <option value="all">Semua</option>
          <option value="settled">Selesai</option>
          <option value="pending">Tertunda</option>
          <option value="cancelled">Dibatalkan</option>
        </select>
      </label>

      {loading && <LoadingState message="Memuat transaksi…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && filtered.length === 0 && (
        <EmptyState title="Belum ada transaksi" description="Transaksi akan muncul setelah pesanan dibayar." />
      )}

      {!loading && !error && filtered.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-zinc-300 dark:border-zinc-700">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-zinc-300 bg-zinc-50 text-xs uppercase dark:border-zinc-700 dark:bg-zinc-900">
              <tr>
                <th className="p-3">ID Transaksi</th>
                <th className="p-3">Pesanan</th>
                <th className="p-3">Pembeli & Material</th>
                <th className="p-3">Nilai Material</th>
                <th className="p-3">Status</th>
                <th className="p-3">Waktu</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {filtered.map((trx) => (
                <tr key={trx.id}>
                  <td className="p-3 font-mono text-xs">{trx.id}</td>
                  <td className="p-3">
                    <Link href={`/seller/orders/${trx.orderId}`} className="underline underline-offset-4">
                      {trx.orderId}
                    </Link>
                  </td>
                  <td className="p-3">
                    <p className="font-medium">{trx.buyerName}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{trx.materialSummary}</p>
                  </td>
                  <td className="p-3 font-medium">{formatIdr(trx.netAmount)}</td>
                  <td className="p-3">
                    <Badge tone={trx.status === "settled" ? "success" : trx.status === "cancelled" ? "danger" : "warning"}>
                      {trx.status === "settled" ? "Selesai" : trx.status === "cancelled" ? "Dibatalkan" : "Menunggu konfirmasi"}
                    </Badge>
                  </td>
                  <td className="p-3 text-xs">{formatDateTime(trx.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

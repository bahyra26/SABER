"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { formatIdr } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type CartVM, type ServiceError } from "@/types/domain";

export default function BuyerCartPage() {
  const router = useRouter();
  const { api, hydrated, revision } = useApp();
  const [cart, setCart] = useState<CartVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<ServiceError | null>(null);
  const [checkedAt, setCheckedAt] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setCart(await api.cart.getMine());
      setCheckedAt(Date.now());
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

  async function updateQty(itemId: string, qty: number) {
    setBusyId(itemId);
    setError(null);
    try {
      setCart(await api.cart.updateQuantity(itemId, qty));
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(itemId: string) {
    setBusyId(itemId);
    setError(null);
    try {
      setCart(await api.cart.removeItem(itemId));
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusyId(null);
    }
  }

  async function checkoutSeller(sellerId: string, materialId?: string) {
    const lockKey = materialId ? `${sellerId}:${materialId}` : sellerId;
    setBusyId(lockKey);
    setError(null);
    try {
      const draft = await api.checkout.createDraft(sellerId, materialId);
      router.push(`/buyer/checkout?draftId=${draft.id}`);
    } catch (err) {
      setError(toServiceError(err));
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Keranjang Belanja"
        description="Item dikelompokkan per penjual UMKM agar pengiriman pickup atau kurir lokal satu kota tetap sederhana."
        actions={
          <Link
            href="/buyer/marketplace"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#c9c7bf] bg-white px-4 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-[#f1f0ea]"
          >
            Lanjut Belanja
          </Link>
        }
      />

      {loading && <LoadingState message="Memuat keranjang…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}

      {!loading && !error && (!cart || cart.groups.length === 0) && (
        <EmptyState
          title="Keranjang Anda masih kosong"
          description="Jelajahi material sisa produksi di marketplace untuk mulai menambahkan item."
          actionLabel="Jelajahi Marketplace"
          actionHref="/buyer/marketplace"
        />
      )}

      {!loading && !error && cart && cart.groups.length > 0 && (
        <div className="space-y-6">
          {cart.groups.map((group) => (
            <section
              key={group.sellerId}
              className="space-y-4 rounded-2xl border border-[#e5e2d7] bg-white p-5 shadow-[0_8px_28px_-14px_rgba(36,35,29,0.08)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e5e2d7] pb-3.5">
                <div>
                  <h2 className="font-[family-name:var(--font-montserrat)] text-base font-bold text-[#24231d]">
                    {group.sellerName}
                  </h2>
                  <p className="text-xs text-[#5c5a52]">Kota: {group.city}</p>
                </div>
                <button
                  type="button"
                  disabled={busyId === group.sellerId}
                  onClick={() => void checkoutSeller(group.sellerId)}
                  className="inline-flex min-h-11 items-center rounded-xl bg-[#807d4a] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#6e6b3e] disabled:opacity-50"
                >
                  {busyId === group.sellerId
                    ? "Menyiapkan…"
                    : group.items.length > 1
                      ? `Checkout Semua (${group.items.length} item)`
                      : "Checkout Penjual Ini"}
                </button>
              </div>

              <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {group.items.map((item) => {
                  const available =
                    item.status === "published" &&
                    item.availableStock > 0 &&
                    (item.expiresAt === null || item.expiresAt > checkedAt);
                  return (
                    <li
                      key={item.id}
                      className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="flex items-center gap-3">
                        {item.imageUrl && (
                          <Image
                            src={item.imageUrl}
                            alt={item.materialName}
                            unoptimized
                            width={56}
                            height={56}
                            className="h-14 w-14 shrink-0 rounded-lg object-cover"
                          />
                        )}
                        <div>
                          <Link
                            href={`/buyer/marketplace/${item.materialId}`}
                            className="font-medium underline-offset-4 hover:underline"
                          >
                            {item.materialName}
                          </Link>
                          <p className="text-xs text-zinc-600 dark:text-zinc-400">
                            {formatIdr(item.pricePerUnit)}/{item.unit} · Min. {item.minimumOrder} · Stok{" "}
                            {item.availableStock}
                          </p>
                          {!available && (
                            <p className="text-xs text-red-700 dark:text-red-300">
                              Item ini tidak lagi memenuhi syarat pembelian.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === item.id || item.quantity <= item.minimumOrder}
                            onClick={() => void updateQty(item.id, item.quantity - 1)}
                            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-2.5 py-1 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea] disabled:opacity-50"
                          >
                            -
                          </button>
                          <span className="min-w-14 text-center text-sm font-semibold text-[#24231d]">
                            {item.quantity} {item.unit}
                          </span>
                          <button
                            type="button"
                            disabled={busyId === item.id || item.quantity >= item.availableStock}
                            onClick={() => void updateQty(item.id, item.quantity + 1)}
                            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-xl border border-[#c9c7bf] bg-white px-2.5 py-1 text-sm font-semibold text-[#24231d] hover:bg-[#f1f0ea] disabled:opacity-50"
                          >
                            +
                          </button>
                        </div>

                        <p className="min-w-24 text-right text-sm font-bold text-[#24231d]">
                          {formatIdr(item.quantity * item.pricePerUnit)}
                        </p>

                        {group.items.length > 1 && available && (
                          <button
                            type="button"
                            disabled={busyId === `${group.sellerId}:${item.materialId}`}
                            onClick={() => void checkoutSeller(group.sellerId, item.materialId)}
                            className="inline-flex min-h-10 items-center rounded-xl border border-[#807d4a] bg-[#fbf7e8] px-3 py-1 text-xs font-semibold text-[#24231d] hover:bg-[#e9e8d9] disabled:opacity-50"
                          >
                            {busyId === `${group.sellerId}:${item.materialId}`
                              ? "Menyiapkan…"
                              : "Checkout Item"}
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void removeItem(item.id)}
                          className="inline-flex min-h-10 items-center rounded-xl border border-[#d9a69b] bg-[#fdf2f0] px-3 py-1 text-xs font-semibold text-[#713d2f] hover:bg-[#fae5e0]"
                        >
                          Hapus
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              <p className="text-right text-sm font-semibold">
                Subtotal Penjual: {formatIdr(group.subtotal)}
              </p>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

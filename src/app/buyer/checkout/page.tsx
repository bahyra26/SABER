"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  Badge,
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { formatIdr, orderStatusLabels, paymentStatusLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import {
  toServiceError,
  type CheckoutDraftVM,
  type DeliveryMethod,
  type DeliveryOptionVM,
  type OrderVM,
  type PaymentMethodVM,
  type ServiceError,
} from "@/types/domain";

const inputClass =
  "w-full rounded-lg border border-zinc-400 bg-background px-3 py-2 text-sm text-foreground";

const INDONESIAN_PROVINCES = [
  "Aceh",
  "Sumatera Utara",
  "Sumatera Barat",
  "Riau",
  "Kepulauan Riau",
  "Jambi",
  "Sumatera Selatan",
  "Kepulauan Bangka Belitung",
  "Bengkulu",
  "Lampung",
  "DKI Jakarta",
  "Banten",
  "Jawa Barat",
  "Jawa Tengah",
  "DI Yogyakarta",
  "Jawa Timur",
  "Bali",
  "Nusa Tenggara Barat",
  "Nusa Tenggara Timur",
  "Kalimantan Barat",
  "Kalimantan Tengah",
  "Kalimantan Selatan",
  "Kalimantan Timur",
  "Kalimantan Utara",
  "Sulawesi Utara",
  "Gorontalo",
  "Sulawesi Tengah",
  "Sulawesi Barat",
  "Sulawesi Selatan",
  "Sulawesi Tenggara",
  "Maluku",
  "Maluku Utara",
  "Papua",
  "Papua Barat",
  "Papua Selatan",
  "Papua Tengah",
  "Papua Pegunungan",
  "Papua Barat Daya",
] as const;

function BuyerCheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const draftId = searchParams.get("draftId") ?? "";
  const { api, hydrated, sessionUser } = useApp();

  const [draft, setDraft] = useState<CheckoutDraftVM | null>(null);
  const [options, setOptions] = useState<DeliveryOptionVM[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethodVM[]>([]);
  const [createdOrder, setCreatedOrder] = useState<OrderVM | null>(null);

  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethod>("pickup");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [buyerCity, setBuyerCity] = useState("");
  const [buyerProvince, setBuyerProvince] = useState("");
  const [estimatedDistanceKmStr, setEstimatedDistanceKmStr] = useState("");
  const [pickupSchedule, setPickupSchedule] = useState("Besok pukul 10.00 WIB");
  const [paymentMethodId, setPaymentMethodId] = useState("demo_va");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ServiceError | null>(null);
  const requestIdRef = useRef("");

  const load = useCallback(async () => {
    if (!draftId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [foundDraft, methods] = await Promise.all([
        api.checkout.getDraft(draftId),
        api.checkout.listPaymentMethods(),
      ]);
      setDraft(foundDraft);
      setPaymentMethods(methods);
      if (methods[0]) setPaymentMethodId(methods[0].id);
      if (foundDraft) {
        const city = sessionUser?.city ?? "";
        setBuyerCity(city);
        setDeliveryAddress(sessionUser?.address ?? "");
        const opts = await api.checkout.getDeliveryOptions(foundDraft.id, city, null, "");
        setOptions(opts);
        const firstAllowed = opts.find((o) => o.allowed);
        if (firstAllowed) setDeliveryMethod(firstAllowed.method);
      }
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setLoading(false);
    }
  }, [api, draftId, sessionUser]);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [hydrated, load]);

  async function refreshDeliveryOptions(
    nextCity: string,
    nextDistanceStr = estimatedDistanceKmStr,
    nextProvince = buyerProvince,
  ) {
    if (!draft) return;
    setBuyerCity(nextCity);
    setBuyerProvince(nextProvince);
    setEstimatedDistanceKmStr(nextDistanceStr);
    const dist =
      nextDistanceStr.trim() !== "" && Number.isFinite(Number(nextDistanceStr))
        ? Number(nextDistanceStr)
        : null;
    try {
      const opts = await api.checkout.getDeliveryOptions(
        draft.id,
        nextCity,
        dist,
        nextProvince || undefined,
      );
      setOptions(opts);
      const stillAllowed = opts.some((o) => o.method === deliveryMethod && o.allowed);
      if (!stillAllowed) {
        const fallback = opts.find((o) => o.allowed);
        if (fallback) setDeliveryMethod(fallback.method);
      }
    } catch (err) {
      setError(toServiceError(err));
    }
  }

  async function handleSaveAddress() {
    if (!buyerCity.trim() || !deliveryAddress.trim()) {
      setError({ code: "VALIDATION", message: "Kota dan alamat wajib diisi." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.profiles.updateBuyer({ city: buyerCity, address: deliveryAddress });
      await refreshDeliveryOptions(buyerCity);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateOrder() {
    if (!draft || busy) return;
    if (!buyerCity.trim()) {
      setError({ code: "VALIDATION", message: "Kota pembeli wajib diisi sebelum membuat pesanan." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      requestIdRef.current ||= crypto.randomUUID();
      const parsedDist =
        estimatedDistanceKmStr.trim() !== "" && Number.isFinite(Number(estimatedDistanceKmStr))
          ? Number(estimatedDistanceKmStr)
          : null;
      const order = await api.orders.create({
        checkoutId: draft.id,
        deliveryMethod,
        buyerCity: buyerCity.trim(),
        buyerProvince: buyerProvince.trim() || undefined,
        deliveryAddress: deliveryMethod !== "pickup" ? deliveryAddress : undefined,
        pickupSchedule: deliveryMethod === "pickup" ? pickupSchedule : undefined,
        estimatedDistanceKm: parsedDist,
        paymentMethodId,
        requestId: requestIdRef.current,
      });
      requestIdRef.current = "";
      setCreatedOrder(order);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSimulatePayment() {
    if (!createdOrder || busy) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api.orders.simulatePayment(createdOrder.id);
      setCreatedOrder(updated);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckStatus() {
    if (!createdOrder || busy) return;
    setBusy(true);
    try {
      const latest = await api.orders.getPaymentStatus(createdOrder.id);
      setCreatedOrder(latest);
    } catch (err) {
      setError(toServiceError(err));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState message="Menyiapkan checkout…" />;
  if (error && !draft && !createdOrder) return <ErrorState error={error} onRetry={() => void load()} />;

  if (createdOrder) {
    return (
      <div className="max-w-2xl space-y-6">
        <PageHeader
          title={`Pesanan Dibuat: ${createdOrder.id}`}
          description="SIMULASI — tidak ada transfer uang atau QRIS nyata."
        />

        {error && <ErrorState error={error} />}

        <section className="space-y-4 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">Order: {orderStatusLabels[createdOrder.status]}</Badge>
            <Badge tone={createdOrder.paymentStatus === "paid" ? "success" : "warning"}>
              Pembayaran: {paymentStatusLabels[createdOrder.paymentStatus]}
            </Badge>
            <Badge tone="warning">SIMULASI — tidak ada transfer uang</Badge>
          </div>

          <dl className="space-y-1">
            <div className="flex justify-between">
              <dt>Penjual</dt>
              <dd className="font-medium">{createdOrder.sellerName}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Total Tagihan (Otoritas Server/Mock)</dt>
              <dd className="text-base font-bold">{formatIdr(createdOrder.total)}</dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-3 pt-2">
            {createdOrder.paymentStatus === "pending" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSimulatePayment()}
                className="rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-50"
              >
                {busy ? "Memproses…" : "Simulasikan Pembayaran (Demo)"}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCheckStatus()}
              className="rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium"
            >
              Cek Status
            </button>
            <Link
              href={`/buyer/orders/${createdOrder.id}`}
              className="rounded-lg border border-zinc-400 px-4 py-2 text-sm font-medium"
            >
              Lihat Detail Pesanan
            </Link>
          </div>
        </section>
      </div>
    );
  }

  if (!draft) {
    return (
      <EmptyState
        title="Belum ada draf checkout aktif"
        description="Pilih penjual dari keranjang Anda untuk melanjutkan checkout."
        actionLabel="Buka Keranjang"
        actionHref="/buyer/cart"
      />
    );
  }

  const selectedOption = options.find((opt) => opt.method === deliveryMethod);
  const deliveryFee = selectedOption?.allowed ? selectedOption.fee : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Checkout Pesanan"
        description={`Penjual: ${draft.sellerName} (${draft.city}) · Satu penjual per transaksi`}
        backHref="/buyer/cart"
        backLabel="Keranjang"
      />

      {error && <ErrorState error={error} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          {/* Contact & Address */}
          <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
            <h2 className="text-base font-semibold">Kontak & Alamat Pembeli</h2>
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              {sessionUser?.name} · {sessionUser?.phone || "-"}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-xs font-medium">
                <span>Kota pembeli *</span>
                <input
                  required
                  value={buyerCity}
                  onChange={(e) => setBuyerCity(e.target.value)}
                  onBlur={(e) => void refreshDeliveryOptions(e.target.value)}
                  placeholder="Contoh: Surabaya, Bandung, Medan"
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 text-xs font-medium">
                <span>Provinsi pembeli</span>
                <select
                  value={buyerProvince}
                  onChange={(e) => {
                    const nextProv = e.target.value;
                    setBuyerProvince(nextProv);
                    void refreshDeliveryOptions(buyerCity, estimatedDistanceKmStr, nextProv);
                  }}
                  className={inputClass}
                >
                  <option value="">Otomatis dari kota / Pilih provinsi</option>
                  {INDONESIAN_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Estimasi jarak ke penjual (km, opsional — uji radius 15 km)</span>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    placeholder="Kosongkan = data jarak belum tersedia"
                    value={estimatedDistanceKmStr}
                    onChange={(e) => {
                      const val = e.target.value;
                      setEstimatedDistanceKmStr(val);
                      void refreshDeliveryOptions(buyerCity, val);
                    }}
                    className={inputClass}
                  />
                </div>
              </label>
              <label className="block space-y-1 text-xs font-medium sm:col-span-2">
                <span>Alamat lengkap</span>
                <textarea
                  rows={2}
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  className={inputClass}
                />
              </label>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSaveAddress()}
              className="rounded-lg border border-zinc-400 px-3 py-1.5 text-xs font-medium"
            >
              Ubah Alamat
            </button>
          </section>

          {/* Delivery Options */}
          <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
            <h2 className="text-base font-semibold">Pilih Pengiriman</h2>
            <div className="space-y-2">
              {options.map((opt) => (
                <label
                  key={opt.method}
                  className={`flex items-start gap-3 rounded-lg border p-3 ${
                    opt.allowed
                      ? "border-zinc-300 dark:border-zinc-700"
                      : "border-zinc-200 opacity-60 dark:border-zinc-800"
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryMethod"
                    disabled={!opt.allowed}
                    checked={deliveryMethod === opt.method}
                    onChange={() => setDeliveryMethod(opt.method)}
                    className="mt-1"
                  />
                  <div className="flex-1">
                    <div className="flex justify-between gap-2 font-medium">
                      <span>{opt.label}</span>
                      <span>{opt.fee === 0 ? "Gratis" : formatIdr(opt.fee)}</span>
                    </div>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{opt.scheduleHint}</p>
                    {opt.reason && (
                      <p className="text-xs text-red-700 dark:text-red-300">{opt.reason}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>

            {deliveryMethod === "pickup" && (
              <label className="block space-y-1 text-xs font-medium">
                <span>Jadwal perkiraan pengambilan (Pickup) *</span>
                <input
                  value={pickupSchedule}
                  onChange={(e) => setPickupSchedule(e.target.value)}
                  className={inputClass}
                />
              </label>
            )}
          </section>

          {/* Payment Method (Simulation Only) */}
          <section className="space-y-3 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Pilih Pembayaran</h2>
              <Badge tone="warning">SIMULASI — tidak ada transfer uang</Badge>
            </div>
            <div className="space-y-2">
              {paymentMethods.map((method) => (
                <label
                  key={method.id}
                  className="flex items-start gap-3 rounded-lg border border-zinc-300 p-3 dark:border-zinc-700"
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={paymentMethodId === method.id}
                    onChange={() => setPaymentMethodId(method.id)}
                    className="mt-1"
                  />
                  <div>
                    <p className="font-medium">{method.label}</p>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">{method.description}</p>
                  </div>
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* Summary */}
        <aside className="h-fit space-y-4 rounded-xl border border-zinc-300 p-4 text-sm dark:border-zinc-700">
          <h2 className="text-base font-semibold">Ringkasan Pesanan</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {draft.items.map((item) => (
              <li key={item.id} className="flex justify-between gap-2 py-2 text-xs">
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
              <dd>{formatIdr(draft.subtotal)}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Biaya pengiriman (estimasi)</dt>
              <dd>{formatIdr(deliveryFee)}</dd>
            </div>
            <div className="flex justify-between text-base font-bold">
              <dt>Total</dt>
              <dd>{formatIdr(draft.subtotal + deliveryFee)}</dd>
            </div>
          </dl>
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Stok, harga, masa aktif, dan biaya dihitung ulang secara otoritatif saat pesanan dibuat.
          </p>
          <button
            type="button"
            disabled={busy || !selectedOption?.allowed}
            onClick={() => void handleCreateOrder()}
            className="w-full rounded-lg bg-foreground px-4 py-2.5 text-sm font-medium text-background disabled:opacity-50"
          >
            {busy ? "Membuat pesanan…" : "Buat Pesanan"}
          </button>
          <button
            type="button"
            onClick={() => router.push("/buyer/cart")}
            className="w-full rounded-lg border border-zinc-400 px-4 py-2 text-xs font-medium"
          >
            Kembali ke Keranjang
          </button>
        </aside>
      </div>
    </div>
  );
}

export default function BuyerCheckoutPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat halaman checkout…" />}>
      <BuyerCheckoutContent />
    </Suspense>
  );
}

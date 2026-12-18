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
import { SABER_BTN_PRIMARY, SABER_BTN_SECONDARY, SABER_CARD_COMPACT } from "@/lib/ui/saber-ui";
import { formatDateTime } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type NotificationVM, type ServiceError } from "@/types/domain";

export default function SellerNotificationsPage() {
  const { api, hydrated, revision } = useApp();
  const [items, setItems] = useState<NotificationVM[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setItems(await api.notifications.listMine());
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

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Notifikasi Penjual"
        actions={
          items.some((n) => !n.read) ? (
            <button
              type="button"
              onClick={() => void api.notifications.markAllRead().then(load)}
              className={SABER_BTN_SECONDARY}
            >
              Tandai Semua Dibaca
            </button>
          ) : undefined
        }
      />

      {loading && <LoadingState message="Memuat notifikasi…" />}
      {error && <ErrorState error={error} onRetry={() => void load()} />}
      {!loading && !error && items.length === 0 && (
        <EmptyState title="Tidak ada notifikasi" description="Pembaruan peninjauan dan pesanan akan tampil di sini." />
      )}

      {!loading && !error && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((n) => (
            <li
              key={n.id}
              className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${SABER_CARD_COMPACT}`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge tone={n.read ? "neutral" : "info"}>{n.read ? "Dibaca" : "Baru"}</Badge>
                  <h2 className="text-sm font-semibold text-[#24231d]">{n.title}</h2>
                </div>
                <p className="text-sm text-[#45433b]">{n.body}</p>
                <p className="text-xs text-[#75736c]">{formatDateTime(n.createdAt)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {n.href && (
                  <Link href={n.href} className={`${SABER_BTN_PRIMARY} min-h-9 px-4 py-1.5 text-xs`}>
                    Buka
                  </Link>
                )}
                {!n.read && (
                  <button
                    type="button"
                    onClick={() => void api.notifications.markRead(n.id).then(load)}
                    className={`${SABER_BTN_SECONDARY} min-h-9 px-3.5 py-1.5 text-xs`}
                  >
                    Tandai Dibaca
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

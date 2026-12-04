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
import { buyerTypeLabels, roleLabels } from "@/lib/utils/format";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type ServiceError, type UserVM } from "@/types/domain";

function AdminUserDetailContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated, sessionUser, revision } = useApp();
  const [user, setUser] = useState<UserVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setUser(await api.admin.getUserDetail(params.id));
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

  async function handleToggleStatus(reason: string) {
    if (!user || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = user.status === "active" ? "suspended" : "active";
      const updated = await api.admin.updateUserStatus(user.id, next, reason);
      setUser(updated);
      setConfirmOpen(false);
    } catch (err) {
      setError(toServiceError(err));
      setConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingState message="Memuat detail pengguna…" />;
  if (error && !user) return <ErrorState error={error} onRetry={() => void load()} />;
  if (!user) {
    return (
      <EmptyState
        title="Pengguna tidak ditemukan"
        description="Akun pengguna tidak tersedia."
        actionLabel="Kembali ke Daftar Pengguna"
        actionHref="/admin/users"
      />
    );
  }

  const isSelf = sessionUser?.id === user.id;

  return (
    <div className="max-w-2xl space-y-6">
      <PageHeader
        title={user.name}
        description={user.email}
        backHref="/admin/users"
        backLabel="Daftar Pengguna"
        actions={
          !isSelf ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmOpen(true)}
              className="rounded-lg border border-zinc-500 px-4 py-2 text-sm font-medium"
            >
              {user.status === "active" ? "Tangguhkan Akun" : "Aktifkan Kembali"}
            </button>
          ) : undefined
        }
      />

      {error && <ErrorState error={error} />}

      <section className="space-y-3 rounded-xl border border-zinc-300 p-5 text-sm dark:border-zinc-700">
        <div className="flex flex-wrap gap-2">
          <Badge tone="info">{roleLabels[user.role]}</Badge>
          <Badge tone={user.status === "active" ? "success" : "danger"}>
            {user.status === "active" ? "Aktif" : "Ditangguhkan"}
          </Badge>
          {user.role === "buyer" && (
            <Badge tone="neutral">
              {user.profileCompleted ? "Profil lengkap" : "Belum onboarding"}
            </Badge>
          )}
        </div>
        {user.suspensionReason && (
          <p className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
            Alasan penangguhan: {user.suspensionReason}
          </p>
        )}
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Telepon</dt>
            <dd>{user.phone || "-"}</dd>
          </div>
          <div>
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Kota</dt>
            <dd>{user.city || "-"}</dd>
          </div>
          {user.businessName && (
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Nama Usaha</dt>
              <dd>{user.businessName}</dd>
            </div>
          )}
          {user.buyerType && (
            <div>
              <dt className="text-xs text-zinc-600 dark:text-zinc-400">Jenis Pembeli</dt>
              <dd>{buyerTypeLabels[user.buyerType]}</dd>
            </div>
          )}
          <div className="sm:col-span-2">
            <dt className="text-xs text-zinc-600 dark:text-zinc-400">Alamat</dt>
            <dd>{user.address || "-"}</dd>
          </div>
        </dl>
      </section>

      <ConfirmDialog
        open={confirmOpen}
        title={user.status === "active" ? "Tangguhkan akun?" : "Aktifkan kembali akun?"}
        description={
          user.status === "active"
            ? "Pengguna tidak akan dapat masuk sampai diaktifkan kembali."
            : "Pengguna akan dapat mengakses akun kembali."
        }
        confirmLabel={user.status === "active" ? "Ya, Tangguhkan" : "Ya, Aktifkan"}
        requireReason
        reasonLabel="Alasan tindakan (wajib)"
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={(reason) => void handleToggleStatus(reason)}
      />
    </div>
  );
}

export default function AdminUserDetailPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat detail pengguna…" />}>
      <AdminUserDetailContent />
    </Suspense>
  );
}

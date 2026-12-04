"use client";

import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  PageHeader,
} from "@/components/shared/ui-states";
import { SellerMaterialForm } from "@/app/seller/materials/new/seller-material-form";
import { useApp } from "@/providers/app-provider";
import { toServiceError, type MaterialVM, type ServiceError } from "@/types/domain";

function EditMaterialContent() {
  const params = useParams<{ id: string }>();
  const { api, hydrated } = useApp();
  const [item, setItem] = useState<MaterialVM | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ServiceError | null>(null);

  useEffect(() => {
    if (!hydrated) return;
    let active = true;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.materials.getMine(params.id);
        if (active) setItem(res);
      } catch (err) {
        if (active) setError(toServiceError(err));
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [api, hydrated, params.id]);

  if (loading) return <LoadingState message="Memuat data edit material…" />;
  if (error) return <ErrorState error={error} />;
  if (!item) {
    return (
      <EmptyState
        title="Material tidak ditemukan"
        description="Material tidak tersedia atau bukan milik Anda."
        actionLabel="Kembali ke Material Saya"
        actionHref="/seller/materials"
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={`Edit: ${item.name}`}
        backHref={`/seller/materials/${item.id}`}
        backLabel="Detail Material"
      />
      <SellerMaterialForm aiEnabled={process.env.NODE_ENV === "development"} existingMaterial={item} />
    </div>
  );
}

export default function SellerEditMaterialPage() {
  return (
    <Suspense fallback={<LoadingState message="Memuat editor material…" />}>
      <EditMaterialContent />
    </Suspense>
  );
}

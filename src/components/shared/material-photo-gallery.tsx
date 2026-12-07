"use client";

import Image from "next/image";
import { useState } from "react";
import type { MaterialAnalysis } from "@/lib/ai";
import { categoryNames } from "@/lib/materials";

export function MaterialPhotoGallery({
  imageUrls,
  alt,
  analysis,
  showAiDetails = false,
  safetyLevel,
  blockedReasons = [],
}: {
  imageUrls: readonly string[];
  alt: string;
  analysis?: MaterialAnalysis;
  showAiDetails?: boolean;
  safetyLevel?: "danger" | "warning" | "success";
  blockedReasons?: readonly string[];
}) {
  const [selectedIndex, setSelectedIndex] = useState(0);

  if (imageUrls.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 p-4 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
        Belum ada foto material yang diunggah.
      </div>
    );
  }

  const safeIndex = selectedIndex < imageUrls.length ? selectedIndex : 0;
  const activeUrl = imageUrls[safeIndex];
  const photoEntries =
    analysis && "photoAnalyses" in analysis ? (analysis.photoAnalyses ?? []) : [];
  const activeAi = photoEntries.find((entry) => entry.photoIndex === safeIndex);
  const aggregatedCategory =
    analysis && analysis.status !== "error" ? analysis.predictedCategory : null;
  const consistency =
    analysis && "consistency" in analysis ? analysis.consistency : undefined;
  const inconsistent = showAiDetails && consistency === "inconsistent";
  const uncertainPhoto = showAiDetails && consistency === "uncertain_photo";
  const disagreedList =
    analysis && "disagreedCategories" in analysis ? (analysis.disagreedCategories ?? []) : [];
  const uncertainIndices =
    analysis && "uncertainPhotoIndices" in analysis ? (analysis.uncertainPhotoIndices ?? []) : [];

  const activeHazard = activeAi?.visualSafety?.verdict === "hazardous_b3";
  const activeUnsupported = activeAi?.visualSafety?.verdict === "uncertain_or_unsupported";
  const activeFlagged =
    !activeHazard &&
    Boolean(
      activeAi &&
        (activeAi.status === "error" ||
          activeAi.status === "needs_review" ||
          activeUnsupported ||
          (aggregatedCategory !== null && activeAi.predictedCategory !== aggregatedCategory)),
    );

  return (
    <div className="space-y-3">
      {showAiDetails && safetyLevel === "danger" && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-red-400 bg-red-50 p-3 text-xs text-red-900 dark:border-red-800 dark:bg-red-950/50 dark:text-red-100"
        >
          <p className="font-semibold">
            Merah: Material terindikasi berbahaya / B3 (Diblokir)
          </p>
          {blockedReasons.length > 0 ? (
            <ul className="list-disc pl-4">
              {blockedReasons.map((reason, idx) => (
                <li key={idx}>{reason}</li>
              ))}
            </ul>
          ) : (
            <p>Material ini masuk daftar larangan dan tidak diizinkan untuk disetujui.</p>
          )}
        </div>
      )}

      {inconsistent && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
        >
          <p className="font-semibold">
            Kuning: Ketidaksesuaian antar foto ({imageUrls.length} foto) · Wajib evaluasi manual
          </p>
          <p>
            AI mendeteksi kategori berbeda antar foto (
            {disagreedList.map((cat) => categoryNames[cat]).join(", ")}). Periksa setiap foto di galeri bawah untuk memastikan tidak ada material berbeda atau berbahaya yang diselipkan.
          </p>
        </div>
      )}

      {!inconsistent && uncertainPhoto && (
        <div
          role="alert"
          className="space-y-1 rounded-lg border border-amber-400 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-100"
        >
          <p className="font-semibold">
            Kuning: Ada foto tidak terdeteksi pasti · Wajib evaluasi manual
          </p>
          <p>
            {uncertainIndices.length > 0
              ? `${uncertainIndices.map((idx) => `Foto ${idx + 1}`).join(", ")} tidak terdeteksi yakin oleh AI (skor rendah/mirip atau objek di luar 5 kategori).`
              : "Ada foto yang tidak terdeteksi yakin oleh AI."}{" "}
            Periksa galeri secara manual sebelum mengambil keputusan.
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <Image
          src={activeUrl}
          alt={`${alt} - Foto ${safeIndex + 1} dari ${imageUrls.length}`}
          unoptimized
          width={640}
          height={360}
          className={`h-auto max-h-64 w-full rounded-lg border bg-zinc-100 object-contain dark:bg-zinc-900 ${
            showAiDetails && (safetyLevel === "danger" || activeHazard)
              ? "border-red-500"
              : showAiDetails && activeFlagged
                ? "border-amber-500"
                : "border-zinc-300 dark:border-zinc-700"
          }`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <span>
            Foto {safeIndex + 1} dari {imageUrls.length}
            {safeIndex === 0 ? " (Utama)" : ""}
            {showAiDetails && activeAi?.visualSafety?.detectedObject
              ? ` · Objek: ${activeAi.visualSafety.detectedObject}`
              : ""}
          </span>
          {showAiDetails && activeAi && (
            <span
              className={
                activeHazard
                  ? "font-semibold text-red-800 dark:text-red-300"
                  : activeFlagged
                    ? "font-medium text-amber-900 dark:text-amber-200"
                    : "font-medium text-emerald-800 dark:text-emerald-300"
              }
            >
              {activeHazard
                ? `Merah: Terindikasi B3 / Berbahaya`
                : activeAi.status === "error"
                  ? `Tidak terdeteksi (${activeAi.code}) · Wajib evaluasi manual`
                  : activeUnsupported
                    ? "Kuning: Di luar 5 kategori · Wajib evaluasi manual"
                    : activeAi.status === "needs_review"
                      ? `Tidak terdeteksi pasti (${categoryNames[activeAi.predictedCategory]} ${(activeAi.confidence * 100).toFixed(1)}%) · Wajib evaluasi manual`
                      : `Terdeteksi: ${categoryNames[activeAi.predictedCategory]} (${(activeAi.confidence * 100).toFixed(1)}%)`}
            </span>
          )}
        </div>
      </div>

      {imageUrls.length > 1 && (
        <div
          role="group"
          aria-label={`Galeri ${imageUrls.length} foto material`}
          className="grid grid-cols-3 gap-2 sm:grid-cols-5"
        >
          {imageUrls.map((url, idx) => {
            const entry = photoEntries.find((item) => item.photoIndex === idx);
            const isSelected = idx === safeIndex;
            const entryHazard = showAiDetails && entry?.visualSafety?.verdict === "hazardous_b3";
            const entryUnsupported =
              showAiDetails && entry?.visualSafety?.verdict === "uncertain_or_unsupported";
            const differs =
              showAiDetails &&
              entry &&
              entry.status !== "error" &&
              aggregatedCategory !== null &&
              entry.predictedCategory !== aggregatedCategory;
            const entryUncertain = showAiDetails && entry?.status === "needs_review";
            const hasErr = showAiDetails && entry?.status === "error";
            const flagged = !entryHazard && Boolean(differs || entryUncertain || entryUnsupported || hasErr);
            return (
              <button
                key={`${idx}-${url.slice(0, 32)}`}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedIndex(idx)}
                className={`flex min-h-11 flex-col gap-1 rounded-lg border p-1.5 text-left text-[11px] transition-colors ${
                  isSelected
                    ? "border-foreground bg-zinc-100 dark:bg-zinc-800"
                    : entryHazard
                      ? "border-red-500 bg-red-50 hover:bg-red-100 dark:border-red-700 dark:bg-red-950/50"
                      : flagged
                        ? "border-amber-500 bg-amber-50 hover:bg-amber-100 dark:border-amber-600 dark:bg-amber-950/40"
                        : "border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
                }`}
              >
                <Image
                  src={url}
                  alt={`Pilih foto ${idx + 1}`}
                  unoptimized
                  width={120}
                  height={80}
                  className="h-14 w-full rounded bg-zinc-100 object-cover dark:bg-zinc-900"
                />
                <span className="truncate font-medium text-foreground">
                  {idx === 0 ? "Foto 1 (Utama)" : `Foto ${idx + 1}`}
                </span>
                {showAiDetails && entry && (
                  <span
                    className={`truncate text-[10px] ${
                      entryHazard
                        ? "font-semibold text-red-800 dark:text-red-300"
                        : flagged
                          ? "font-medium text-amber-900 dark:text-amber-200"
                          : "text-emerald-800 dark:text-emerald-300"
                    }`}
                  >
                    {entryHazard
                      ? "B3 / Berbahaya"
                      : entry.status === "error"
                        ? "Gagal AI"
                        : entryUnsupported
                          ? "Di luar kategori"
                          : entry.status === "needs_review"
                            ? "Tidak terdeteksi"
                            : `${categoryNames[entry.predictedCategory]} ${(entry.confidence * 100).toFixed(0)}%`}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

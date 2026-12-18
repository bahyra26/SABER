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
      <div className="rounded-2xl border border-dashed border-[#d4d0c3] bg-[#fbf7e8]/60 p-4 text-xs text-[#5c5a52]">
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
          className="space-y-1 rounded-2xl border border-[#d9a69b] bg-[#fdf2f0] p-3 text-xs text-[#713d2f]"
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
          className="space-y-1 rounded-2xl border border-[#d4be74] bg-[#fbf4da] p-3 text-xs text-[#5c4911]"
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
          className="space-y-1 rounded-2xl border border-[#d4be74] bg-[#fbf4da] p-3 text-xs text-[#5c4911]"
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
          className={`h-auto max-h-64 w-full rounded-2xl border bg-[#efede1] object-contain ${
            showAiDetails && (safetyLevel === "danger" || activeHazard)
              ? "border-[#d9a69b]"
              : showAiDetails && activeFlagged
                ? "border-[#d4be74]"
                : "border-[#e5e2d7]"
          }`}
        />
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5c5a52]">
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
                  ? "font-semibold text-[#713d2f]"
                  : activeFlagged
                    ? "font-medium text-[#80651f]"
                    : "font-medium text-[#2c4c27]"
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
                    ? "border-[#807d4a] bg-[#f1f0ea]"
                    : entryHazard
                      ? "border-[#d9a69b] bg-[#fdf2f0] hover:bg-[#f9e4df]"
                      : flagged
                        ? "border-[#d4be74] bg-[#fbf4da] hover:bg-[#f5e7b8]"
                        : "border-[#e5e2d7] hover:bg-[#fbf7e8]"
                }`}
              >
                <Image
                  src={url}
                  alt={`Pilih foto ${idx + 1}`}
                  unoptimized
                  width={120}
                  height={80}
                  className="h-14 w-full rounded-lg bg-[#efede1] object-cover"
                />
                <span className="truncate font-medium text-foreground">
                  {idx === 0 ? "Foto 1 (Utama)" : `Foto ${idx + 1}`}
                </span>
                {showAiDetails && entry && (
                  <span
                    className={`truncate text-[10px] ${
                      entryHazard
                        ? "font-semibold text-[#713d2f]"
                        : flagged
                          ? "font-medium text-[#80651f]"
                          : "text-[#2c4c27]"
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

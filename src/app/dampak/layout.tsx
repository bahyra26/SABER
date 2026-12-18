import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Dampak Lingkungan & Ekonomi Sirkular",
  description:
    "Pantau dampak nyata ekonomi sirkular SABER: total berat bahan sisa dialihkan, estimasi penghematan emisi CO2e, jumlah UMKM aktif, dan sebaran kota.",
  alternates: {
    canonical: "/dampak",
  },
  openGraph: {
    title: "Dampak Lingkungan & Ekonomi Sirkular | SABER",
    description:
      "Data terbuka bahan sisa produksi UMKM yang tersalurkan dan estimasi pengurangan CO2e bersama SABER.",
    url: "/dampak",
    type: "website",
    images: [{ url: "/og-image", width: 1200, height: 630, alt: "Dampak Lingkungan & Ekonomi Sirkular SABER" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Dampak Lingkungan & Ekonomi Sirkular | SABER",
    description:
      "Data terbuka bahan sisa produksi UMKM yang tersalurkan dan estimasi pengurangan CO2e bersama SABER.",
    images: ["/og-image"],
  },
};

export default function DampakLayout({ children }: { children: ReactNode }) {
  return children;
}

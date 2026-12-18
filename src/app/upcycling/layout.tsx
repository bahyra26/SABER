import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "AI Upcycling Studio",
  description:
    "Unggah foto bahan sisa produksi untuk mendapatkan analisis keselamatan material, ide produk upcycling bernilai jual, langkah pengolahan, dan estimasi margin.",
  alternates: {
    canonical: "/upcycling",
  },
  openGraph: {
    title: "AI Upcycling Studio | SABER",
    description:
      "Ubah foto bahan sisa produksi UMKM menjadi ide produk bernilai jual dengan bantuan AI Upcycling SABER.",
    url: "/upcycling",
    type: "website",
    images: [{ url: "/og-image", width: 1200, height: 630, alt: "AI Upcycling Studio SABER" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "AI Upcycling Studio | SABER",
    description:
      "Ubah foto bahan sisa produksi UMKM menjadi ide produk bernilai jual dengan bantuan AI Upcycling SABER.",
    images: ["/og-image"],
  },
};

export default function UpcyclingLayout({ children }: { children: ReactNode }) {
  return children;
}

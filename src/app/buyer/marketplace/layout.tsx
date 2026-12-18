import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Katalog Bahan Sisa Produksi UMKM",
  description:
    "Jelajahi ratusan bahan sisa produksi UMKM terverifikasi di Indonesia: kayu & mebel, kain perca, plastik, kardus & kertas, hingga organik siap olah ulang.",
  openGraph: {
    title: "Katalog Bahan Sisa Produksi UMKM | SABER",
    description:
      "Temukan stok bahan sisa produksi UMKM terverifikasi dengan estimasi ongkir dan panduan AI Upcycling.",
    type: "website",
    images: [{ url: "/og-image", width: 1200, height: 630, alt: "Katalog Bahan Sisa Produksi UMKM SABER" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Katalog Bahan Sisa Produksi UMKM | SABER",
    description:
      "Temukan stok bahan sisa produksi UMKM terverifikasi dengan estimasi ongkir dan panduan AI Upcycling.",
    images: ["/og-image"],
  },
};

export default function MarketplaceSeoLayout({ children }: { children: ReactNode }) {
  return children;
}

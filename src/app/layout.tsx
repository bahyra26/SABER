import type { Metadata } from "next";
import { Geist, Geist_Mono, Montserrat } from "next/font/google";
import { AppProvider } from "@/providers/app-provider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const montserrat = Montserrat({
  variable: "--font-montserrat",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "900"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "https://saber.web.id"),
  title: {
    default: "SABER (Sisa Bermanfaat): Marketplace Bahan Sisa Produksi UMKM",
    template: "%s | SABER",
  },
  description:
    "SABER (Sisa Bermanfaat) adalah marketplace bahan sisa produksi UMKM Indonesia dengan kurasi keselamatan berlapis, AI Upcycling, dan logistik lokal hingga antarkota.",
  keywords: [
    "SABER",
    "Sisa Bermanfaat",
    "marketplace bahan sisa UMKM",
    "ekonomi sirkular Indonesia",
    "upcycling bahan bekas",
    "limbah produksi UMKM",
    "kain perca",
    "potongan kayu",
    "kardus bekas",
    "plastik daur ulang",
    "bahan organik kompos",
  ],
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "SABER (Sisa Bermanfaat)",
    title: "SABER (Sisa Bermanfaat): Marketplace Bahan Sisa Produksi UMKM",
    description:
      "Temukan bahan sisa produksi UMKM yang terverifikasi untuk diolah ulang menjadi produk bernilai baru bersama SABER.",
    images: [
      {
        url: "/og-image",
        width: 1200,
        height: 630,
        alt: "SABER (Sisa Bermanfaat) - Marketplace Bahan Sisa Produksi UMKM",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "SABER (Sisa Bermanfaat): Marketplace Bahan Sisa Produksi UMKM",
    description:
      "Marketplace bahan sisa produksi UMKM Indonesia dengan kurasi keselamatan berlapis dan AI Upcycling.",
    images: ["/og-image"],
  },
  icons: {
    icon: "/images/brand/saber-mark.svg",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const hasConvexBackend = Boolean(process.env.NEXT_PUBLIC_CONVEX_URL?.trim());
  const canUseMock =
    process.env.NODE_ENV === "development" ||
    (!hasConvexBackend && process.env.NEXT_PUBLIC_ALLOW_DEMO_MODE === "true");
  return (
    <html
      lang="id"
      className={`${geistSans.variable} ${geistMono.variable} ${montserrat.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#fbf7e8] text-[#24231d]">
        <AppProvider canUseMock={canUseMock} hasConvexBackend={hasConvexBackend}>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}

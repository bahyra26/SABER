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
  title: "SABER (Sisa Bermanfaat): Marketplace Bahan Sisa Produksi UMKM",
  description:
    "SABER (Sisa Bermanfaat) adalah platform jual beli bahan sisa produksi UMKM dengan verifikasi keselamatan material dan rekomendasi upcycling.",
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
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <AppProvider canUseMock={canUseMock} hasConvexBackend={hasConvexBackend}>
          {children}
        </AppProvider>
      </body>
    </html>
  );
}

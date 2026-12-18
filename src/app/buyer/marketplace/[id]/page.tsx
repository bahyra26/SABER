import type { Metadata } from "next";
import { Suspense } from "react";
import {
  APP_URL,
  getPublicListingForSeo,
  safeJsonLd,
} from "@/lib/server/public-listing-seo";
import { formatIdr } from "@/lib/utils/format";
import BuyerMaterialDetailClient from "./material-detail-client";

type DetailPageProps = {
  params: Promise<{ id: string }>;
};

function truncateText(text: string, maxLen = 155): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function pickPublicHttpsImage(urls?: string[]): string | null {
  if (!Array.isArray(urls)) return null;
  for (const raw of urls) {
    if (typeof raw === "string" && raw.startsWith("https://")) {
      return raw;
    }
  }
  return null;
}

export async function generateMetadata({ params }: DetailPageProps): Promise<Metadata> {
  const { id } = await params;
  const canonicalPath = `/buyer/marketplace/${encodeURIComponent(id)}`;
  const listing = await getPublicListingForSeo(id);

  if (!listing) {
    return {
      title: "Detail Bahan Sisa UMKM",
      description:
        "Lihat spesifikasi, kondisi, estimasi ongkir, dan rekomendasi AI Upcycling bahan sisa produksi UMKM terverifikasi di SABER.",
      alternates: {
        canonical: canonicalPath,
      },
      openGraph: {
        type: "website",
        url: canonicalPath,
        title: "Detail Bahan Sisa UMKM | SABER",
        description:
          "Lihat spesifikasi, kondisi, estimasi ongkir, dan rekomendasi AI Upcycling bahan sisa produksi UMKM terverifikasi di SABER.",
        images: [{ url: "/og-image", width: 1200, height: 630, alt: "SABER (Sisa Bermanfaat)" }],
      },
      twitter: {
        card: "summary_large_image",
        title: "Detail Bahan Sisa UMKM | SABER",
        description:
          "Lihat spesifikasi, kondisi, estimasi ongkir, dan rekomendasi AI Upcycling bahan sisa produksi UMKM terverifikasi di SABER.",
        images: ["/og-image"],
      },
    };
  }

  const priceLabel = `${formatIdr(listing.pricePerUnit)} / ${listing.unit}`;
  const sellerName = listing.seller?.businessName || "UMKM SABER";
  const summaryPrefix = `${listing.categoryLabel} · ${priceLabel} · ${listing.city} (${sellerName}). `;
  const description = truncateText(`${summaryPrefix}${listing.description || ""}`, 160);
  const firstImage = pickPublicHttpsImage(listing.photoUrls);

  return {
    title: `${listing.title} (${listing.city})`,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      url: canonicalPath,
      title: `${listing.title} | ${priceLabel} | SABER`,
      description,
      images: firstImage
        ? [{ url: firstImage, alt: listing.title }]
        : [{ url: "/og-image", width: 1200, height: 630, alt: listing.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${listing.title} | ${priceLabel}`,
      description,
      images: [firstImage ?? "/og-image"],
    },
  };
}

async function ProductJsonLd({ params }: DetailPageProps) {
  const { id } = await params;
  const listing = await getPublicListingForSeo(id);
  if (!listing) return null;

  const productUrl = `${APP_URL}/buyer/marketplace/${encodeURIComponent(id)}`;
  const images = (listing.photoUrls ?? []).filter(
    (u) => typeof u === "string" && u.startsWith("https://"),
  );
  const sellerName = listing.seller?.businessName || "UMKM SABER";

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: listing.title,
    description: truncateText(listing.description || listing.title, 300),
    category: listing.categoryLabel,
    sku: listing._id,
    url: productUrl,
    ...(images.length > 0 ? { image: images } : {}),
    brand: {
      "@type": "Brand",
      name: sellerName,
    },
    offers: {
      "@type": "Offer",
      url: productUrl,
      priceCurrency: "IDR",
      price: listing.pricePerUnit,
      availability: listing.purchasable
        ? "https://schema.org/InStock"
        : "https://schema.org/OutOfStock",
      itemCondition: "https://schema.org/UsedCondition",
      seller: {
        "@type": "Organization",
        name: sellerName,
        address: {
          "@type": "PostalAddress",
          addressLocality: listing.city,
          addressRegion: listing.province,
          addressCountry: "ID",
        },
      },
    },
  };

  if (
    typeof listing.averageRating === "number" &&
    typeof listing.reviewCount === "number" &&
    listing.reviewCount > 0
  ) {
    jsonLd.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: listing.averageRating,
      reviewCount: listing.reviewCount,
    };
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: safeJsonLd(jsonLd) }}
    />
  );
}

export default function BuyerMaterialDetailPage({ params }: DetailPageProps) {
  return (
    <>
      <Suspense fallback={null}>
        <ProductJsonLd params={params} />
      </Suspense>
      <BuyerMaterialDetailClient />
    </>
  );
}

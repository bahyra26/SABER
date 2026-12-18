import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { HeroArtisanPortrait } from "@/components/home/hero-artisan-portrait";
import { HomeHeader } from "@/components/home/home-header";
import { HomeMotion } from "@/components/home/home-motion";
import { SaberBrand } from "@/components/shared/saber-brand";
import { APP_URL, safeJsonLd } from "@/lib/server/public-listing-seo";

function delayStyle(
  variable: "--enter-delay" | "--reveal-delay",
  ms: number,
): CSSProperties {
  return { [variable]: `${ms}ms` } as CSSProperties;
}

export const metadata: Metadata = {
  title: "SABER (Sisa Bermanfaat): Marketplace Bahan Sisa Produksi UMKM",
  description:
    "Temukan bahan sisa produksi UMKM yang terverifikasi untuk diolah ulang. Manfaatkan kembali, ciptakan nilai baru bersama SABER.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    locale: "id_ID",
    siteName: "SABER (Sisa Bermanfaat)",
    url: "/",
    title: "SABER (Sisa Bermanfaat): Marketplace Bahan Sisa Produksi UMKM",
    description:
      "Temukan bahan sisa produksi UMKM yang terverifikasi untuk diolah ulang. Manfaatkan kembali, ciptakan nilai baru bersama SABER.",
    images: [
      {
        url: "/og-image",
        width: 1200,
        height: 630,
        alt: "SABER (Sisa Bermanfaat) - Marketplace Bahan Sisa Produksi UMKM",
      },
    ],
  },
};

const homeStructuredData = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: "SABER (Sisa Bermanfaat)",
      url: APP_URL,
      logo: `${APP_URL}/images/brand/saber-mark.svg`,
      description:
        "Marketplace bahan sisa produksi UMKM Indonesia dengan kurasi keselamatan berlapis dan AI Upcycling.",
    },
    {
      "@type": "WebSite",
      name: "SABER (Sisa Bermanfaat)",
      url: APP_URL,
      inLanguage: "id-ID",
      potentialAction: {
        "@type": "SearchAction",
        target: `${APP_URL}/buyer/marketplace?search={search_term_string}`,
        "query-input": "required name=search_term_string",
      },
    },
  ],
};

const heroAvatars = [
  { src: "/images/home/avatar-1.png", offset: "left-0 top-[2px]" },
  { src: "/images/home/avatar-2.png", offset: "left-[26px] top-0" },
  { src: "/images/home/avatar-3.png", offset: "left-[52px] top-0" },
  { src: "/images/home/avatar-4.png", offset: "left-[79px] top-0" },
];

type CategoryCardData = {
  id: string;
  badge: string;
  headline: string;
  description: string;
  image: string;
  width: number;
  height: number;
  alt: string;
};

const leftCategories: CategoryCardData[] = [
  {
    id: "wood",
    badge: "Kayu & Mebel",
    headline: "Dari Potongan Kayu, Lahir Karya Berharga.",
    description: "Jelajahi sisa kayu dan material furnitur untuk berbagai kebutuhan.",
    image: "/images/home/cat-wood.jpg",
    width: 1200,
    height: 896,
    alt: "Tumpukan potongan kayu sisa produksi mebel UMKM",
  },
  {
    id: "plastic",
    badge: "Plastik",
    headline: "Ubah Sisa Plastik Menjadi Peluang Baru.",
    description: "Temukan berbagai material plastik yang siap dimanfaatkan kembali.",
    image: "/images/home/cat-plastic.jpg",
    width: 1200,
    height: 896,
    alt: "Kumpulan material plastik bersih siap olah ulang",
  },
];

const centerCategory: CategoryCardData = {
  id: "textile",
  badge: "Kain & Tekstil",
  headline: "Berikan Kehidupan Baru pada Setiap Potongan Kain.",
  description: "Temukan kain perca dan sisa tekstil berkualitas untuk kreasi baru.",
  image: "/images/home/cat-textile.jpg",
  width: 896,
  height: 1200,
  alt: "Potongan kain perca dan tekstil warna-warni dari konveksi UMKM",
};

const rightCategories: CategoryCardData[] = [
  {
    id: "organic",
    badge: "Organik",
    headline: "Alam Memberi, Kita Mengolah Kembali.",
    description: "Temukan sekam, ampas kopi, dan sisa bahan alami lainnya.",
    image: "/images/home/cat-organic.jpg",
    width: 1200,
    height: 896,
    alt: "Ampas kopi, kulit pisang, dan bahan organik non-konsumsi",
  },
  {
    id: "paper",
    badge: "Kardus & Kertas",
    headline: "Setiap Lembaran Punya Potensi Tersembunyi.",
    description: "Jelajahi kardus, karton, dan sisa kertas produksi.",
    image: "/images/home/cat-paper.jpg",
    width: 1200,
    height: 896,
    alt: "Tumpukan kardus dan kertas karton layak pakai dari gudang UMKM",
  },
];

function CategoryPhotoCard({
  item,
  tall = false,
  revealDelay = 0,
}: {
  item: CategoryCardData;
  tall?: boolean;
  revealDelay?: number;
}) {
  return (
    <Link
      href={`/buyer/marketplace?category=${item.id}`}
      data-reveal=""
      style={revealDelay > 0 ? delayStyle("--reveal-delay", revealDelay) : undefined}
      className={`group relative flex w-full overflow-hidden rounded-[32px] ring-1 ring-inset ring-black/0 hover:ring-white/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#24231d] ${
        tall ? "h-[360px] lg:h-[654px]" : "h-[290px] sm:h-[315px]"
      }`}
    >
      <Image
        src={item.image}
        alt={item.alt}
        width={item.width}
        height={item.height}
        quality={95}
        sizes="(min-width: 1024px) 440px, (min-width: 768px) 50vw, 100vw"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none group-hover:scale-[1.04]"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-black/10 transition-opacity duration-300 group-hover:opacity-95"
      />
      <div className="relative z-10 flex h-full w-full flex-col items-start justify-end gap-3 px-7 py-8 transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none group-hover:-translate-y-0.5">
        <span className="inline-flex items-center justify-center rounded-[24px] bg-[#fbf7e8] px-[18px] py-1 text-sm font-semibold text-[#24231d]">
          {item.badge}
        </span>
        <div className="space-y-1 text-white">
          <h3 className="text-lg font-bold leading-snug">{item.headline}</h3>
          <p className="max-w-[272px] text-sm font-medium leading-relaxed text-white/95">
            {item.description}
          </p>
        </div>
      </div>
    </Link>
  );
}

export default function HomePage() {
  return (
    <div
      lang="id"
      className="relative flex min-h-full flex-1 flex-col bg-white font-[family-name:var(--font-montserrat)] text-[#24231d]"
    >
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md bg-[#24231d] px-4 py-2 text-sm font-semibold text-white"
      >
        Langsung ke konten utama
      </a>

      <HomeHeader />
      <HomeMotion />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: safeJsonLd(homeStructuredData) }}
      />

      <main id="konten-utama" className="flex-1">
        {/* Section 1: Beranda / Hero */}
        <section
          id="beranda"
          aria-labelledby="hero-heading"
          className="relative overflow-hidden bg-[#ebd67b] pt-[100px] text-white sm:pt-[128px] lg:pt-[139px]"
        >
          {/* Diffused background top glow and bottom transition from Figma */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
            <div className="absolute left-[9.8%] top-[-624px] h-[957px] w-[103.9%]">
              <div className="absolute inset-[-52.25%_-33.42%]">
                <Image
                  src="/images/home/hero-glow-top.svg"
                  alt=""
                  width={2496}
                  height={1957}
                  unoptimized
                  className="block size-full max-w-none"
                />
              </div>
            </div>
            <div className="absolute -left-6 bottom-[-90px] h-[200px] w-[106%] bg-[rgba(128,125,74,0.7)] blur-[75px]" />
          </div>

          {/* Hero Stage: matches Figma 1440x1024 composition on desktop, clean responsive stack on mobile */}
          <div className="relative mx-auto w-full max-w-[1440px] px-4 pt-8 pb-12 sm:px-8 lg:h-[885px] lg:p-0">
            {/* Layered Display Typography with translucent top-to-bottom fade matching Figma */}
            <h1
              id="hero-heading"
              className="relative z-10 flex flex-col font-bold leading-[0.95] tracking-[-0.02em] text-white lg:static"
            >
              <span className="hero-enter text-[clamp(3.2rem,14vw,7rem)] [mask-image:linear-gradient(to_bottom,rgba(0,0,0,1)_35%,rgba(0,0,0,0.65)_100%)] lg:absolute lg:left-[8.4%] lg:top-[30px] lg:text-[clamp(6.8rem,12.5vw,11.25rem)] lg:leading-none">
                KEMBALI
              </span>
              <span
                style={delayStyle("--enter-delay", 80)}
                className="hero-enter self-end text-[clamp(3.5rem,15vw,7.4rem)] [mask-image:linear-gradient(to_bottom,rgba(0,0,0,0.82)_0%,rgba(0,0,0,0.34)_100%)] lg:absolute lg:left-[36.9%] lg:top-[192px] lg:self-auto lg:text-[clamp(7.2rem,13.2vw,11.875rem)] lg:leading-none"
              >
                Bernilai
              </span>
            </h1>

            {/* Mid butter-yellow and bottom olive glows layered over display text and behind artisan photo (exact Figma stack) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[15] select-none"
            >
              <div className="absolute left-[14.4%] top-[281px] h-[857px] w-[94.9%]">
                <div className="absolute inset-[-58.34%_-36.58%]">
                  <Image
                    src="/images/home/hero-glow-mid.svg"
                    alt=""
                    width={2367}
                    height={1857}
                    unoptimized
                    className="block size-full max-w-none"
                  />
                </div>
              </div>
              <div className="absolute left-[-5.1%] top-[452px] h-[957px] w-[103.9%]">
                <div className="absolute inset-[-73.15%_-46.79%]">
                  <Image
                    src="/images/home/hero-glow-bottom.svg"
                    alt=""
                    width={2896}
                    height={2357}
                    unoptimized
                    className="block size-full max-w-none"
                  />
                </div>
              </div>
            </div>

            {/* Subtitle Top-Right */}
            <p
              style={delayStyle("--enter-delay", 140)}
              className="hero-enter relative z-30 mt-4 max-w-[352px] text-base font-normal leading-relaxed text-white [text-shadow:0_1px_10px_rgba(36,35,29,0.2)] sm:text-lg lg:absolute lg:left-[71%] lg:top-[96px] lg:mt-0"
            >
              Temukan bahan sisa berkualitas dari berbagai UMKM lokal. Manfaatkan kembali, ciptakan nilai baru.
            </p>

            {/* Subtitle Mid-Left */}
            <p
              style={delayStyle("--enter-delay", 140)}
              className="hero-enter relative z-30 mt-3 max-w-[390px] text-xl font-semibold leading-snug text-white [text-shadow:0_1px_10px_rgba(36,35,29,0.2)] sm:text-2xl lg:absolute lg:left-[9.8%] lg:top-[242px] lg:mt-0"
            >
              Dari sisa produksi, lahir peluang baru.
            </p>

            {/* Artisan Portrait Cutout (HD tight-cropped transparent PNG with 3D cursor-tracking shine) */}
            <HeroArtisanPortrait />

            {/* Bottom-Left Copy & Primary CTA */}
            <div
              style={delayStyle("--enter-delay", 200)}
              className="hero-enter relative z-30 mt-6 flex flex-col items-start gap-5 sm:gap-6 lg:absolute lg:left-[7.43%] lg:top-[514px] lg:mt-0 lg:w-[416px] lg:items-end"
            >
              <p className="text-lg font-semibold leading-snug text-white [text-shadow:0_1px_10px_rgba(36,35,29,0.22)] sm:text-2xl lg:text-right">
                Setiap bahan punya potensi.
                <br />
                Setiap sisa punya kesempatan
                <br />
                untuk menjadi sesuatu yang berharga.
              </p>
              <Link
                href="/buyer/marketplace"
                className="group inline-flex min-h-[54px] items-center justify-center gap-2.5 rounded-[18px] bg-[#f1f0ea] px-6 py-4 text-base font-medium text-[#24231d] transition-[background-color,transform] duration-200 hover:bg-white active:scale-[0.98] motion-reduce:active:scale-100 sm:text-lg"
              >
                <span>Jelajahi Bahan Sisa</span>
                <Image
                  src="/images/home/arrow-right-dark.svg"
                  alt=""
                  width={24}
                  height={24}
                  unoptimized
                  className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none group-hover:translate-x-1"
                />
              </Link>
            </div>

            {/* Bottom-Right Tilted Glass Metric Cards (Figma brief) */}
            <div className="relative z-30 mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:block">
              <div
                style={delayStyle("--enter-delay", 240)}
                className="hero-enter lg:absolute lg:left-[64.1%] lg:top-[510px] lg:rotate-[4.41deg]"
              >
                <div className="hero-float-top flex flex-col items-center justify-center gap-3 rounded-[24px] border border-[#e9e8d9]/90 bg-[rgba(128,125,74,0.22)] px-8 py-4 backdrop-blur-[4px] sm:px-10">
                  <div className="flex items-center gap-3">
                    <div className="relative h-[43px] w-[120px] shrink-0">
                      {heroAvatars.map((avatar) => (
                        <Image
                          key={avatar.src}
                          src={avatar.src}
                          alt=""
                          width={41}
                          height={41}
                          className={`absolute h-[41px] w-[41px] rounded-full object-cover ${avatar.offset}`}
                        />
                      ))}
                    </div>
                    <span className="text-[28px] font-bold leading-none text-white sm:text-[32px]">
                      100+
                    </span>
                  </div>
                  <p className="text-center text-base font-medium text-white sm:text-lg">
                    UMKM Bergabung
                  </p>
                </div>
              </div>

              <div
                style={delayStyle("--enter-delay", 300)}
                className="hero-enter lg:absolute lg:left-[63.5%] lg:top-[621px] lg:-rotate-[4.15deg]"
              >
                <div className="hero-float-bottom flex items-center justify-center gap-3 rounded-[24px] border border-[#e9e8d9]/90 bg-[rgba(128,125,74,0.22)] px-6 py-5 backdrop-blur-[4px]">
                  <span className="inline-block -rotate-[1.5deg] text-[28px] font-bold leading-none text-white sm:text-[32px]">
                    500+
                  </span>
                  <p className="text-base font-medium text-white sm:text-lg">
                    Bahan Sisa Tersalurkan
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 2: Kategori */}
        <section
          id="kategori"
          aria-labelledby="kategori-heading"
          className="relative overflow-hidden bg-white px-4 py-16 sm:px-8 sm:py-20 lg:px-20 lg:py-24"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
            <Image
              src="/images/home/kategori-glow.svg"
              alt=""
              width={2418}
              height={2357}
              unoptimized
              className="absolute left-[5%] top-[20%] w-[95%] max-w-none -rotate-[10deg] opacity-90"
            />
          </div>

          <div className="relative z-10 mx-auto flex w-full max-w-[1282px] flex-col gap-10 sm:gap-12">
            <div
              data-reveal=""
              className="mx-auto flex max-w-[1200px] flex-col items-center gap-4 text-center"
            >
              <h2
                id="kategori-heading"
                className="text-3xl font-medium leading-tight text-[#24231d] sm:text-5xl lg:text-[52px]"
              >
                Temukan <span className="font-bold text-[#807d4a]">Bahan</span>, Ciptakan{" "}
                <span className="font-bold text-[#807d4a]">Peluang</span>
              </h2>
              <p className="max-w-[803px] text-base font-medium text-[#89877f] sm:text-xl lg:text-[24px]">
                Jelajahi berbagai jenis bahan sisa dari UMKM lokal.
              </p>
            </div>

            <div className="flex flex-col gap-6">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
                <div className="flex flex-col gap-6">
                  {leftCategories.map((item, idx) => (
                    <CategoryPhotoCard key={item.id} item={item} revealDelay={idx * 70} />
                  ))}
                </div>

                <div className="md:col-span-2 lg:col-span-1">
                  <CategoryPhotoCard item={centerCategory} tall revealDelay={110} />
                </div>

                <div className="flex flex-col gap-6 md:col-span-2 md:grid md:grid-cols-2 lg:col-span-1 lg:flex lg:flex-col">
                  {rightCategories.map((item, idx) => (
                    <CategoryPhotoCard
                      key={item.id}
                      item={item}
                      revealDelay={160 + idx * 60}
                    />
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Link
                  href="/buyer/marketplace"
                  className="group inline-flex min-h-11 items-center gap-2 rounded-xl px-2.5 py-2 text-lg font-semibold text-[#24231d] transition-colors duration-200 hover:text-[#807d4a] sm:text-[20px]"
                >
                  <span>Jelajahi Semua Bahan</span>
                  <Image
                    src="/images/home/arrow-right-dark.svg"
                    alt=""
                    width={24}
                    height={24}
                    unoptimized
                    className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none group-hover:translate-x-1"
                  />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Keunggulan (exact Figma 50:206 composition) */}
        <section
          id="keunggulan"
          aria-labelledby="keunggulan-heading"
          className="relative overflow-hidden bg-[#ebd67b] text-white"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
            <div className="mx-auto relative h-full w-full max-w-[1440px]">
              <div className="absolute left-[-338px] top-[205px] flex h-[645px] w-[928px] items-center justify-center">
                <div className="flex-none -rotate-[5.19deg]">
                  <div className="relative h-[568px] w-[880px]">
                    <div className="absolute inset-[-88.09%_-56.83%]">
                      <Image
                        src="/images/home/keunggulan-glow-1.svg"
                        alt=""
                        width={1880}
                        height={1568}
                        unoptimized
                        className="block size-full max-w-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="absolute left-[calc(50%+15px)] top-[251px] flex h-[542px] w-[684px] items-center justify-center">
                <div className="flex-none -rotate-[5.19deg]">
                  <div className="relative h-[486px] w-[642px]">
                    <div className="absolute inset-[-102.81%_-77.86%]">
                      <Image
                        src="/images/home/keunggulan-glow-2.svg"
                        alt=""
                        width={1642}
                        height={1486}
                        unoptimized
                        className="block size-full max-w-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="absolute left-[calc(16.67%+77px)] top-[-411px] flex h-[542px] w-[684px] items-center justify-center">
                <div className="flex-none -rotate-[5.19deg]">
                  <div className="relative h-[486px] w-[642px]">
                    <div className="absolute inset-[-102.81%_-77.86%]">
                      <Image
                        src="/images/home/keunggulan-glow-3.svg"
                        alt=""
                        width={1642}
                        height={1486}
                        unoptimized
                        className="block size-full max-w-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="absolute left-[-160px] top-[734px] flex h-[576px] w-[1058px] items-center justify-center">
                <div className="flex-none -rotate-[5.19deg]">
                  <div className="relative h-[486px] w-[1018px]">
                    <div className="absolute inset-[-102.81%_-49.13%]">
                      <Image
                        src="/images/home/keunggulan-glow-4.svg"
                        alt=""
                        width={2018}
                        height={1486}
                        unoptimized
                        className="block size-full max-w-none"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mx-auto grid w-full max-w-[1440px] grid-cols-1 gap-12 px-4 py-24 sm:px-8 sm:py-32 lg:min-h-[960px] lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-[102px] lg:py-28">
            <div data-reveal="" className="flex flex-col items-start gap-4 lg:col-span-5">
              <span className="inline-flex h-[46px] min-w-[195px] items-center justify-center rounded-[24px] bg-[#fbf7e8] px-[18px] py-1 text-base font-semibold text-[#24231d]">
                Nilai Lebih SABER
              </span>
              <h2 id="keunggulan-heading" className="flex flex-col gap-3">
                <span className="max-w-[445px] text-4xl font-bold leading-[1.15] text-white [text-shadow:0_1px_10px_rgba(36,35,29,0.16)] sm:text-5xl lg:text-[66px] lg:leading-[1.14]">
                  Bukan Sekadar Bahan Sisa.
                </span>
                <span className="max-w-[390px] text-3xl font-medium leading-[1.18] text-white/95 [text-shadow:0_1px_10px_rgba(36,35,29,0.16)] sm:text-5xl lg:text-[58px] lg:leading-[1.18]">
                  Ada Peluang di Dalamnya.
                </span>
              </h2>
            </div>

            <div className="flex flex-col gap-6 lg:col-span-6 lg:col-start-7">
              <article
                data-reveal=""
                style={delayStyle("--reveal-delay", 80)}
                className="space-y-2 rounded-[28px] border border-[#fbf7e8]/50 bg-[#24231d]/22 px-7 py-7 text-white backdrop-blur-[6px] transition-colors duration-200 hover:bg-[#24231d]/30 sm:px-9 sm:py-8"
              >
                <h3 className="text-xl font-bold leading-snug text-white sm:text-2xl">
                  Kurasi Aman Berlapis
                </h3>
                <p className="max-w-[46ch] text-base leading-relaxed text-[#fbf7e8]/95">
                  Skrining foto AI, deklarasi bebas B3, dan tinjauan admin sebelum tayang.
                </p>
              </article>

              <article
                data-reveal=""
                style={delayStyle("--reveal-delay", 150)}
                className="flex flex-col items-start justify-between gap-5 rounded-[28px] border border-[#fbf7e8]/50 bg-[#24231d]/22 px-7 py-7 text-white backdrop-blur-[6px] transition-colors duration-200 hover:bg-[#24231d]/30 sm:flex-row sm:items-center sm:px-9 sm:py-8"
              >
                <div className="space-y-2">
                  <h3 className="text-xl font-bold leading-snug text-white sm:text-2xl">
                    AI Upcycling Siap Pakai
                  </h3>
                  <p className="max-w-[40ch] text-base leading-relaxed text-[#fbf7e8]/95">
                    Ide produk olahan ulang dan estimasi nilai jual langsung dari foto bahan.
                  </p>
                </div>
                <Link
                  href="/upcycling"
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-[#fbf7e8] px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-white"
                >
                  Coba AI
                </Link>
              </article>

              <article
                data-reveal=""
                style={delayStyle("--reveal-delay", 220)}
                className="flex flex-col items-start justify-between gap-5 rounded-[28px] border border-[#fbf7e8]/50 bg-[#24231d]/22 px-7 py-7 text-white backdrop-blur-[6px] transition-colors duration-200 hover:bg-[#24231d]/30 sm:flex-row sm:items-center sm:px-9 sm:py-8"
              >
                <div className="space-y-2">
                  <h3 className="text-xl font-bold leading-snug text-white sm:text-2xl">
                    Logistik &amp; Dampak Terukur
                  </h3>
                  <p className="max-w-[40ch] text-base leading-relaxed text-[#fbf7e8]/95">
                    Organik khusus lokal 48 jam, material kering se-Indonesia, dengan catatan CO2e terbuka.
                  </p>
                </div>
                <Link
                  href="/dampak"
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-full bg-[#fbf7e8] px-5 py-2 text-sm font-semibold text-[#24231d] transition-colors hover:bg-white"
                >
                  Lihat Dampak
                </Link>
              </article>
            </div>
          </div>
        </section>

        {/* Section 4: Penutup CTA */}
        <section
          aria-labelledby="penutup-heading"
          className="relative overflow-hidden bg-white px-4 py-24 sm:px-8 sm:py-32 lg:px-20 lg:py-40"
        >
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
            <Image
              src="/images/home/footer-glow.svg"
              alt=""
              width={2618}
              height={2557}
              unoptimized
              className="absolute left-[8%] top-[-30%] w-[90%] max-w-none -rotate-[10deg]"
            />
          </div>

          <div
            data-reveal=""
            className="relative z-10 mx-auto flex w-full max-w-[1040px] flex-col items-center gap-10 text-center sm:gap-[52px]"
          >
            <div className="flex flex-col items-center gap-6">
              <h2
                id="penutup-heading"
                className="text-4xl font-medium leading-[1.12] text-[#24231d] sm:text-6xl lg:text-[80px]"
              >
                Peluang <span className="font-bold text-[#807d4a]">Baru</span> Dimulai Dari{" "}
                <span className="font-bold text-[#807d4a]">Sini</span>
              </h2>
              <p className="max-w-[945px] text-lg font-medium leading-relaxed text-[#89877f] sm:text-2xl">
                Temukan bahan yang kamu butuhkan atau mulai jual bahan sisa produksimu bersama SABER.
              </p>
            </div>

            <Link
              href="/buyer/marketplace"
              className="group inline-flex min-h-[56px] items-center justify-center gap-2.5 rounded-[18px] bg-[#807d4a] px-6 py-4 text-lg font-medium text-white transition-[background-color,transform] duration-200 hover:bg-[#6e6b3e] active:scale-[0.98] motion-reduce:active:scale-100"
            >
              <span>Jelajahi Bahan Sisa</span>
              <Image
                src="/images/home/arrow-right-white.svg"
                alt=""
                width={24}
                height={24}
                unoptimized
                className="shrink-0 transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none group-hover:translate-x-1"
              />
            </Link>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#807d4a] px-4 py-12 text-white sm:px-8 lg:px-[120px] lg:py-[52px]">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-12 sm:gap-[58px]">
          <div className="flex flex-col justify-between gap-10 lg:flex-row lg:items-start lg:gap-14">
            <div className="flex max-w-[390px] flex-col gap-[18px]">
              <SaberBrand variant="white" size="lg" wordmarkClassName="font-bold" />
              <p className="text-base font-medium leading-relaxed text-white/95 sm:text-xl lg:text-[22px]">
                Marketplace bahan sisa produksi UMKM. Kami mempertemukan penjual dan pembeli material agar bahan yang masih layak punya nilai baru.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-8 sm:grid-cols-[auto_auto_auto] sm:gap-12 lg:gap-14">
              <nav aria-label="Jelajahi" className="flex flex-col gap-5 sm:gap-7">
                <p className="text-lg font-bold sm:text-2xl">Jelajahi</p>
                <div className="flex flex-col gap-2 text-base font-medium sm:text-xl">
                  <a href="#beranda" className="inline-flex min-h-11 items-center hover:underline">
                    Beranda
                  </a>
                  <a href="#kategori" className="inline-flex min-h-11 items-center hover:underline">
                    Kategori
                  </a>
                  <a href="#keunggulan" className="inline-flex min-h-11 items-center hover:underline">
                    Keunggulan
                  </a>
                  <Link href="/buyer/marketplace" className="inline-flex min-h-11 items-center hover:underline">
                    Produk
                  </Link>
                  <Link href="/upcycling" className="inline-flex min-h-11 items-center hover:underline">
                    AI Upcycling
                  </Link>
                  <Link href="/dampak" className="inline-flex min-h-11 items-center hover:underline">
                    Dampak Lingkungan
                  </Link>
                </div>
              </nav>

              <nav aria-label="Akses Akun" className="flex flex-col gap-5 sm:gap-7">
                <p className="text-lg font-bold sm:text-2xl">Akses</p>
                <div className="flex flex-col gap-2 text-base font-medium sm:text-xl">
                  <Link href="/login" className="inline-flex min-h-11 items-center hover:underline">
                    Masuk
                  </Link>
                  <Link href="/register/buyer" className="inline-flex min-h-11 items-center hover:underline">
                    Daftar Pembeli
                  </Link>
                  <Link href="/register/seller" className="inline-flex min-h-11 items-center hover:underline">
                    Jadi Penjual
                  </Link>
                  <Link href="/admin/login" className="inline-flex min-h-11 items-center hover:underline">
                    Admin
                  </Link>
                </div>
              </nav>

              <div className="col-span-2 flex flex-col gap-5 sm:col-span-1 sm:gap-7">
                <p className="text-lg font-bold sm:text-2xl">Bantuan</p>
                <div className="flex flex-col gap-2 text-base font-medium sm:text-xl">
                  <a
                    href="mailto:sisabermanfaat@gmail.com"
                    className="inline-flex min-h-11 items-center sm:whitespace-nowrap hover:underline"
                  >
                    sisabermanfaat@gmail.com
                  </a>
                  <a href="#keunggulan" className="inline-flex min-h-11 items-center hover:underline">
                    Aturan & Keamanan
                  </a>
                </div>
              </div>
            </div>
          </div>

          <p className="text-sm font-normal tracking-[-0.02em] text-white/90 sm:text-lg">
            © Copyright 2026 SABER. All Rights Reserved
          </p>
        </div>
      </footer>
    </div>
  );
}

import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type MutationCtx } from "./_generated/server";
import {
  CATEGORY_RULES,
  DAY_MS,
  HOUR_MS,
  PAYMENT_TIMEOUT_MS,
  SABER_POLICY_VERSION,
  buildRuleBasedUpcyclingIdeas,
  type DeliveryMethod,
  type MaterialCleanliness,
  type MaterialCondition,
  type SaberCategory,
  type SaberListingStatus,
} from "./lib/rules";
import { cleanRequiredText, hashPassword, normalizeEmail, validatePassword } from "./lib/security";

export const DEMO_PASSWORD = "SaberDemo123!";

interface DemoUserSeed {
  demoKey: string;
  name: string;
  email: string;
  role: "admin" | "seller" | "buyer";
  province: string;
  city: string;
  whatsapp: string;
  buyerInterests?: SaberCategory[];
  sellerProfile?: {
    businessName: string;
    businessType: string;
    picName: string;
    pickupAddress: string;
    operationalHours: string;
    description: string;
    verifiedBadge: boolean;
  };
}

const DEMO_USERS: DemoUserSeed[] = [
  {
    demoKey: "demo-admin",
    name: "Admin Moderasi SABER",
    email: "admin@saber.id",
    role: "admin",
    province: "Jawa Tengah",
    city: "Semarang",
    whatsapp: "081100000001",
  },
  {
    demoKey: "demo-seller-semarang",
    name: "Budi Santoso",
    email: "seller@saber.id",
    role: "seller",
    province: "Jawa Tengah",
    city: "Semarang",
    whatsapp: "081234560001",
    sellerProfile: {
      businessName: "Kedai & Roastery Tembalang (Simulasi)",
      businessType: "UMKM Kuliner & Kopi",
      picName: "Budi Santoso",
      pickupAddress: "Jl. Prof. Soedarto No. 18, Tembalang, Semarang",
      operationalHours: "Senin–Minggu, 08.00–20.00 WIB",
      description: "Menghasilkan ampas kopi arabika & robusta harian bersih untuk kompos/kriya.",
      verifiedBadge: true,
    },
  },
  {
    demoKey: "demo-seller-jepara",
    name: "Hendra Wijaya",
    email: "mebel.jepara@saber.id",
    role: "seller",
    province: "Jawa Tengah",
    city: "Jepara",
    whatsapp: "081234560002",
    sellerProfile: {
      businessName: "Mebel Jati Lestari (Simulasi)",
      businessType: "UMKM Mebel & Kayu",
      picName: "Hendra Wijaya",
      pickupAddress: "Jl. Raya Tahunan KM 4, Jepara, Jawa Tengah",
      operationalHours: "Senin–Sabtu, 08.00–16.30 WIB",
      description: "Sisa potongan kayu jati belanda, mahoni kering, dan serbuk gergaji bersih.",
      verifiedBadge: true,
    },
  },
  {
    demoKey: "demo-seller-bandung",
    name: "Rina Kartika",
    email: "konveksi.bandung@saber.id",
    role: "seller",
    province: "Jawa Barat",
    city: "Bandung",
    whatsapp: "081234560003",
    sellerProfile: {
      businessName: "Konveksi Perca Nusantara (Simulasi)",
      businessType: "UMKM Fashion & Konveksi",
      picName: "Rina Kartika",
      pickupAddress: "Jl. Cibaduyut Raya No. 42, Bandung",
      operationalHours: "Senin–Sabtu, 09.00–17.00 WIB",
      description: "Kain perca katun combed, denim, dan linen sortir rapi bebas jarum.",
      verifiedBadge: true,
    },
  },
  {
    demoKey: "demo-seller-surabaya",
    name: "Agus Prasetyo",
    email: "percetakan.sby@saber.id",
    role: "seller",
    province: "Jawa Timur",
    city: "Surabaya",
    whatsapp: "081234560004",
    sellerProfile: {
      businessName: "Percetakan & Kemasan Maju (Simulasi)",
      businessType: "UMKM Percetakan & Pengemasan",
      picName: "Agus Prasetyo",
      pickupAddress: "Jl. Rungkut Industri III No. 11, Surabaya",
      operationalHours: "Senin–Jumat, 08.30–17.00 WIB",
      description: "Potongan kardus kraft bersih, karton duplex, dan lembaran sisa potong.",
      verifiedBadge: true,
    },
  },
  {
    demoKey: "demo-seller-jogja",
    name: "Siti Rahmawati",
    email: "plastik.jogja@saber.id",
    role: "seller",
    province: "DI Yogyakarta",
    city: "Yogyakarta",
    whatsapp: "081234560005",
    sellerProfile: {
      businessName: "Sentra Kemasan Minuman Mataram (Simulasi)",
      businessType: "UMKM Minuman & Kemasan",
      picName: "Siti Rahmawati",
      pickupAddress: "Jl. Kaliurang KM 7, Sleman, Yogyakarta",
      operationalHours: "Senin–Sabtu, 09.00–17.00 WIB",
      description: "Sisa botol PET bening dan tutup HDPE sortir bersih eks minuman (non-B3).",
      verifiedBadge: true,
    },
  },
  {
    demoKey: "demo-seller-solo",
    name: "Dewi Anggraini",
    email: "batik.solo@saber.id",
    role: "seller",
    province: "Jawa Tengah",
    city: "Surakarta",
    whatsapp: "081234560006",
    sellerProfile: {
      businessName: "Rumah Batik Sekar Laweyan (Simulasi)",
      businessType: "UMKM Batik & Tekstil",
      picName: "Dewi Anggraini",
      pickupAddress: "Kampung Batik Laweyan No. 25, Surakarta",
      operationalHours: "Senin–Sabtu, 09.00–16.00 WIB",
      description: "Perca kain batik cap dan lurik katun cocok untuk totebag, pouch, dan kriya.",
      verifiedBadge: true,
    },
  },
  {
    demoKey: "demo-buyer-semarang",
    name: "Nadia Putri",
    email: "buyer@saber.id",
    role: "buyer",
    province: "Jawa Tengah",
    city: "Semarang",
    whatsapp: "081398760001",
    buyerInterests: ["organik", "kayu", "kain"],
  },
  {
    demoKey: "demo-buyer-jakarta",
    name: "Dimas Pratama",
    email: "pengrajin.jkt@saber.id",
    role: "buyer",
    province: "DKI Jakarta",
    city: "Jakarta Selatan",
    whatsapp: "081398760002",
    buyerInterests: ["kayu", "kain", "plastik", "kardus"],
  },
  {
    demoKey: "demo-buyer-bandung",
    name: "Ayu Lestari",
    email: "studio.bandung@saber.id",
    role: "buyer",
    province: "Jawa Barat",
    city: "Bandung",
    whatsapp: "081398760003",
    buyerInterests: ["kain", "kardus", "plastik"],
  },
  {
    demoKey: "demo-buyer-surabaya",
    name: "Fajar Hidayat",
    email: "kriya.sby@saber.id",
    role: "buyer",
    province: "Jawa Timur",
    city: "Surabaya",
    whatsapp: "081398760004",
    buyerInterests: ["kayu", "kardus", "plastik"],
  },
];

interface DemoListingSeed {
  seedKey: string;
  sellerDemoKey: string;
  title: string;
  description: string;
  category: SaberCategory;
  jenisBahan: string;
  condition: MaterialCondition;
  cleanliness: MaterialCleanliness;
  quantity: number;
  stock: number;
  unit: string;
  minOrder: number;
  pricePerUnit: number;
  deliveryMethods: DeliveryMethod[];
  localShippingFeeIdr: number;
  intercityShippingFeeIdr?: number;
  status: SaberListingStatus;
  expiresOffsetHours?: number; // relative to now
  generatedAgoHours?: number;
  rejectionReason?: string;
  flaggedPriority?: boolean;
}

const DEMO_LISTINGS: DemoListingSeed[] = [
  // KAYU (5)
  {
    seedKey: "seed-kayu-1",
    sellerDemoKey: "demo-seller-jepara",
    title: "Sisa Potongan Kayu Jati Belanda & Mahoni Kering",
    description:
      "Potongan ujung balok kayu jati belanda dan mahoni hasil produksi furnitur. Sudah kering oven, bebas paku dan cat kimia. Cocok untuk rak dinding, tatakan gelas, dan panel mozaik.",
    category: "kayu",
    jenisBahan: "Potongan kayu jati belanda & mahoni",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 40,
    stock: 32,
    unit: "ikat",
    minOrder: 1,
    pricePerUnit: 22_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 15_000,
    intercityShippingFeeIdr: 28_000,
    status: "terbit",
    expiresOffsetHours: 240,
  },
  {
    seedKey: "seed-kayu-2",
    sellerDemoKey: "demo-seller-jepara",
    title: "Serbuk Gergaji Kayu Jati Murni (Tanpa Pernis)",
    description:
      "Serbuk kayu halus dari mesin serut kayu jati mentah tanpa pelapis kimia. Cocok untuk media jamur, briket biomassa, atau komposit kriya.",
    category: "kayu",
    jenisBahan: "Serbuk gergaji kayu jati",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 120,
    stock: 95,
    unit: "kg",
    minOrder: 5,
    pricePerUnit: 3_500,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 25_000,
    status: "terbit",
    expiresOffsetHours: 190,
  },
  {
    seedKey: "seed-kayu-3",
    sellerDemoKey: "demo-seller-jepara",
    title: "Potongan Triplek Sungkai 9mm Sisa Kabinet",
    description:
      "Lembaran sisa potongan triplek sungkai ukuran rata-rata 25x40 cm, kering dan rata. Ideal untuk kerajinan laser-cut dan kotak display UMKM.",
    category: "kayu",
    jenisBahan: "Sisa triplek sungkai",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 30,
    stock: 24,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 14_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 14_000,
    intercityShippingFeeIdr: 26_000,
    status: "terbit",
    expiresOffsetHours: 140,
  },
  {
    seedKey: "seed-kayu-4",
    sellerDemoKey: "demo-seller-jepara",
    title: "Sisa Reng Kayu Kamper Pendek (Antrean Verifikasi)",
    description:
      "Potongan reng kayu kamper panjang 30–50 cm, beberapa bagian masih memiliki bekas lubang sekrup namun paku sudah dicabut.",
    category: "kayu",
    jenisBahan: "Potongan kayu kamper",
    condition: "kering",
    cleanliness: "ada_noda",
    quantity: 25,
    stock: 25,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 11_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 14_000,
    intercityShippingFeeIdr: 25_000,
    status: "menunggu_verifikasi",
    flaggedPriority: true,
  },
  {
    seedKey: "seed-kayu-5",
    sellerDemoKey: "demo-seller-jepara",
    title: "Potongan Kayu Palet Bekas Tiner (Contoh Ditolak)",
    description: "Sisa kayu palet gudang yang sempat terkena tumpahan pelarut cat.",
    category: "kayu",
    jenisBahan: "Kayu palet terkontaminasi pelarut",
    condition: "kering",
    cleanliness: "kotor_berat",
    quantity: 15,
    stock: 15,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 8_000,
    deliveryMethods: ["pickup"],
    localShippingFeeIdr: 12_000,
    status: "ditolak",
    rejectionReason:
      "Ditolak sesuai daftar bahan terlarang SABER: terindikasi kontaminasi residu pelarut/kimia B3.",
  },

  // KAIN & TEKSTIL (5)
  {
    seedKey: "seed-kain-1",
    sellerDemoKey: "demo-seller-bandung",
    title: "Kain Perca Katun Combed 30s Warna Bumi (Sortir Bersih)",
    description:
      "Sisa potong konveksi kaos katun combed 30s ukuran lebar (20–45 cm), warna zaitun, krem, dan cokelat tanah. Bebas jarum dan oli mesin.",
    category: "kain",
    jenisBahan: "Perca katun combed",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 50,
    stock: 41,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 18_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 22_000,
    status: "terbit",
    expiresOffsetHours: 280,
  },
  {
    seedKey: "seed-kain-2",
    sellerDemoKey: "demo-seller-bandung",
    title: "Perca Denim 12oz Raw Indigo Sisa Jahit Jaket",
    description:
      "Potongan sisa kain denim tebal 12oz cocok untuk patchwork tote bag, apron barista, dan dompet kanvas.",
    category: "kain",
    jenisBahan: "Perca denim indigo",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 35,
    stock: 28,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 24_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 24_000,
    status: "terbit",
    expiresOffsetHours: 210,
  },
  {
    seedKey: "seed-kain-3",
    sellerDemoKey: "demo-seller-solo",
    title: "Perca Batik Cap & Lurik Katun Laweyan",
    description:
      "Campuran potongan batik cap tradisional dan tenun lurik katun dari produksi busana UMKM Solo. Cocok untuk aksesori rambut, pouch, dan dekorasi etnik.",
    category: "kain",
    jenisBahan: "Perca batik cap katun",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 20,
    stock: 16,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 32_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 10_000,
    intercityShippingFeeIdr: 20_000,
    status: "terbit",
    expiresOffsetHours: 300,
  },
  {
    seedKey: "seed-kain-4",
    sellerDemoKey: "demo-seller-solo",
    title: "Sisa Gulungan Benang Obras & Katun Campur",
    description:
      "Sisa cones benang obras poliester dan katun berbagai warna netral, kondisi bersih tersimpan di rak kering.",
    category: "kain",
    jenisBahan: "Sisa benang jahit & obras",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 12,
    stock: 0,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 26_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 10_000,
    intercityShippingFeeIdr: 19_000,
    status: "habis",
    expiresOffsetHours: 120,
  },
  {
    seedKey: "seed-kain-5",
    sellerDemoKey: "demo-seller-bandung",
    title: "Perca Linen Rami Natural (Antrean Verifikasi)",
    description:
      "Sisa potongan linen rami untuk kerajinan pouch dan sampul buku catatan.",
    category: "kain",
    jenisBahan: "Perca linen rami",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 18,
    stock: 18,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 29_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 22_000,
    status: "menunggu_verifikasi",
  },

  // ORGANIK (5) — Cepat rusak, wajib lokal satu kota
  {
    seedKey: "seed-organik-1",
    sellerDemoKey: "demo-seller-semarang",
    title: "Ampas Kopi Arabika & Robusta Segar Harian",
    description:
      "Ampas kopi hasil seduhan espresso pagi ini di Tembalang. Cocok untuk kompos organik, lulur non-pangan, atau pewarna alami kain. Bukan untuk dikonsumsi.",
    category: "organik",
    jenisBahan: "Ampas kopi seduhan",
    condition: "lembap",
    cleanliness: "bersih",
    quantity: 25,
    stock: 19,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 5_000,
    deliveryMethods: ["pickup", "kurir_lokal"],
    localShippingFeeIdr: 10_000,
    status: "terbit",
    expiresOffsetHours: 36,
    generatedAgoHours: 3,
  },
  {
    seedKey: "seed-organik-2",
    sellerDemoKey: "demo-seller-semarang",
    title: "Kulit Ari Kopi (Chaff) Kering Hasil Roasting",
    description:
      "Kulit ari biji kopi ringan dan kering hasil penyangraian harian. Bagus untuk campuran media tanam, kompos kaya nitrogen, dan kertas seni.",
    category: "organik",
    jenisBahan: "Kulit ari kopi (coffee chaff)",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 15,
    stock: 12,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 6_500,
    deliveryMethods: ["pickup", "kurir_lokal"],
    localShippingFeeIdr: 10_000,
    status: "terbit",
    expiresOffsetHours: 8, // Segera berakhir — bagus untuk demo countdown!
    generatedAgoHours: 6,
  },
  {
    seedKey: "seed-organik-3",
    sellerDemoKey: "demo-seller-semarang",
    title: "Ampas Teh Tubruk & Daun Teh Segar Kedai",
    description:
      "Sisa seduhan daun teh melati murni tanpa gula/susu. Cocok untuk pupuk tanaman hias dan eksperimen pewarna alami. Bukan untuk konsumsi.",
    category: "organik",
    jenisBahan: "Ampas daun teh",
    condition: "lembap",
    cleanliness: "bersih",
    quantity: 14,
    stock: 10,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 4_500,
    deliveryMethods: ["pickup", "kurir_lokal"],
    localShippingFeeIdr: 10_000,
    status: "terbit",
    expiresOffsetHours: 22,
    generatedAgoHours: 4,
  },
  {
    seedKey: "seed-organik-4",
    sellerDemoKey: "demo-seller-semarang",
    title: "Kulit Pisang & Sisa Buah Segar (Contoh Kedaluwarsa)",
    description:
      "Sisa kulit pisang hasil produksi camilan sore kemarin. Masa tayang 48 jam telah berakhir sehingga nonaktif otomatis.",
    category: "organik",
    jenisBahan: "Kulit buah pisang",
    condition: "lembap",
    cleanliness: "bersih",
    quantity: 10,
    stock: 10,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 3_000,
    deliveryMethods: ["pickup", "kurir_lokal"],
    localShippingFeeIdr: 10_000,
    status: "kedaluwarsa",
    expiresOffsetHours: -6,
    generatedAgoHours: 56,
  },
  {
    seedKey: "seed-organik-5",
    sellerDemoKey: "demo-seller-semarang",
    title: "Sisa Sayuran Dapur Berjamur (Contoh Ditolak)",
    description: "Sisa sayuran yang sudah disimpan 4 hari dan mulai berjamur.",
    category: "organik",
    jenisBahan: "Sisa sayuran berjamur",
    condition: "tampak_busuk",
    cleanliness: "kotor_berat",
    quantity: 8,
    stock: 8,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 2_000,
    deliveryMethods: ["pickup"],
    localShippingFeeIdr: 10_000,
    status: "ditolak",
    generatedAgoHours: 96,
    rejectionReason:
      "Ditolak oleh guardrail SABER: bahan organik mengalami pembusukan berat/berjamur dan melebihi batas kesegaran.",
  },

  // KARDUS & KERTAS (4)
  {
    seedKey: "seed-kardus-1",
    sellerDemoKey: "demo-seller-surabaya",
    title: "Lembaran Kardus Kraft 2-Ply Bersih Sisa Potong Box",
    description:
      "Lembaran kardus corrugated baru sisa pemotongan pabrik kemasan UMKM. Kering, bebas staples dan noda, cocok untuk box kerajinan dan organizer meja.",
    category: "kardus",
    jenisBahan: "Lembaran kardus kraft baru",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 80,
    stock: 64,
    unit: "kg",
    minOrder: 5,
    pricePerUnit: 6_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 14_000,
    intercityShippingFeeIdr: 25_000,
    status: "terbit",
    expiresOffsetHours: 290,
  },
  {
    seedKey: "seed-kardus-2",
    sellerDemoKey: "demo-seller-surabaya",
    title: "Sisa Kertas Art Carton & Duplex 310gsm Percetakan",
    description:
      "Potongan pinggir kertas duplex & art carton ukuran 15x30 cm. Sangat cocok untuk hang-tag produk, kartu ucapan daur ulang, atau pulp kertas seni.",
    category: "kardus",
    jenisBahan: "Potongan karton duplex 310gsm",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 45,
    stock: 38,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 7_500,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 22_000,
    status: "terbit",
    expiresOffsetHours: 250,
  },
  {
    seedKey: "seed-kardus-3",
    sellerDemoKey: "demo-seller-surabaya",
    title: "Kardus Lipat Bekas Pengiriman Kering (Non-Kimia)",
    description:
      "Kardus tebal eks pengiriman barang tekstil & alat tulis, sudah dilipat rapi dan disimpan dalam gudang kering.",
    category: "kardus",
    jenisBahan: "Kardus bekas lipat kering",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 60,
    stock: 52,
    unit: "lembar",
    minOrder: 10,
    pricePerUnit: 2_500,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 14_000,
    intercityShippingFeeIdr: 26_000,
    status: "terbit",
    expiresOffsetHours: 180,
  },
  {
    seedKey: "seed-kardus-4",
    sellerDemoKey: "demo-seller-surabaya",
    title: "Potongan Tabung Karton Core Gulungan (Kedaluwarsa)",
    description: "Core karton tebal bekas gulungan kertas percetakan.",
    category: "kardus",
    jenisBahan: "Core karton gulungan",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 20,
    stock: 20,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 5_500,
    deliveryMethods: ["pickup", "kurir_lokal"],
    localShippingFeeIdr: 12_000,
    status: "kedaluwarsa",
    expiresOffsetHours: -24,
  },

  // PLASTIK (4) — Non-B3, non-kontak makanan
  {
    seedKey: "seed-plastik-1",
    sellerDemoKey: "demo-seller-jogja",
    title: "Tutup Botol HDPE Warna Campur (Sudah Dicuci Bersih)",
    description:
      "Tutup botol plastik HDPE eks minuman teh & air mineral, sudah dicuci bersih dan dikeringkan. Ideal untuk papan plastik daur ulang, coaster, dan kriya heat-press. Non-kontak makanan.",
    category: "plastik",
    jenisBahan: "Tutup botol plastik HDPE",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 35,
    stock: 26,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 12_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 22_000,
    status: "terbit",
    expiresOffsetHours: 310,
  },
  {
    seedKey: "seed-plastik-2",
    sellerDemoKey: "demo-seller-jogja",
    title: "Botol PET Bening Press Bersih (Eks Minuman Non-B3)",
    description:
      "Botol PET transparan bebas label dan sudah dibilas kering. Siap dicacah untuk serat filamen, pot modular, atau bahan baku daur ulang industri kreatif.",
    category: "plastik",
    jenisBahan: "Botol plastik PET bening",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 55,
    stock: 44,
    unit: "kg",
    minOrder: 5,
    pricePerUnit: 9_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 14_000,
    intercityShippingFeeIdr: 26_000,
    status: "terbit",
    expiresOffsetHours: 260,
  },
  {
    seedKey: "seed-plastik-3",
    sellerDemoKey: "demo-seller-jogja",
    title: "Potongan Lembaran Akrilik & PP Sisa Cutting Display",
    description:
      "Sisa potongan lembaran PP bening dan akrilik tipis dari produksi rak display UMKM. Kering, rata, cocok untuk gantungan kunci dan pembatas organizer.",
    category: "plastik",
    jenisBahan: "Sisa lembaran PP & akrilik",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 18,
    stock: 15,
    unit: "kg",
    minOrder: 1,
    pricePerUnit: 16_000,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 23_000,
    status: "terbit",
    expiresOffsetHours: 200,
  },
  {
    seedKey: "seed-plastik-4",
    sellerDemoKey: "demo-seller-jogja",
    title: "Gelas PP Bening Sortir (Antrean Verifikasi)",
    description:
      "Sisa gelas plastik PP eks kedai minuman, sudah dibilas dan dikeringkan untuk bahan kerajinan non-pangan.",
    category: "plastik",
    jenisBahan: "Gelas plastik PP bersih",
    condition: "kering",
    cleanliness: "bersih",
    quantity: 20,
    stock: 20,
    unit: "kg",
    minOrder: 2,
    pricePerUnit: 8_500,
    deliveryMethods: ["pickup", "kurir_lokal", "ekspedisi_antarkota"],
    localShippingFeeIdr: 12_000,
    intercityShippingFeeIdr: 22_000,
    status: "menunggu_verifikasi",
  },
];

async function runSeed(ctx: MutationCtx) {
  const now = Date.now();
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const userIdsByKey = new Map<string, Id<"users">>();

  // 1. Seed users & sellerProfiles idempotently
  for (const item of DEMO_USERS) {
    let existing = await ctx.db
      .query("users")
      .withIndex("by_demoKey", (q) => q.eq("demoKey", item.demoKey))
      .unique();

    if (!existing) {
      const existingByEmail = await ctx.db
        .query("users")
        .withIndex("by_email", (q) => q.eq("email", item.email))
        .unique();
      existing = existingByEmail;
    }

    let userId: Id<"users">;
    if (existing) {
      userId = existing._id;
    } else {
      userId = await ctx.db.insert("users", {
        name: item.name,
        email: item.email,
        passwordHash,
        role: item.role,
        status: "active",
        province: item.province,
        city: item.city,
        whatsapp: item.whatsapp,
        onboarded: true,
        emailVerified: true,
        emailVerifiedAt: now - 14 * DAY_MS,
        buyerInterests: item.buyerInterests ?? [],
        isDemoAccount: true,
        demoKey: item.demoKey,
        createdAt: now - 14 * DAY_MS,
        updatedAt: now,
      });
    }
    userIdsByKey.set(item.demoKey, userId);

    if (item.sellerProfile) {
      const existingProfile = await ctx.db
        .query("sellerProfiles")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .unique();
      if (!existingProfile) {
        await ctx.db.insert("sellerProfiles", {
          userId,
          businessName: item.sellerProfile.businessName,
          businessType: item.sellerProfile.businessType,
          picName: item.sellerProfile.picName,
          province: item.province,
          city: item.city,
          pickupAddress: item.sellerProfile.pickupAddress,
          operationalHours: item.sellerProfile.operationalHours,
          description: item.sellerProfile.description,
          verifiedBadge: item.sellerProfile.verifiedBadge,
          createdAt: now - 14 * DAY_MS,
          updatedAt: now,
        });
      }
    }
  }

  // 2. Seed listings idempotently
  const listingIdsByKey = new Map<string, Id<"listings">>();
  const adminId = userIdsByKey.get("demo-admin")!;

  for (const item of DEMO_LISTINGS) {
    const existing = await ctx.db
      .query("listings")
      .withIndex("by_seedKey", (q) => q.eq("seedKey", item.seedKey))
      .unique();

    if (existing) {
      listingIdsByKey.set(item.seedKey, existing._id);
      continue;
    }

    const sellerId = userIdsByKey.get(item.sellerDemoKey)!;
    const sellerSeed = DEMO_USERS.find((u) => u.demoKey === item.sellerDemoKey)!;
    const rule = CATEGORY_RULES[item.category];
    const generatedAt = item.generatedAgoHours
      ? now - item.generatedAgoHours * HOUR_MS
      : now - 12 * HOUR_MS;
    const expiresAt =
      item.expiresOffsetHours !== undefined
        ? now + item.expiresOffsetHours * HOUR_MS
        : undefined;

    const upcyclingIdeas = buildRuleBasedUpcyclingIdeas({
      category: item.category,
      jenisBahan: item.jenisBahan,
      quantity: item.quantity,
      unit: item.unit,
    });

    const isRejected = item.status === "ditolak";
    const listingId = await ctx.db.insert("listings", {
      sellerId,
      seedKey: item.seedKey,
      title: item.title,
      description: item.description,
      category: item.category,
      characteristic: rule.characteristic,
      jenisBahan: item.jenisBahan,
      condition: item.condition,
      cleanliness: item.cleanliness,
      quantity: item.quantity,
      stock: item.stock,
      unit: item.unit,
      minOrder: item.minOrder,
      pricePerUnit: item.pricePerUnit,
      province: sellerSeed.province,
      city: sellerSeed.city,
      pickupAddress: sellerSeed.sellerProfile?.pickupAddress ?? sellerSeed.city,
      photoIds: [],
      photoUrls: [],
      generatedAt,
      deliveryMethods: item.deliveryMethods,
      localShippingFeeIdr: item.localShippingFeeIdr,
      intercityShippingFeeIdr: item.intercityShippingFeeIdr,
      ttlHours: rule.defaultTtlHours,
      expiresAt,
      status: item.status,
      safetyDecision: isRejected
        ? "diblokir"
        : item.flaggedPriority
          ? "tinjau_prioritas"
          : "lolos_awal",
      flags: isRejected
        ? ["terdeteksi_daftar_terlarang"]
        : item.flaggedPriority
          ? ["perlu_cek_benda_tajam_atau_logam"]
          : [],
      blacklistChecklist: {
        kemasan_b3: item.seedKey === "seed-kayu-5" ? "ada" : "tidak_ada",
        limbah_medis: "tidak_ada",
        pembusukan_atau_jamur_berat: item.seedKey === "seed-organik-5" ? "ada" : "tidak_ada",
        benda_tajam_atau_logam: item.flaggedPriority ? "diduga_atau_belum_jelas" : "tidak_ada",
        bekas_kemasan_berbahaya: "tidak_ada",
        barang_ilegal: "tidak_ada",
      },
      declaredFreeOfProhibited: !isRejected,
      declarationPolicyVersion: SABER_POLICY_VERSION,
      aiStatus: "selesai",
      aiResult: {
        provider: "cache",
        modelName: "saber-demo-cache-v1",
        kategori_material: item.category,
        jenis_bahan: item.jenisBahan,
        kondisi: item.condition,
        kebersihan: item.cleanliness,
        tanda_bahaya:
          item.seedKey === "seed-kayu-5"
            ? ["kemasan_b3"]
            : item.seedKey === "seed-organik-5"
              ? ["pembusukan_atau_jamur_berat"]
              : item.flaggedPriority
                ? ["benda_tajam_atau_logam"]
                : ["tidak_ada"],
        bukan_bahan_sisa: false,
        keyakinan: item.flaggedPriority ? "sedang" : "tinggi",
        confidenceScore: item.flaggedPriority ? 0.71 : 0.92,
        alasan: isRejected
          ? "AI menandai potensi bahaya yang melanggar aturan keselamatan bahan sisa."
          : item.flaggedPriority
            ? "Perlu verifikasi fisik oleh admin untuk memastikan bebas paku/logam tajam."
            : "Foto dan informasi selaras dengan kategori bahan sisa UMKM (data cache simulasi).",
        pertanyaan_lanjutan: item.flaggedPriority
          ? ["Apakah seluruh paku dan sekrup logam sudah benar-benar dilepas?"]
          : [],
        analyzedAt: now - 2 * HOUR_MS,
      },
      sellerCorrectedAi: false,
      rejectionReason: item.rejectionReason,
      upcycling: {
        provider: "cache",
        disclaimer:
          "Saran AI / mesin aturan (data simulasi), bukan jaminan hasil atau keuntungan.",
        ide: upcyclingIdeas,
        generatedAt: now - 2 * HOUR_MS,
      },
      isSimulation: true,
      publishedAt: item.status === "terbit" ? now - 4 * HOUR_MS : undefined,
      createdAt: now - 6 * HOUR_MS,
      updatedAt: now,
    });

    listingIdsByKey.set(item.seedKey, listingId);

    if (item.status === "terbit" || item.status === "ditolak") {
      await ctx.db.insert("adminLogs", {
        adminId,
        targetType: "listing",
        targetId: listingId,
        decision: item.status === "terbit" ? "setujui" : "tolak",
        reason:
          item.rejectionReason ??
          "Memenuhi daftar periksa verifikasi SABER (seed simulasi).",
        matchedAiSuggestion: true,
        isSimulation: true,
        createdAt: now - 4 * HOUR_MS,
      });
    }
  }

  // 3. Seed realistic orders across statuses (idempotent via orderCode)
  const demoOrders: Array<{
    orderCode: string;
    listingKey: string;
    buyerKey: string;
    qty: number;
    method: DeliveryMethod;
    status: "dibuat" | "dibayar" | "disiapkan" | "siap" | "selesai" | "dibatalkan";
    daysAgo: number;
    cancelReason?: string;
  }> = [
    { orderCode: "SBR-DEMO-0001", listingKey: "seed-kayu-1", buyerKey: "demo-buyer-jakarta", qty: 5, method: "ekspedisi_antarkota", status: "selesai", daysAgo: 6 },
    { orderCode: "SBR-DEMO-0002", listingKey: "seed-kain-1", buyerKey: "demo-buyer-bandung", qty: 8, method: "kurir_lokal", status: "selesai", daysAgo: 5 },
    { orderCode: "SBR-DEMO-0003", listingKey: "seed-organik-1", buyerKey: "demo-buyer-semarang", qty: 6, method: "pickup", status: "selesai", daysAgo: 3 },
    { orderCode: "SBR-DEMO-0004", listingKey: "seed-kardus-1", buyerKey: "demo-buyer-surabaya", qty: 16, method: "kurir_lokal", status: "selesai", daysAgo: 4 },
    { orderCode: "SBR-DEMO-0005", listingKey: "seed-plastik-1", buyerKey: "demo-buyer-jakarta", qty: 9, method: "ekspedisi_antarkota", status: "selesai", daysAgo: 2 },
    { orderCode: "SBR-DEMO-0006", listingKey: "seed-kayu-2", buyerKey: "demo-buyer-semarang", qty: 25, method: "ekspedisi_antarkota", status: "selesai", daysAgo: 1 },
    { orderCode: "SBR-DEMO-0007", listingKey: "seed-kain-3", buyerKey: "demo-buyer-jakarta", qty: 4, method: "ekspedisi_antarkota", status: "siap", daysAgo: 1 },
    { orderCode: "SBR-DEMO-0008", listingKey: "seed-plastik-2", buyerKey: "demo-buyer-bandung", qty: 11, method: "ekspedisi_antarkota", status: "disiapkan", daysAgo: 0.5 },
    { orderCode: "SBR-DEMO-0009", listingKey: "seed-kardus-2", buyerKey: "demo-buyer-surabaya", qty: 7, method: "pickup", status: "dibayar", daysAgo: 0.2 },
    { orderCode: "SBR-DEMO-0010", listingKey: "seed-organik-3", buyerKey: "demo-buyer-semarang", qty: 4, method: "kurir_lokal", status: "dibuat", daysAgo: 0.01 },
  ];

  let seededOrdersCount = 0;
  for (const ord of demoOrders) {
    const exists = await ctx.db
      .query("orders")
      .withIndex("by_orderCode", (q) => q.eq("orderCode", ord.orderCode))
      .unique();
    if (exists) continue;

    const listingId = listingIdsByKey.get(ord.listingKey);
    const buyerId = userIdsByKey.get(ord.buyerKey);
    if (!listingId || !buyerId) continue;

    const listing = await ctx.db.get("listings", listingId);
    const buyer = await ctx.db.get("users", buyerId);
    if (!listing || !buyer) continue;

    const createdAt = Math.round(now - ord.daysAgo * DAY_MS);
    const shippingFee =
      ord.method === "pickup"
        ? 0
        : ord.method === "kurir_lokal"
          ? listing.localShippingFeeIdr
          : listing.intercityShippingFeeIdr ?? 28_000;
    const subtotal = ord.qty * listing.pricePerUnit;

    await ctx.db.insert("orders", {
      orderCode: ord.orderCode,
      requestId: `seed-${ord.orderCode}`,
      listingId: listing._id,
      buyerId: buyer._id,
      sellerId: listing.sellerId,
      listingTitleSnapshot: listing.title,
      categorySnapshot: listing.category,
      unitSnapshot: listing.unit,
      sellerCitySnapshot: listing.city,
      sellerProvinceSnapshot: listing.province,
      qty: ord.qty,
      unitPrice: listing.pricePerUnit,
      subtotal,
      shippingFee,
      total: subtotal + shippingFee,
      deliveryMethod: ord.method,
      buyerCity: buyer.city,
      buyerProvince: buyer.province,
      shippingAddress:
        ord.method === "pickup" ? undefined : `Alamat Demo Pembeli, ${buyer.city}, ${buyer.province}`,
      notes: "Pesanan data simulasi SABER.",
      paymentMode: "demo",
      status: ord.status,
      paymentExpiresAt:
        ord.status === "dibuat" ? now + PAYMENT_TIMEOUT_MS : createdAt + PAYMENT_TIMEOUT_MS,
      createdAt,
      paidAt:
        ["dibayar", "disiapkan", "siap", "selesai"].includes(ord.status)
          ? createdAt + 5 * 60_000
          : undefined,
      preparingAt:
        ["disiapkan", "siap", "selesai"].includes(ord.status)
          ? createdAt + 30 * 60_000
          : undefined,
      readyAt:
        ["siap", "selesai"].includes(ord.status)
          ? createdAt + 2 * HOUR_MS
          : undefined,
      completedAt:
        ord.status === "selesai" ? createdAt + 6 * HOUR_MS : undefined,
      cancelledAt:
        ord.status === "dibatalkan" ? createdAt + 15 * 60_000 : undefined,
      cancelReason: ord.cancelReason,
      isSimulation: true,
    });
    seededOrdersCount += 1;
  }

  return {
    ok: true,
    seededUsers: DEMO_USERS.length,
    seededListings: DEMO_LISTINGS.length,
    seededOrdersAdded: seededOrdersCount,
    demoAccounts: {
      password: DEMO_PASSWORD,
      admin: "admin@saber.id",
      seller: "seller@saber.id",
      buyer: "buyer@saber.id",
    },
  };
}

export const seedDemoData = internalMutation({
  args: {},
  handler: async (ctx) => {
    return await runSeed(ctx);
  },
});

export const resetDemoData = internalMutation({
  args: {
    confirmReset: v.boolean(),
  },
  handler: async (ctx, args) => {
    if (!args.confirmReset) {
      throw new Error("Set confirmReset: true untuk mereset data simulasi.");
    }

    const [orders, listings, logs] = await Promise.all([
      ctx.db.query("orders").collect(),
      ctx.db.query("listings").collect(),
      ctx.db.query("adminLogs").collect(),
    ]);

    for (const o of orders) {
      if (o.isSimulation) await ctx.db.delete("orders", o._id);
    }
    for (const l of listings) {
      if (l.isSimulation) await ctx.db.delete("listings", l._id);
    }
    for (const log of logs) {
      if (log.isSimulation) await ctx.db.delete("adminLogs", log._id);
    }

    return await runSeed(ctx);
  },
});

export const purgeDemoData = internalMutation({
  args: {
    confirmPurge: v.boolean(),
  },
  handler: async (ctx, args) => {
    if (!args.confirmPurge) {
      throw new Error("Set confirmPurge: true untuk menghapus akun & data simulasi dari deployment.");
    }

    let deletedOrders = 0;
    let deletedListings = 0;
    let deletedLogs = 0;
    let deletedUsers = 0;
    let deletedSessions = 0;

    const [orders, listings, logs, users] = await Promise.all([
      ctx.db.query("orders").collect(),
      ctx.db.query("listings").collect(),
      ctx.db.query("adminLogs").collect(),
      ctx.db.query("users").collect(),
    ]);

    for (const o of orders) {
      if (o.isSimulation) {
        await ctx.db.delete("orders", o._id);
        deletedOrders += 1;
      }
    }
    for (const l of listings) {
      if (l.isSimulation) {
        await ctx.db.delete("listings", l._id);
        deletedListings += 1;
      }
    }
    for (const log of logs) {
      if (log.isSimulation) {
        await ctx.db.delete("adminLogs", log._id);
        deletedLogs += 1;
      }
    }

    for (const u of users) {
      if (!u.isDemoAccount) continue;
      const [sessions, profile, verifs, resets, favs, carts, reads] = await Promise.all([
        ctx.db.query("sessions").withIndex("by_user", (q) => q.eq("userId", u._id)).collect(),
        ctx.db.query("sellerProfiles").withIndex("by_user", (q) => q.eq("userId", u._id)).unique(),
        ctx.db.query("emailVerifications").withIndex("by_user", (q) => q.eq("userId", u._id)).collect(),
        ctx.db.query("passwordResets").withIndex("by_user", (q) => q.eq("userId", u._id)).collect(),
        ctx.db.query("favorites").withIndex("by_user", (q) => q.eq("userId", u._id)).collect(),
        ctx.db.query("cartItems").withIndex("by_user", (q) => q.eq("userId", u._id)).collect(),
        ctx.db.query("notificationReads").withIndex("by_user", (q) => q.eq("userId", u._id)).collect(),
      ]);
      for (const s of sessions) {
        await ctx.db.delete("sessions", s._id);
        deletedSessions += 1;
      }
      if (profile) await ctx.db.delete("sellerProfiles", profile._id);
      for (const row of verifs) await ctx.db.delete("emailVerifications", row._id);
      for (const row of resets) await ctx.db.delete("passwordResets", row._id);
      for (const row of favs) await ctx.db.delete("favorites", row._id);
      for (const row of carts) await ctx.db.delete("cartItems", row._id);
      for (const row of reads) await ctx.db.delete("notificationReads", row._id);
      await ctx.db.delete("users", u._id);
      deletedUsers += 1;
    }

    return {
      ok: true,
      deletedUsers,
      deletedSessions,
      deletedListings,
      deletedOrders,
      deletedLogs,
    };
  },
});

export const bootstrapAdmin = internalMutation({
  args: {
    email: v.string(),
    name: v.string(),
    password: v.string(),
    whatsapp: v.optional(v.string()),
    province: v.optional(v.string()),
    city: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);
    const name = cleanRequiredText(args.name, "Nama admin", 100);
    validatePassword(args.password);
    const passwordHash = await hashPassword(args.password);
    const now = Date.now();

    const existing = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", email))
      .unique();

    if (existing) {
      await ctx.db.patch("users", existing._id, {
        name,
        role: "admin",
        status: "active",
        passwordHash,
        emailVerified: true,
        emailVerifiedAt: now,
        onboarded: true,
        isDemoAccount: false,
        demoKey: undefined,
        updatedAt: now,
      });
      return { userId: existing._id, email, updated: true };
    }

    const userId = await ctx.db.insert("users", {
      name,
      email,
      passwordHash,
      role: "admin",
      status: "active",
      province: args.province?.trim() || "DKI Jakarta",
      city: args.city?.trim() || "Jakarta",
      whatsapp: args.whatsapp?.trim() || "081100000000",
      emailVerified: true,
      emailVerifiedAt: now,
      onboarded: true,
      isDemoAccount: false,
      createdAt: now,
      updatedAt: now,
    });
    return { userId, email, updated: false };
  },
});

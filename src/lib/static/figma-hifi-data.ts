import type { MaterialCategory } from "../materials";
import type { MaterialVM, PublicSellerVM } from "../../types/domain";

export const DETAIL_PREVIEW_SLUG = "pratinjau";

export type DetailMaterialView = Pick<
  MaterialVM,
  | "id"
  | "sellerId"
  | "sellerName"
  | "name"
  | "description"
  | "category"
  | "subtype"
  | "imageUrls"
  | "quantity"
  | "unit"
  | "pricePerUnit"
  | "minimumOrder"
  | "city"
  | "availableHours"
  | "deliveryMethods"
  | "status"
  | "characteristics"
  | "generatedAt"
  | "expiresAt"
  | "createdAt"
  | "conditionNote"
  | "canPurchase"
  | "reviewerReport"
  | "soldCount"
  | "averageRating"
  | "reviewCount"
>;

export const STATIC_PREVIEW_MATERIAL: DetailMaterialView = {
  id: DETAIL_PREVIEW_SLUG,
  sellerId: "seller-pratinjau",
  sellerName: "Mebel Jati Lestari",
  name: "Sisa Potongan Kayu Jati Belanda & Mahoni Kering",
  description:
    "Material ini berasal dari sisa proses produksi furnitur yang masih memiliki nilai guna. Potongan kayu telah melalui proses pengeringan dan dapat dimanfaatkan kembali sebagai bahan baku berbagai produk kreatif.",
  category: "wood",
  subtype: "Jati Belanda & Mahoni",
  imageUrls: [
    "/images/detail/sample-wood-1.jpg",
    "/images/detail/sample-wood-2.png",
    "/images/detail/sample-wood-3.png",
  ],
  quantity: 30,
  unit: "ikat (5 kg)",
  pricePerUnit: 22000,
  minimumOrder: 1,
  city: "Jepara, Jawa Tengah",
  availableHours: "08.00-17.00 WIB",
  generatedAt: Date.UTC(2026, 11, 10, 8, 0, 0),
  expiresAt: Date.UTC(2027, 0, 10, 9, 0, 0),
  conditionNote: "Kering",
  characteristics: "dry_durable",
  deliveryMethods: ["intercity_expedition", "pickup"],
  status: "published",
  canPurchase: false,
  createdAt: Date.UTC(2026, 11, 10, 9, 0, 0),
  soldCount: 132,
  averageRating: 4.9,
  reviewCount: 28,
};

export const STATIC_PREVIEW_SELLER: PublicSellerVM = {
  id: "seller-pratinjau",
  businessName: "Mebel Jati Lestari",
  businessType: "UMKM Furnitur",
  province: "Jawa Tengah",
  city: "Jepara, Jawa Tengah",
  operationalHours: "08.00-17.00 WIB",
  description: "Pengrajin furnitur lokal Jepara yang menyalurkan potongan kayu kering layak pakai.",
  verifiedBadge: true,
  activeListingsCount: 6,
  completedOrdersCount: 132,
  successRatePercent: 95,
  averageRating: 4.9,
  reviewCount: 28,
  joinedAt: Date.UTC(2025, 0, 15),
};

export type UpcyclingProductIdea = {
  id: string;
  title: string;
  difficulty: "Mudah" | "Sedang";
  description: string;
  image: string;
  imagePrompt?: string;
  guideSubtitle: string;
  steps: ReadonlyArray<{
    title: string;
    detail: string;
  }>;
  tools: readonly string[];
  estimatedTime: string;
  timeNote: string;
};

export type UpcyclingCategoryPreset = {
  category: MaterialCategory;
  categoryLabel: string;
  defaultName: string;
  defaultQuantity: string;
  defaultCondition: string;
  defaultPhoto: string;
  defaultFileName: string;
  analysisSummary: string;
  materialType: string;
  characteristics: string;
  potential: string;
  recommendationsSubtitle: string;
  ideas: readonly UpcyclingProductIdea[];
};

export const UPCYCLING_CATEGORY_PRESETS: Record<MaterialCategory, UpcyclingCategoryPreset> = {
  wood: {
    category: "wood",
    categoryLabel: "Kayu & Mebel",
    defaultName: "Sisa Potongan Kayu Jati Belanda & Mahoni",
    defaultQuantity: "1 ikat (5 kg)",
    defaultCondition: "Kering",
    defaultPhoto: "/images/detail/sample-wood-2.png",
    defaultFileName: "potongan-kayu.jpg",
    analysisSummary:
      "Potongan kayu jati Belanda dan mahoni yang kering cocok untuk kerajinan dan furnitur kecil. Pilih bagian yang tidak retak, lalu amplas permukaannya sebelum dirakit.",
    materialType: "Kayu jati Belanda & mahoni",
    characteristics: "Kering, ukuran bervariasi",
    potential: "Dekorasi & furnitur kecil",
    recommendationsSubtitle: "Tiga ide untuk mengubah potongan kayu menjadi benda yang berguna.",
    ideas: [
      {
        id: "nampan-kayu",
        title: "Nampan Kayu",
        difficulty: "Mudah",
        description:
          "Satukan bilah kayu menjadi nampan kecil untuk cangkir atau barang sehari-hari.",
        image: "/images/upcycling/idea-nampan-kayu.png",
        guideSubtitle: "Panduan membuat nampan kayu dari potongan jati Belanda dan mahoni.",
        steps: [
          {
            title: "Pilah dan ukur kayu",
            detail:
              "Pilih bilah yang lurus dan tidak retak. Tandai ukuran alas dan bingkai nampan.",
          },
          {
            title: "Potong dan amplas",
            detail:
              "Potong kayu sesuai tanda, lalu amplas permukaan dan tepinya hingga halus.",
          },
          {
            title: "Rakit alas dan bingkai",
            detail:
              "Susun bilah alas, rekatkan dengan lem kayu, lalu jepit. Pasang bingkai setelah alas kokoh.",
          },
          {
            title: "Lapisi dan keringkan",
            detail:
              "Bersihkan debu, lalu oleskan pelapis kayu. Tunggu sampai pelapis kering sesuai petunjuk produk.",
          },
        ],
        tools: [
          "Meteran dan pensil",
          "Gergaji tangan dan amplas",
          "Lem kayu dan klem",
          "Kuas dan pelapis kayu",
        ],
        estimatedTime: "60-90 menit pengerjaan",
        timeNote: "Belum termasuk waktu pengeringan lem dan pelapis.",
      },
      {
        id: "tatakan-gelas",
        title: "Tatakan Gelas",
        difficulty: "Mudah",
        description:
          "Gunakan potongan pendek untuk membuat satu set tatakan yang menonjolkan serat kayu.",
        image: "/images/upcycling/idea-tatakan-gelas.png",
        guideSubtitle: "Panduan membuat satu set tatakan gelas dari bilah kayu pendek.",
        steps: [
          {
            title: "Pilih motif serat kayu",
            detail:
              "Kelompokkan potongan pendek berketebalan sama agar permukaan tatakan rata dan serasi.",
          },
          {
            title: "Potong ukuran 10x10 cm",
            detail:
              "Ukur persegi seragam lalu potong rapi. Bulatkan sudut tipis agar nyaman dipegang.",
          },
          {
            title: "Amplas bertahap",
            detail:
              "Haluskan dari amplas kasar ke halus (grid 120 hingga 320) sampai serat terasa lembut.",
          },
          {
            title: "Lapis tahan air",
            detail:
              "Oleskan minyak kayu atau vernis matte tipis merata supaya tahan tetesan minuman.",
          },
        ],
        tools: [
          "Penggaris siku dan pensil",
          "Gergaji tangan",
          "Amplas grid 120 dan 320",
          "Kain lap dan minyak kayu",
        ],
        estimatedTime: "45-60 menit pengerjaan",
        timeNote: "Belum termasuk waktu kering pelapis tahan air.",
      },
      {
        id: "rak-dinding-mini",
        title: "Rak Dinding Mini",
        difficulty: "Sedang",
        description:
          "Rakit potongan yang lebih panjang menjadi rak kecil untuk buku atau tanaman.",
        image: "/images/upcycling/idea-rak-dinding-mini.png",
        guideSubtitle: "Panduan merakit rak dinding mini dari potongan kayu panjang.",
        steps: [
          {
            title: "Seleksi papan panjang",
            detail:
              "Pilih papan utama terkokoh tanpa retak memanjang beserta dua potongan penyangga bawah.",
          },
          {
            title: "Potong dan ratakan tepi",
            detail:
              "Samakan lebar papan rak dan penyangga, kemudian amplas seluruh permukaan hingga mulus.",
          },
          {
            title: "Sambung papan dan penyangga",
            detail:
              "Rekatkan penyangga dengan lem kayu lalu perkuat memakai sekrup agar aman menahan beban.",
          },
          {
            title: "Finishing dan pasang braket",
            detail:
              "Oleskan pelapis kayu alami, keringkan penuh, lalu pasang gantungan dinding di bagian belakang.",
          },
        ],
        tools: [
          "Meteran dan waterpass",
          "Gergaji tangan dan bor obeng",
          "Sekrup kayu dan lem kayu",
          "Amplas dan pelapis kayu",
        ],
        estimatedTime: "90-120 menit pengerjaan",
        timeNote: "Gunakan fischer dinding yang sesuai beban rak.",
      },
    ],
  },
  textile: {
    category: "textile",
    categoryLabel: "Kain & Tekstil",
    defaultName: "Sisa Kain Perca Katun & Linen Konveksi",
    defaultQuantity: "3 kg",
    defaultCondition: "Bersih",
    defaultPhoto: "/images/home/cat-textile.jpg",
    defaultFileName: "kain-perca.jpg",
    analysisSummary:
      "Potongan kain perca katun dan linen yang bersih ideal untuk aksesori jahit, patchwork, dan tas belanja ringan. Kelompokkan berdasarkan warna dan ketebalan sebelum dipotong.",
    materialType: "Kain perca katun & linen",
    characteristics: "Bersih, motif dan ukuran beragam",
    potential: "Aksesori jahit & tas patchwork",
    recommendationsSubtitle: "Tiga ide untuk mengubah potongan kain perca menjadi produk siap pakai.",
    ideas: [
      {
        id: "tote-bag-patchwork",
        title: "Tas Belanja Patchwork",
        difficulty: "Sedang",
        description:
          "Gabungkan potongan kain perca berbeda motif menjadi tas belanja harian yang kuat.",
        image: "/images/home/cat-textile.jpg",
        guideSubtitle: "Panduan menjahit tas belanja patchwork dari sisa kain konveksi.",
        steps: [
          {
            title: "Pilah warna dan setrika",
            detail: "Kelompokkan potongan kain senada lalu setrika agar permukaan rata saat dipola.",
          },
          {
            title: "Potong panel kotak",
            detail: "Potong kain menjadi beberapa kotak ukuran sama untuk membentuk pola depan dan belakang.",
          },
          {
            title: "Jahit sambungan panel",
            detail: "Sambungkan kotak kain menjadi dua lembar badan tas, lalu jahit sisi kiri, kanan, dan alas.",
          },
          {
            title: "Pasang tali pegangan",
            detail: "Lipat tepi atas tas, jahit rapi, dan pasang tali selempang atau pegangan bahu.",
          },
        ],
        tools: [
          "Gunting kain dan meteran",
          "Mesin jahit atau jarum tangan",
          "Benang katun dan jarum pentul",
          "Setrika",
        ],
        estimatedTime: "75-100 menit pengerjaan",
        timeNote: "Gunakan kampuh rangkap agar tas kuat menahan beban belanja.",
      },
      {
        id: "ikat-rambut-scrunchie",
        title: "Scrunchie Kain Perca",
        difficulty: "Mudah",
        description:
          "Manfaatkan potongan memanjang kecil menjadi ikat rambut lembut bernilai jual tinggi.",
        image: "/images/home/cat-textile.jpg",
        guideSubtitle: "Panduan membuat ikat rambut scrunchie dari kain perca memanjang.",
        steps: [
          {
            title: "Potong strip kain",
            detail: "Siapkan strip kain berukuran sekitar 10x45 cm dan karet elastis sepanjang 18 cm.",
          },
          {
            title: "Jahit tabung kain",
            detail: "Lipat memanjang dengan sisi bagus di dalam, jahit sepanjang sisi terbuka lalu balik.",
          },
          {
            title: "Masukkan karet elastis",
            detail: "Tarik karet memakai peniti ke dalam tabung kain lalu ikat kuat kedua ujung karet.",
          },
          {
            title: "Tutup celah jahitan",
            detail: "Lipat ujung kain saling masuk dan jahit tindas rapi menutup celah akhir.",
          },
        ],
        tools: ["Gunting kain", "Peniti pengait", "Karet elastis", "Jarum dan benang jahit"],
        estimatedTime: "20-30 menit pengerjaan",
        timeNote: "Cocok diproduksi dalam paket isi 3 sampai 5 warna.",
      },
      {
        id: "tatakan-meja-perca",
        title: "Coaster Kain Lapis",
        difficulty: "Mudah",
        description:
          "Tumpuk beberapa lapis kain katun sisa untuk alas gelas dan mangkuk yang menyerap air.",
        image: "/images/home/cat-textile.jpg",
        guideSubtitle: "Panduan membuat alas gelas kain lapis dari sisa kain katun.",
        steps: [
          {
            title: "Buat pola persegi 11 cm",
            detail: "Potong dua lembar kain utama dan dua lembar kain tipis sebagai lapisan penyerap tengah.",
          },
          {
            title: "Susun tumpukan kain",
            detail: "Tumpuk kain utama saling berhadapan dengan lapisan tengah di sisi bawah.",
          },
          {
            title: "Jahit keliling dan balik",
            detail: "Jahit keliling menyisakan celah 3 cm, balik ke sisi luar, lalu rapikan sudut.",
          },
          {
            title: "Jahit tindas tepi",
            detail: "Setrika rata kemudian jahit tindas 5 mm dari tepi agar bentuk tetap kokoh dicuci.",
          },
        ],
        tools: ["Gunting kain", "Penggaris dan kapur kain", "Jarum dan benang", "Setrika"],
        estimatedTime: "30-40 menit pengerjaan",
        timeNote: "Dapat dicuci ulang dan cepat kering.",
      },
    ],
  },
  plastic: {
    category: "plastic",
    categoryLabel: "Plastik",
    defaultName: "Botol & Kemasan Plastik Bersih Terpilah",
    defaultQuantity: "5 kg",
    defaultCondition: "Bersih",
    defaultPhoto: "/images/home/cat-plastic.jpg",
    defaultFileName: "plastik-bersih.jpg",
    analysisSummary:
      "Plastik bersih tanpa sisa kimia cocok diolah secara mekanis menjadi wadah tanaman, organizer meja, atau bahan baku cacahan. Hindari pemanasan terbuka tanpa ventilasi aman.",
    materialType: "Plastik PET / HDPE bersih",
    characteristics: "Bersih, ringan, tahan air",
    potential: "Wadah tanam & organizer ruang",
    recommendationsSubtitle: "Tiga ide pengolahan mekanis aman untuk material plastik bersih.",
    ideas: [
      {
        id: "pot-tanaman-gantung",
        title: "Pot Tanaman Gantung",
        difficulty: "Mudah",
        description:
          "Ubah botol plastik bersih menjadi pot tanaman hias gantung untuk teras atau balkon.",
        image: "/images/home/cat-plastic.jpg",
        guideSubtitle: "Panduan membuat pot tanaman gantung dengan pemotongan mekanis aman.",
        steps: [
          {
            title: "Cuci dan keringkan botol",
            detail: "Pastikan botol bebas label lem dan sisa cairan sebelum ditandai garis potong.",
          },
          {
            title: "Potong dan haluskan tepi",
            detail: "Potong sesuai tinggi pot lalu lindungi tepi dengan selotip kain atau amplas halus.",
          },
          {
            title: "Buat lubang drainase",
            detail: "Lubangi dasar botol memakai pelubang tangan agar air siraman tidak menggenang.",
          },
          {
            title: "Pasang tali gantung",
            detail: "Buat dua lubang di sisi atas dan ikat tali rami atau paracord secara seimbang.",
          },
        ],
        tools: ["Cutter dan gunting kuat", "Pelubang tangan", "Spidol dan penggaris", "Tali gantung"],
        estimatedTime: "30-45 menit pengerjaan",
        timeNote: "Jangan membakar plastik; gunakan potongan mekanis saja.",
      },
      {
        id: "organizer-meja",
        title: "Organizer Alat Tulis",
        difficulty: "Mudah",
        description:
          "Susun beberapa wadah plastik pendek berbalut tali rami menjadi tempat alat tulis rapi.",
        image: "/images/home/cat-plastic.jpg",
        guideSubtitle: "Panduan menyusun organizer meja dari potongan botol plastik bersih.",
        steps: [
          {
            title: "Potong 3 tinggi berbeda",
            detail: "Siapkan tiga bagian bawah botol dengan ketinggian bertingkat untuk pensil dan klip.",
          },
          {
            title: "Rapikan bibir potongan",
            detail: "Pastikan tidak ada tepi tajam dengan menghaluskan pinggiran atau melapisi pita kain.",
          },
          {
            title: "Balut dengan tali rami",
            detail: "Lilitkan tali goni di bagian luar wadah memakai lem serbaguna secara merata.",
          },
          {
            title: "Satukan di alas kokoh",
            detail: "Tempelkan ketiga wadah di atas alas karton tebal atau kayu tipis agar stabil.",
          },
        ],
        tools: ["Gunting kuat", "Lem tembak / serbaguna", "Tali rami", "Penggaris"],
        estimatedTime: "45-60 menit pengerjaan",
        timeNote: "Tunggu lem benar-benar dingin sebelum digunakan.",
      },
      {
        id: "wadah-penyimpanan-kebun",
        title: "Sekop & Wadah Bibit",
        difficulty: "Sedang",
        description:
          "Manfaatkan jerigen HDPE bersih non-B3 menjadi sekop tanah ringan dan wadah bibit.",
        image: "/images/home/cat-plastic.jpg",
        guideSubtitle: "Panduan membuat sekop kebun dari wadah plastik HDPE bersih non-B3.",
        steps: [
          {
            title: "Verifikasi riwayat wadah",
            detail: "Pastikan wadah bukan bekas bahan kimia berbahaya, oli, atau pestisida.",
          },
          {
            title: "Gambar pola sekop",
            detail: "Tandai garis diagonal di sisi berlawanan gagang dengan spidol permanen.",
          },
          {
            title: "Potong mengikuti garis",
            detail: "Potong perlahan mengikuti garis lengkung lalu rapikan sisa serabut plastik.",
          },
          {
            title: "Uji ketebalan pegangan",
            detail: "Pastikan gagang nyaman digenggam dan tepi mulut sekop mulus.",
          },
        ],
        tools: ["Spidol permanen", "Cutter tajam dan sarung tangan", "Gunting seng/kuat", "Amplas halus"],
        estimatedTime: "30-40 menit pengerjaan",
        timeNote: "Hanya untuk kemasan non-B3 yang sudah bersih.",
      },
    ],
  },
  paper: {
    category: "paper",
    categoryLabel: "Kardus & Kertas",
    defaultName: "Kardus Karton Bergelombang Kering",
    defaultQuantity: "10 kg",
    defaultCondition: "Kering",
    defaultPhoto: "/images/home/cat-paper.jpg",
    defaultFileName: "kardus-karton.jpg",
    analysisSummary:
      "Kardus karton kering berlapis ganda memiliki kekakuan baik untuk kotak penyimpanan, sekat laci, dan kemasan pelindung ulang tanpa proses kimia berat.",
    materialType: "Kardus bergelombang kering",
    characteristics: "Kering, tebal, mudah dipotong",
    potential: "Kotak arsip & sekat organizer",
    recommendationsSubtitle: "Tiga ide mengubah kardus bekas gudang menjadi perlengkapan ruang kerja.",
    ideas: [
      {
        id: "kotak-arsip-meja",
        title: "Kotak Arsip Meja",
        difficulty: "Mudah",
        description:
          "Bentuk lembaran kardus tebal menjadi tempat majalah dan dokumen yang kokoh.",
        image: "/images/home/cat-paper.jpg",
        guideSubtitle: "Panduan membuat kotak arsip meja dari lembaran kardus kering.",
        steps: [
          {
            title: "Ukur dan buat pola",
            detail: "Gambar pola sisi kiri, kanan, punggung, alas, dan bagian depan rendah di atas kardus.",
          },
          {
            title: "Potong dengan penggaris besi",
            detail: "Gunakan cutter tajam dan alas potong agar garis lurus serta rapi.",
          },
          {
            title: "Rekatkan sambungan",
            detail: "Gabungkan panel memakai lem putih dan lakban kertas di bagian dalam sudut.",
          },
          {
            title: "Lapisi kertas kraft",
            detail: "Bungkus bagian luar dengan kertas kraft polos agar tampilan seragam dan bersih.",
          },
        ],
        tools: ["Cutter dan alas potong", "Penggaris besi dan pensil", "Lem putih PVA", "Lakban kertas"],
        estimatedTime: "45-60 menit pengerjaan",
        timeNote: "Tekan sambungan dengan buku tebal saat lem mengering.",
      },
      {
        id: "sekat-laci-modular",
        title: "Sekat Laci Modular",
        difficulty: "Mudah",
        description:
          "Buat pembatas laci sistem kait silang tanpa paku untuk merapikan perlengkapan kerja.",
        image: "/images/home/cat-paper.jpg",
        guideSubtitle: "Panduan merakit sekat laci modular berpola kait silang.",
        steps: [
          {
            title: "Ukur dimensi dalam laci",
            detail: "Catat panjang, lebar, dan tinggi bagian dalam laci sebagai patokan potongan.",
          },
          {
            title: "Potong bilah pembatas",
            detail: "Siapkan bilah memanjang dan melintang, lalu buat celah setengah tinggi di titik temu.",
          },
          {
            title: "Pasang kait silang",
            detail: "Selipkan bilah saling mengunci hingga membentuk kotak-kotak rapi.",
          },
          {
            title: "Perkuat tepi atas",
            detail: "Rekatkan selotip kertas di bibir atas bilah agar tidak mudah terkelupas.",
          },
        ],
        tools: ["Meteran", "Cutter dan penggaris", "Pensil", "Lakban kertas"],
        estimatedTime: "30-45 menit pengerjaan",
        timeNote: "Gunakan kardus double-wall agar sekat lebih tegak.",
      },
      {
        id: "pelindung-kemasan-umkm",
        title: "Bantalan Kemasan Ulang",
        difficulty: "Sedang",
        description:
          "Potong dan lipat kardus bergelombang menjadi pelindung sudut paket pengiriman UMKM.",
        image: "/images/home/cat-paper.jpg",
        guideSubtitle: "Panduan membuat bantalan pelindung pengiriman ramah lingkungan.",
        steps: [
          {
            title: "Bersihkan lakban lama",
            detail: "Lepaskan sisa stiker atau lakban plastik agar kardus bersih dan mudah dilipat.",
          },
          {
            title: "Buat garis tekuk sejajar",
            detail: "Gores ringan sejajar alur gelombang dengan jarak 3 cm untuk kelenturan.",
          },
          {
            title: "Bentuk pelindung sudut",
            detail: "Lipat potongan membentuk huruf L atau gulungan penyangga ruang kosong paket.",
          },
          {
            title: "Ikat siap pakai",
            detail: "Kelompokkan per ukuran lalu simpan di tempat kering untuk kebutuhan packing.",
          },
        ],
        tools: ["Cutter", "Penggaris", "Alat tekuk tumpul", "Tali kertas"],
        estimatedTime: "40-50 menit pengerjaan",
        timeNote: "Simpan di area kering agar tidak lembap atau berjamur.",
      },
    ],
  },
  organic: {
    category: "organic",
    categoryLabel: "Organik",
    defaultName: "Ampas Kopi & Sisa Organik Non-Konsumsi",
    defaultQuantity: "4 kg",
    defaultCondition: "Segar",
    defaultPhoto: "/images/home/cat-organic.jpg",
    defaultFileName: "bahan-organik.jpg",
    analysisSummary:
      "Bahan organik non-konsumsi seperti ampas kopi dan kulit buah segar cocok untuk kompos aerobik, media tanam, atau penyerap bau alami. Pastikan pengolahan dilakukan segera sebelum membusuk.",
    materialType: "Organik non-konsumsi (ampas / nabati)",
    characteristics: "Lembap alami, perlu olah cepat",
    potential: "Kompos & media tanam lokal",
    recommendationsSubtitle: "Tiga ide pengolahan aman non-pangan untuk bahan organik segar.",
    ideas: [
      {
        id: "kompos-aerobik",
        title: "Kompos Kebun Aerobik",
        difficulty: "Mudah",
        description:
          "Campurkan bahan organik kaya nitrogen dengan daun kering menjadi kompos subur.",
        image: "/images/home/cat-organic.jpg",
        guideSubtitle: "Panduan mengolah bahan organik segar menjadi kompos aerobik non-pangan.",
        steps: [
          {
            title: "Cacah bahan lebih kecil",
            detail: "Potong kulit buah atau sisa nabati agar proses penguraian berlangsung lebih cepat.",
          },
          {
            title: "Campur bahan cokelat kering",
            detail: "Padukan 1 bagian bahan basah dengan 2 bagian daun kering atau sekam agar tidak berbau.",
          },
          {
            title: "Masukkan ke komposter berlubang",
            detail: "Simpan di wadah berventilasi baik serta jaga kelembapan seperti spons peras.",
          },
          {
            title: "Aduk rutin tiap 3 hari",
            detail: "Balik tumpukan secara berkala hingga tekstur berubah gembur kecokelatan.",
          },
        ],
        tools: ["Wadah komposter berlubang", "Sekop kecil", "Sarung tangan kebun", "Daun kering / sekam"],
        estimatedTime: "30 menit persiapan awal",
        timeNote: "Bukan untuk konsumsi manusia; panen kompos dalam 4-6 minggu.",
      },
      {
        id: "penyerap-bau-kopi",
        title: "Penyerap Bau Alami",
        difficulty: "Mudah",
        description:
          "Keringkan ampas kopi hingga tuntas lalu kemas di kantong kain tipis untuk lemari atau sepatu.",
        image: "/images/home/cat-organic.jpg",
        guideSubtitle: "Panduan mengeringkan ampas kopi menjadi penyerap bau alami.",
        steps: [
          {
            title: "Ratakan ampas tipis",
            detail: "Sebarkan ampas kopi tipis di nampan lebar agar cepat kering merata.",
          },
          {
            title: "Jemur hingga kering total",
            detail: "Pastikan tidak ada kelembapan tersisa untuk mencegah pertumbuhan jamur.",
          },
          {
            title: "Isi ke kantong kain tipis",
            detail: "Masukkan 3-4 sendok ampas kering ke kantong kain katun atau kasa bersih.",
          },
          {
            title: "Ikat dan tempatkan",
            detail: "Ikat rapat mulut kantong lalu letakkan di rak sepatu atau sudut lemari.",
          },
        ],
        tools: ["Nampan jemur", "Sendok", "Kantong kain tipis", "Tali ikat"],
        estimatedTime: "25 menit pengemasan",
        timeNote: "Belum termasuk waktu penjemuran 1-2 hari hingga benar-benar kering.",
      },
      {
        id: "campuran-media-tanam",
        title: "Campuran Media Tanam",
        difficulty: "Sedang",
        description:
          "Keringkan dan kombinasikan ampas organik dengan tanah serta sekam untuk pot hias.",
        image: "/images/home/cat-organic.jpg",
        guideSubtitle: "Panduan membuat campuran media tanam kaya unsur organik.",
        steps: [
          {
            title: "Keringkan dan ayak halus",
            detail: "Pastikan bahan organik sudah terurai atau kering tanpa bau menyengat.",
          },
          {
            title: "Takar proporsi seimbang",
            detail: "Campurkan maksimal 20% bahan organik kering bersama tanah gembur dan sekam bakar.",
          },
          {
            title: "Aduk merata",
            detail: "Pastikan tidak ada gumpalan basah agar akar tanaman tetap mendapat sirkulasi udara.",
          },
          {
            title: "Diamkan sebelum tanam",
            detail: "Istirahatkan media selama 5-7 hari di tempat teduh sebelum dipindahkan ke pot.",
          },
        ],
        tools: ["Ember campur", "Sekop tangan", "Sarung tangan", "Sekam bakar dan tanah"],
        estimatedTime: "40-50 menit pengerjaan",
        timeNote: "Khusus untuk keperluan tanaman hias dan kebun, bukan pangan.",
      },
    ],
  },
};

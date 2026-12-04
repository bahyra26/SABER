import { suitabilityRules, type SuitabilityRules } from "../material-suitability";
import type { Recipe } from "./types";

export const knowledgeBaseVersion = "sisa-upcycling-kb-v1";
export const upcyclingRules: SuitabilityRules = {
  ...suitabilityRules,
  version: "sisa-suitability-v1-upcycling-v1",
  profiles: {
    ...suitabilityRules.profiles,
    plastic_cold_craft: {
      ...suitabilityRules.profiles.plastic_shredding,
      subtypes: ["pet"],
      conditions: [
        { label: "physical_damage", whenObserved: 0, incompatible: true, reason: "Gunakan botol yang utuh." },
        { label: "visible_stains", whenObserved: 0, incompatible: true, reason: "Gunakan botol tanpa noda yang terlihat." },
      ],
      constraints: ["Gunakan PET beridentitas jelas dengan riwayat pemakaian biasa. Proses tanpa panas."],
    },
  },
};

const compostGuide = "https://www.epa.gov/recycle/composting-home";
const recyclingGuide = "https://www.epa.gov/recycle/how-do-i-recycle-common-recyclables";

type Entry = Pick<Recipe, "id" | "productName" | "description" | "stockRequirement" | "tools" |
  "additionalMaterials" | "steps">;

function textile(entry: Entry, options: Partial<Pick<Recipe, "difficulty" | "intendedUse" | "activeMinutes" |
  "minimum" | "disqualifyingConditions" | "yieldUnit" | "processes">> = {}): Recipe {
  return {
    ...entry, ...options, category: "textile", subtypes: null, version: knowledgeBaseVersion,
    intendedUse: options.intendedUse ?? "textile_craft", difficulty: options.difficulty ?? "beginner",
    minimum: options.minimum ?? { value: 0.1, unit: "kg" },
    disqualifyingConditions: options.disqualifyingConditions ?? ["suspected_mold", "visible_stains"],
    activeMinutes: options.activeMinutes ?? null, yieldUnit: options.yieldUnit ?? "pcs",
    processes: options.processes ?? ["cutting", "sewing"],
    constraints: ["Sortir berdasarkan jenis kain, ketebalan, dan ukuran yang bisa dipakai."],
    safety: ["Hentikan proses bila ada dugaan kontaminasi. Periksa sisa jarum atau benda tajam sebelum menangani kain."],
    provenance: { basis: "Konsep kerajinan atau penyortiran SisaJadi. Minimum adalah asumsi batch uji.", references: [] },
    verification: "provisional",
  };
}

function wood(entry: Entry, furniture = false): Recipe {
  return {
    ...entry, category: "wood", subtypes: null, version: knowledgeBaseVersion, verification: "provisional",
    intendedUse: furniture ? "wood_furniture" : "wood_non_structural_craft",
    minimum: { value: 1, unit: "pcs" }, difficulty: "intermediate", activeMinutes: null,
    processes: ["sanding", "gluing"],
    disqualifyingConditions: ["visible_decay", "suspected_mold"], yieldUnit: "pcs",
    constraints: ["Hanya untuk barang dekoratif nonstruktural. Periksa ukuran, retak, dan bagian yang masih utuh."],
    safety: ["Pakai perlindungan mata dan kendalikan debu saat mengerjakan kayu. Hindari kayu berperlakuan kimia."],
    provenance: { basis: "Konsep kerajinan SisaJadi. Satu potong layak adalah asumsi awal, tanpa asumsi hasil jadi.", references: [] },
  };
}

function feedstock(polymer: string, form: string): Recipe {
  return {
    id: `recycle-${polymer}`, productName: `Bahan baku daur ulang ${polymer.toUpperCase()}`,
    description: `Lot ${form} yang disortir untuk pengolah resin tersebut.`,
    category: "plastic", subtypes: [polymer], intendedUse: "plastic_shredding", verification: "provisional",
    version: knowledgeBaseVersion, minimum: { value: 1, unit: "kg" }, yieldUnit: "kg", difficulty: "beginner",
    stockRequirement: "Pengolah mengonfirmasi resin, bentuk barang, tingkat kebersihan, dan berat minimum lot ini.",
    disqualifyingConditions: ["suspected_mold"], activeMinutes: null, tools: [], additionalMaterials: ["Wadah sortir"],
    processes: ["sorting"],
    steps: ["Pisahkan menurut kode resin yang dikonfirmasi.", "Siapkan lot sesuai spesifikasi penerima."],
    constraints: ["Pencacahan dilakukan oleh pengolah yang menerima lot ini."],
    safety: ["Jauhkan plastik dengan riwayat bahan berbahaya. Jangan panaskan atau lelehkan material."],
    provenance: { basis: "Panduan EPA mendukung konfirmasi penerimaan. Minimum 1 kg adalah asumsi penyaringan awal.",
      references: [recyclingGuide] },
  };
}

function plasticCraft(entry: Entry): Recipe {
  return {
    ...entry, category: "plastic", subtypes: ["pet"], intendedUse: "plastic_cold_craft",
    processes: ["cutting"],
    minimum: { value: 1, unit: "pcs" }, difficulty: "intermediate", activeMinutes: null,
    disqualifyingConditions: ["physical_damage", "visible_stains", "suspected_mold"], yieldUnit: "pcs",
    constraints: ["Untuk penggunaan nonpangan di dalam ruangan. Gunakan proses dingin."],
    safety: ["Pegang botol dengan stabil saat dipotong. Tutup tepi potongan sebelum digunakan."],
    provenance: { basis: "Konsep kerajinan SisaJadi. Satu botol utuh adalah minimum rancangan.", references: [] },
    verification: "provisional", version: knowledgeBaseVersion,
  };
}

function organic(entry: Entry, subtypes: string[], process: "composting" | "vermicomposting" = "composting"): Recipe {
  return {
    ...entry, category: "organic", subtypes, intendedUse: "composting",
    difficulty: process === "composting" ? "beginner" : "intermediate", processes: ["sorting", process],
    minimum: { value: 0.25, unit: "kg" }, disqualifyingConditions: [], activeMinutes: null, yieldUnit: "kg",
    constraints: ["Untuk sistem pengomposan yang sudah disiapkan. Pantau kondisi sesuai panduan sistem."],
    safety: ["Gunakan input nabati yang sumbernya diketahui dan bebas dari dugaan kontaminasi.",
      "Jauhkan bahan berpenyakit, limbah hewan, minyak dan bahan tercemar dari resep ini."],
    provenance: { basis: "EPA mendukung kategori bahan dan jalur pengolahan. Minimum 0,25 kg adalah asumsi penyaringan.",
      references: [compostGuide] },
    verification: "provisional", version: knowledgeBaseVersion,
  };
}

export const knowledgeBase: readonly Recipe[] = [
  textile({
    id: "patchwork-tote", productName: "Tas jinjing patchwork", description: "Tas untuk barang ringan dari panel kain sisa.",
    stockRequirement: "Potongan kain tenun rapat, cukup kuat untuk dijahit menjadi dua panel tas dan pegangan.",
    tools: ["gunting kain", "mesin jahit", "penggaris"], additionalMaterials: ["Benang", "Kain pelapis", "Tali pegangan"],
    steps: ["Susun potongan menjadi panel.", "Jahit panel, pelapis dan pegangan.", "Periksa jahitan untuk beban ringan."],
  }, { difficulty: "intermediate", minimum: { value: .25, unit: "kg" } }),
  textile({
    id: "patchwork-pouch", productName: "Dompet patchwork", description: "Kantong ritsleting untuk barang kecil.",
    stockRequirement: "Kain yang dapat dijahit menjadi dua panel dengan kelonggaran jahitan.",
    tools: ["gunting kain", "mesin jahit"], additionalMaterials: ["Benang", "Ritsleting", "Kain pelapis"],
    steps: ["Susun kain untuk bagian luar.", "Pasang ritsleting dan pelapis.", "Uji buka-tutup."],
  }, { difficulty: "intermediate" }),
  textile({
    id: "fabric-coaster", productName: "Alas gelas kain", description: "Alas dekoratif untuk gelas dingin.",
    stockRequirement: "Kain yang bisa disusun menjadi alas rata dan tidak luntur pada pemakaian yang direncanakan.",
    tools: ["gunting kain", "jarum jahit"], additionalMaterials: ["Benang", "Kain lapis"],
    steps: ["Potong lapis dengan ukuran seragam.", "Jahit keliling.", "Periksa agar alas rata."],
  }, { activeMinutes: { min: 15, max: 45 } }),
  textile({
    id: "rag-rug", productName: "Keset anyaman kain", description: "Keset dekoratif dari strip sisa kain.",
    stockRequirement: "Kain dapat dipotong menjadi strip panjang yang tidak mudah rontok.",
    tools: ["gunting kain", "jarum jahit"], additionalMaterials: ["Benang kuat", "Lapisan antiselip"],
    steps: ["Potong dan kelompokkan strip.", "Anyam lalu ikat atau jahit sambungan.", "Pasang lapisan antiselip."],
  }, { difficulty: "intermediate", minimum: { value: .5, unit: "kg" } }),
  textile({
    id: "cushion-cover", productName: "Sarung bantal dekoratif", description: "Sarung lepas-pasang dari panel kain sisa.",
    stockRequirement: "Kain cukup besar atau dapat disambung untuk menutup bantal yang sudah diukur.",
    tools: ["gunting kain", "mesin jahit", "penggaris"], additionalMaterials: ["Benang"],
    steps: ["Ukur bantal dan susun panel.", "Jahit dengan penutup lipat.", "Periksa kesesuaian ukuran."],
  }, { difficulty: "intermediate", minimum: { value: .25, unit: "kg" } }),
  textile({
    id: "fabric-organizer", productName: "Organizer kain meja", description: "Kantong-kantong kain untuk barang ringan di meja.",
    stockRequirement: "Potongan yang cukup kaku untuk panel dasar dan cukup lebar untuk kantong.",
    tools: ["gunting kain", "mesin jahit"], additionalMaterials: ["Benang", "Kain penguat"],
    steps: ["Susun panel dasar.", "Jahit kantong sesuai ukuran barang.", "Periksa jahitan tiap kantong."],
  }, { difficulty: "intermediate" }),
  textile({
    id: "fabric-ties", productName: "Pengikat kain serbaguna", description: "Strip kain yang dapat diikat ulang untuk barang ringan.",
    stockRequirement: "Potongan kain fleksibel dengan bagian utuh cukup panjang untuk diikat.",
    tools: ["gunting kain"], additionalMaterials: [],
    steps: ["Pilih bagian utuh dan potong strip.", "Rapikan ujung yang mudah terurai.", "Uji simpul pada barang ringan."],
  }, { activeMinutes: { min: 5, max: 20 }, processes: ["cutting"] }),
  textile({
    id: "textile-feedstock", productName: "Serat tekstil tersortir", description: "Lot sisa kain yang disiapkan untuk pengolah serat.",
    stockRequirement: "Pengolah mengonfirmasi komposisi serat dan menerima kondisi serta berat lot ini.",
    tools: [], additionalMaterials: ["Wadah sortir"],
    steps: ["Kelompokkan komposisi yang diketahui.", "Pisahkan bagian yang ditolak pengolah.", "Kemas lot terpisah."],
  }, { intendedUse: "textile_recycling", minimum: { value: 1, unit: "kg" }, yieldUnit: "kg",
    disqualifyingConditions: ["suspected_mold"], processes: ["sorting"] }),
  wood({
    id: "wood-coaster", productName: "Alas gelas kayu", description: "Alas meja dari potongan kayu rata untuk gelas dingin.",
    stockRequirement: "Bagian kayu utuh, rata dan cukup lebar untuk alas. Hindari retakan pada bagian yang digunakan.",
    tools: ["amplas", "penggaris"], additionalMaterials: ["Bantalan gabus"],
    steps: ["Pilih potongan dengan bentuk siap pakai.", "Haluskan permukaan.", "Pasang bantalan dan periksa kestabilan."],
  }),
  wood({
    id: "wood-desk-tray", productName: "Baki organizer meja", description: "Baki dangkal untuk alat tulis.",
    stockRequirement: "Potongan rata untuk dasar serta bilah kecil utuh untuk tepi.",
    tools: ["amplas", "penggaris", "klem"], additionalMaterials: ["Perekat kayu sesuai petunjuk produk"],
    steps: ["Pilih bagian dasar dan tepi yang sudah sesuai ukuran.", "Haluskan lalu rekatkan.", "Periksa tepi dan sambungan."],
  }),
  wood({
    id: "wood-frame", productName: "Bingkai dekoratif kayu", description: "Bingkai ringan untuk cetakan kertas tanpa kaca.",
    stockRequirement: "Bilah pendek berukuran seragam dengan titik sambungan yang utuh.",
    tools: ["amplas", "penggaris", "klem"], additionalMaterials: ["Perekat kayu", "Lembaran belakang"],
    steps: ["Susun bilah mengikuti ukuran cetakan.", "Rekatkan dan pasang lembaran belakang.", "Periksa keutuhan sambungan."],
  }),
  wood({
    id: "wood-mosaic", productName: "Mosaik kayu dekoratif", description: "Susunan potongan kecil pada papan alas.",
    stockRequirement: "Bagian yang dipilih stabil, tanpa serpihan lepas atau retak yang menerus.",
    tools: ["amplas"], additionalMaterials: ["Papan alas", "Perekat kayu"],
    steps: ["Susun pola dari potongan yang utuh.", "Haluskan tepi dan rekatkan ke alas.", "Periksa bagian yang bisa terlepas."],
  }),
  wood({
    id: "wood-stamp", productName: "Stempel dekoratif", description: "Balok sisa sebagai pegangan untuk motif cetak sederhana.",
    stockRequirement: "Satu balok kecil utuh dengan bidang datar untuk menempelkan motif.",
    tools: ["amplas", "gunting"], additionalMaterials: ["Lembaran stempel", "Perekat yang sesuai", "Tinta kerajinan"],
    steps: ["Haluskan balok.", "Potong motif pada lembaran stempel.", "Tempel motif dan uji pada kertas."],
  }),
  wood({
    id: "wood-planter-sleeve", productName: "Selubung dekoratif pot", description: "Panel dekoratif di luar pot tanaman hias.",
    stockRequirement: "Bilah utuh yang sesuai ukuran wadah. Pot bagian dalam dapat dilepas dan menahan tanah sendiri.",
    tools: ["amplas", "penggaris", "klem"], additionalMaterials: ["Pot bagian dalam", "Perekat kayu"],
    steps: ["Ukur pot dan susun panel luar.", "Haluskan dan rekatkan panel.", "Periksa akses untuk melepas pot."],
  }),
  wood({
    id: "wood-trim", productName: "Lis aksen furnitur", description: "Lis yang dipasang sebagai aksen visual tanpa menahan beban.",
    stockRequirement: "Bilah lurus, utuh, cukup panjang dan cocok dengan permukaan furnitur yang akan dihias.",
    tools: ["amplas", "penggaris", "klem"], additionalMaterials: ["Perekat yang cocok dengan permukaan"],
    steps: ["Cocokkan bentuk lis dengan permukaan.", "Haluskan dan pasang lis kering.", "Periksa sambungan dan tepi."],
  }, true),
  feedstock("pet", "potongan atau kemasan PET"),
  feedstock("hdpe", "potongan HDPE kaku"),
  feedstock("ldpe", "film atau potongan LDPE"),
  feedstock("pp", "potongan PP kaku"),
  plasticCraft({
    id: "pet-pen-holder", productName: "Wadah alat tulis PET", description: "Wadah meja dari botol PET utuh.",
    stockRequirement: "Botol PET utuh dengan dasar stabil, riwayat jelas dan bagian bawah cukup tinggi.",
    tools: ["gunting kerajinan"], additionalMaterials: ["Pelindung tepi"],
    steps: ["Pilih botol dengan dasar yang stabil.", "Bentuk wadah tanpa pemanasan.", "Tutup seluruh tepi yang dipotong."],
  }),
  plasticCraft({
    id: "pet-planter", productName: "Pot tanaman hias PET", description: "Wadah kecil untuk tanaman hias nonpangan.",
    stockRequirement: "Botol PET utuh dengan dasar stabil dan cukup ruang untuk media tanam serta drainase.",
    tools: ["gunting kerajinan", "pelubang"], additionalMaterials: ["Pelindung tepi", "Media tanam", "Baki tetes"],
    steps: ["Bentuk wadah dan siapkan drainase tanpa panas.", "Lindungi tepi potongan.", "Periksa wadah dan tempatkan di baki."],
  }),
  organic({
    id: "produce-compost", productName: "Kompos sisa sayur dan buah", description: "Input hijau nabati untuk komposter aerobik.",
    stockRequirement: "Sisa sayur atau buah yang sudah dipilah dan bebas minyak, kemasan, dan tanaman berpenyakit.",
    tools: ["komposter aerobik"], additionalMaterials: ["Daun kering atau bahan cokelat lain yang diterima"],
    steps: ["Pilah sisa nabati.", "Masukkan bersama bahan cokelat sesuai panduan komposter.", "Pantau kelembapan dan aerasi."],
  }, ["produce_scraps"]),
  organic({
    id: "leaf-compost-browns", productName: "Bahan cokelat kompos daun", description: "Daun kering sebagai input karbon untuk komposter.",
    stockRequirement: "Daun kering tanpa penyakit atau perlakuan herbisida yang dilaporkan.",
    tools: ["komposter aerobik"], additionalMaterials: ["Input hijau yang diterima"],
    steps: ["Pilah daun kering.", "Gunakan untuk menyeimbangkan input hijau sesuai panduan komposter."],
  }, ["dry_leaves"]),
  organic({
    id: "coffee-compost", productName: "Campuran kompos ampas kopi", description: "Ampas seduhan kopi sebagai salah satu input kompos.",
    stockRequirement: "Ampas kopi yang terpisah dari susu, sirup, kapsul, dan kemasan.",
    tools: ["komposter aerobik"], additionalMaterials: ["Bahan cokelat yang diterima", "Input kompos lain"],
    steps: ["Pisahkan ampas dari kemasan.", "Campurkan dengan input lain sesuai panduan komposter."],
  }, ["coffee_grounds"]),
  organic({
    id: "vermicompost", productName: "Kompos cacing sisa nabati", description: "Jalur pengolahan dalam sistem vermikompos yang sudah berjalan.",
    stockRequirement: "Operator menerima jenis sisa nabati untuk sistemnya dan telah menyediakan wadah serta alas cacing.",
    tools: ["wadah vermikompos"], additionalMaterials: ["Alas cacing sesuai panduan", "Cacing kompos yang sesuai"],
    steps: ["Pilah bahan yang diterima operator.", "Masukkan bertahap mengikuti panduan sistem.", "Pantau kondisi wadah."],
  }, ["produce_scraps", "coffee_grounds"], "vermicomposting"),
];

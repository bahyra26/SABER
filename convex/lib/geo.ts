import { ConvexError } from "convex/values";

export interface Coordinates {
  lat: number;
  lng: number;
}

export type DistanceSource =
  | "coordinates"
  | "city_lookup"
  | "manual"
  | "fallback";

const EARTH_RADIUS_KM = 6371;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance between two WGS84 coordinates in kilometers
 * (rounded to 1 decimal place).
 */
export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return Number((EARTH_RADIUS_KM * c).toFixed(1));
}

export function validateOptionalCoordinates(
  lat?: number,
  lng?: number,
): Coordinates | undefined {
  if (lat === undefined && lng === undefined) return undefined;
  if (
    typeof lat !== "number" ||
    typeof lng !== "number" ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lng)
  ) {
    throw new ConvexError("Koordinat latitude dan longitude harus berupa angka yang valid.");
  }
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    throw new ConvexError("Koordinat berada di luar rentang geografis yang valid.");
  }
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
}

function normalizeGeoKey(raw?: string): string {
  if (!raw) return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/^(kota|kabupaten|kab\.?|kecamatan|kec\.?|provinsi|prov\.?)\s+/i, "")
    .replace(/[.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Reference coordinates (lat, lng) for major Indonesian cities, kabupaten,
 * key Semarang/Jateng/DIY/Jabodetabek kecamatan, and all 38 provincial capitals.
 */
export const INDONESIA_LOCATION_COORDS: Record<string, Coordinates> = {
  // Jawa Tengah (kota, kabupaten, & kecamatan utama Semarang)
  semarang: { lat: -6.9932, lng: 110.4203 },
  tembalang: { lat: -7.0545, lng: 110.4408 },
  banyumanik: { lat: -7.0681, lng: 110.4152 },
  pedurungan: { lat: -7.0055, lng: 110.4694 },
  candisari: { lat: -7.0185, lng: 110.4235 },
  gajahmungkur: { lat: -7.0112, lng: 110.4058 },
  ngaliyan: { lat: -7.0014, lng: 110.3435 },
  genuk: { lat: -6.9602, lng: 110.4793 },
  mijen: { lat: -7.0772, lng: 110.3235 },
  gunungpati: { lat: -7.0994, lng: 110.3839 },
  gayamsari: { lat: -6.9922, lng: 110.4488 },
  tugu: { lat: -6.9765, lng: 110.3358 },
  ungaran: { lat: -7.1397, lng: 110.4050 },
  solo: { lat: -7.5755, lng: 110.8243 },
  surakarta: { lat: -7.5755, lng: 110.8243 },
  laweyan: { lat: -7.5686, lng: 110.7931 },
  jepara: { lat: -6.5888, lng: 110.6684 },
  kudus: { lat: -6.8048, lng: 110.8405 },
  pati: { lat: -6.7559, lng: 111.0380 },
  demak: { lat: -6.8949, lng: 110.6386 },
  kendal: { lat: -6.9261, lng: 110.2038 },
  salatiga: { lat: -7.3305, lng: 110.5084 },
  magelang: { lat: -7.4797, lng: 110.2177 },
  pekalongan: { lat: -6.8898, lng: 109.6746 },
  tegal: { lat: -6.8694, lng: 109.1402 },
  purwokerto: { lat: -7.4243, lng: 109.2302 },
  banyumas: { lat: -7.5161, lng: 109.2942 },
  cilacap: { lat: -7.7279, lng: 109.0059 },
  klaten: { lat: -7.7058, lng: 110.6064 },
  boyolali: { lat: -7.5326, lng: 110.5956 },
  sukoharjo: { lat: -7.6815, lng: 110.8317 },
  karanganyar: { lat: -7.5961, lng: 110.9507 },
  sragen: { lat: -7.4265, lng: 111.0221 },
  kebumen: { lat: -7.6673, lng: 109.6515 },
  wonosobo: { lat: -7.3632, lng: 109.9002 },
  purbalingga: { lat: -7.3881, lng: 109.3639 },
  pemalang: { lat: -6.8894, lng: 109.3806 },
  brebes: { lat: -6.8712, lng: 109.0422 },
  rembang: { lat: -6.7086, lng: 111.3416 },
  blora: { lat: -6.9698, lng: 111.4184 },

  // DI Yogyakarta
  yogyakarta: { lat: -7.7956, lng: 110.3695 },
  jogja: { lat: -7.7956, lng: 110.3695 },
  sleman: { lat: -7.7156, lng: 110.3556 },
  bantul: { lat: -7.8897, lng: 110.3289 },
  "kulon progo": { lat: -7.8267, lng: 110.1641 },
  gunungkidul: { lat: -7.9974, lng: 110.6033 },

  // DKI Jakarta
  jakarta: { lat: -6.2088, lng: 106.8456 },
  "jakarta pusat": { lat: -6.1805, lng: 106.8284 },
  "jakarta selatan": { lat: -6.2615, lng: 106.8106 },
  "jakarta timur": { lat: -6.2250, lng: 106.9004 },
  "jakarta barat": { lat: -6.1674, lng: 106.7637 },
  "jakarta utara": { lat: -6.1384, lng: 106.8639 },

  // Banten
  tangerang: { lat: -6.1783, lng: 106.6319 },
  "tangerang selatan": { lat: -6.2886, lng: 106.7179 },
  serang: { lat: -6.1104, lng: 106.1640 },
  cilegon: { lat: -6.0025, lng: 106.0112 },
  lebak: { lat: -6.5644, lng: 106.2522 },
  pandeglang: { lat: -6.3088, lng: 106.1066 },

  // Jawa Barat
  bandung: { lat: -6.9175, lng: 107.6191 },
  cimahi: { lat: -6.8722, lng: 107.5425 },
  bekasi: { lat: -6.2383, lng: 106.9756 },
  depok: { lat: -6.4025, lng: 106.7942 },
  bogor: { lat: -6.5971, lng: 106.8060 },
  cirebon: { lat: -6.7320, lng: 108.5523 },
  sukabumi: { lat: -6.9277, lng: 106.9300 },
  tasikmalaya: { lat: -7.3274, lng: 108.2207 },
  garut: { lat: -7.2279, lng: 107.9087 },
  karawang: { lat: -6.3227, lng: 107.3376 },
  purwakarta: { lat: -6.5569, lng: 107.4433 },
  subang: { lat: -6.5715, lng: 107.7587 },
  sumedang: { lat: -6.8586, lng: 107.9200 },
  indramayu: { lat: -6.3276, lng: 108.3249 },
  majalengka: { lat: -6.8364, lng: 108.2279 },
  kuningan: { lat: -6.9765, lng: 108.4841 },
  banjar: { lat: -7.3746, lng: 108.5582 },
  cianjur: { lat: -6.8168, lng: 107.1425 },

  // Jawa Timur
  surabaya: { lat: -7.2575, lng: 112.7521 },
  sidoarjo: { lat: -7.4478, lng: 112.7183 },
  gresik: { lat: -7.1566, lng: 112.6555 },
  malang: { lat: -7.9666, lng: 112.6326 },
  batu: { lat: -7.8671, lng: 112.5239 },
  mojokerto: { lat: -7.4722, lng: 112.4336 },
  pasuruan: { lat: -7.6469, lng: 112.8999 },
  probolinggo: { lat: -7.7543, lng: 113.2159 },
  kediri: { lat: -7.8480, lng: 112.0178 },
  blitar: { lat: -8.0954, lng: 112.1609 },
  madiun: { lat: -7.6298, lng: 111.5239 },
  jember: { lat: -8.1845, lng: 113.6681 },
  banyuwangi: { lat: -8.2192, lng: 114.3691 },
  lamongan: { lat: -7.1167, lng: 112.4167 },
  tuban: { lat: -6.8976, lng: 112.0649 },
  bojonegoro: { lat: -7.1502, lng: 111.8817 },
  jombang: { lat: -7.5460, lng: 112.2331 },
  tulungagung: { lat: -8.0657, lng: 111.9025 },
  nganjuk: { lat: -7.6051, lng: 111.9035 },
  ponorogo: { lat: -7.8686, lng: 111.4620 },

  // Bali & Nusa Tenggara
  denpasar: { lat: -8.6705, lng: 115.2126 },
  badung: { lat: -8.5819, lng: 115.1771 },
  gianyar: { lat: -8.5449, lng: 115.3255 },
  tabanan: { lat: -8.5413, lng: 115.1252 },
  singaraja: { lat: -8.1120, lng: 115.0882 },
  buleleng: { lat: -8.1120, lng: 115.0882 },
  mataram: { lat: -8.5833, lng: 116.1167 },
  lombok: { lat: -8.6500, lng: 116.3249 },
  bima: { lat: -8.4606, lng: 118.7267 },
  sumbawa: { lat: -8.4932, lng: 117.4202 },
  kupang: { lat: -10.1772, lng: 123.6070 },
  "labuan bajo": { lat: -8.4964, lng: 119.8877 },
  ende: { lat: -8.8432, lng: 121.6623 },
  maumere: { lat: -8.6199, lng: 122.2111 },

  // Sumatera
  "banda aceh": { lat: 5.5483, lng: 95.3238 },
  lhokseumawe: { lat: 5.1801, lng: 97.1507 },
  medan: { lat: 3.5952, lng: 98.6722 },
  binjai: { lat: 3.6001, lng: 98.4854 },
  "deli serdang": { lat: 3.4240, lng: 98.8147 },
  pematangsiantar: { lat: 2.9595, lng: 99.0687 },
  padang: { lat: -0.9471, lng: 100.4172 },
  bukittinggi: { lat: -0.3056, lng: 100.3692 },
  pekanbaru: { lat: 0.5071, lng: 101.4478 },
  dumai: { lat: 1.6671, lng: 101.4432 },
  batam: { lat: 1.0456, lng: 104.0305 },
  tanjungpinang: { lat: 0.9186, lng: 104.4583 },
  jambi: { lat: -1.6101, lng: 103.6131 },
  palembang: { lat: -2.9761, lng: 104.7754 },
  lubuklinggau: { lat: -3.2968, lng: 102.8615 },
  prabumulih: { lat: -3.4328, lng: 104.2356 },
  pangkalpinang: { lat: -2.1316, lng: 106.1169 },
  bengkulu: { lat: -3.7928, lng: 102.2608 },
  "bandar lampung": { lat: -5.4500, lng: 105.2667 },
  lampung: { lat: -5.4500, lng: 105.2667 },
  metro: { lat: -5.1136, lng: 105.3067 },

  // Kalimantan
  pontianak: { lat: -0.0263, lng: 109.3425 },
  singkawang: { lat: 0.9061, lng: 108.9872 },
  palangkaraya: { lat: -2.2136, lng: 113.9108 },
  "palangka raya": { lat: -2.2136, lng: 113.9108 },
  sampit: { lat: -2.5333, lng: 112.9500 },
  banjarmasin: { lat: -3.3194, lng: 114.5908 },
  banjarbaru: { lat: -3.4410, lng: 114.8318 },
  balikpapan: { lat: -1.2379, lng: 116.8529 },
  samarinda: { lat: -0.5022, lng: 117.1536 },
  bontang: { lat: 0.1333, lng: 117.5000 },
  tarakan: { lat: 3.3274, lng: 117.5785 },

  // Sulawesi
  manado: { lat: 1.4748, lng: 124.8421 },
  bitung: { lat: 1.4451, lng: 125.1825 },
  tomohon: { lat: 1.3249, lng: 124.8400 },
  gorontalo: { lat: 0.5435, lng: 123.0568 },
  palu: { lat: -0.8917, lng: 119.8707 },
  mamuju: { lat: -2.6748, lng: 118.8885 },
  makassar: { lat: -5.1477, lng: 119.4327 },
  gowa: { lat: -5.2072, lng: 119.4539 },
  maros: { lat: -5.0056, lng: 119.5745 },
  parepare: { lat: -4.0135, lng: 119.6255 },
  palopo: { lat: -2.9926, lng: 120.1969 },
  kendari: { lat: -3.9985, lng: 122.5129 },
  baubau: { lat: -5.4667, lng: 122.6333 },

  // Maluku & Papua
  ambon: { lat: -3.6954, lng: 128.1814 },
  ternate: { lat: 0.7893, lng: 127.3871 },
  jayapura: { lat: -2.5916, lng: 140.6690 },
  merauke: { lat: -8.4932, lng: 140.4018 },
  timika: { lat: -4.5446, lng: 136.8872 },
  sorong: { lat: -0.8762, lng: 131.2558 },
  manokwari: { lat: -0.8615, lng: 134.0620 },
};

const PROVINCE_CAPITAL_COORDS: Record<string, Coordinates> = {
  aceh: INDONESIA_LOCATION_COORDS["banda aceh"],
  "sumatera utara": INDONESIA_LOCATION_COORDS.medan,
  "sumatera barat": INDONESIA_LOCATION_COORDS.padang,
  riau: INDONESIA_LOCATION_COORDS.pekanbaru,
  "kepulauan riau": INDONESIA_LOCATION_COORDS.tanjungpinang,
  jambi: INDONESIA_LOCATION_COORDS.jambi,
  "sumatera selatan": INDONESIA_LOCATION_COORDS.palembang,
  "kepulauan bangka belitung": INDONESIA_LOCATION_COORDS.pangkalpinang,
  bengkulu: INDONESIA_LOCATION_COORDS.bengkulu,
  lampung: INDONESIA_LOCATION_COORDS["bandar lampung"],
  "dki jakarta": INDONESIA_LOCATION_COORDS.jakarta,
  banten: INDONESIA_LOCATION_COORDS.serang,
  "jawa barat": INDONESIA_LOCATION_COORDS.bandung,
  "jawa tengah": INDONESIA_LOCATION_COORDS.semarang,
  "di yogyakarta": INDONESIA_LOCATION_COORDS.yogyakarta,
  "jawa timur": INDONESIA_LOCATION_COORDS.surabaya,
  bali: INDONESIA_LOCATION_COORDS.denpasar,
  "nusa tenggara barat": INDONESIA_LOCATION_COORDS.mataram,
  "nusa tenggara timur": INDONESIA_LOCATION_COORDS.kupang,
  "kalimantan barat": INDONESIA_LOCATION_COORDS.pontianak,
  "kalimantan tengah": INDONESIA_LOCATION_COORDS.palangkaraya,
  "kalimantan selatan": INDONESIA_LOCATION_COORDS.banjarmasin,
  "kalimantan timur": INDONESIA_LOCATION_COORDS.samarinda,
  "kalimantan utara": INDONESIA_LOCATION_COORDS.tarakan,
  "sulawesi utara": INDONESIA_LOCATION_COORDS.manado,
  gorontalo: INDONESIA_LOCATION_COORDS.gorontalo,
  "sulawesi tengah": INDONESIA_LOCATION_COORDS.palu,
  "sulawesi barat": INDONESIA_LOCATION_COORDS.mamuju,
  "sulawesi selatan": INDONESIA_LOCATION_COORDS.makassar,
  "sulawesi tenggara": INDONESIA_LOCATION_COORDS.kendari,
  maluku: INDONESIA_LOCATION_COORDS.ambon,
  "maluku utara": INDONESIA_LOCATION_COORDS.ternate,
  papua: INDONESIA_LOCATION_COORDS.jayapura,
  "papua barat": INDONESIA_LOCATION_COORDS.manokwari,
  "papua selatan": INDONESIA_LOCATION_COORDS.merauke,
  "papua tengah": INDONESIA_LOCATION_COORDS.timika,
  "papua pegunungan": { lat: -4.0953, lng: 138.9511 },
  "papua barat daya": INDONESIA_LOCATION_COORDS.sorong,
};

function lookupByKey(raw?: string): Coordinates | null {
  const key = normalizeGeoKey(raw);
  if (!key) return null;
  if (INDONESIA_LOCATION_COORDS[key]) return INDONESIA_LOCATION_COORDS[key];
  // Partial match for multi-part inputs like "Tembalang, Semarang" or "Semarang Selatan"
  for (const part of key.split(/[-,/|]+/)) {
    const cleanPart = normalizeGeoKey(part);
    if (cleanPart && INDONESIA_LOCATION_COORDS[cleanPart]) {
      return INDONESIA_LOCATION_COORDS[cleanPart];
    }
  }
  for (const [known, coords] of Object.entries(INDONESIA_LOCATION_COORDS)) {
    if (known.length >= 4 && key.includes(known)) {
      return coords;
    }
  }
  return null;
}

export function resolveCityCoordinates(
  city?: string,
  province?: string,
  district?: string,
): Coordinates | null {
  // Prefer district-level precision when known (e.g. Tembalang vs Ngaliyan in Semarang)
  const fromDistrict = lookupByKey(district);
  if (fromDistrict) return fromDistrict;

  const fromCity = lookupByKey(city);
  if (fromCity) return fromCity;

  const provKey = normalizeGeoKey(province);
  if (provKey && PROVINCE_CAPITAL_COORDS[provKey]) {
    return PROVINCE_CAPITAL_COORDS[provKey];
  }
  return null;
}

export function resolveShippingDistanceKm(input: {
  sellerLat?: number;
  sellerLng?: number;
  buyerLat?: number;
  buyerLng?: number;
  sellerDistrict?: string;
  sellerCity: string;
  sellerProvince: string;
  buyerDistrict?: string;
  buyerCity?: string;
  buyerProvince?: string;
  sameCity: boolean;
  sameProvince: boolean;
  manualDistanceKm?: number;
}): { distanceKm: number; source: DistanceSource } {
  // 1. Explicit coordinate pair on both seller and buyer -> exact Haversine
  if (
    typeof input.sellerLat === "number" &&
    typeof input.sellerLng === "number" &&
    typeof input.buyerLat === "number" &&
    typeof input.buyerLng === "number" &&
    Number.isFinite(input.sellerLat) &&
    Number.isFinite(input.sellerLng) &&
    Number.isFinite(input.buyerLat) &&
    Number.isFinite(input.buyerLng)
  ) {
    const d = haversineDistanceKm(
      { lat: input.sellerLat, lng: input.sellerLng },
      { lat: input.buyerLat, lng: input.buyerLng },
    );
    return { distanceKm: d > 0 ? d : 1, source: "coordinates" };
  }

  // 2. Explicit manual override (e.g. user-entered or tested radius)
  if (
    typeof input.manualDistanceKm === "number" &&
    Number.isFinite(input.manualDistanceKm) &&
    input.manualDistanceKm >= 0
  ) {
    return {
      distanceKm: Number(input.manualDistanceKm.toFixed(1)),
      source: "manual",
    };
  }

  // 3. City/district coordinate lookup + Haversine
  const sellerCoords =
    typeof input.sellerLat === "number" && typeof input.sellerLng === "number"
      ? { lat: input.sellerLat, lng: input.sellerLng }
      : resolveCityCoordinates(input.sellerCity, input.sellerProvince, input.sellerDistrict);

  const buyerCoords =
    typeof input.buyerLat === "number" && typeof input.buyerLng === "number"
      ? { lat: input.buyerLat, lng: input.buyerLng }
      : input.buyerCity || input.buyerProvince || input.buyerDistrict
        ? resolveCityCoordinates(input.buyerCity, input.buyerProvince, input.buyerDistrict)
        : null;

  if (sellerCoords && buyerCoords) {
    const d = haversineDistanceKm(sellerCoords, buyerCoords);
    if (d >= 0.5) {
      return { distanceKm: d, source: "city_lookup" };
    }
    // Same centroid (same city without district/GPS precision) -> realistic intra-city baseline
    return { distanceKm: 5, source: "city_lookup" };
  }

  // 4. Deterministic fallback when locations are unknown
  if (!input.buyerCity || input.sameCity) {
    return { distanceKm: 5, source: "fallback" };
  }
  return {
    distanceKm: input.sameProvince ? 85 : 420,
    source: "fallback",
  };
}

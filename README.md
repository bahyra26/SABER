# SABER (Sisa Bermanfaat)

**Marketplace & AI Upcycling Studio untuk Bahan Sisa Produksi UMKM Indonesia.**

Live Production: **[https://www.saber.web.id](https://www.saber.web.id)**

SABER menghubungkan UMKM penghasil bahan sisa produksi (kayu, tekstil, plastik bersih, kardus/kertas, dan organik non-pangan) dengan perajin, kreator upcycling, dan pelaku usaha daur ulang di seluruh Indonesia, dilengkapi **kurasi keselamatan 3 lapis**, **asisten AI Upcycling + visualisasi produk**, **pengiriman cerdas berbasis jarak**, dan **transparansi dampak sirkular terbuka**.

---

## Masalah yang Diselesaikan

1. **Bahan sisa layak olah berakhir menjadi limbah:** Konveksi, bengkel mebel, percetakan, kedai kopi, dan UMKM pangan menghasilkan potongan kayu, kain perca, kardus, botol bersih, dan ampas organik setiap hari tanpa saluran distribusi yang rapi.
2. **Risiko keamanan bahan (B3, medis, jamur berat):** Marketplace umum tidak memisahkan bahan sisa aman dari limbah berbahaya dan tidak menjaga kesegaran bahan organik.
3. **Pembeli bingung mengolah bahan sisa:** Perajin atau pemula sering kesulitan menentukan ide produk bernilai jual, langkah pengerjaan, serta estimasi biaya dan margin.

---

## Fitur Utama

### 1. Kurasi Keselamatan 3 Lapis (Fail-Closed)
Setiap listing bahan sisa wajib melewati 3 tahap sebelum tampil di katalog publik:
- **Lapis 1 - Skrining Foto AI (Gemini Vision):** Mengklasifikasi kategori (`wood`, `textile`, `plastic`, `paper`, `organic`) dan memberi flag risiko visual/inkonsistensi foto.
- **Lapis 2 - Deklarasi Wajib Penjual:** Penjual mengisi bukti kondisi fisik, 7 indikator risiko, 6 daftar hitam bahan terlarang (B3, medis, kimia beracun, tajam berbahaya, busuk berat), serta deklarasi eksplisit bebas bahan terlarang.
- **Lapis 3 - Tinjauan Manual Admin:** Admin memverifikasi bukti, memberi catatan pemeriksaan, atau memblokir listing berbahaya. Edit pada listing aktif otomatis mengirim ulang ke antrean verifikasi.

### 2. AI Upcycling Studio & Visualisasi Produk AI
- **Analisis Foto & Material (`/upcycling`):** Pengguna mengunggah foto/detail bahan sisa untuk dianalisis oleh **Google Gemini 2.5 Flash** guna menghasilkan skrining keselamatan B3, karakteristik bahan, dan 3 rekomendasi ide produk beserta panduan 4 langkah, alat, dan estimasi waktu.
- **Visualisasi Produk AI (Cloudflare Workers AI):** Setiap ide produk upcycling dapat divisualisasikan langsung menjadi foto konsep produk melalui endpoint `/api/ai/upcycling-image` (terintegrasi dengan Cloudflare Workers AI).
- **Asisten Produk & Simulator Ekonomi (`/buyer/upcycling/[id]`):** Chatbot Gemini kontekstual per produk katalog, rekomendasi berbasis aturan (`sisa-upcycling-v1`, 25 resep terkurasi), konsultasi terstruktur, dan simulator biaya-pendapatan-margin batch.

### 3. Katalog Beragam & Pengiriman Cerdas Indonesia
- **Katalog Publik (`/buyer/marketplace`):** Urutan default diacak secara seimbang lintas 5 kategori (`Acak & Beragam`), pencarian cepat, filter kategori/kota/harga, optimasi gambar **AVIF/WebP**, dan skeleton loading.
- **Guardrail Kesegaran & Jarak (Haversine):**
  - Bahan **Organik (Non-Konsumsi)** memiliki masa tayang singkat otomatis dan dibatasi hanya **Pickup / Kurir Lokal satu kota** (radius lokal) demi keamanan kesegaran.
  - Bahan **Kering & Plastik** mendukung pengiriman **Pickup, Lokal, hingga Ekspedisi Antarkota se-Indonesia** dengan estimasi ongkir berbasis jarak koordinat kota dan berat.
- **Masa Tayang Otomatis:** Cron backend Convex (`expireOverdueListings`) otomatis menonaktifkan listing yang melewati batas waktu tayang.

### 4. Checkout Transparan & Pembayaran QRIS
- Keranjang belanja tersinkronisasi server per pengguna dan validasi stok real-time.
- Modal **QRIS Interaktif** dengan unggah bukti pembayaran dan verifikasi alur transaksi end-to-end hingga pembukaan kontak WhatsApp serta alamat pengambilan penjual (kontak penjual terlindungi sebelum transaksi berstatus dibayar).

### 5. Dashboard Dampak Sirkular Terbuka (`/dampak`)
- Menampilkan indikator dampak langsung dari basis data produksi Convex: total stok material siap olah, estimasi berat tersalurkan (`kg`, tanpa imputasi unit non-berat), estimasi penghematan emisi `CO2e`, jaringan UMKM aktif, dan sebaran kota aktif dengan filter periode (`Semua Waktu`, `30 Hari`, `7 Hari`).

### 6. SEO, Metadata & Performa Produksi
- Branded OpenGraph image `1200x630` di `/og-image`, `robots.txt`, `sitemap.xml` dinamis dari listing terbit, serta JSON-LD terstruktur (`Organization`, `WebSite`, dan `Product` per halaman detail katalog).

---

## Arsitektur & Tech Stack

| Lapisan | Teknologi |
|---|---|
| Frontend & BFF | **Next.js 16** (App Router, Turbopack, `cacheComponents`), **React 19**, **TypeScript**, **Tailwind CSS v4** |
| Backend, Database & Storage | **Convex Cloud** (reactive queries/mutations, cron jobs, File Storage `_storage`, HTTP API) |
| AI Vision & Upcycling LLM | **Google Gemini API** (`gemini-2.5-flash` / `gemini-2.5-flash-lite`) + Rule Engine `sisa-safety-v1` & `sisa-upcycling-v1` |
| AI Product Image Generator | **Cloudflare Workers AI** via proxy aman `POST /api/ai/upcycling-image` |
| Email Transaksional | **Resend** (verifikasi email OTP 6 digit & reset kata sandi) |
| Hosting & Edge | **Vercel** (`https://www.saber.web.id`) |

---

## Alur Peran Pengguna

1. **Publik (`/`, `/buyer/marketplace`, `/buyer/marketplace/[id]`, `/upcycling`, `/dampak`):** Menjelajahi katalog UMKM terverifikasi, melihat dampak sirkular real-time, dan mempelajari panduan AI Upcycling.
2. **Pembeli (`/login`, `/register/buyer`, `/buyer/*`):** Verifikasi email OTP, kelola favorit & keranjang, gunakan AI Upcycling & visualisasi produk, checkout dengan hitung ongkir & QRIS, pantau status pesanan, dan beri ulasan pasca-transaksi.
3. **Penjual UMKM (`/register/seller`, `/seller/*`):** Setiap pengguna mendaftar sebagai pembeli terlebih dahulu, mengajukan aktivasi UMKM untuk ditinjau dan disetujui Admin, melakukan verifikasi ulang kata sandi sesi penjual, lalu mengelola listing, foto material, pesanan masuk, dan laporan transaksi.
4. **Admin Kurator (`/admin/login`, `/admin/*`):** Meninjau pengajuan penjual baru, memverifikasi/menolak/memblokir listing material dengan alasan tercatat, memantau pesanan, laporan pengguna, dan jejak audit (`adminLogs`).

---

## Menjalankan Proyek Secara Lokal

### Prasyarat
- **Node.js** 20+
- **pnpm** 9+

### 1. Instalasi Dependensi
```powershell
pnpm install
```

### 2. Konfigurasi Environment (`.env.local`)
Siapkan variabel berikut di `.env.local` (dan di dashboard Convex / Vercel untuk produksi):
- `NEXT_PUBLIC_CONVEX_URL` - URL deployment Convex Anda
- `NEXT_PUBLIC_APP_URL` - URL aplikasi (contoh: `http://127.0.0.1:3000` atau `https://www.saber.web.id`)
- `GEMINI_API_KEY` - Kunci API Google Gemini untuk skrining foto & AI Upcycling
- `UPCYCLING_IMAGE_API_URL` - (Opsional) URL Worker AI Image Generator untuk visualisasi produk upcycling
- `RESEND_API_KEY` & `EMAIL_FROM` - (Di Convex env) pengiriman OTP & reset kata sandi

### 3. Jalankan Server Pengembangan
```powershell
pnpm dev:backend   # Terminal 1: Convex backend dev
pnpm dev           # Terminal 2: Next.js di http://127.0.0.1:3000
```

---

## Keamanan & Verifikasi Kualitas

Keamanan aplikasi telah diaudit dan diperkeras untuk lingkungan produksi:
- **Autentikasi & Sesi:** Token sesi disimpan dalam **HttpOnly; Secure; SameSite=Lax** cookie (bukan `localStorage`), hash kata sandi **PBKDF2-SHA256 (100.000 iterasi)**, verifikasi ulang sesi penjual, serta pemblokiran akun demo di produksi secara fail-closed.
- **Header Keamanan Browser:** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, dan `HSTS` di `next.config.ts`.
- **Anti-Abuse & Validasi:** Rate limiting pada endpoint auth, AI, dan upload; gate `emailVerified` sebelum memanggil API AI/storage; validasi magic-byte gambar (`JPEG`/`PNG`/`WebP`); kepemilikan file storage (`uploadedFiles`); serta isolasi prompt AI dari input tak tepercaya.

### Perintah Verifikasi
```powershell
pnpm typecheck     # next typegen && tsc --noEmit
pnpm lint          # ESLint
pnpm test          # Suite unit & backend security/rules tests (Convex + AI + UI rules)
pnpm build         # Production build lengkap (App Router + static/dynamic routes)
pnpm audit --prod  # Audit kerentanan dependensi produksi
```

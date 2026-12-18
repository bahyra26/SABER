<div align="center">

# SABER (Sisa Bermanfaat)

**Marketplace & AI Upcycling Studio untuk Bahan Sisa Produksi UMKM Indonesia**

[![Live Production](https://img.shields.io/badge/Live%20App-www.saber.web.id-807d4a?style=for-the-badge)](https://www.saber.web.id)
[![Video Demo](https://img.shields.io/badge/Video%20Demo-Google%20Drive-2c4c27?style=for-the-badge&logo=googledrive&logoColor=white)](https://drive.google.com/file/d/13ARQwoqtgkdxa7sZsf1J0CSMT29dALY6/view?usp=sharing)
[![TECHCOMFEST 2027](https://img.shields.io/badge/TECHCOMFEST%202027-Web%20Application-24231d?style=for-the-badge)](#kesesuaian-tema-techcomfest-2027--sdg-8)
[![Sub-Tema 2](https://img.shields.io/badge/Sub--Tema%202-UMKM%20%26%20Ekonomi%20Kreatif-ebd67b?style=for-the-badge&labelColor=24231d)](#kesesuaian-tema-techcomfest-2027--sdg-8)
[![SDG 8](https://img.shields.io/badge/SDG%208-Decent%20Work%20%26%20Economic%20Growth-5c5932?style=for-the-badge)](#kesesuaian-tema-techcomfest-2027--sdg-8)

![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind%20CSS-v4-06b6d4?logo=tailwindcss&logoColor=white)
![Convex Cloud](https://img.shields.io/badge/Convex-Cloud-ee342f)

**[Aplikasi Live](https://www.saber.web.id)** · **[Tonton Video Demo](https://drive.google.com/file/d/13ARQwoqtgkdxa7sZsf1J0CSMT29dALY6/view?usp=sharing)** · **[Panduan & Akun Juri](#panduan-uji-coba-juri--akun-demo)** · **[Fitur Utama](#fitur-utama)** · **[Arsitektur & Keamanan](#arsitektur--tech-stack)**

</div>

---

## Ringkasan Produk

**SABER (Sisa Bermanfaat)** adalah aplikasi web full-stack yang menghubungkan **UMKM penghasil bahan sisa produksi** (kayu, kain & tekstil, plastik bersih, kardus/kertas, serta organik non-pangan) dengan **perajin, kreator upcycling, dan pelaku ekonomi kreatif** di seluruh Indonesia.

Berbeda dari marketplace umum, SABER menggabungkan:
1. **Kurasi Keselamatan 3 Lapis (Fail-Closed)** — skrining foto **SABER Vision AI**, deklarasi wajib bebas B3 penjual, dan moderasi manual Admin sebelum listing tayang.
2. **SABER AI Upcycling Studio & Visual AI** — analisis foto/spesifikasi bahan sisa menjadi 3 rekomendasi produk bernilai jual lengkap dengan visualisasi foto konsep produk, panduan 4 langkah, serta chatbot streaming interaktif.
3. **Pengiriman Cerdas Berbasis Kesegaran & Jarak (Haversine)** — bahan organik otomatis dibatasi khusus pickup/kurir lokal satu kota, sedangkan material kering mendukung pengiriman se-Indonesia.
4. **Checkout & Pembayaran QRIS + Transparansi Dampak Sirkular Terbuka (`/dampak`)** — menghitung metrik material tersalurkan, estimasi `CO2e` terselamatkan, UMKM aktif, dan sebaran kota secara nyata dari basis data produksi.

---

## Kesesuaian Tema TECHCOMFEST 2027 & SDG 8

| Dimensi Penilaian | Implementasi pada SABER |
|---|---|
| **Sub-Tema 2 — Economy & Digital Empowerment (UMKM / Ekonomi Kreatif)** | Mendigitalisasi rantai pasok bahan sisa produksi UMKM (konveksi, mebel, percetakan, kedai kopi, kuliner) agar langsung terserap oleh pelaku ekonomi kreatif dan perajin lokal dengan harga transparan serta biaya produksi lebih rendah. |
| **SDG 8 — Decent Work and Economic Growth** | Mengubah beban biaya pembuangan limbah UMKM menjadi sumber pendapatan tambahan, sekaligus menurunkan hambatan memulai usaha kriya/upcycling bagi pemula melalui ide usaha, langkah produksi, dan estimasi modal dari **SABER AI**. |
| **Masalah Nyata & Solusi Terukur** | Menyelesaikan 3 masalah inti sekaligus: (1) bahan sisa layak olah yang berakhir ke TPA, (2) risiko limbah B3/medis/busuk pada jual-beli barang bekas, dan (3) kebingungan calon pembeli dalam mengolah bahan sisa menjadi produk bernilai jual. |

---

## Panduan Uji Coba Juri & Akun Demo

- **Aplikasi Live:** [https://www.saber.web.id](https://www.saber.web.id)
- **Video Demo End-to-End (11 Babak):** [Tonton di Google Drive](https://drive.google.com/file/d/13ARQwoqtgkdxa7sZsf1J0CSMT29dALY6/view?usp=sharing)

### 1. Akun Pengujian Siap Pakai (Live Produksi)

| Peran | Halaman Masuk | Email | Kata Sandi |
|---|---|---|---|
| **Publik** | [/buyer/marketplace](https://www.saber.web.id/buyer/marketplace) | *(tanpa akun)* | *(tanpa akun)* |
| **Pembeli (Terverifikasi)** | [/login](https://www.saber.web.id/login) | `saberjuribuyernk7@euploading.com` | `SaberJuri2027!` |
| **Penjual UMKM (Disetujui)** | [/login](https://www.saber.web.id/login) → [/register/seller](https://www.saber.web.id/register/seller) | `saberjuriseller4u6@euploading.com` | `SaberJuri2027!` |
| **Daftar Baru (OTP Real)** | [/register/buyer](https://www.saber.web.id/register/buyer) | *(email pribadi Anda)* | *(min. 8 karakter)* |
| **Admin Kurator** | [/admin/login](https://www.saber.web.id/admin/login) | *(terlindungi)* | *(lihat catatan di bawah)* |

#### Detail Akses Tiap Peran
- **Publik (Tanpa Login):** Buka Beranda (`/`), Katalog Marketplace (`/buyer/marketplace`), Detail Produk & Estimasi Ongkir, Pratinjau Studio AI (`/upcycling`), dan Dashboard Dampak Sirkular (`/dampak`).
- **Pembeli (Terverifikasi):** Masuk di [/login](https://www.saber.web.id/login) menggunakan `saberjuribuyernk7@euploading.com` / `SaberJuri2027!` untuk langsung menguji **Marketplace, Favorit, Studio SABER AI + Visual AI (`/upcycling`), Chatbot Streaming SABER AI (`/buyer/upcycling/[id]`), Keranjang, Checkout Ongkir, dan Pembayaran QRIS** (unggah gambar apa saja sebagai bukti transfer simulasi untuk verifikasi otomatis).
- **Penjual UMKM (`UMKM Kreasi Sirkular Nusantara`):**
  1. Masuk terlebih dahulu di [/login](https://www.saber.web.id/login) memakai `saberjuriseller4u6@euploading.com` / `SaberJuri2027!`.
  2. Klik menu profil kanan atas → **Mode Penjual** (atau buka [/register/seller](https://www.saber.web.id/register/seller)), lalu masukkan ulang sandi `SaberJuri2027!` untuk verifikasi ulang sesi penjual.
  3. Di `/seller/dashboard`, uji **Unggah Material Baru (`/seller/materials/new`)** dengan **SABER Vision AI + Deklarasi Wajib B3**, Kelola Listing, Pesanan, dan Transaksi.
- **Pendaftaran Baru + Email OTP Real:** Juri juga dapat mendaftar akun baru di [/register/buyer](https://www.saber.web.id/register/buyer); kode **OTP 6 digit** akan terkirim secara real-time ke email untuk diverifikasi di `/verifikasi-email`.
- **Admin Kurator (`/admin/login`):** Alur lengkap moderasi Admin (**Verifikasi Penjual UMKM di `/admin/sellers`, Moderasi & Publikasi Material di `/admin/verification`, Audit Log**) diperagakan penuh pada **[Video Demo](https://drive.google.com/file/d/13ARQwoqtgkdxa7sZsf1J0CSMT29dALY6/view?usp=sharing)** (Babak 9–10). Demi keamanan data produksi, kredensial Admin live tidak dipublikasikan di repositori publik (tersedia via narahubung tim, atau dapat diuji penuh secara lokal melalui perintah `seed` di bawah).

### 2. Alur Rekomendasi Pengujian Cepat untuk Juri (~5 Menit)

1. **Eksplorasi Publik (`/` & `/dampak`):** Lihat hero interaktif, kategori material, keunggulan 3 lapis, dan metrik Dampak Sirkular real-time (`/dampak`).
2. **Masuk sebagai Pembeli (`/login`):** Pakai `saberjuribuyernk7@euploading.com` / `SaberJuri2027!`.
   - Buka **`/upcycling`** → unggah foto material (kayu/kain/plastik/kardus) → klik **Analisis Material** → lihat analisis **SABER AI**, 3 foto produk **Visual AI**, dan tab **Cara Pengolahan**.
   - Buka **`/buyer/marketplace`** → pilih produk → coba **AI Upcycling** (chatbot streaming **SABER AI** kontekstual per produk) → klik tombol **Keranjang** → **Checkout** → selesaikan pop-up **QRIS** (unggah bukti gambar simulasi) hingga status **Pembayaran Berhasil Diverifikasi**.
3. **Masuk sebagai Penjual UMKM (`/login` → `/register/seller`):** Keluar dari akun Pembeli, masuk dengan `saberjuriseller4u6@euploading.com` / `SaberJuri2027!`, lalu buka `/register/seller` dan masukkan ulang sandi `SaberJuri2027!` untuk masuk ke **Dashboard Penjual (`UMKM Kreasi Sirkular Nusantara`)**.
   - Buka **`/seller/materials/new`** → unggah foto material → lihat hasil skrining **SABER Vision AI**, pengisian deklarasi 6 daftar hitam B3, pratinjau aturan masa tayang & pengiriman otomatis, lalu kirim ke antrean moderasi Admin.

---

## Fitur Utama

### 1. Kurasi Keselamatan 3 Lapis (Fail-Closed)
Setiap listing bahan sisa wajib melewati 3 lapis verifikasi sebelum tampil di katalog publik:
- **Lapis 1 — Skrining Foto SABER Vision AI:** Mengklasifikasi 5 kategori material (`wood`, `textile`, `plastic`, `paper`, `organic`) dan menandai indikasi limbah berbahaya B3 atau foto di luar kategori secara fail-closed.
- **Lapis 2 — Deklarasi Wajib Penjual:** Penjual wajib mengisi bukti kondisi fisik, 7 indikator risiko, 6 daftar hitam bahan terlarang (limbah medis, kimia/B3, tajam berbahaya, busuk/berjamur berat), waktu bahan dihasilkan, serta centang deklarasi resmi bebas B3.
- **Lapis 3 — Tinjauan Manual Admin:** Admin meninjau bukti, mencatat observasi pemeriksaan, dan memutuskan setuju/revisi/tolak/blokir. Setiap pengeditan pada listing aktif otomatis dikembalikan ke antrean verifikasi.

### 2. SABER AI Upcycling Studio & Visualisasi Produk AI
- **Analisis Foto & Material (`/upcycling`):** Pengguna mengunggah foto/spesifikasi bahan sisa untuk dianalisis oleh **SABER AI** menjadi skrining keselamatan B3, karakteristik bahan, dan 3 rekomendasi produk upcycling lengkap dengan panduan 4 langkah, alat, bahan tambahan, serta estimasi waktu.
- **Visual AI Produk:** Setiap ide produk langsung divisualisasikan menjadi foto konsep produk melalui proxy aman `POST /api/ai/upcycling-image`.
- **Asisten Diskusi Streaming & Simulator Ekonomi (`/buyer/upcycling/[id]`):** Chatbot streaming **SABER AI** yang terikat fakta listing dari basis data, dilengkapi rule engine `sisa-upcycling-v1` (25 resep terkurasi) dan simulator HPP/margin batch.

### 3. Katalog Beragam & Pengiriman Cerdas Indonesia
- **Katalog Publik (`/buyer/marketplace`):** Urutan default diacak seimbang lintas 5 kategori (`Acak & Beragam`), pencarian cepat, filter kategori/kota/harga, optimasi gambar **AVIF/WebP**, dan skeleton loading.
- **Aturan Kesegaran & Jarak (Haversine):**
  - Bahan **Organik (Non-Konsumsi)** memiliki masa tayang singkat otomatis dan dibatasi hanya **Pickup / Kurir Lokal satu kota** demi keamanan kesegaran.
  - Bahan **Kering & Plastik** mendukung **Pickup, Kurir Lokal, hingga Ekspedisi Antarkota se-Indonesia** dengan estimasi ongkir berbasis koordinat kota dan berat.
- **Kedaluwarsa Otomatis:** Cron backend Convex (`expireOverdueListings`) otomatis menonaktifkan listing melewati masa tayang.

### 4. Keranjang, Checkout & Pembayaran QRIS Interaktif
- Keranjang tersinkronisasi server per pengguna dengan validasi stok real-time dan pengelompokan per penjual.
- Pop-up **QRIS Interaktif** dengan hitung mundur, unggah bukti pembayaran, dan verifikasi otomatis (mode demo) yang membuka kontak WhatsApp serta titik pickup penjual pasca-bayar (melindungi privasi kontak sebelum transaksi lunas).

### 5. Onboarding Penjual Berjenjang & Moderasi Admin
- Setiap pengguna memulai sebagai Pembeli dengan verifikasi **email OTP 6 digit** nyata.
- Pengajuan menjadi Penjual UMKM (`/register/seller`) wajib re-verifikasi sandi dan ditinjau/disetujui terlebih dahulu oleh Admin (`/admin/sellers`) sebelum dapat masuk ke Dashboard Penjual dan mengunggah material.
- Seluruh tindakan kurasi Admin tercatat pada jejak audit (`adminLogs`).

### 6. Dashboard Dampak Sirkular (`/dampak`) & SEO Produksi
- Menampilkan metrik dampak langsung dari basis data produksi Convex: total stok material siap olah, estimasi berat tersalurkan (`kg`, jujur tanpa imputasi unit non-berat), estimasi penghematan `CO2e`, jumlah UMKM aktif, dan sebaran kota aktif dengan filter periode (`Semua Waktu`, `30 Hari`, `7 Hari`).
- Dilengkapi OpenGraph image dinamis `1200x630` (`/og-image`), `robots.txt`, `sitemap.xml` dinamis dari listing terbit, dan JSON-LD (`Organization`, `WebSite`, `Product`).

---

## Arsitektur & Tech Stack

Repositori ini menggunakan arsitektur **monorepo** (Frontend + BFF API Routes di `src/`, Backend database/functions/storage/crons di `convex/`):

| Lapisan | Teknologi |
|---|---|
| Frontend & BFF | **Next.js 16** (App Router, Turbopack, `cacheComponents`), **React 19**, **TypeScript**, **Tailwind CSS v4** |
| Backend, Database & Storage | **Convex Cloud** (reactive queries/mutations, cron jobs, File Storage `_storage`, HTTP API) |
| Mesin SABER AI & Vision AI | **Google Gemini API** (`gemini-2.5-flash-lite` / `gemini-2.5-flash`, non-thinking low-latency) + Rule Engine `sisa-safety-v1` & `sisa-upcycling-v1` |
| Mesin Visualisasi Produk AI | **Cloudflare Workers AI** via proxy aman `POST /api/ai/upcycling-image` (proteksi SSRF + rate limit + auth gate) |
| Email Transaksional | **Resend** (`no-reply@saber.web.id` — pengiriman kode OTP 6 digit & reset kata sandi real-time) |
| Hosting & Edge | **Vercel** (`https://www.saber.web.id`) |

---

## Keamanan & Verifikasi Kualitas

Aplikasi telah diaudit menyeluruh dan diperkeras untuk lingkungan produksi:
- **Autentikasi & Sesi Aman:** Token sesi disimpan dalam **HttpOnly; Secure; SameSite=Lax** cookie (bukan `localStorage`), hashing kata sandi **PBKDF2-SHA256 (100.000 iterasi)**, re-verifikasi kata sandi sesi penjual, serta pemblokiran akun demo secara fail-closed saat produksi.
- **Header Keamanan Browser:** `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `COOP`, dan `HSTS` pada [next.config.ts](next.config.ts).
- **Anti-Abuse & Validasi:** Rate limiting pada endpoint autentikasi, AI, dan upload; gate `emailVerified` sebelum akses AI/storage; validasi magic-byte berkas gambar (`JPEG`/`PNG`/`WebP`); kepemilikan file storage (`uploadedFiles`); proteksi SSRF; serta isolasi prompt AI dari input tidak tepercaya.

---

## Menjalankan Proyek Secara Lokal (Termasuk Mode Admin Lokal)

### Prasyarat
- **Node.js** 20+
- **pnpm** 9+

### 1. Instalasi Dependensi
```powershell
pnpm install
```

### 2. Konfigurasi Environment (`.env.local`)
Siapkan variabel berikut di `.env.local` (dan di dashboard Convex / Vercel untuk produksi):
- `NEXT_PUBLIC_CONVEX_URL` — URL deployment Convex Anda
- `NEXT_PUBLIC_APP_URL` — URL aplikasi (contoh: `http://127.0.0.1:3000` atau `https://www.saber.web.id`)
- `GEMINI_API_KEY` — Kunci API mesin analisis & chat AI
- `UPCYCLING_IMAGE_API_URL` — (Opsional) URL Worker generator visualisasi produk AI
- `RESEND_API_KEY` & `EMAIL_FROM` — (Di Convex env) pengiriman email OTP & reset kata sandi

### 3. Jalankan Server Pengembangan
```powershell
pnpm dev:backend   # Terminal 1: Convex backend dev
pnpm dev           # Terminal 2: Next.js di http://127.0.0.1:3000
```

### 4. (Opsional Lokal) Seed Data Demo & Akun Admin Lokal
Bila ingin mencoba **Panel Admin (`/admin/login`)** pada deployment Convex lokal/dev:
```powershell
# Buat akun admin lokal baru
pnpm exec convex run seed:bootstrapAdmin '{"email":"admin@saber.local","name":"Admin SABER","password":"SaberAdmin2027!"}'

# Atau seed seluruh data demo lokal (set ALLOW_DEMO_AUTH=true di Convex dev env terlebih dahulu)
pnpm exec convex run seed:seedDemoData '{}'
# Akun demo lokal hasil seed: admin@saber.id / seller@saber.id / buyer@saber.id (sandi: SaberDemo123!)
```

### 5. Perintah Verifikasi Kualitas
```powershell
pnpm typecheck     # next typegen && tsc --noEmit
pnpm lint          # ESLint
pnpm test          # 5 suite unit & security/rules test (Convex + AI + UI)
pnpm build         # Production build lengkap (59 route)
pnpm audit --prod  # Audit kerentanan dependensi produksi
```

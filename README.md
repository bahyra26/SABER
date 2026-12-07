# SABER (Sisa Bermanfaat)

Marketplace bahan sisa produksi UMKM (tekstil, kayu, plastik, organik) dengan pemeriksaan 3 lapis (AI, deklarasi wajib penjual, dan verifikasi admin), aturan masa tayang & pengiriman lokal otomatis, rekomendasi upcycling, simulasi pembayaran, dan indikator dampak.

Stack: **Next.js 16 App Router**, **TypeScript**, **Tailwind CSS v4**, **pnpm**, **Convex**, dan **ONNX Runtime Web** (dev-only).

## Menjalankan Proyek Secara Lokal

```powershell
pnpm install
pnpm dev:backend   # Terminal 1: jalankan Convex lokal
pnpm dev           # Terminal 2: jalankan Next.js di http://127.0.0.1:3000
```

> **Catatan `convex dev` lokal:** Jika muncul pertanyaan `Would you like to link it now?`, jawab **`n` (`No`)** agar tetap memakai deployment lokal dan tidak menimpa `.env.local` dengan project cloud.

Buka http://127.0.0.1:3000 untuk membuka halaman Beranda SABER (dengan akses langsung ke `/login`, `/register/seller`, `/register/buyer`, dan `/admin/login`).

## Alur Aplikasi & Peran (Blueprint V2)

Pada mode pengembangan (`pnpm dev`), kerangka frontend memakai adapter **Mock Demo** lintas peran secara default (dengan tombol pindah ke **Mode Real** dan **Reset Data Demo** di bar atas). Pada mode produksi (`next build` / `next start`), seluruh akun/data demo dan rute model AI otomatis nonaktif (fail-closed).

1. **Public & Auth (`/`, `/login`, `/register/buyer`, `/buyer/onboarding`, `/register/seller`, `/seller/onboarding`, `/forgot-password`, `/admin/login`)**:
   - Landing page (`/`) menampilkan tombol **Login** dan **Sign Up** di bagian atas.
   - Setiap pengguna wajib masuk atau mendaftar sebagai **Pembeli (Buyer)** terlebih dahulu.
   - Untuk menjadi atau masuk ke mode **Penjual (Seller UMKM)**, pengguna yang sudah masuk sebagai Pembeli harus melakukan verifikasi ulang login akun Pembeli dan melengkapi data toko (nama toko, jenis usaha, titik pickup) di `/register/seller`. Penjual otomatis memiliki akses Pembeli, sedangkan Pembeli belum tentu Penjual.
   - Admin masuk lewat rute terpisah `/admin/login`.
2. **Seller (`/seller/*`)**:
   - Dashboard menampilkan ringkasan operasional serta **3 kartu indikator dampak simulasi** (berat tersalurkan dalam `kg` tanpa imputasi unit non-kg seperti `pcs`, jumlah transaksi selesai unik, dan estimasi pendapatan material di luar ongkir) dengan filter periode (`Semua waktu`, `7 hari`, `30 hari`).
   - Form unggah/edit (`/seller/materials/new`, `/seller/materials/[id]/edit`) mempertahankan 100% alur Phase 6/10 plus tanggal/jam bahan dihasilkan (`generatedAt`), pemeriksaan 6 daftar hitam revisi, tombol `Lihat Daftar Bahan Terlarang`, **deklarasi wajib bebas bahan terlarang** (tidak pernah dicentang otomatis; boleh dilewati hanya saat `Simpan Draft`), dan pratinjau read-only masa tayang serta pengiriman otomatis.
   - Masa tayang otomatis mock dihitung dari **waktu upload pertama** (`24 jam` untuk cepat rusak/organik, `7 hari` untuk kering/tahan lama) dan tidak dapat diedit bebas oleh penjual atau diperpanjang diam-diam.
3. **Admin (`/admin/(protected)/*`)**:
   - Dashboard menampilkan agregat platform dan **3 kartu indikator dampak platform simulasi**.
   - Antrean (`/admin/verification`) & detail review (`/admin/verification/[id]`) menampilkan deklarasi penjual, `generatedAt` vs `uploadedAt`, countdown masa aktif (`WIB`), verifikasi 6 daftar hitam dokumen revisi, dan selisih aturan Phase 8 vs Revisi.
   - Guardrail secara keras menahan `Setujui & Publikasikan` jika material `blocked` (termasuk bahan busuk berat/berjamur atau bekas kemasan kimia), masih `needs_review` / `unknown`, atau masa tayangnya sudah habis sebelum review selesai.
4. **Buyer (`/buyer/*`)**:
   - Marketplace (`/buyer/marketplace`) memiliki tab **Listing Aktif** dan **Tidak Aktif / Kedaluwarsa** (hanya menampilkan ringkasan aman listing yang pernah disetujui namun masa tayangnya habis, non-purchasable).
   - AI Upcycling (`/buyer/upcycling/[id]`) menjaga mode `ordinary` / `review_only` / `blocked` dengan overlay kebijakan revisi demo (0 rekomendasi biasa untuk listing terblokir daftar hitam revisi).
   - Checkout (`/buyer/checkout`) satu penjual per transaksi: bahan cepat rusak hanya mendukung `Pickup`, `Kurir Instan Lokal`, atau `Same-Day Lokal` satu kota (radius usulan ~15 km), sedangkan bahan kering mendukung `Pickup` atau `Kurir Lokal Satu Kota`. Pembayaran berlabel eksplisit **`SIMULASI — tidak ada transfer uang`**.

## Fungsi Modul AI & Rule Engine Saat Ini

| Modul | Teknologi / Sifat | Fungsi di Aplikasi |
|---|---|---|
| Klasifikasi Kategori Foto (`src/lib/ai/material-classifier.ts`) | ML `YOLO26n-cls` ONNX WebGPU/WASM di browser (dev-only) | Mengklasifikasi 5 kategori (`textile`, `wood`, `plastic`, `paper`, `organic`) saat upload foto. Hasil yang cukup yakin mengisi kategori otomatis; seller tetap dapat mengoreksi, termasuk ke `unknown`. [Dataset dan model 5 kelas](ai/docs/FIVE_CLASS_CLASSIFIER.md). |
| Deteksi Kondisi Visual (`src/lib/ai/material-condition.ts`) | ML nonaktif (`unavailable`) | Model riset Phase 7 belum lulus ambang uji; deteksi visual B3, limbah medis, benda tajam, atau jamur belum tersedia di AI dan bertumpu pada bukti penjual & reviewer. |
| Guardrail Keselamatan & Overlay Revisi (`src/lib/ai/material-safety.ts`, `src/lib/policy/mock-revised-policy.ts`) | Rule engine `sisa-safety-v1` + overlay demo `saber-revisi-mock-v2-provisional` | Menilai 7 indikator risiko Phase 8 + 6 daftar hitam revisi, masa tayang otomatis 24j/7h, dan batasan pengiriman lokal. |
| Skor Kecocokan Tujuan (`src/lib/ai/material-suitability.ts`) | Rule engine `sisa-suitability-v1` | Menghitung skor `0–100` spesifik per tujuan pakai (bobot 40/25/20/15); mengembalikan `null` (`Belum cukup informasi`) bila bukti wajib kosong. |
| Rekomendasi & Konsultasi Upcycling (`src/lib/ai/upcycling/`) | Rule & knowledge base `sisa-upcycling-v1` (25 resep) | Memfilter/meranking ide berdasarkan alat, skill, waktu, anggaran, dan syarat stok (`ordinary` / `review_only` / `blocked`) serta menjawab topik konsultasi terstruktur. |
| Simulator Ekonomi Batch (`economic-estimator.ts`) | Kalkulasi deterministik | Menghitung rentang biaya, pendapatan, surplus kotor, dan margin dari asumsi input pengguna (`Belum cukup asumsi` bila tidak lengkap). |

## Verifikasi

```powershell
pnpm test          # Unit test Phase 8-10 AI + FE skeleton V2 acceptance tests
pnpm lint          # ESLint
pnpm typecheck     # next typegen && tsc --noEmit
pnpm build         # Production build (asset model dev-only & /ai-test tetap 404)
pnpm exec convex run health:check
```

## Dokumentasi Lanjutan

- [Panduan Integrasi & Handoff Frontend–Backend](docs/FRONTEND_BACKEND_HANDOFF.md) — daftar lengkap rute V2, pemetaan operasi mock vs `convex/`, aturan revisi vs Phase 8, dan keputusan yang masih menunggu backend/UIUX.
- [Panduan Integrasi AI (Developer)](ai/docs/AI_INTEGRATION_GUIDE.md) — kontrak TypeScript AI, batasan aset model, dan skrip pengujian Playwright/Convex Phase 6 & 10.
- [Laporan Akhir Integrasi Phase 10](ai/docs/PHASE10_FINAL_INTEGRATION_REPORT.md) — benchmark historis model dan batasan validasi.

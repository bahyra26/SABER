# SisaJadi — Frontend–Backend Handoff & Integration Matrix (V2)

Dokumen ini merangkum arsitektur kerangka frontend V2 (`SISAJADI_FE_SETUP_V2.md`), pemisahan mode **Mock Demo** vs **Real Convex**, pemetaan kontrak operasi ke `convex/` saat ini, gap antara aturan dokumen revisi vs Phase 8–10, serta keputusan yang masih menunggu konfirmasi tim backend, AI, produk, dan UI/UX.

## 1. Perintah Menjalankan & Memverifikasi Proyek

```powershell
pnpm install
pnpm dev:backend   # Terminal 1: menjalankan Convex lokal & mengisi NEXT_PUBLIC_CONVEX_URL (jawab 'n' jika diminta link akun cloud)
pnpm dev           # Terminal 2: menjalankan Next.js di http://127.0.0.1:3000
```

Perintah verifikasi:

```powershell
pnpm test          # Unit test AI (Phase 8-10) + FE skeleton V2 acceptance tests
pnpm lint          # ESLint (React 19 Compiler & Next.js rules)
pnpm typecheck     # next typegen && tsc --noEmit
pnpm build         # Production build (asset model dev-only & /ai-test tetap terkunci 404)
```

## 2. Pemetaan Mode Mock Demo vs Real Convex

- **Pengembangan (`NODE_ENV === "development"`)**:
  - `AppProvider` (`src/providers/app-provider.tsx`) mengaktifkan mode **Mock Demo** secara default (`sessionStorage` key `sisajadi.dev.mock.v2` tanpa menyimpan kredensial) dengan bilah kontrol `DEMO / MOCK DATA`, tombol `Pindah ke Mode Real`, dan `Reset Data Demo`.
  - Kebijakan revisi simulasi terpusat pada `src/lib/policy/mock-revised-policy.ts` (`sisajadi-revisi-mock-v2-provisional`: cepat rusak 24 jam, kering 7 hari, radius usulan 15 km, kota demo `Surabaya`).
- **Produksi (`NODE_ENV !== "development"`)**:
  - Tombol fixture demo, banner demo, `MockAdapter`, `/ai-test`, dan aset `/models/material-classifier-phase210-v1/...`, `/models/material-classifier-five-v1/...`, maupun `/models/material-classifier-five-v2/...` tidak aktif (`404`).
  - `RealAdapter` gagal secara eksplisit (`UNAUTHENTICATED` / `UNAVAILABLE`) untuk operasi backend yang belum tersedia tanpa fallback ke data mock.

## 3. Daftar Rute Terimplementasi

### Public & Auth
- `/` — redirect (`307`) ke `/login`
- `/login` — login Seller/Buyer, toggle `Masuk Seller` / `Masuk sebagai Buyer`, tautan `Daftar Seller`, `Daftar Buyer Baru`, `Lupa Password`, `Masuk Admin`, serta quick-login dev-only (`seller-1`, `seller-new`, `buyer-1`, `buyer-luar-kota`, `buyer-new`, `buyer-suspended`)
- `/register/seller` (P0) — registrasi akun penjual UMKM lalu redirect ke `/seller/onboarding`
- `/seller/onboarding` (P0) — kelengkapan profil UMKM (nama UMKM, PIC, jenis usaha, kontak, kota bebas isi, alamat, lokasi titik pickup, jam operasional, foto opsional)
- `/register/buyer` (P0) — registrasi akun pembeli lalu redirect ke `/buyer/onboarding`
- `/buyer/onboarding` (P0) — kelengkapan profil pembeli (prefill nama/telepon, kota, alamat, jenis pembeli, minat)
- `/forgot-password` (P1) — placeholder reset password
- `/admin/login` (P0) — login admin terpisah (di luar `(protected)` admin layout)

### Seller (`/seller/*`)
- `/seller/dashboard` — **3 kartu indikator dampak simulasi** (berat tersalurkan kg dengan catatan non-konversi pcs, jumlah transaksi selesai unik, estimasi pendapatan material) + ringkasan listing/pesanan
- `/seller/materials` — daftar material penjual, pencarian, filter status, urutkan, Detail, Edit, Hapus Draft, Nonaktifkan, Ajukan Ulang
- `/seller/materials/new` — mempertahankan 100% kontrak Phase 6/10 + 3 lapis pemeriksaan, tanggal/jam bahan dihasilkan (`generatedAt`), pemeriksaan 6 daftar hitam revisi, tombol `Lihat Daftar Bahan Terlarang`, **deklarasi wajib bebas bahan terlarang** (unchecked default; draft diizinkan tanpa deklarasi), pratinjau read-only masa tayang & pengiriman otomatis, navigasi antarbagian (`Kembali`/`Lanjut`), `Periksa Kelayakan`, `Simpan Draft`, dan `Kirim untuk ditinjau`
- `/seller/materials/[id]` & `/seller/materials/[id]/edit` — detail & edit material (mengunci kategori jika reviewer sudah mencatat observasi; `uploadedAt` dan `expiresAt` tidak di-reset saat edit)
- `/seller/orders` & `/seller/orders/[id]` — daftar (mendukung `?status=completed` dari dashboard) dan detail pesanan dengan label `SIMULASI — tidak ada transfer uang`
- `/seller/profile`, `/seller/transactions`, `/seller/notifications`, `/seller/settings`

### Buyer (`/buyer/*`)
- `/buyer/marketplace` — tab **Listing Aktif** vs **Tidak Aktif / Kedaluwarsa** (ringkasan aman via `listExpiredPublic`), tombol cepat filter satu kota, filter kategori/kota/kondisi/harga/stok/pengiriman
- `/buyer/marketplace/[id]` — detail lot, karakteristik, waktu produksi, countdown `WIB`, provenance, peringatan organik non-konsumsi, menonaktifkan pembelian saat kedaluwarsa/habis
- `/buyer/upcycling/[id]` — preferensi, rekomendasi Phase 9 + overlay revisi (`ordinary` / `review_only` / `blocked`), konsultasi terstruktur, dan simulator ekonomi batch
- `/buyer/cart` — keranjang per penjual, validasi stok/min order/expiry
- `/buyer/checkout` — pickup, kurir lokal satu kota, kurir instan/same-day khusus cepat rusak (radius usulan ~15 km), dan pembayaran `SIMULASI — tidak ada transfer uang`
- `/buyer/orders` & `/buyer/orders/[id]` — riwayat & tracking status internal, simulasi pembayaran, `Konfirmasi Diterima`, `Batalkan Pesanan`, `Laporkan Masalah`
- `/buyer/profile`, `/buyer/favorites`, `/buyer/notifications`, `/buyer/settings`

### Admin (`/admin/(protected)/*`)
- `/admin/dashboard` — statistik platform + **3 kartu indikator dampak platform simulasi** + antrean verifikasi terbaru
- `/admin/verification` & `/admin/verification/[id]` — filter tanggal/status/guardrail/kategori, review 6 daftar hitam dokumen revisi + `MaterialReport` Phase 8, penahanan persetujuan untuk item `blocked`, `needs_review`, `unknown`, tanpa deklarasi, atau **kedaluwarsa sebelum review selesai**
- `/admin/materials`, `/admin/users`, `/admin/users/[id]`, `/admin/orders`, `/admin/reports`, `/admin/policies`, `/admin/audit-logs`, `/admin/settings`

## 4. Pemetaan Operasi Kontrak vs `convex/` Saat Ini

| Domain | Operasi Usulan FE (`src/lib/api/contracts.ts`) | Status di `convex/` Saat Ini | Catatan Implementasi Tim BE |
|---|---|---|---|
| Auth & Profile | `auth.signIn`, `auth.signUpSeller`, `auth.signUpBuyer`, `profiles.completeSellerProfile`, `profiles.completeBuyerProfile`, `profiles.updateSeller/Buyer` | **Belum ada** (hanya `materials:viewer`) | Pilih penyedia Convex Auth nyata; role & kelengkapan profil wajib otoritatif dari server. |
| Dashboard & Impact | `seller.getDashboard`, `admin.getDashboard`, `impact.getSellerImpact`, `impact.getPlatformImpact`, `transactions.listSeller` | **Belum ada** | Agregasi pesanan `completed` unik; konversi gram->kg; pisahkan ongkir & pembatalan. |
| Material Upload | `materials.createAndSubmit`, `materials.saveDraft`, `materials.submitForReview`, `materials.update` | **Ada:** `api.materials.submit` (hanya create+submit) | Tambah field `generatedAt`, `uploadedAt`, `expiresAt`, `characteristics`, deklarasi + `declarationPolicyVersion`, `minimumOrder`, `city`, serta status `draft`/`revision_required`/`inactive`. Server wajib menetapkan `uploadedAt`, `expiresAt`, dan `deliveryMethods` otomatis. |
| Marketplace Public & Expired | `materials.listPublished`, `materials.listExpiredPublic`, `materials.getPublished` | **Sebagian:** `api.materials.listPublic` | `listPublic` bergantung `SISAJADI_ACTIVE_SAFETY_POLICY`; perlu filter server `expiresAt > now`, stok `> 0`, dan query ringkasan aman `listExpiredPublic` tanpa `sellerReport`/`pickupAddress`. |
| AI Recommendations | `ai.getRecommendations`, `ai.consult`, `ai.estimateBatchEconomics` | **Sebagian:** `api.materials.recommendForListing` | Sinkronkan overlay blacklist revisi dengan `convex/materialIntelligence.ts` sebelum aktivasi produksi. |
| Cart, Checkout & Orders | `cart.*`, `checkout.*`, `orders.*`, `payments.*`, `favorites.*`, `notifications.*`, `reports.*` | **Belum ada** | Implementasikan validasi atomik stok/harga/`expiresAt`/kota/radius di server saat `orders.create` serta webhook pembayaran nyata nanti. |
| Admin Moderation | `admin.listPendingMaterials`, `saveReviewEvidence`, `approveMaterial`, `requestRevision`, `rejectMaterial`, `listUsers`, `updateUserStatus`, `listAuditLogs` | **Sebagian:** `listPending`, `recordReview`, `moderate` | Tambah `revision_required`, checklist 6 daftar hitam, blokir approval jika expired sebelum review, dan catatan audit. |

## 5. Catatan Selisih Ruleset & Gap AI (Untuk Tim AI / Produk / BE)

1. **Selisih Phase 8 vs Blacklist Dokumen Revisi**:
   - **Busuk berat / berjamur pada bahan organik:** `src/lib/ai/material-suitability.ts` memberi nilai `1` pada `visible_decay` untuk tujuan `composting`, sedangkan daftar hitam dokumen revisi mewajibkan blokir untuk bahan busuk berat atau berjamur. Overlay mock memblokir kasus ini, tetapi `convex/materialIntelligence.ts` masih memakai aturan Phase 8/10 asli.
   - **Bekas kemasan bahan kimia (`previousPlasticUse: "chemical"`):** Phase 8 menandai `needs_review`, sedangkan daftar hitam revisi memblokir bekas kemasan bahan berbahaya.
2. **Kapabilitas AI Visual yang Belum Tersedia (`unavailable`)**:
   - Belum ada model visual andal untuk mendeteksi limbah B3/kimia, limbah medis, benda tajam/logam berbahaya, maupun tingkat pembusukan/jamur; seluruhnya wajib bertumpu pada deklarasi penjual + pemeriksaan manual moderator.
   - Model klasifikasi kategori (`YOLO26n-cls`, 5 kelas termasuk Kardus & Kertas) mengisi kategori otomatis saat upload di development jika hasil melewati ambang eksperimen; seller dapat mengoreksi. Koreksi saat inferensi berjalan tidak ditimpa. Tidak ada ambang confidence resmi yang disetujui dokumen revisi atau jaminan akurasi lapangan UMKM. Kegagalan confidence tinggi pada sampel produksi dan foto OOD di model empat kelas terdahulu tetap menjadi alasan untuk meminta tinjauan seller. [Dataset dan integrasi lima kelas](../ai/docs/FIVE_CLASS_CLASSIFIER.md).

## 6. Keputusan Tertunda & Catatan UI/UX

- **UI/UX:** Seluruh komponen memakai styling Tailwind CSS netral dan HTML semantik agar tim UI/UX dapat menerapkan token Figma tanpa mengubah kontrak `AppApi` maupun `src/types/domain.ts`.
- **Keputusan Tertunda BE/Produk:** penyedia autentikasi nyata, kota pilot resmi, apakah batas radius ~15–20 km bersifat wajib bersama batas satu kota atau alternatif, definisi pasti konversi satuan non-kg ke metrik dampak, serta rekonsiliasi final kebijakan safety sebelum mengaktifkan `SISAJADI_ACTIVE_SAFETY_POLICY`.

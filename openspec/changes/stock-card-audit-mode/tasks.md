# Tasks

## 1. Database Schema & RBAC Registration

- [x] 1.1 Buat `db/schema/stock-card-audit.ts` berisi tabel `stock_card_audit_settings`, `stock_card_audit_stocks`, dan `stock_card_audit_movements` beserta relasinya, lalu export di `db/schema/index.ts`. Verifikasi dengan `npm run db:push` dan cek kolom di database.
- [x] 1.2 Daftarkan/perbarui resource `stock-card` pada `lib/navigation.ts` dan `lib/route-permissions.ts` serta verifikasi tipe TypeScript (`npx tsc --noEmit`).

## 2. Core Library & Server Actions (Original + Audit)

- [x] 2.1 Perbarui `lib/stock-card.ts` untuk menghitung `totalIn`, `totalOut`, `currentQty`, dan daftar `inHistory` & `outHistory` dari `stock_movements` pada mode Original. Verifikasi fungsi query mengembalikan ringkasan dan history yang akurat.
- [x] 2.2 Buat `lib/stock-card-audit.ts` berisi fungsi baca/tulis mode global (`getStockCardActiveMode`, `setStockCardActiveMode`), tarik/inisialisasi data dari `zmc9_stock_sap` + `stock_movements`, pemetaan `stockId` via `Material Number + Sloc`, kalkulasi ulang `currentQty = openingQty + totalIn - totalOut`, dan deteksi `variance`.
- [x] 2.3 Perbarui `app/actions/stock-card.ts` dengan server actions berotorisasi (`stock-card:edit` / `admin`) untuk: ubah mode global, tarik Stock SAP ke Audit, import batch CSV Audit, export CSV, update `openingQty` / `currentQty` (auto-adjustment), serta tambah/edit/hapus baris `Audit Movement Log`. Verifikasi penolakan akses untuk non-admin/tanpa permission.

## 3. Dashboard Stock Card UI (`/dashboard/stock-card`)

- [x] 3.1 Perbarui `app/dashboard/stock-card/page.tsx` dan `app/dashboard/stock-card/_components/stock-card-manager.tsx` dengan kontrol **Mode Switch (Original vs Audit)** khusus Admin, kolom Nama Warehouse, Total Masuk, Total Keluar, Qty Saat Ini, Status Selisih (khusus Audit), serta virtualisasi tabel menggunakan `@tanstack/react-virtual` (`h-[600px]`, `before`/`after` padding rows).
- [x] 3.2 Buat `app/dashboard/stock-card/_components/stock-card-detail-dialog.tsx` (`sm:max-w-5xl`) untuk menampilkan detail lengkap Stock Card (Nama Warehouse, Total Masuk, Total Keluar, Qty Saat Ini, History Masuk, History Keluar) serta form rekonsiliasi/edit Saldo Awal, Sesuaikan Qty Akhir, dan CRUD History Masuk/Keluar khusus mode Audit.
- [x] 3.3 Buat `app/dashboard/stock-card/_components/stock-card-audit-import-dialog.tsx` untuk Import CSV Audit lengkap dengan tombol Download Template CSV dan langkah pemetaan kolom (Field Mapping), serta tombol Export CSV di toolbar.

## 4. Barcode Scan Page (`/stock-card/[stockId]`) & Verifikasi E2E

- [x] 4.1 Perbarui `app/stock-card/[stockId]/page.tsx` agar membaca `activeMode` global dari server: saat `original` menampilkan data `stock_levels` + `stock_movements`, saat `audit` menampilkan data `stock_card_audit_stocks` + `stock_card_audit_movements`, lengkap dengan Nama Warehouse, Total Barang Masuk, Total Barang Keluar, Qty Saat Ini, dan tab/section History Masuk & Keluar.
- [x] 4.2 Jalankan pengujian E2E browser nyata pada `http://localhost:3000` (login menggunakan `.env.e2e.local`, uji switch mode Original ↔ Audit oleh admin, tarik SAP / import CSV Audit, edit & rekonsiliasi variance, serta verifikasi `/stock-card/[stockId]` menampilkan versi sesuai mode aktif), simpan screenshot bukti ke `output/playwright/`, dan perbarui slide presentasi bulanan.

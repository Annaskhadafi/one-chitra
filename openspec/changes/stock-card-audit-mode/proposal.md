# Proposal

## Why

Halaman `/dashboard/stock-card` saat ini hanya berfungsi sebagai katalog untuk memilih dan mencetak stiker QR Code dari tabel `stock_levels`, sedangkan halaman hasil scan (`/stock-card/[stockId]`) hanya menampilkan qty stok lokal beserta histori order/delivery tanpa ringkasan barang masuk, barang keluar, maupun mode khusus audit. Tim membutuhkan pengelolaan Stock Card dua versi (**Original** dan **Audit**) yang dikendalikan oleh admin melalui switch global, di mana versi Audit mengambil data awal dari Stock SAP (`zmc9_stock_sap`) dan movement log (`stock_movements`), mendukung edit serta import CSV, dan memastikan `Qty Saat Ini` selalu sinkron dengan `History Masuk` dan `History Keluar` tanpa mengubah data operasional asli.

## What Changes

- **Global Mode Switch (Original vs Audit)**: Menambahkan pengaturan mode global di database yang hanya dapat diubah oleh Admin (atau user dengan permission `stock-card:edit`) pada `/dashboard/stock-card`. Siapa pun yang memindai barcode `/stock-card/[stockId]` yang sudah ada akan melihat versi sesuai mode aktif yang ditetapkan admin.
- **Database Schema Terpisah untuk Versi Audit**: Menambahkan tabel terisolasi (`stock_card_audit_settings`, `stock_card_audit_stocks`, `stock_card_audit_movements`) agar data operasional asli (`stock_levels`, `stock_movements`) tetap aman dan tidak tercampur.
- **Sinkronisasi Awal dari Stock SAP & Movement Log + Import CSV**: Menyediakan aksi inisialisasi/tarik data versi Audit dari `zmc9_stock_sap` dan `stock_movements`, dipetakan ke `stock_levels.id` melalui kecocokan `Material Number + Warehouse Sloc` agar barcode yang sudah ada langsung terhubung. Item SAP/Import yang belum memiliki `stock_levels.id` tetap tercatat di tabel Audit. Juga menyediakan fitur Import CSV (dengan template & field mapping) dan Export CSV khusus Audit.
- **Rekonsiliasi & Penyesuaian Qty Akhir Audit**: Menghitung `Qty Log = Saldo Awal + Total Masuk - Total Keluar`. Jika berbeda dengan `Qty SAP / Import`, sistem menampilkan status selisih (`Variance`). Admin dapat menyesuaikan melalui edit Saldo Awal, tambah/edit/hapus baris History Masuk & Keluar Audit, atau aksi otomatis "Sesuaikan Qty Akhir" yang membuat entri adjustment agar `History Masuk`, `History Keluar`, dan `Qty Saat Ini` selalu sinkron.
- **Pembaruan Tampilan Stock Card (`/dashboard/stock-card` & `/stock-card/[stockId]`)**: Menampilkan kolom/kartu Nama Warehouse, Total Barang Masuk, Total Barang Keluar, Qty Saat Ini, serta tab/daftar History Masuk dan History Keluar yang konsisten di kedua mode (Original dan Audit). Tabel utama menggunakan TanStack Virtualizer sesuai standar performa ONE-CHITRA.
- **Kepatuhan Standar ONE-CHITRA**:
  - **RBAC**: Mendaftarkan resource `stock-card` di `lib/navigation.ts` (`view`, `create`, `edit`, `delete`) dengan pembatasan switch/edit/import khusus admin atau `stock-card:edit`.
  - **Table Virtualization**: Menggunakan pola TanStack Virtualizer (`parentRef` fixed-height `h-[600px]`, `overflow-auto relative`, padding rows `before`/`after`).
  - **File Upload**: Jika ada upload CSV import, diproses aman di memory/server action tanpa menyimpan URL S3 langsung atau presigned URL.

## Capabilities

### New Capabilities
- `stock-card-management`: Pengelolaan Stock Card dua mode (Original & Audit), global mode switch khusus admin, tarik data Stock SAP + import CSV Audit, rekonsiliasi dua arah antara Qty Akhir dan Movement Log (History Masuk & Keluar), serta penyajian hasil scan barcode `/stock-card/[stockId]` sesuai mode aktif.

### Modified Capabilities
<!-- Tidak ada spec existing di openspec/specs/ -->

## Impact

- **Database Schema**: `db/schema/stock-card-audit.ts` (baru), `db/schema/index.ts`.
- **Library & Business Logic**: `lib/stock-card.ts`, `lib/stock-card-audit.ts` (baru), `lib/navigation.ts`, `lib/route-permissions.ts`.
- **Server Actions**: `app/actions/stock-card.ts`.
- **UI Pages & Components**:
  - `app/dashboard/stock-card/page.tsx`
  - `app/dashboard/stock-card/_components/stock-card-manager.tsx`
  - `app/dashboard/stock-card/_components/stock-card-detail-dialog.tsx` (baru)
  - `app/dashboard/stock-card/_components/stock-card-audit-import-dialog.tsx` (baru)
  - `app/stock-card/[stockId]/page.tsx` (halaman hasil scan QR barcode)
- **Pengujian**: Uji E2E browser nyata pada alur switch mode, tarik SAP/import Audit, penyesuaian variance, dan verifikasi halaman scan `/stock-card/[stockId]`.

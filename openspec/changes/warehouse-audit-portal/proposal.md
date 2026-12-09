# Proposal

## Why

Pelaksanaan audit gudang membutuhkan akses terpisah bagi auditor eksternal/internal agar mereka dapat melihat Stock Card, menginput data barang masuk/keluar secara mobile, serta mencetak atau memindai barcode tanpa memiliki akses ke halaman internal ONE-CHITRA (`one.chitraparatama.com`) yang bersifat rahasia. Diperlukan sistem mirroring Stock Card Audit multi-tenant pada domain khusus **`warehouse.chitraparatama.com`** dengan halaman login terpisah, domain barcode baru, serta pengelolaan tenant dan user terpusat di dalam ONE-CHITRA.

## What Changes

- **Multi-Host Routing & Isolasi Domain (`warehouse.chitraparatama.com`)**:
  - Memperbarui `proxy.ts` agar permintaan dengan host `warehouse.chitraparatama.com` (atau prefix `/warehouse-portal`) diarahkan ke portal warehouse audit, serta memblokir akses ke rute `/dashboard/*` milik ONE-CHITRA dari domain tersebut.
  - Menambahkan `https://warehouse.chitraparatama.com` ke `trustedOrigins` di `lib/auth.ts`.
- **Halaman Login Terpisah Berdesain Mobile-First**:
  - Membuat halaman login khusus portal warehouse (`/warehouse-portal/login` yang diakses di `warehouse.chitraparatama.com/login`) dengan desain visual berbeda dari `/sign-in` ONE-CHITRA, menggunakan autentikasi Better Auth dan validasi keanggotaan tenant warehouse.
- **Sistem Multi-Tenant & User Management di ONE-CHITRA**:
  - Menambahkan skema database `warehouse_tenants`, `warehouse_tenant_warehouses`, dan `warehouse_tenant_users` (peran: `viewer`, `auditor`, `admin`).
  - Menambahkan tab/panel manajemen **Tenant & User Warehouse** di `/dashboard/stock-card` (ONE-CHITRA) agar Admin dapat membuat tenant, memetakan warehouse, dan menetapkan user dari `/dashboard/security/users` beserta perannya.
- **Mirroring Fitur Stock Card + Input Barang Masuk & Keluar Versi Mobile**:
  - Membangun portal `/warehouse-portal` (root `/` pada `warehouse.chitraparatama.com`) yang mengkloning seluruh fitur Stock Card (katalog virtualisasi, filter, detail, history masuk/keluar, tarik SAP/import/export/rekonsiliasi sesuai peran tenant, dan cetak stiker) yang terisolasi sesuai tenant & warehouse milik user.
  - Menyediakan antarmuka **Input Barang Masuk & Keluar versi Mobile** (baik dari portal utama maupun langsung di halaman scan `/stock-card/[stockId]` untuk auditor yang sudah login) yang mencatat transaksi ke `stock_card_audit_movements` dan menyinkronkan `currentQty`.
- **Pembaruan Domain Barcode (`warehouse.chitraparatama.com`)**:
  - Mengubah `getStockCardScanUrl()` di `lib/stock-card.ts` (dan `lib/app-url.ts` helper `getWarehousePortalUrl()`) agar seluruh stiker QR Code Stock Card mengarah ke `https://warehouse.chitraparatama.com/stock-card/[stockId]`.
- **Kepatuhan Standar ONE-CHITRA**:
  - **RBAC**: Tetap menggunakan resource `stock-card` di `lib/navigation.ts` untuk pengelolaan tenant & user di ONE-CHITRA.
  - **Table Virtualization**: Tabel katalog Stock Card di portal tetap menggunakan `@tanstack/react-virtual`.
  - **Keamanan & Isolasi**: Auditor pada `warehouse.chitraparatama.com` tidak dapat mengakses data operasional asli (`stock_levels`/`stock_movements`) maupun rute `/dashboard/*` ONE-CHITRA.

## Capabilities

### New Capabilities
- `warehouse-audit-portal`: Portal mirroring Stock Card multi-tenant di domain `warehouse.chitraparatama.com`, halaman login terpisah, input barang masuk & keluar versi mobile ke tabel audit, manajemen tenant/user di ONE-CHITRA, serta pembaruan domain QR barcode.

### Modified Capabilities
- `stock-card-management`: Pembaruan URL QR scan menjadi `https://warehouse.chitraparatama.com/stock-card/[stockId]` serta penambahan tab manajemen Tenant & User Warehouse di `/dashboard/stock-card` dan form mobile input Masuk/Keluar untuk auditor login di `/stock-card/[stockId]`.

## Impact

- **Database Schema**: `db/schema/warehouse-tenants.ts` (baru), `db/schema/index.ts`.
- **Routing & Auth**: `proxy.ts`, `lib/auth.ts`, `lib/app-url.ts`, `lib/stock-card.ts`.
- **Library & Actions**: `lib/warehouse-tenant.ts` (baru), `app/actions/warehouse-tenant.ts` (baru), `app/actions/warehouse-portal.ts` (baru).
- **UI ONE-CHITRA**: `app/dashboard/stock-card/page.tsx`, `app/dashboard/stock-card/_components/stock-card-manager.tsx`, `app/dashboard/stock-card/_components/warehouse-tenant-manager.tsx` (baru).
- **UI Portal `warehouse.chitraparatama.com`**:
  - `app/warehouse-portal/login/page.tsx` (baru)
  - `app/warehouse-portal/page.tsx` (baru)
  - `app/warehouse-portal/_components/warehouse-portal-client.tsx` (baru)
  - `app/warehouse-portal/_components/mobile-movement-sheet.tsx` (baru)
  - `app/stock-card/[stockId]/page.tsx` & `app/stock-card/[stockId]/_components/scan-mobile-movement-form.tsx` (baru)

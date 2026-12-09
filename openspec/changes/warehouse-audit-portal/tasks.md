# Tasks

## 1. Database Schema Multi-Tenant & Domain Config

- [x] 1.1 Buat `db/schema/warehouse-tenants.ts` (`warehouse_tenants`, `warehouse_tenant_warehouses`, `warehouse_tenant_users`) beserta relasinya, export di `db/schema/index.ts`, dan jalankan migrasi SQL serta verifikasi kolom tabel di PostgreSQL.
- [x] 1.2 Perbarui `lib/app-url.ts` (`getWarehousePortalUrl`), `lib/stock-card.ts` (`getStockCardScanUrl` -> `https://warehouse.chitraparatama.com/stock-card/[stockId]`), `lib/auth.ts` (`trustedOrigins`), dan `proxy.ts` (multi-host rewrite `warehouse.chitraparatama.com` + blokir `/dashboard/*` dari host warehouse). Verifikasi logika routing `proxy.ts` dengan unit test.

## 2. Backend Multi-Tenant & Portal Warehouse Actions

- [x] 2.1 Buat `lib/warehouse-tenant.ts` untuk CRUD Tenant Warehouse, pemetaan warehouse & user, serta helper cek akses & peran user di portal (`getWarehousePortalContext`).
- [x] 2.2 Buat `app/actions/warehouse-tenant.ts` (khusus Admin ONE-CHITRA `stock-card:edit`) untuk mengelola tenant, warehouse, dan user auditor dari dalam ONE-CHITRA.
- [x] 2.3 Buat `app/actions/warehouse-portal.ts` untuk aksi portal warehouse: ambil katalog Stock Card Audit sesuai tenant aktif, input Barang Masuk/Keluar mobile (menyimpan ke `stock_card_audit_movements` + `recalculateAuditStock`), serta aksi admin tenant (tarik SAP, import CSV, edit saldo awal, adjustment, edit/hapus log).

## 3. UI Manajemen Tenant di ONE-CHITRA (`/dashboard/stock-card`)

- [x] 3.1 Buat `app/dashboard/stock-card/_components/warehouse-tenant-manager.tsx` dan integrasikan sebagai tab di `/dashboard/stock-card` (ONE-CHITRA) agar Admin bisa membuat tenant, memilih warehouse, dan menetapkan user dari daftar user ONE-CHITRA beserta perannya (`viewer`, `auditor`, `admin`).

## 4. Portal Warehouse `warehouse.chitraparatama.com` & Mobile Input

- [x] 4.1 Buat halaman login terpisah `app/warehouse-portal/login/page.tsx` dengan desain mobile-first bertema Warehouse Audit, validasi kredensial Better Auth, dan pengecekan keanggotaan tenant.
- [x] 4.2 Buat `app/warehouse-portal/page.tsx`, `app/warehouse-portal/_components/warehouse-portal-client.tsx`, dan `app/warehouse-portal/_components/mobile-movement-sheet.tsx` yang mengkloning fitur Stock Card (virtualized table/mobile cards, filter, detail, cetak barcode, import/export/rekonsiliasi sesuai role) plus form cepat input Barang Masuk & Keluar versi mobile.
- [x] 4.3 Perbarui `app/stock-card/[stockId]/page.tsx` dan buat `app/stock-card/[stockId]/_components/scan-mobile-movement-form.tsx` agar auditor yang sudah login dapat langsung menginput Barang Masuk/Keluar saat scan QR, sementara tamu melihat tombol login menuju portal warehouse.

## 5. Verifikasi TypeScript & E2E Browser Nyata

- [x] 5.1 Jalankan verifikasi `npx tsc --noEmit` (zero error pada file terkait) dan pengujian E2E browser nyata pada `http://localhost:3000` (buat tenant & assign user di `/dashboard/stock-card`, login di `/warehouse-portal/login`, uji input Barang Masuk & Keluar mobile, cek sinkronisasi di `/stock-card/[stockId]`, dan cek domain QR barcode), simpan screenshot bukti, lalu perbarui slide presentasi bulanan.

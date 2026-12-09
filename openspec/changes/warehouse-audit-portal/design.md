# Design

## Context

Lihat `proposal.md` untuk latar belakang dan cakupan. ONE-CHITRA sudah memiliki:
- `proxy.ts` (Next.js 16) untuk intersepsi request sebelum mencapai page/route.
- Better Auth (`lib/auth.ts`) dengan `trustedOrigins`.
- Skema Audit terisolasi (`stock_card_audit_stocks`, `stock_card_audit_movements`, `stock_card_audit_settings`).
- Halaman scan `/stock-card/[stockId]` dan cetak stiker `/print/stock-card`.

## Goals / Non-Goals

**Goals:**
- Mengisolasi domain `warehouse.chitraparatama.com` di dalam aplikasi yang sama via `proxy.ts` sehingga auditor hanya melihat `/warehouse-portal/*`, `/stock-card/*`, `/print/stock-card`, dan `/api/auth/*`, serta tidak bisa masuk ke `/dashboard/*` ONE-CHITRA.
- Menyediakan sistem Multi-Tenant (`warehouse_tenants`, `warehouse_tenant_warehouses`, `warehouse_tenant_users`) yang dikelola oleh Admin ONE-CHITRA di `/dashboard/stock-card`.
- Mengkloning seluruh kemampuan manajemen Stock Card Audit ke `/warehouse-portal` dengan UX mobile-first untuk input Barang Masuk & Keluar.
- Mengarahkan seluruh QR code Stock Card ke `https://warehouse.chitraparatama.com/stock-card/[stockId]`.

**Non-Goals:**
- Tidak memisahkan deployment/database ke server baru.
- Tidak mengubah data operasional asli `stock_levels` dan `stock_movements` ketika auditor melakukan transaksi di `warehouse.chitraparatama.com`.

## Decisions

### 1. Multi-Host Routing di `proxy.ts`
- Deteksi host via header `x-forwarded-host` atau `host` (normalisasi lowercase tanpa port).
- Jika host adalah `warehouse.chitraparatama.com` (atau `WAREHOUSE_PORTAL_HOSTS` env untuk testing lokal bila diperlukan, serta tetap bisa diakses langsung via path `/warehouse-portal` di localhost untuk E2E):
  - `/login` -> rewrite ke `/warehouse-portal/login`
  - `/` -> rewrite ke `/warehouse-portal`
  - `/dashboard` atau `/dashboard/*` -> redirect ke `/` (portal warehouse), memblokir total akses ke ONE-CHITRA.
  - `/sign-in` atau `/sign-up` -> redirect ke `/login`.
  - `/stock-card/*`, `/print/stock-card`, `/api/*`, `/_next/*` -> diizinkan.
- Saat mengakses `/warehouse-portal` (tanpa `/login`), `proxy.ts` mengecek sesi Better Auth. Jika belum login, redirect ke `/login` (atau `/warehouse-portal/login` jika diakses via path di localhost).

### 2. Skema Multi-Tenant (`db/schema/warehouse-tenants.ts`)
- **`warehouse_tenants`**: `id`, `name`, `code` (unique), `description`, `isActive` (boolean, default true), `createdAt`, `updatedAt`.
- **`warehouse_tenant_warehouses`**: `id`, `tenantId` (FK cascade), `warehouseId` (FK ke `warehouses.id` cascade), unique `(tenantId, warehouseId)`.
- **`warehouse_tenant_users`**: `id`, `tenantId` (FK cascade), `userId` (FK ke `user.id` cascade), `role` (`'viewer' | 'auditor' | 'admin'`, default `'auditor'`), `createdAt`, unique `(tenantId, userId)`.
- Jika user punya beberapa tenant aktif, di portal warehouse ia bisa memilih tenant aktif melalui switcher di header (atau default ke tenant pertama), dan daftar warehouse yang ditampilkan otomatis terfilter oleh `warehouse_tenant_warehouses` milik tenant tersebut.

### 3. Autentikasi & Peran Portal Warehouse (`lib/warehouse-tenant.ts`)
- Login pada `/warehouse-portal/login` menggunakan `authClient.signIn.email()` (Better Auth). Setelah berhasil, server action / endpoint memverifikasi apakah user memiliki minimal 1 tenant aktif di `warehouse_tenant_users` (atau merupakan admin ONE-CHITRA). Jika tidak punya akses tenant, langsung `signOut()` dan tampilkan pesan error yang jelas.
- Peran di dalam tenant:
  - `viewer`: Hanya lihat katalog, detail, dan history masuk/keluar.
  - `auditor`: Semua hak `viewer` + input Barang Masuk (`IN`) & Barang Keluar (`OUT`) versi mobile ke `stock_card_audit_movements` + cetak stiker barcode.
  - `admin`: Semua hak `auditor` + edit Saldo Awal, Sesuaikan Qty Akhir (auto-adjustment), edit/hapus movement log, tarik Stock SAP, dan import CSV Audit.

### 4. Domain Barcode Baru (`lib/app-url.ts` & `lib/stock-card.ts`)
- Tambahkan `WAREHOUSE_PORTAL_URL = "https://warehouse.chitraparatama.com"` (bisa di-override env `NEXT_PUBLIC_WAREHOUSE_PORTAL_URL` jika perlu, default `https://warehouse.chitraparatama.com`) dan helper `getWarehousePortalUrl()` di `lib/app-url.ts`.
- Perbarui `getStockCardScanUrl(stockId)` di `lib/stock-card.ts` menjadi `${getWarehousePortalUrl()}/stock-card/${stockId}`.
- Di `app/stock-card/[stockId]/page.tsx`: cek sesi user; jika sudah login dan punya hak `auditor`/`admin` untuk warehouse tersebut, render komponen client `ScanMobileMovementForm` untuk input cepat Barang Masuk / Keluar. Jika belum login, tampilkan tombol link ke `/warehouse-portal/login?callbackUrl=/stock-card/${stockId}` (di domain `warehouse.chitraparatama.com` menjadi `/login?callbackUrl=...`).

## Risks / Trade-offs

- **[Risk] Cookie sesi Better Auth terikat domain host** → Mitigation: Better Auth secara default mengikat cookie ke host aktif request (`warehouse.chitraparatama.com` dan `one.chitraparatama.com` memiliki sesi masing-masing yang aman dan terisolasi). Tambahkan `https://warehouse.chitraparatama.com` ke `trustedOrigins` di `lib/auth.ts`.
- **[Risk] Pengujian lokal di `localhost:3000` tidak memakai hostname `warehouse.chitraparatama.com`** → Mitigation: Semua route portal tetap bisa diakses via `/warehouse-portal` dan `/warehouse-portal/login` di `localhost:3000` untuk E2E browser nyata, sementara rewrite host di `proxy.ts` diuji secara unit/integrasi header `Host: warehouse.chitraparatama.com`.

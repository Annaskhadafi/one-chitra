# Design

## Context

Lihat `proposal.md` untuk motivasi dan cakupan fitur. Saat ini `/dashboard/stock-card` hanya memanggil `getStockCardCatalogAction()` yang membaca `stock_levels`, sedangkan `/stock-card/[stockId]` membaca `stock_levels`, `delivery_items`, dan `sales_revenue_sap`. Halaman scan tersebut belum membaca `stock_movements` (movement log) dan belum memiliki mode Audit yang bersumber dari `zmc9_stock_sap`.

## Goals / Non-Goals

**Goals:**
- Menyediakan skema database terisolasi untuk mode Audit (`stock_card_audit_settings`, `stock_card_audit_stocks`, `stock_card_audit_movements`).
- Menjamin barcode QR yang sudah ada (`/stock-card/[stockId]`) tetap berfungsi tanpa cetak ulang, dengan konten mengikuti mode global (`original` atau `audit`) yang dikontrol oleh Admin.
- Menyediakan sinkronisasi awal dari `zmc9_stock_sap` + `stock_movements`, Import/Export CSV Audit, dan rekonsiliasi dua arah agar `Saldo Awal + Total Masuk - Total Keluar === Qty Saat Ini` selalu terjaga.
- Memenuhi standar UI/UX ONE-CHITRA (TanStack Virtualizer, dialog preview dokumen besar, inline status/edit, RBAC `stock-card`).

**Non-Goals:**
- Tidak mengubah alur transaksi operasional di `stock_levels` atau `stock_movements` asli (GR SAP, Delivery, Stock Transfer, Stock Opname).
- Tidak mengubah layout/format cetak stiker QR Code `/print/stock-card` selain mempertahankan `stockId` yang sudah ada.

## Decisions

### 1. Skema Database Terpisah (`db/schema/stock-card-audit.ts`)
- **`stock_card_audit_settings`**: Menyimpan konfigurasi singleton (`id = 1`, `activeMode: 'original' | 'audit'`, `updatedBy`, `updatedAt`).
  - *Alternatif*: Menyimpan di env/localStorage. Ditolak karena switch Admin harus langsung berlaku untuk semua pengguna yang melakukan scan QR dari perangkat mana saja.
- **`stock_card_audit_stocks`**: Menyimpan item stok Audit per `materialNumber + warehouseSloc`:
  - `stockId` (nullable integer, refer ke `stock_levels.id` jika cocok)
  - `productId` (nullable), `warehouseId` (nullable)
  - `materialNumber`, `oldMaterialNo`, `materialDescription`, `category`
  - `warehouseCode` (sloc), `warehouseName`, `warehouseType`
  - `openingQty` (saldo awal, default 0), `sapQty` (referensi qty dari SAP/Import), `currentQty` (qty akhir hasil sinkronisasi/edit)
  - `lastSyncedAt`, `updatedAt`, `createdAt`
  - Unique constraint pada `(materialNumber, warehouseCode)`.
- **`stock_card_audit_movements`**: Menyimpan movement log khusus Audit:
  - `auditStockId` (FK ke `stock_card_audit_stocks.id` dengan cascade delete)
  - `direction` (`'IN' | 'OUT'`)
  - `quantity` (integer positif; arah ditentukan oleh `direction`)
  - `type` (`GR_SAP`, `GR_MANUAL`, `DELIVERY`, `TRANSFER_IN`, `TRANSFER_OUT`, `AUDIT_ADJUSTMENT`)
  - `referenceNumber`, `notes`, `movementDate`, `recordedBy`, `createdAt`

### 2. Pemetaan Barcode (`stockId`) dan Sinkronisasi SAP
- Saat tarik data dari `zmc9_stock_sap`, sistem melakukan normalisasi `stor_loc` menggunakan `normalizeSloc` dari `lib/sloc.ts` lalu mencocokkan `(materialNumber, sloc)` ke `products`, `warehouses`, dan `stock_levels.id`.
- Jika `stock_levels.id` ditemukan, `auditStock.stockId` diisi dengan ID tersebut sehingga scan `/stock-card/[stockId]` otomatis menemukan baris Audit-nya.
- Movement log dari `stock_movements` disalin ke `stock_card_audit_movements` berdasarkan kecocokan `(productId, warehouseId)`: `quantity > 0` dipetakan ke `direction = 'IN'`, `quantity < 0` ke `direction = 'OUT'` (nilai absolut disimpan di `quantity`).
- `openingQty` awal dihitung atau diset default `0` (atau opsional selisih awal jika diinginkan), dan setiap kali ada perubahan di `openingQty` atau `stock_card_audit_movements`, `recalculateAuditStock(auditStockId)` menghitung ulang `totalIn`, `totalOut`, dan `currentQty = openingQty + totalIn - totalOut`.

### 3. Rekonsiliasi Dua Arah (`Variance` & Auto-Adjustment)
- Jika `sapQty` (atau target qty dari import/edit) berbeda dengan `openingQty + totalIn - totalOut`, UI menampilkan badge `Selisih: +/- X`.
- Admin memiliki 3 cara menyelaraskan:
  1. Mengedit `openingQty` (Saldo Awal) -> `currentQty` otomatis terhitung ulang.
  2. Menambah / mengedit / menghapus baris di `History Masuk` atau `History Keluar` -> `totalIn`, `totalOut`, dan `currentQty` otomatis terhitung ulang.
  3. Mengubah `Qty Akhir` langsung dan menekan "Sesuaikan" -> server action menghitung `diff = targetQty - (openingQty + totalIn - totalOut)` dan menyisipkan baris `AUDIT_ADJUSTMENT` (`IN` jika `diff > 0`, `OUT` jika `diff < 0`) ke `stock_card_audit_movements`, lalu memperbarui `currentQty = targetQty`.

### 4. RBAC & Keamanan Halaman Scan (`/stock-card/[stockId]`)
- `lib/navigation.ts`: Mengubah atau memastikan resource `stock-card` terdaftar untuk menu `/dashboard/stock-card`.
- Server actions mutasi (ubah mode global, tarik SAP, import CSV, edit audit stock, CRUD audit movement) wajib memanggil `getAuthenticatedSession("stock-card", "edit")` dan memverifikasi `session.user.role === "admin" || hasPermission("stock-card", "edit")`.
- Halaman publik `/stock-card/[stockId]` membaca `stock_card_audit_settings.activeMode` secara server-side (dengan `dynamic = "force-dynamic"`). Jika `audit`, ia mengambil data dari `stock_card_audit_stocks` + `stock_card_audit_movements` berdasarkan `stockId` (fallback ke pesan jelas jika belum ada data audit untuk barcode tersebut).

### 5. Virtualisasi Tabel & UX Dialog
- `StockCardManager` menggunakan `@tanstack/react-virtual` (`useVirtualizer`) pada container `h-[600px] overflow-auto relative` dengan `before` & `after` padding rows.
- Klik baris atau tombol Detail membuka `StockCardDetailDialog` (`sm:max-w-5xl`) yang menampilkan ringkasan `Nama Warehouse`, `Total Barang Masuk`, `Total Barang Keluar`, `Qty Saat Ini`, serta tab `History Masuk` dan `History Keluar` (dengan kontrol edit khusus Admin saat mode Audit aktif).

## Risks / Trade-offs

- **[Risk] Barcode lama tidak ditemukan di data Audit setelah tarik SAP** → Mitigation: Jika `stockId` belum ada di `stock_card_audit_stocks` saat mode Audit aktif, `/stock-card/[stockId]` menampilkan status informatif (data belum masuk audit / qty 0) tanpa crash.
- **[Risk] Performa query saat memuat ribuan baris di `/dashboard/stock-card`** → Mitigation: Agregasi `totalIn` dan `totalOut` dilakukan di SQL (`GROUP BY` subquery) sebelum dikirim ke client, dan rendering tabel memakai TanStack Virtualizer.
- **[Risk] Non-admin mencoba memanggil server action switch/edit** → Mitigation: Validasi otorisasi ketat di level server action, bukan hanya menyembunyikan tombol di UI.

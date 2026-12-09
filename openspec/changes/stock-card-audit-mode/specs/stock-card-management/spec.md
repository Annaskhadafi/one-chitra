# Spec Delta

## Purpose

Mengatur manajemen Stock Card dua mode (Original dan Audit), kendali switch global oleh admin, sinkronisasi Stock SAP dengan movement log, rekonsiliasi selisih stok, serta penyajian detail dan hasil scan barcode secara konsisten.

## ADDED Requirements

### Requirement: Admin Global Mode Switch
Sistem SHALL menyediakan pengaturan mode global (`original` atau `audit`) yang hanya dapat diubah oleh Admin atau pengguna dengan permission `stock-card:edit`.

#### Scenario: Admin mengubah mode ke Audit
- **WHEN** Admin mengaktifkan switch mode ke `Audit` di halaman `/dashboard/stock-card`
- **THEN** sistem menyimpan mode aktif `audit` ke database dan memperbarui tampilan `/dashboard/stock-card` serta `/stock-card/[stockId]` menjadi versi Audit

#### Scenario: Non-admin mengakses Stock Card atau scan barcode
- **WHEN** pengguna non-admin membuka `/dashboard/stock-card` atau memindai QR barcode `/stock-card/[stockId]`
- **THEN** kontrol switch mode tidak ditampilkan/tidak dapat diubah dan sistem menampilkan data sesuai mode aktif yang ditetapkan Admin

### Requirement: Isolated Audit Storage and SAP Sync
Sistem SHALL menyimpan data Stock Card versi Audit pada tabel terpisah dari `stock_levels` dan `stock_movements` operasional asli, dengan kemampuan menarik data awal dari `zmc9_stock_sap` dan `stock_movements`.

#### Scenario: Inisialisasi atau tarik ulang data Audit dari Stock SAP
- **WHEN** Admin menekan tombol tarik data dari Stock SAP pada mode Audit
- **THEN** sistem menyalin qty dari `zmc9_stock_sap` dan movement log dari `stock_movements` ke tabel Audit, memetakan `stockId` berdasarkan kecocokan `Material Number` dan `Warehouse Sloc` tanpa mengubah `stock_levels` atau `stock_movements` asli

#### Scenario: Item SAP belum memiliki stockId barcode
- **WHEN** item dari `zmc9_stock_sap` atau hasil import tidak ditemukan di `stock_levels`
- **THEN** sistem tetap menyimpan item tersebut ke tabel Audit dengan penanda belum terhubung barcode

### Requirement: Audit CSV Import and Export
Sistem SHALL menyediakan fitur Import CSV (dengan unduh template CSV dan pemetaan kolom) serta Export CSV khusus untuk data Stock Card Audit.

#### Scenario: Import CSV data Audit dengan field mapping
- **WHEN** Admin mengunggah file CSV pada dialog Import Audit dan memetakan kolom ke field database
- **THEN** sistem memperbarui atau menambahkan data Stock Card Audit serta menghitung ulang selisih terhadap Audit Movement Log

#### Scenario: Download template dan export CSV
- **WHEN** Admin menekan tombol Download Template CSV atau Export CSV
- **THEN** sistem mengunduh file CSV dengan header standar atau data tabel Stock Card yang sedang aktif

### Requirement: Bidirectional Audit Stock Reconciliation
Sistem SHALL menghitung `Qty Log = Saldo Awal + Total Barang Masuk - Total Barang Keluar` pada mode Audit, menandai selisih terhadap `Qty Target/SAP`, dan menyediakan rekonsiliasi dua arah agar `History Masuk`, `History Keluar`, dan `Qty Saat Ini` selalu sinkron.

#### Scenario: Deteksi selisih antara Qty SAP dan Movement Log
- **WHEN** nilai `Qty Saat Ini` target Audit berbeda dengan hasil perhitungan `Saldo Awal + Total Masuk - Total Keluar`
- **THEN** sistem menampilkan indikator status selisih (`Variance`) beserta nilai selisihnya

#### Scenario: Penyesuaian manual lewat Saldo Awal atau History Masuk/Keluar
- **WHEN** Admin mengubah `Saldo Awal` atau menambah, mengedit, atau menghapus baris pada History Masuk atau History Keluar Audit
- **THEN** sistem menghitung ulang `Total Barang Masuk`, `Total Barang Keluar`, dan `Qty Saat Ini` secara otomatis sehingga tetap sinkron

#### Scenario: Penyesuaian otomatis ke Qty Akhir
- **WHEN** Admin mengedit nilai `Qty Akhir` dan memilih aksi "Sesuaikan Qty Akhir"
- **THEN** sistem membuat entri adjustment pada Audit Movement Log sebesar selisihnya sehingga `Saldo Awal + Total Masuk - Total Keluar` sama dengan `Qty Saat Ini`

### Requirement: Unified Stock Card Detail and Barcode Scan View
Sistem SHALL menampilkan Nama Warehouse, Total Barang Masuk, Total Barang Keluar, Qty Saat Ini, serta daftar History Masuk dan History Keluar pada preview detail di `/dashboard/stock-card` dan halaman scan `/stock-card/[stockId]` untuk mode Original maupun Audit.

#### Scenario: Scan barcode pada mode Original aktif
- **WHEN** pengguna memindai QR `/stock-card/[stockId]` saat mode global adalah `original`
- **THEN** halaman menampilkan Nama Warehouse, Total Masuk, Total Keluar, Qty Saat Ini, serta History Masuk dan Keluar dari data operasional asli (`stock_levels` dan `stock_movements`)

#### Scenario: Scan barcode pada mode Audit aktif
- **WHEN** pengguna memindai QR `/stock-card/[stockId]` saat mode global adalah `audit`
- **THEN** halaman menampilkan Nama Warehouse, Total Masuk, Total Keluar, Qty Saat Ini, serta History Masuk dan Keluar dari data versi Audit yang dikendalikan Admin

### Requirement: RBAC Registration and Virtualized Table
Sistem SHALL mendaftarkan resource `stock-card` pada `lib/navigation.ts` untuk permission RBAC dan merender tabel utama `/dashboard/stock-card` menggunakan TanStack Virtualizer.

#### Scenario: Render tabel katalog Stock Card
- **WHEN** pengguna dengan permission `stock-card:view` membuka `/dashboard/stock-card`
- **THEN** tabel daftar Stock Card dirender menggunakan virtualisasi baris pada kontainer tinggi tetap dengan performa mulus

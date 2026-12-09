# Spec Delta

## Purpose

Menyediakan portal mirroring Stock Card Audit multi-tenant pada domain warehouse.chitraparatama.com dengan autentikasi terpisah, isolasi akses dari ONE-CHITRA, input barang masuk/keluar versi mobile, manajemen tenant di ONE-CHITRA, dan URL barcode baru.

## ADDED Requirements

### Requirement: Domain Isolation and Multi-Host Routing
Sistem SHALL mengarahkan permintaan host `warehouse.chitraparatama.com` ke portal warehouse (`/warehouse-portal/*`) dan memblokir akses ke seluruh rute `/dashboard/*` milik ONE-CHITRA dari host tersebut.

#### Scenario: Akses root domain warehouse.chitraparatama.com tanpa sesi
- **WHEN** pengguna mengakses `https://warehouse.chitraparatama.com/` tanpa cookie sesi aktif
- **THEN** sistem mengarahkan pengguna ke halaman login terpisah `warehouse.chitraparatama.com/login`

#### Scenario: Auditor mencoba mengakses rute internal ONE-CHITRA dari domain warehouse
- **WHEN** pengguna pada host `warehouse.chitraparatama.com` mengakses `/dashboard` atau `/dashboard/security/users`
- **THEN** sistem menolak akses ke rute internal ONE-CHITRA dan mengarahkan kembali ke portal warehouse

### Requirement: Dedicated Warehouse Portal Login
Sistem SHALL menyediakan halaman login terpisah (`/warehouse-portal/login` / `warehouse.chitraparatama.com/login`) dengan desain visual khusus portal warehouse yang memvalidasi kredensial serta keanggotaan tenant warehouse aktif.

#### Scenario: Login berhasil oleh user yang terdaftar pada tenant aktif
- **WHEN** pengguna memasukkan email dan password yang valid dan terdaftar di minimal satu tenant warehouse aktif
- **THEN** sistem membuat sesi autentikasi dan mengarahkan pengguna ke portal Stock Card Warehouse

#### Scenario: Login ditolak untuk user tanpa penugasan tenant
- **WHEN** pengguna memasukkan kredensial valid tetapi tidak terdaftar pada tenant warehouse mana pun (dan bukan super-admin)
- **THEN** sistem menolak masuk ke portal warehouse dengan pesan bahwa akun belum memiliki akses tenant

### Requirement: Multi-Tenant Warehouse Management in ONE-CHITRA
Sistem SHALL menyediakan manajemen Tenant Warehouse dan penugasan User (beserta peran `viewer`, `auditor`, atau `admin`) di dalam halaman `/dashboard/stock-card` ONE-CHITRA.

#### Scenario: Admin membuat tenant dan menetapkan warehouse serta user auditor
- **WHEN** Admin ONE-CHITRA membuat tenant baru, memilih daftar warehouse yang dicakup, dan menambahkan user dengan peran `auditor`
- **THEN** sistem menyimpan relasi tenant-warehouse-user sehingga user tersebut hanya melihat data Stock Card Audit untuk warehouse milik tenantnya di portal warehouse

### Requirement: Mirrored Stock Card Features and Mobile Inbound/Outbound Input
Sistem SHALL menyediakan seluruh fitur manajemen Stock Card Audit di portal warehouse sesuai peran tenant, dilengkapi antarmuka input Barang Masuk (`IN`) dan Barang Keluar (`OUT`) versi mobile yang menyimpan ke `stock_card_audit_movements`.

#### Scenario: Auditor menginput Barang Masuk atau Keluar melalui versi mobile
- **WHEN** pengguna dengan peran `auditor` atau `admin` memilih item Stock Card (atau lewat scan QR), memilih arah `Masuk` atau `Keluar`, mengisi qty dan catatan, lalu menekan simpan
- **THEN** sistem mencatat transaksi ke `stock_card_audit_movements`, menghitung ulang `totalIn`, `totalOut`, dan `currentQty` pada `stock_card_audit_stocks`, serta tidak mengubah `stock_levels` atau `stock_movements` asli

#### Scenario: Viewer hanya dapat melihat dan memfilter Stock Card
- **WHEN** pengguna dengan peran `viewer` membuka portal warehouse
- **THEN** pengguna dapat melihat daftar Stock Card, detail, dan history masuk/keluar sesuai tenant-nya tanpa kontrol tambah/edit/hapus transaksi

### Requirement: Warehouse Domain QR Barcode and Public Scan with Auditor Action
Sistem SHALL menghasilkan URL QR barcode Stock Card dengan domain `https://warehouse.chitraparatama.com/stock-card/[stockId]` serta menampilkan form input Barang Masuk/Keluar mobile langsung pada halaman scan apabila auditor sudah login.

#### Scenario: Cetak stiker barcode Stock Card menggunakan domain baru
- **WHEN** pengguna mencetak stiker QR Stock Card dari ONE-CHITRA maupun portal warehouse
- **THEN** URL QR code yang tertanam mengarah ke `https://warehouse.chitraparatama.com/stock-card/[stockId]`

#### Scenario: Scan barcode oleh tamu vs auditor yang sudah login
- **WHEN** QR `/stock-card/[stockId]` dipindai
- **THEN** tamu publik melihat detail Stock Card (Nama Warehouse, Total Masuk, Total Keluar, Qty Saat Ini, History Masuk/Keluar) beserta tombol login auditor, sedangkan auditor yang sudah login dan memiliki akses warehouse tersebut langsung melihat form mobile input Barang Masuk/Keluar

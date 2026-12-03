# Spec Delta

## Purpose

Menyediakan AI Engine & Prompt Studio dinamis berbasis database untuk mengatur provider AI (9Router dan Ollama), parameter model, persona per role, kredensial hybrid aman, matriks izin MCP tools per role, serta Knowledge Base FAQ/SOP.

## ADDED Requirements

### Requirement: Pengaturan AI Engine global tersimpan di database
Sistem SHALL menyimpan konfigurasi AI Engine global di database meliputi provider utama dan fallback (`9Router` dan `Ollama`), Base URL, nama model, `temperature`, `maxHistoryMessages`, `timeoutMs`, dan `systemPrompt` utama, dengan fallback otomatis ke `.env` apabila nilai di database kosong.

#### Scenario: Admin memperbarui parameter model dan prompt global
- **WHEN** admin mengubah model, temperature, batas history, dan System Prompt lalu menyimpan konfigurasi
- **THEN** pesan WhatsApp dan Simulator berikutnya langsung menggunakan konfigurasi baru dari database

### Requirement: Pengelolaan API Key secara Hybrid Aman
Sistem SHALL membaca API Key AI dari `.env` sebagai nilai bawaan dan mengizinkan admin menyimpan API Key *override* di database dalam keadaan ter-masking tanpa pernah mengirimkan nilai plaintext API Key kembali ke antarmuka klien.

#### Scenario: Admin menyimpan API Key override dan memuat ulang halaman
- **WHEN** admin mengisi API Key baru pada form AI Studio, menyimpan, lalu memuat ulang `/dashboard/whatsapp`
- **THEN** antarmuka hanya menampilkan indikator status terkonfigurasi dan akhiran termasking (misalnya `••••1234`), sementara backend tetap menggunakan kunci yang tersimpan

### Requirement: Persona dan instruksi khusus per Role
Sistem SHALL mendukung konfigurasi *override* per role (`admin`, `management`, `sales`, `inventory`, `technician`, `external`) untuk instruksi tambahan, gaya bahasa, dan model AI opsional yang digabungkan ke konteks AI saat nomor dengan role tersebut berinteraksi.

#### Scenario: User berrole sales berinteraksi dengan AI Bot
- **WHEN** nomor WhatsApp berrole `sales` mengirim pesan ke bot
- **THEN** AI Agent menggabungkan System Prompt global dengan instruksi khusus role `sales`

### Requirement: Matriks izin MCP Tools per Role
Sistem SHALL menyediakan matriks pengaturan untuk mengaktifkan atau menonaktifkan setiap MCP tool (`check_stock_inventory`, `get_revenue_summary`, `create_sales_quotation`, `get_pending_approvals`, `get_quotation_detail`, `get_customer_info`, `get_delivery_status`) per role, yang dievaluasi bersama flag akses nomor terdaftar.

#### Scenario: Tool dinonaktifkan untuk suatu role di matriks
- **WHEN** tool `get_customer_info` dinonaktifkan untuk role `external` dan nomor `external` meminta data pelanggan
- **THEN** tool tersebut tidak disertakan ke daftar tools yang dikirim ke LLM dan tidak dapat dieksekusi

### Requirement: Knowledge Base FAQ dan SOP untuk konteks AI
Sistem SHALL menyediakan modul CRUD Knowledge Base berisi judul, kategori, konten Q&A/SOP, status aktif, dan lampiran dokumen opsional melalui `uploadFile` serta `/api/uploads/[...path]`, yang disuntikkan ke konteks AI saat relevan.

#### Scenario: AI menjawab pertanyaan berdasarkan Knowledge Base aktif
- **WHEN** admin menambahkan entri Knowledge Base tentang SOP pengiriman dan mengaktifkannya, lalu user menanyakan topik tersebut
- **THEN** AI Agent menyertakan entri Knowledge Base yang relevan ke dalam prompt sistem dan memberikan jawaban sesuai SOP tersebut

# Spec Delta

## Purpose

Mengatur perilaku operasional WhatsApp Bot secara dinamis meliputi Global AI Master Switch, jam operasional dan pesan di luar jam kerja, aturan keyword auto-reply instan, mode penanganan nomor tak terdaftar, rate limiting, dan durasi timeout konfirmasi approval.

## ADDED Requirements

### Requirement: Global AI Master Switch
Sistem SHALL menyediakan saklar utama (`aiEnabled`) untuk mengaktifkan atau menonaktifkan seluruh pemrosesan AI Bot secara global tanpa mematikan penerimaan pesan masuk ke Live Inbox.

#### Scenario: Global AI dimatikan sementara
- **WHEN** admin menonaktifkan Global AI Master Switch dan ada pesan masuk dari nomor terdaftar
- **THEN** pesan masuk tetap tercatat di database dan Live Inbox, namun AI Bot tidak membalas otomatis (atau mengirim pesan fallback non-AI jika dikonfigurasi)

### Requirement: Jam Operasional dan Away Message otomatis
Sistem SHALL mengizinkan admin mengatur jadwal jam operasional per hari (zona waktu `Asia/Makassar`) dan teks *Away Message* yang dikirim otomatis apabila pesan masuk di luar jam operasional.

#### Scenario: Pesan masuk di luar jam operasional
- **WHEN** fitur jam operasional aktif dan pesan masuk di luar rentang jam kerja yang ditentukan
- **THEN** sistem membalas dengan *Away Message* yang telah dikonfigurasi dan mencatat pesan masuk ke Live Inbox

### Requirement: Keyword Auto-Reply Instan tanpa memanggil LLM
Sistem SHALL mendukung daftar aturan *Keyword Auto-Reply* (tipe pencocokan `exact`, `contains`, atau `regex`, beserta prioritas dan status aktif) yang membalas secara instan sebelum memanggil LLM apabila cocok.

#### Scenario: Pesan user cocok dengan aturan keyword aktif
- **WHEN** user mengirim pesan yang cocok dengan aturan keyword aktif (misalnya `INFO` atau `HELP`)
- **THEN** sistem langsung membalas dengan teks balasan aturan tersebut tanpa memanggil API LLM eksternal

### Requirement: Mode penanganan nomor tidak terdaftar
Sistem SHALL menyediakan pilihan mode penanganan nomor belum terdaftar: `reject` (kirim pesan penolakan kustom), `forward_inbox` (catat ke Live Inbox untuk admin tanpa balasan AI), atau `guest_limited` (izinkan AI menjawab hanya berdasarkan Knowledge Base publik tanpa akses MCP tools ERP).

#### Scenario: Nomor baru menghubungi bot saat mode forward_inbox aktif
- **WHEN** nomor tidak terdaftar mengirim pesan ketika mode diset ke `forward_inbox`
- **THEN** sistem membuat percakapan di Live Inbox berstatus belum terdaftar dan mengirimkan pesan sambutan kustom tanpa mengeksekusi MCP tools

### Requirement: Rate Limit anti-spam dan Timeout Approval dinamis
Sistem SHALL memberlakukan batas jumlah pesan per menit per nomor (`rateLimitPerMinute`) dan menggunakan nilai `approvalTimeoutMinutes` dari database untuk masa berlaku konfirmasi 2-langkah (`SETUJU`/`TOLAK`).

#### Scenario: Nomor melebihi batas pesan per menit
- **WHEN** satu nomor mengirim pesan melebihi `rateLimitPerMinute` dalam 1 menit
- **THEN** sistem menahan pemanggilan LLM dan membalas peringatan batas kecepatan singkat

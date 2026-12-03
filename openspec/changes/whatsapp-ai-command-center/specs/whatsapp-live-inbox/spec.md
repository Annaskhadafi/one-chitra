# Spec Delta

## Purpose

Menyediakan antarmuka Live Chat Inbox 2-arah dengan kontrol Human Takeover / Pause AI per percakapan serta AI Bot Simulator (Playground) untuk menguji respons AI dan eksekusi MCP tools di dashboard.

## ADDED Requirements

### Requirement: Live Chat Inbox menampilkan percakapan dan riwayat pesan
Sistem SHALL menampilkan daftar percakapan WhatsApp aktif di `/dashboard/whatsapp` yang diurutkan berdasarkan aktivitas terbaru dan memungkinkan admin melihat riwayat pesan masuk/keluar secara penuh.

#### Scenario: Admin membuka percakapan di Live Inbox
- **WHEN** admin memilih salah satu kontak pada daftar percakapan di tab Live Inbox
- **THEN** sistem menampilkan kronologi pesan masuk dan keluar beserta status pengiriman dan metadata tool calls

### Requirement: Admin dapat membalas pesan secara manual via WhatsApp Gateway
Sistem SHALL memungkinkan pengguna berizin `whatsapp:edit` mengirim balasan teks atau lampiran media secara manual dari Live Inbox ke nomor WhatsApp tujuan melalui WhatsApp Gateway.

#### Scenario: Pengiriman balasan manual berhasil
- **WHEN** admin mengetik pesan di kolom input Live Inbox dan menekan tombol Kirim
- **THEN** sistem mengirim pesan melalui WhatsApp Gateway, menyimpannya ke database sebagai pesan outbound manual, dan memperbarui tampilan chat

#### Scenario: Pengiriman gagal karena Gateway offline
- **WHEN** admin mengirim balasan manual saat WhatsApp Gateway tidak terhubung
- **THEN** sistem menampilkan pesan error yang jelas dan menandai status pesan sebagai `failed`

### Requirement: Human Takeover dan Pause AI per percakapan
Sistem SHALL menyediakan toggle `Pause AI / Human Takeover` per percakapan sehingga pesan masuk baru dari nomor tersebut tidak diproses otomatis oleh AI Bot selama mode takeover aktif.

#### Scenario: AI dijeda saat Human Takeover aktif
- **WHEN** admin mengaktifkan mode Human Takeover pada sebuah percakapan dan kontak tersebut mengirim pesan baru
- **THEN** sistem menyimpan pesan masuk ke database dan menampilkannya di Live Inbox tanpa memicu balasan otomatis dari AI Bot

#### Scenario: AI diaktifkan kembali
- **WHEN** admin menonaktifkan mode Human Takeover pada percakapan tersebut
- **THEN** pesan masuk berikutnya kembali diproses secara normal oleh AI Bot sesuai konfigurasi aktif

### Requirement: AI Bot Simulator untuk uji coba tanpa kirim ke WhatsApp asli
Sistem SHALL menyediakan tab AI Bot Simulator di `/dashboard/whatsapp` untuk menguji respons AI, System Prompt, Knowledge Base, dan pemanggilan MCP tools dengan simulasi role tertentu tanpa mengirim pesan ke WhatsApp Gateway eksternal.

#### Scenario: Admin menjalankan simulasi chat dengan role pilihan
- **WHEN** admin memilih simulasi role (misalnya `sales` atau `management`) dan mengirim pesan uji di AI Bot Simulator
- **THEN** sistem menjalankan pipeline AI Agent secara *dry-run* menggunakan konfigurasi database aktif, menampilkan balasan bot, serta menampilkan detail tool calls dan latensi eksekusi

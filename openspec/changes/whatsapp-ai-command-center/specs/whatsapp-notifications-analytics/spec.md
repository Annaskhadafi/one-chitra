# Spec Delta

## Purpose

Menyediakan editor template notifikasi event ERP dengan variabel dinamis, fitur broadcast lanjutan dengan lampiran media dan filter target, serta dashboard analitik trafik pesan dan performa AI Bot.

## ADDED Requirements

### Requirement: Editor Template Notifikasi Event ERP
Sistem SHALL menyediakan pengelolaan template pesan untuk event notifikasi (`quotation_approval`, `quotation_result`, `stock_minimum_alert`, `delivery_status`) lengkap dengan daftar variabel dinamis (`{{quotationNumber}}`, `{{customerName}}`, dll.), toggle aktif per event, dan tombol pratinjau/reset ke default.

#### Scenario: Admin mengubah template notifikasi approval quotation
- **WHEN** admin mengedit isi template `quotation_approval` dengan variabel `{{quotationNumber}}` dan menyimpannya
- **THEN** event pengajuan approval berikutnya mengirim pesan WhatsApp menggunakan format template terbaru dari database

### Requirement: Broadcast Lanjutan dengan lampiran media dan filter target
Sistem SHALL memungkinkan admin mengirim broadcast ke target berdasarkan role atau pilihan nomor spesifik dengan dukungan lampiran dokumen/gambar yang diunggah melalui `uploadFile` (`app/actions/upload.ts`) dan disajikan melalui `/api/uploads/[...path]`.

#### Scenario: Broadcast dengan lampiran PDF berhasil dikirim
- **WHEN** admin memilih role target, mengunggah file PDF melalui aksi upload terpusat, mengisi caption, dan mengirim broadcast
- **THEN** sistem menyimpan URL proxy `/api/uploads/...`, mengirim dokumen ke seluruh penerima aktif yang mengizinkan broadcast, dan mencatat hasilnya di `whatsapp_notification_logs`

### Requirement: Dashboard Analytics trafik dan performa AI
Sistem SHALL menampilkan tab Analytics berisi ringkasan metrik jumlah pesan masuk/keluar, rasio balasan AI vs manual admin, frekuensi eksekusi masing-masing MCP tool, tingkat kegagalan pengiriman, serta rata-rata waktu respons AI dalam rentang waktu pilihan.

#### Scenario: Admin melihat ringkasan analitik 7 hari terakhir
- **WHEN** admin membuka tab Analytics di `/dashboard/whatsapp`
- **THEN** sistem menampilkan grafik dan kartu KPI berdasarkan data aktual di `whatsapp_messages` dan `whatsapp_notification_logs`

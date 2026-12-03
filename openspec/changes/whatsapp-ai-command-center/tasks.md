# Tasks

## 1. Database Schema, Seeding & Konfigurasi Dasar

- [x] 1.1 Perbarui `db/schema/whatsapp.ts` dengan tabel `whatsapp_settings`, `whatsapp_role_configs`, `whatsapp_knowledge_base`, `whatsapp_keyword_rules`, `whatsapp_notification_templates`, serta kolom ekstensi pada `whatsapp_conversations` (`contactName`, `isRegistered`, `aiPaused`, `aiPausedBy`, `aiPausedAt`, `unreadCount`) dan `whatsapp_messages` (`senderRole`, `providerUsed`, `modelUsed`, `latencyMs`); verifikasi ekspor di `db/schema/index.ts`.
- [x] 1.2 Sinkronkan schema ke PostgreSQL dengan `npm run db:push` dan verifikasi seluruh tabel serta kolom baru terbentuk tanpa error.
- [x] 1.3 Buat modul `lib/whatsapp/config.ts` berisi helper `ensureWhatsAppDefaults()` (auto-seed settings, 6 role configs, dan 4 template notifikasi default) serta helper masking API Key Hybrid Aman; verifikasi unit/script pemanggilan fungsi mengembalikan konfigurasi valid tanpa membocorkan plaintext API key.

## 2. Backend AI Engine, Automation Pipeline & Notification Templates

- [x] 2.1 Perbarui `lib/ai/9router-client.ts` dan `lib/ai/whatsapp-agent.ts` agar membaca konfigurasi dinamis dari `whatsapp_settings` & `whatsapp_role_configs` (fallback ke `.env`), mendukung mode `dryRun` (Simulator), serta mencatat `latencyMs`, `providerUsed`, dan `modelUsed`.
- [x] 2.2 Implementasikan pipeline otomasi di `lib/ai/whatsapp-agent.ts`: pengecekan `aiPaused` (Human Takeover), `unregisteredMode` (`reject` / `forward_inbox` / `guest_limited`), `rateLimitPerMinute`, `approvalTimeoutMinutes` dinamis, `whatsapp_keyword_rules` (`exact` / `contains` / `regex`), `aiEnabled`, jam operasional (`Asia/Makassar`) + `awayMessage`, serta injeksi `whatsapp_knowledge_base` & matriks `allowedTools` per role; verifikasi setiap jalur dengan script test `dryRun`.
- [x] 2.3 Perbarui `lib/whatsapp/notifications.ts` agar merender template dinamis dari `whatsapp_notification_templates` dengan interpolasi variabel `{{...}}` dan mendukung broadcast lampiran media dari URL `/api/uploads/...`; verifikasi rendering template untuk seluruh eventType.

## 3. Server Actions, RBAC & Upload Integration

- [x] 3.1 Perbarui `app/actions/whatsapp.ts` dengan Server Actions berproteksi RBAC (`whatsapp:view`, `whatsapp:create`, `whatsapp:edit`, `whatsapp:delete`) untuk: Live Inbox (list percakapan, detail pesan, balas manual, toggle Human Takeover), AI Bot Simulator, AI Studio Settings (Hybrid API key masking), Role Configs & Tool Matrix, Knowledge Base CRUD, Keyword Rules CRUD, Notification Templates CRUD, Broadcast Media, dan Analytics.
- [x] 3.2 Pastikan seluruh unggahan media (lampiran chat manual, dokumen Knowledge Base, lampiran Broadcast) memanggil `uploadFile` (`app/actions/upload.ts`) dan merender URL melalui `resolveUploadUrl()` + proxy `/api/uploads/[...path]`; verifikasi tidak ada URL S3 langsung atau presigned URL yang tersimpan.

## 4. Antarmuka Dashboard Modular `/dashboard/whatsapp`

- [x] 4.1 Refaktor `app/dashboard/whatsapp/page.tsx` dan buat komponen modular di `app/dashboard/whatsapp/_components/` untuk navigasi tab Command Center (Live Inbox, Bot Simulator, AI Studio, Automation & Rules, Tools & Knowledge Base, Notifikasi & Broadcast, Whitelist Nomor, Device/QR, Analytics).
- [x] 4.2 Implementasikan `live-inbox-tab.tsx` (split-pane dengan TanStack Virtualizer pada daftar percakapan dan thread pesan, badge unread, tombol Human Takeover / Pause AI, input balas manual + upload media) serta `bot-simulator-tab.tsx` (chat uji coba, pemilih role, inspektor JSON `toolCalls` & `latencyMs`).
- [x] 4.3 Implementasikan `ai-studio-tab.tsx` (Provider/Model/Temperature/History/Timeout, Hybrid API Key masking + tombol reset ke `.env`, System Prompt editor, dan sub-tab Per-Role Persona + MCP Tool Matrix).
- [x] 4.4 Implementasikan `automation-tab.tsx` (Global AI Switch, jadwal jam operasional per hari, Unregistered Mode, Rate Limit, Approval Timeout, CRUD Keyword Rules) dan `knowledge-base-tab.tsx` (CRUD Q&A/SOP + upload dokumen + tabel virtualized).
- [x] 4.5 Implementasikan `notifications-broadcast-tab.tsx` (Editor Template Event ERP dengan pratinjau variabel + Broadcast target role/nomor dengan lampiran media), `analytics-tab.tsx` (KPI & grafik trafik/tool usage), dan perbarui `numbers-whitelist-tab.tsx` dengan TanStack Virtualizer.

## 5. Verifikasi Integrasi, E2E Browser Test & Dokumentasi

- [x] 5.1 Jalankan `npm run build` atau `npx tsc --noEmit` untuk memastikan tidak ada error TypeScript atau build di seluruh modul `app/dashboard/whatsapp`, `app/actions/whatsapp.ts`, dan `lib/ai/`.
- [x] 5.2 Jalankan pengujian E2E browser nyata pada `http://localhost:3000/dashboard/whatsapp` menggunakan Playwright dan akun `.env.e2e.local` untuk memverifikasi login, perpindahan seluruh tab, AI Bot Simulator (dry-run), penyimpanan konfigurasi AI Studio (API key tetap ter-masking setelah reload), toggle Human Takeover di Live Inbox, serta ambil screenshot bukti di `output/playwright/`.
- [ ] 5.3 Perbarui `graphify` (`graphify update .`) dan jalankan skrip pembaruan presentasi bulanan `update-monthly-presentation.py` setelah seluruh tes lulus, lalu bersihkan artefak tes sementara dari repository.

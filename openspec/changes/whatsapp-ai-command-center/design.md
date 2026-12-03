# Design

## Context

Saat ini modul WhatsApp di `/dashboard/whatsapp` menggunakan 4 tabel di `db/schema/whatsapp.ts` (`whatsapp_registered_numbers`, `whatsapp_conversations`, `whatsapp_messages`, `whatsapp_notification_logs`), sebuah *agent* monolitik di `lib/ai/whatsapp-agent.ts` dengan `systemPrompt` serta 7 MCP tools *hardcoded*, klien AI di `lib/ai/9router-client.ts` yang membaca `.env`, serta `lib/whatsapp/notifications.ts` dengan template statis. Resource `whatsapp` sudah terdaftar di `lib/navigation.ts`.

Lihat `proposal.md` untuk motivasi dan daftar kapabilitas target.

## Goals / Non-Goals

**Goals:**
- Memisahkan seluruh konfigurasi AI, prompt, role overrides, tool permissions, automation rules, knowledge base, dan notification templates ke tabel PostgreSQL (`db/schema/whatsapp.ts`) dengan *fallback* aman ke `.env` / nilai default.
- Menyediakan antarmuka `/dashboard/whatsapp` yang modular: Live Inbox (dengan Human Takeover), AI Bot Simulator (*dry-run*), AI Studio, Automation & Keyword Rules, Tools & Knowledge Base, Notification Templates & Broadcast Media, Whitelist Nomor, Device/QR, dan Analytics.
- Memenuhi standar ONE-CHITRA: `uploadFile` + `/api/uploads/[...path]` + `resolveUploadUrl()`, RBAC `whatsapp:{view,create,edit,delete}`, serta TanStack Virtualizer untuk daftar bervolume besar.

**Non-Goals:**
- Mengganti layanan eksternal `WA_GATEWAY_URL` (gateway Node/Baileys tetap berjalan di port 3001 sebagai transport WhatsApp).
- Membangun *vector database* / *embedding* eksternal baru untuk Knowledge Base WhatsApp pada fase ini (menggunakan pencarian/filtering teks & injeksi konteks terstruktur dengan batas karakter/token agar tetap cepat dan ringan).
- Mengubah alur approval engine utama di luar WhatsApp two-way confirmation.

## Decisions

### 1. Struktur Database (`db/schema/whatsapp.ts`)
Menambahkan 5 tabel baru dan memperluas 2 tabel yang ada:
- **`whatsapp_settings`** (singleton/keyed config `id = "default"`): menyimpan `aiEnabled`, `primaryProvider` (`"9router" | "ollama"`), `primaryBaseUrl`, `primaryModel`, `primaryApiKey` (tersimpan di server, tidak pernah dikirim balik ke client), `fallbackProvider`, `fallbackBaseUrl`, `fallbackModel`, `fallbackApiKey`, `temperature`, `maxHistoryMessages`, `timeoutMs`, `systemPrompt`, `workingHoursEnabled`, `workingHoursConfig` (JSONB jadwal per hari zona `Asia/Makassar`), `awayMessage`, `unregisteredMode` (`"reject" | "forward_inbox" | "guest_limited"`), `unregisteredMessage`, `rateLimitPerMinute`, `approvalTimeoutMinutes`.
- **`whatsapp_role_configs`**: `role` (unique: `admin`, `management`, `sales`, `inventory`, `technician`, `external`), `displayName`, `personaPrompt`, `modelOverride`, `temperatureOverride`, `allowedTools` (JSONB array nama MCP tool yang diizinkan untuk role tersebut), `isActive`.
- **`whatsapp_knowledge_base`**: `id`, `title`, `category`, `keywords` (text/array), `content`, `attachmentUrl` (selalu `/api/uploads/...` via `uploadFile`), `isPublicGuest` (boolean, apakah boleh dibaca mode `guest_limited`), `isActive`, `createdAt`, `updatedAt`.
- **`whatsapp_keyword_rules`**: `id`, `name`, `pattern`, `matchType` (`"exact" | "contains" | "regex"`), `responseText`, `attachmentUrl`, `priority`, `isActive`, `hitCount`, `createdAt`, `updatedAt`.
- **`whatsapp_notification_templates`**: `eventType` (unique: `quotation_approval`, `quotation_result`, `stock_minimum_alert`, `delivery_status`), `title`, `templateBody`, `availableVariables` (JSONB), `isActive`, `updatedAt`.
- **Ekstensi `whatsapp_conversations`**: tambah `contactName`, `isRegistered` (boolean), `aiPaused` (boolean, untuk Human Takeover), `aiPausedBy`, `aiPausedAt`, `unreadCount` (integer).
- **Ekstensi `whatsapp_messages`**: tambah `senderRole` (`"user" | "ai" | "admin" | "system"`), `providerUsed`, `modelUsed`, `latencyMs`.

*Alternatif yang ditolak*: Menaruh seluruh konfigurasi ke tabel `settings` key-value generik (`db/schema/settings.ts`). Ditolak karena menyulitkan validasi tipe, relasi, dan query terstruktur untuk role overrides, keyword rules, dan knowledge base.

### 2. Pipeline Pemrosesan Pesan (`lib/ai/whatsapp-agent.ts`)
Urutan eksekusi untuk setiap pesan masuk (atau mode Simulator `dryRun: true`):
1. Normalisasi nomor & cek `whatsapp_registered_numbers`.
2. Jika tidak terdaftar: terapkan `unregisteredMode` (`reject` -> balas `unregisteredMessage`; `forward_inbox` -> simpan ke `whatsapp_conversations` + `whatsapp_messages` tanpa AI; `guest_limited` -> lanjut dengan role virtual `guest` dan hanya Knowledge Base `isPublicGuest = true`, tanpa MCP tools).
3. Cek `aiPaused` pada percakapan: jika `true` (kecuali `dryRun`), simpan pesan ke DB, increment `unreadCount`, dan **stop** (admin yang menangani).
4. Cek `rateLimitPerMinute`: hitung pesan inbound 60 detik terakhir di `whatsapp_messages`; jika melebihi batas, balas peringatan singkat.
5. Cek *Two-Way Approval* (`pendingApproval` / `SETUJU` / `TOLAK`) dengan `expiresAt` dinamis dari `approvalTimeoutMinutes`.
6. Cek `whatsapp_keyword_rules` aktif (urut `priority` DESC): jika cocok (`exact`/`contains`/`regex`), kirim `responseText` (+ media jika ada) dan increment `hitCount` tanpa memanggil LLM.
7. Cek `aiEnabled`: jika `false`, stop setelah menyimpan pesan masuk.
8. Cek `workingHoursEnabled` & jadwal `Asia/Makassar`: jika di luar jam operasional (kecuali mode Simulator dengan opsi abaikan jam kerja), kirim `awayMessage`.
9. Susun konteks AI: `systemPrompt` global + `personaPrompt` role + entri `whatsapp_knowledge_base` aktif yang relevan + `maxHistoryMessages` riwayat chat + intersection `allowedTools` (matriks role) dengan flag nomor (`canAccessStock`, `canAccessRevenue`, `canAccessQuotation`).
10. Panggil `NineRouterClient` dengan opsi dinamis dari DB (fallback ke `.env`), catat `latencyMs`, `providerUsed`, `modelUsed`, `toolCalls`, lalu kirim balasan (atau kembalikan hasil objek jika `dryRun: true`).

### 3. Keamanan API Key (Hybrid Aman) & RBAC
- Getter settings untuk UI (`getWhatsAppSettingsAction`) **wajib** menghapus `primaryApiKey` dan `fallbackApiKey` sebelum dikirim ke client, dan menggantinya dengan `{ hasPrimaryApiKey: boolean, primaryApiKeyMask: "••••xxxx", hasFallbackApiKey: boolean, fallbackApiKeyMask: "••••xxxx" }`.
- Saat menyimpan settings, jika field API Key dikosongkan/tidak diubah oleh user, nilai existing di DB dipertahankan; jika diisi nilai baru, disimpan di DB; jika user menekan "Reset ke .env", nilai di DB diset `null`.
- Semua Server Actions di `app/actions/whatsapp.ts` memverifikasi sesi & izin RBAC (`whatsapp:view` untuk baca/simulator, `whatsapp:edit` untuk ubah settings/takeover/balas manual, `whatsapp:create` untuk tambah nomor/KB/rules/broadcast, `whatsapp:delete` untuk hapus).

### 4. Arsitektur UI Modular & Virtualisasi
Memecah `whatsapp-dashboard-client.tsx` (yang saat ini 852 baris) menjadi komponen terpisah di `app/dashboard/whatsapp/_components/`:
- `live-inbox-tab.tsx`: Split-pane (kiri: daftar percakapan tervirtualisasi; kanan: thread pesan tervirtualisasi + header toggle Human Takeover + input balas & upload media).
- `bot-simulator-tab.tsx`: Chat playground dengan pemilih Role simulasi, toggle *bypass working hours*, dan panel inspeksi JSON `toolCalls` + `latencyMs` + `providerUsed`.
- `ai-studio-tab.tsx`: Pengaturan Provider/Model/Parameter, Hybrid API Keys, System Prompt editor, dan sub-tab Per-Role Persona & MCP Tool Matrix.
- `automation-tab.tsx`: Master Switch, Jam Operasional per hari, Unregistered Mode, Rate Limit, Approval Timeout, dan CRUD Keyword Rules.
- `knowledge-base-tab.tsx`: CRUD FAQ/SOP + upload dokumen lampiran via `uploadFile`.
- `notifications-broadcast-tab.tsx`: Editor Template Notifikasi Event ERP + Broadcast dengan lampiran media (`uploadFile`) & filter target.
- `numbers-whitelist-tab.tsx` & `device-gateway-tab.tsx` & `analytics-tab.tsx`: Nomor terdaftar (virtualized), status QR/Gateway, serta kartu KPI & grafik analitik.

## Risks / Trade-offs

- **[Risk] Ukuran prompt membengkak jika Knowledge Base terlalu banyak** → *Mitigasi*: Filter entri `whatsapp_knowledge_base` berdasarkan kecocokan kata kunci/kategori terhadap pesan user terlebih dahulu, dengan batas maksimal jumlah entri (mis. top 5 relevan) dan batas total karakter konteks KB.
- **[Risk] Polling Live Inbox membebani server** → *Mitigasi*: Gunakan polling ringan berbasis `lastMessageAt` / `updatedAt` dengan interval adaptif (aktif saat tab Live Inbox terbuka) dan batas limit pesan awal per percakapan + virtualisasi TanStack.
- **[Risk] Gateway WA offline saat kirim media broadcast** → *Mitigasi*: Validasi status gateway sebelum eksekusi broadcast massal dan catat status `failed` + `errorMessage` per penerima di `whatsapp_notification_logs` tanpa menghentikan loop penerima lain.

## Migration Plan

1. Update `db/schema/whatsapp.ts` dan pastikan `db/schema/index.ts` mengekspor seluruh tabel baru.
2. Jalankan `npm run db:push` dan verifikasi kolom/tabel di PostgreSQL.
3. Sediakan fungsi *auto-seed / ensure defaults* saat pertama kali settings atau template/role config dibaca sehingga sistem langsung berjalan tanpa konfigurasi manual awal.
4. Uji end-to-end pada `http://localhost:3000/dashboard/whatsapp` menggunakan Playwright + akun `.env.e2e.local`.

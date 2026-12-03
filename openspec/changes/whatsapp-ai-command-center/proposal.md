# Proposal

## Why

Halaman `/dashboard/whatsapp` saat ini hanya menyediakan antarmuka dasar (whitelist nomor, status QR gateway, broadcast teks polos, dan log flat), sementara konfigurasi AI (`systemPrompt`, model `9Router`/`Ollama`, batas history 8 pesan, 7 MCP tools) serta aturan operasional bot masih *hardcoded* di `lib/ai/whatsapp-agent.ts` dan `lib/whatsapp/notifications.ts`. Hal ini menyulitkan tim operasional maupun administrator untuk memantau percakapan secara interaktif, mengambil alih chat dari AI (*human takeover*), mengetes prompt/tools tanpa mengganggu nomor asli, atau menyesuaikan perilaku AI dan notifikasi sesuai kebutuhan bisnis.

## What Changes

- **Live Chat Inbox & Human Takeover**: Menambahkan antarmuka chat 2-arah ala WhatsApp Web untuk memantau percakapan aktif, membalas pesan secara manual ke WhatsApp Gateway, dan mengaktifkan/menonaktifkan mode *Pause AI / Human Takeover* per percakapan.
- **AI Bot Simulator (Playground)**: Menambahkan panel chat simulasi internal di dashboard untuk menguji prompt, model AI, Knowledge Base, dan eksekusi MCP tools berdasarkan simulasi role/nomor tanpa mengirim pesan ke WhatsApp asli.
- **AI Engine & Prompt Studio (Global + Per-Role)**: Memindahkan konfigurasi AI dari *hardcoded* ke database agar admin dapat mengatur provider (`9Router` primary & `Ollama` fallback), model, `temperature`, batas history, `timeoutMs`, System Prompt global, serta *override* Persona/Instruksi per role (`admin`, `management`, `sales`, `inventory`, `technician`, `external`). Pengelolaan API Key menggunakan pola *Hybrid Aman* (default `.env` dengan opsi *override* di database yang tersimpan ter-masking dan tidak pernah dikirim balik ke browser).
- **MCP Tool Matrix & Knowledge Base (FAQ/SOP)**: Menambahkan matriks izin per MCP tool per role serta modul Knowledge Base (Q&A / SOP / lampiran dokumen) sebagai konteks tambahan AI Bot.
- **Bot Automation & Operational Rules**: Menambahkan *Global AI Master Switch*, pengaturan jam operasional & *away message*, *keyword auto-reply* instan (tanpa memanggil LLM), konfigurasi penanganan nomor tak terdaftar (Tolak / Guest Terbatas / Teruskan ke Inbox Admin), *rate limit* anti-spam, serta durasi *timeout* konfirmasi approval yang dapat diatur.
- **Notification Templates, Broadcast Lanjutan & Analytics**: Menambahkan editor template notifikasi event ERP dengan variabel dinamis, fitur broadcast dengan lampiran file/media serta filter target spesifik, dan tab Analytics untuk memantau trafik pesan, rasio penggunaan MCP tools, serta latensi/performa AI.
- **Kepatuhan Standar ONE-CHITRA**:
  - Seluruh unggahan media (lampiran broadcast, dokumen Knowledge Base, media chat) menggunakan `uploadFile` (`app/actions/upload.ts`) dan disajikan melalui proxy persisten `/api/uploads/[...path]` + `resolveUploadUrl()`.
  - Seluruh Server Actions & API routes menegakkan RBAC resource `whatsapp` (`view`, `create`, `edit`, `delete`) sesuai `lib/navigation.ts`.
  - Daftar percakapan, riwayat pesan, tabel nomor terdaftar, log, dan Knowledge Base menggunakan pola **TanStack Virtualizer** dengan kontainer `parentRef` tinggi tetap.

## Capabilities

### New Capabilities
- `whatsapp-live-inbox`: Antarmuka Live Chat 2-arah dengan Human Takeover / Pause AI per percakapan serta AI Bot Simulator (Playground) dengan inspektor tool calls.
- `whatsapp-ai-studio`: Manajemen konfigurasi AI Engine dinamis (Global & Per-Role), Prompt Studio, Hybrid API Key handling, matriks izin MCP tools per role, dan Knowledge Base/FAQ.
- `whatsapp-bot-automation`: Mesin aturan operasional bot meliputi Global AI Switch, jam operasional & away message, keyword auto-reply instan, mode nomor tak terdaftar, rate limiting, dan timeout approval dinamis.
- `whatsapp-notifications-analytics`: Editor template notifikasi event ERP dengan variabel dinamis, broadcast lanjutan dengan lampiran media & filter target, serta analitik trafik chat dan performa AI.

### Modified Capabilities
<!-- Tidak ada spec OpenSpec existing sebelumnya di proyek ini -->

## Impact

- **Database (`db/schema/whatsapp.ts` & `db/schema/index.ts`)**: Penambahan tabel `whatsapp_settings`, `whatsapp_role_configs`, `whatsapp_knowledge_base`, `whatsapp_keyword_rules`, `whatsapp_notification_templates`, serta penambahan kolom status *takeover*/metadata pada `whatsapp_conversations` dan `whatsapp_messages`.
- **AI & Messaging Backend (`lib/ai/whatsapp-agent.ts`, `lib/ai/9router-client.ts`, `lib/whatsapp/notifications.ts`)**: Refaktor dari konfigurasi statis menjadi *database-driven* dengan fallback ke `.env`, dukungan simulasi (*dry-run* tanpa kirim WA), pengecekan jam kerja/keyword/rate-limit, serta injeksi Knowledge Base.
- **Server Actions & API (`app/actions/whatsapp.ts`, `app/api/whatsapp/webhook/route.ts`)**: Penambahan actions untuk Inbox, Simulator, AI Studio, Automation, Knowledge Base, Templates, Broadcast media, dan Analytics dengan proteksi RBAC.
- **Frontend (`app/dashboard/whatsapp/`)**: Pembaruan `page.tsx` dan pemecahan komponen modular di `_components/` untuk 8 area fungsional dengan virtualisasi TanStack.

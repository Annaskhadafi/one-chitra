import "dotenv/config";
import { db } from "../db";
import { sql } from "drizzle-orm";
import { ensureWhatsAppDefaults } from "../lib/whatsapp/config";

async function migrateWhatsAppTables() {
    console.log("🚀 Menerapkan skema WhatsApp Command Center ke PostgreSQL...");

    // 1. Ekstensi kolom pada whatsapp_conversations
    await db.execute(sql`
        ALTER TABLE "whatsapp_conversations"
            ADD COLUMN IF NOT EXISTS "contact_name" text,
            ADD COLUMN IF NOT EXISTS "is_registered" boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS "ai_paused" boolean NOT NULL DEFAULT false,
            ADD COLUMN IF NOT EXISTS "ai_paused_by" text,
            ADD COLUMN IF NOT EXISTS "ai_paused_at" timestamp,
            ADD COLUMN IF NOT EXISTS "unread_count" integer NOT NULL DEFAULT 0;
    `);
    console.log("✅ Kolom ekstensi 'whatsapp_conversations' siap.");

    // 2. Ekstensi kolom pada whatsapp_messages
    await db.execute(sql`
        ALTER TABLE "whatsapp_messages"
            ADD COLUMN IF NOT EXISTS "sender_role" text NOT NULL DEFAULT 'user',
            ADD COLUMN IF NOT EXISTS "provider_used" text,
            ADD COLUMN IF NOT EXISTS "model_used" text,
            ADD COLUMN IF NOT EXISTS "latency_ms" integer;
    `);
    console.log("✅ Kolom ekstensi 'whatsapp_messages' siap.");

    // 3. Tabel whatsapp_settings
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "whatsapp_settings" (
            "id" text PRIMARY KEY DEFAULT 'default',
            "ai_enabled" boolean NOT NULL DEFAULT true,
            "primary_provider" text NOT NULL DEFAULT '9router',
            "primary_base_url" text,
            "primary_model" text,
            "primary_api_key" text,
            "fallback_provider" text NOT NULL DEFAULT 'ollama',
            "fallback_base_url" text,
            "fallback_model" text,
            "fallback_api_key" text,
            "temperature" double precision NOT NULL DEFAULT 0.2,
            "max_history_messages" integer NOT NULL DEFAULT 8,
            "timeout_ms" integer NOT NULL DEFAULT 30000,
            "system_prompt" text,
            "working_hours_enabled" boolean NOT NULL DEFAULT false,
            "working_hours_config" jsonb,
            "away_message" text,
            "unregistered_mode" text NOT NULL DEFAULT 'reject',
            "unregistered_message" text,
            "rate_limit_per_minute" integer NOT NULL DEFAULT 15,
            "approval_timeout_minutes" integer NOT NULL DEFAULT 10,
            "updated_at" timestamp NOT NULL DEFAULT now()
        );
    `);
    console.log("✅ Tabel 'whatsapp_settings' siap.");

    // 4. Tabel whatsapp_role_configs
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "whatsapp_role_configs" (
            "id" text PRIMARY KEY,
            "role" text NOT NULL UNIQUE,
            "display_name" text NOT NULL,
            "persona_prompt" text,
            "model_override" text,
            "temperature_override" double precision,
            "allowed_tools" jsonb NOT NULL DEFAULT '[]'::jsonb,
            "is_active" boolean NOT NULL DEFAULT true,
            "updated_at" timestamp NOT NULL DEFAULT now()
        );
    `);
    console.log("✅ Tabel 'whatsapp_role_configs' siap.");

    // 5. Tabel whatsapp_knowledge_base
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "whatsapp_knowledge_base" (
            "id" text PRIMARY KEY,
            "title" text NOT NULL,
            "category" text NOT NULL DEFAULT 'general',
            "keywords" text,
            "content" text NOT NULL,
            "attachment_url" text,
            "is_public_guest" boolean NOT NULL DEFAULT false,
            "is_active" boolean NOT NULL DEFAULT true,
            "created_at" timestamp NOT NULL DEFAULT now(),
            "updated_at" timestamp NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS "whatsapp_kb_category_idx" ON "whatsapp_knowledge_base" ("category");
        CREATE INDEX IF NOT EXISTS "whatsapp_kb_active_idx" ON "whatsapp_knowledge_base" ("is_active");
    `);
    console.log("✅ Tabel 'whatsapp_knowledge_base' siap.");

    // 6. Tabel whatsapp_keyword_rules
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "whatsapp_keyword_rules" (
            "id" text PRIMARY KEY,
            "name" text NOT NULL,
            "pattern" text NOT NULL,
            "match_type" text NOT NULL DEFAULT 'contains',
            "response_text" text NOT NULL,
            "attachment_url" text,
            "priority" integer NOT NULL DEFAULT 0,
            "is_active" boolean NOT NULL DEFAULT true,
            "hit_count" integer NOT NULL DEFAULT 0,
            "created_at" timestamp NOT NULL DEFAULT now(),
            "updated_at" timestamp NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS "whatsapp_kw_active_idx" ON "whatsapp_keyword_rules" ("is_active");
        CREATE INDEX IF NOT EXISTS "whatsapp_kw_priority_idx" ON "whatsapp_keyword_rules" ("priority");
    `);
    console.log("✅ Tabel 'whatsapp_keyword_rules' siap.");

    // 7. Tabel whatsapp_notification_templates
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "whatsapp_notification_templates" (
            "id" text PRIMARY KEY,
            "event_type" text NOT NULL UNIQUE,
            "title" text NOT NULL,
            "template_body" text NOT NULL,
            "available_variables" jsonb NOT NULL DEFAULT '[]'::jsonb,
            "is_active" boolean NOT NULL DEFAULT true,
            "updated_at" timestamp NOT NULL DEFAULT now()
        );
    `);
    console.log("✅ Tabel 'whatsapp_notification_templates' siap.");

    // 8. Seed default settings, role configs, and notification templates
    await ensureWhatsAppDefaults();
    console.log("✅ Seed default settings, 6 role configs, dan 4 notification templates selesai.");

    // 9. Verifikasi kolom di information_schema
    const tablesCheck = await db.execute(sql`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN (
            'whatsapp_settings',
            'whatsapp_role_configs',
            'whatsapp_knowledge_base',
            'whatsapp_keyword_rules',
            'whatsapp_notification_templates'
          )
        ORDER BY table_name;
    `);
    console.log("📋 Tabel terverifikasi:", (tablesCheck.rows || []).map((r: any) => r.table_name));
    process.exit(0);
}

migrateWhatsAppTables().catch((err) => {
    console.error("❌ Migrasi WhatsApp gagal:", err);
    process.exit(1);
});

import "dotenv/config"
import { db } from "../db"
import { sql } from "drizzle-orm"

async function main() {
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "stock_card_audit_settings" (
            "id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
            "active_mode" varchar(20) DEFAULT 'original' NOT NULL,
            "updated_by" text REFERENCES "user"("id"),
            "updated_at" timestamp DEFAULT now() NOT NULL
        );
    `)

    await db.execute(sql`
        INSERT INTO "stock_card_audit_settings" ("id", "active_mode")
        VALUES (1, 'original')
        ON CONFLICT ("id") DO NOTHING;
    `)

    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "stock_card_audit_stocks" (
            "id" serial PRIMARY KEY NOT NULL,
            "stock_id" integer,
            "product_id" integer,
            "warehouse_id" integer,
            "category" varchar(100) DEFAULT 'Uncategorized' NOT NULL,
            "material_number" varchar(100) NOT NULL,
            "old_material_no" varchar(100),
            "material_description" text,
            "warehouse_code" varchar(50) NOT NULL,
            "warehouse_name" text,
            "warehouse_type" varchar(50),
            "opening_qty" integer DEFAULT 0 NOT NULL,
            "sap_qty" integer DEFAULT 0 NOT NULL,
            "current_qty" integer DEFAULT 0 NOT NULL,
            "last_synced_at" timestamp,
            "updated_at" timestamp DEFAULT now() NOT NULL,
            "created_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "stock_card_audit_material_warehouse_unique" UNIQUE ("material_number", "warehouse_code")
        );
    `)

    await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "stock_card_audit_stock_id_idx"
        ON "stock_card_audit_stocks" ("stock_id");
    `)

    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "stock_card_audit_movements" (
            "id" serial PRIMARY KEY NOT NULL,
            "audit_stock_id" integer NOT NULL REFERENCES "stock_card_audit_stocks"("id") ON DELETE CASCADE,
            "direction" varchar(10) NOT NULL,
            "quantity" integer NOT NULL,
            "type" varchar(50) NOT NULL,
            "reference_number" varchar(100),
            "notes" text,
            "movement_date" timestamp DEFAULT now() NOT NULL,
            "recorded_by" text REFERENCES "user"("id"),
            "created_at" timestamp DEFAULT now() NOT NULL
        );
    `)

    await db.execute(sql`
        CREATE INDEX IF NOT EXISTS "stock_card_audit_movements_stock_idx"
        ON "stock_card_audit_movements" ("audit_stock_id");
    `)

    const verification = await db.execute(sql`
        SELECT table_name, COUNT(column_name)::int AS column_count
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN (
              'stock_card_audit_settings',
              'stock_card_audit_stocks',
              'stock_card_audit_movements'
          )
        GROUP BY table_name
        ORDER BY table_name;
    `)

    console.log("Verified tables:", verification.rows)
    process.exit(0)
}

main().catch((err) => {
    console.error("Migration failed:", err)
    process.exit(1)
})

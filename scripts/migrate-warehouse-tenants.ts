import "dotenv/config"
import { db } from "../db"
import { sql } from "drizzle-orm"

async function main() {
    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "warehouse_tenants" (
            "id" serial PRIMARY KEY NOT NULL,
            "name" varchar(150) NOT NULL,
            "code" varchar(50) NOT NULL UNIQUE,
            "description" text,
            "is_active" boolean DEFAULT true NOT NULL,
            "created_at" timestamp DEFAULT now() NOT NULL,
            "updated_at" timestamp DEFAULT now() NOT NULL
        );
    `)

    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "warehouse_tenant_warehouses" (
            "id" serial PRIMARY KEY NOT NULL,
            "tenant_id" integer NOT NULL REFERENCES "warehouse_tenants"("id") ON DELETE CASCADE,
            "warehouse_id" integer NOT NULL REFERENCES "warehouses"("id") ON DELETE CASCADE,
            "created_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "warehouse_tenant_wh_unique" UNIQUE ("tenant_id", "warehouse_id")
        );
    `)

    await db.execute(sql`
        CREATE TABLE IF NOT EXISTS "warehouse_tenant_users" (
            "id" serial PRIMARY KEY NOT NULL,
            "tenant_id" integer NOT NULL REFERENCES "warehouse_tenants"("id") ON DELETE CASCADE,
            "user_id" text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
            "role" varchar(30) DEFAULT 'auditor' NOT NULL,
            "created_at" timestamp DEFAULT now() NOT NULL,
            CONSTRAINT "warehouse_tenant_user_unique" UNIQUE ("tenant_id", "user_id")
        );
    `)

    const verification = await db.execute(sql`
        SELECT table_name, COUNT(column_name)::int AS column_count
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name IN (
              'warehouse_tenants',
              'warehouse_tenant_warehouses',
              'warehouse_tenant_users'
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

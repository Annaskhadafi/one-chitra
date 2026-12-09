import "dotenv/config"
import { db } from "../db"
import { sql } from "drizzle-orm"

async function main() {
    await db.execute(sql`
        ALTER TABLE "sales_orders"
        ADD COLUMN IF NOT EXISTS "currency" varchar(10) DEFAULT 'IDR' NOT NULL;
    `)

    await db.execute(sql`
        UPDATE "sales_orders"
        SET "currency" = 'USD'
        WHERE UPPER(COALESCE("quotation_currency", '')) = 'USD'
          AND "currency" = 'IDR';
    `)

    const verification = await db.execute(sql`
        SELECT column_name, data_type, column_default, is_nullable
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'sales_orders'
          AND column_name = 'currency';
    `)

    console.log("Verified sales_orders.currency:", verification.rows)
    process.exit(0)
}

main().catch((err) => {
    console.error("Migration failed:", err)
    process.exit(1)
})

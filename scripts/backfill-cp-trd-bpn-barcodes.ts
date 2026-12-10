import "dotenv/config"
import { db } from "../db"
import { ensureAuditStockBarcodes } from "../lib/stock-card-audit-barcodes"
import { sql } from "drizzle-orm"

async function main() {
    console.log("Running barcode backfill for Warehouse 101 (CP TRD BPN)...")
    const result = await ensureAuditStockBarcodes({
        warehouseCodes: ["101"],
    })
    console.log("Backfill result:", {
        processedCount: result.processedCount,
        linkedCount: result.linkedCount,
        createdCount: result.createdCount,
        skippedNoWarehouseCount: result.skippedNoWarehouseCount,
    })

    const verify = await db.execute(sql`
        SELECT
            warehouse_code,
            warehouse_name,
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE stock_id IS NOT NULL AND stock_id > 0)::int AS with_barcode,
            COUNT(*) FILTER (WHERE stock_id IS NULL OR stock_id <= 0)::int AS without_barcode
        FROM stock_card_audit_stocks
        WHERE warehouse_code = '101'
        GROUP BY warehouse_code, warehouse_name
    `)
    console.log("Verification 101 - CP TRD BPN:", verify.rows)

    const sampleCheck = await db.execute(sql`
        SELECT id, stock_id, product_id, warehouse_id, material_number, material_description, warehouse_code
        FROM stock_card_audit_stocks
        WHERE warehouse_code = '101' AND material_number = '460A140007'
    `)
    console.log("Sample 460A140007:", sampleCheck.rows)
    process.exit(0)
}

main().catch((err) => {
    console.error("Backfill failed:", err)
    process.exit(1)
})

import { and, asc, eq, ilike, inArray, or } from "drizzle-orm"
import { db } from "@/db"
import { products, stockLevels, warehouses } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { getWarehouseAccessContextForUserId } from "@/lib/warehouse-access"

export const dynamic = "force-dynamic"

export type StockLevelStatus = "safe" | "low" | "out"

function classifyStatus(total: number, minStock: number): StockLevelStatus {
    if (total <= 0) return "out"
    if (total <= minStock) return "low"
    return "safe"
}

/**
 * Mirror read-only dari /dashboard/stocks untuk aplikasi mobile CIS.
 * Mengembalikan seluruh SKU sesuai hak akses gudang pengguna (tanpa harga/valuasi).
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "stocks")

    const q = url.searchParams.get("q")?.trim() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const warehouseFilter = url.searchParams.get("warehouse")?.trim().toLowerCase() ?? ""
    const statusFilter = url.searchParams.get("status")?.trim().toLowerCase() ?? ""
    const brandFilter = url.searchParams.get("brand")?.trim().toLowerCase() ?? ""
    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "10000", 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(20000, limitRaw) : 10000

    const scope = await getWarehouseAccessContextForUserId(user.id, "view")
    if (!scope.isGlobal && scope.warehouseIds.length === 0) {
        return {
            items: [],
            warehouses: [],
            options: { warehouses: [], brands: [] },
            summary: { totalSku: 0, totalStock: 0, totalAvailable: 0, totalBooked: 0, safe: 0, low: 0, out: 0 },
            updatedAt: new Date().toISOString(),
        }
    }

    const pattern = q ? `%${q.replace(/[\\%_]/g, "\\$&")}%` : null
    const rows = await db
        .select({
            id: stockLevels.id,
            materialNumber: products.materialNumber,
            description: products.materialDescription,
            brand: products.brand,
            sloc: warehouses.sloc,
            warehouse: warehouses.description,
            total: stockLevels.totalStock,
            minStock: stockLevels.minStock,
            booked: stockLevels.bookedStock,
            draftBooked: stockLevels.draftBookedStock,
            updatedAt: stockLevels.updatedAt,
        })
        .from(stockLevels)
        .innerJoin(products, eq(stockLevels.productId, products.id))
        .innerJoin(warehouses, eq(stockLevels.warehouseId, warehouses.id))
        .where(
            and(
                pattern
                    ? or(
                          ilike(products.materialNumber, pattern),
                          ilike(products.materialDescription, pattern),
                          ilike(products.oldMaterialNo, pattern),
                          ilike(products.brand, pattern),
                          ilike(warehouses.description, pattern),
                          ilike(warehouses.sloc, pattern),
                      )
                    : undefined,
                scope.isGlobal ? undefined : inArray(stockLevels.warehouseId, scope.warehouseIds),
            ),
        )
        .orderBy(asc(warehouses.sloc), asc(products.materialNumber))

    const normalized = rows.map((row) => {
        const total = Number(row.total) || 0
        const minStock = Number(row.minStock) || 0
        const booked = (Number(row.booked) || 0) + (Number(row.draftBooked) || 0)
        const available = Math.max(0, total - booked)
        const warehouseName = (row.warehouse || row.sloc || "Unknown").trim()
        const status = classifyStatus(total, minStock)
        return {
            id: row.id,
            materialNumber: (row.materialNumber ?? "").trim(),
            description: (row.description ?? "").trim(),
            brand: (row.brand ?? "").trim(),
            sloc: (row.sloc ?? "").trim(),
            warehouse: warehouseName,
            total,
            minStock,
            booked,
            available,
            status,
            updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
        }
    })

    const filtered = normalized
        .filter((item) => {
            if (warehouseFilter && item.warehouse.toLowerCase() !== warehouseFilter && item.sloc.toLowerCase() !== warehouseFilter) {
                return false
            }
            if (statusFilter && statusFilter !== "all" && item.status !== statusFilter) {
                return false
            }
            if (brandFilter && item.brand.toLowerCase() !== brandFilter) {
                return false
            }
            return true
        })
        .sort((a, b) => {
            if (b.available !== a.available) return b.available - a.available
            if (b.total !== a.total) return b.total - a.total
            return a.materialNumber.localeCompare(b.materialNumber)
        })

    const whMap = new Map<
        string,
        { name: string; sloc: string; safe: number; low: number; out: number; totalQty: number; availableQty: number }
    >()
    for (const item of normalized) {
        const key = item.sloc || item.warehouse
        const entry = whMap.get(key) ?? {
            name: item.warehouse,
            sloc: item.sloc,
            safe: 0,
            low: 0,
            out: 0,
            totalQty: 0,
            availableQty: 0,
        }
        if (item.status === "safe") entry.safe += 1
        else if (item.status === "low") entry.low += 1
        else entry.out += 1
        entry.totalQty += item.total
        entry.availableQty += item.available
        whMap.set(key, entry)
    }

    const warehouseSummary = Array.from(whMap.values())
        .filter((w) => w.safe > 0 || w.low > 0 || w.out > 0)
        .sort((a, b) => b.safe + b.low + b.out - (a.safe + a.low + a.out))

    const summary = {
        totalSku: filtered.length,
        totalStock: filtered.reduce((s, i) => s + i.total, 0),
        totalAvailable: filtered.reduce((s, i) => s + i.available, 0),
        totalBooked: filtered.reduce((s, i) => s + i.booked, 0),
        safe: filtered.filter((i) => i.status === "safe").length,
        low: filtered.filter((i) => i.status === "low").length,
        out: filtered.filter((i) => i.status === "out").length,
    }

    const uniq = (vals: string[]) => Array.from(new Set(vals.map((v) => v.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b))

    return {
        items: filtered.slice(0, limit),
        warehouses: warehouseSummary,
        options: {
            warehouses: uniq(normalized.map((i) => i.warehouse)),
            brands: uniq(normalized.map((i) => i.brand)),
        },
        summary,
        updatedAt: new Date().toISOString(),
    }
})

import "server-only"

import { db } from "@/db"
import {
    products,
    stockCardAuditMovements,
    stockCardAuditSettings,
    stockCardAuditStocks,
    stockLevels,
    stockMovements,
    warehouses,
    zmc9StockSap,
} from "@/db/schema"
import { getStockCardScanUrl, type StockCardCatalogItem, type StockCardDetail, type StockCardMovementHistoryItem, type StockCardWarehouseStock } from "@/lib/stock-card"
import { normalizeSloc } from "@/lib/sloc"
import { and, desc, eq, inArray, sql } from "drizzle-orm"

export type StockCardMode = "original" | "audit"

export interface AuditCsvImportRow {
    materialNumber: string
    warehouseCode: string
    materialDescription?: string | null
    oldMaterialNo?: string | null
    category?: string | null
    warehouseName?: string | null
    openingQty?: number | null
    sapQty?: number | null
    targetQty?: number | null
}

const DATE_FORMATTER = new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
})

function formatDate(value: Date | string | null | undefined) {
    if (!value) return null
    const parsed = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(parsed.getTime())) return null
    return DATE_FORMATTER.format(parsed)
}

function toTimestamp(value: Date | string | null | undefined) {
    if (!value) return 0
    const parsed = value instanceof Date ? value : new Date(value)
    const timestamp = parsed.getTime()
    return Number.isNaN(timestamp) ? 0 : timestamp
}

function toNumber(value: number | string | null | undefined) {
    if (typeof value === "number") return Number.isFinite(value) ? value : 0
    if (typeof value === "string") {
        const parsed = Number(value)
        return Number.isFinite(parsed) ? parsed : 0
    }
    return 0
}

export async function getStockCardActiveMode(): Promise<StockCardMode> {
    try {
        const row = await db.query.stockCardAuditSettings.findFirst({
            where: eq(stockCardAuditSettings.id, 1),
        })
        return row?.activeMode === "audit" ? "audit" : "original"
    } catch {
        return "original"
    }
}

export async function setStockCardActiveMode(mode: StockCardMode, userId: string): Promise<StockCardMode> {
    await db
        .insert(stockCardAuditSettings)
        .values({
            id: 1,
            activeMode: mode,
            updatedBy: userId,
            updatedAt: new Date(),
        })
        .onConflictDoUpdate({
            target: stockCardAuditSettings.id,
            set: {
                activeMode: mode,
                updatedBy: userId,
                updatedAt: new Date(),
            },
        })

    return mode
}

export async function recalculateAuditStock(
    executor: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0],
    auditStockId: number,
) {
    const [stockRow] = await executor
        .select({
            id: stockCardAuditStocks.id,
            openingQty: stockCardAuditStocks.openingQty,
        })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .limit(1)

    if (!stockRow) return null

    const [agg] = await executor
        .select({
            totalIn: sql<number>`coalesce(sum(case when ${stockCardAuditMovements.direction} = 'IN' then ${stockCardAuditMovements.quantity} else 0 end), 0)`.mapWith(Number),
            totalOut: sql<number>`coalesce(sum(case when ${stockCardAuditMovements.direction} = 'OUT' then ${stockCardAuditMovements.quantity} else 0 end), 0)`.mapWith(Number),
        })
        .from(stockCardAuditMovements)
        .where(eq(stockCardAuditMovements.auditStockId, auditStockId))

    const totalIn = toNumber(agg?.totalIn)
    const totalOut = toNumber(agg?.totalOut)
    const currentQty = toNumber(stockRow.openingQty) + totalIn - totalOut

    await executor
        .update(stockCardAuditStocks)
        .set({
            currentQty,
            updatedAt: new Date(),
        })
        .where(eq(stockCardAuditStocks.id, auditStockId))

    return { totalIn, totalOut, currentQty }
}

export async function getAuditStockCatalog(warehouseIds?: number[] | null): Promise<StockCardCatalogItem[]> {
    if (warehouseIds && warehouseIds.length === 0) {
        return []
    }

    const aggregatedAll = db
        .select({
            materialNumber: stockCardAuditStocks.materialNumber,
            totalQtyAllWarehouses: sql<number>`coalesce(sum(${stockCardAuditStocks.currentQty}), 0)`
                .mapWith(Number)
                .as("total_qty_all_warehouses"),
        })
        .from(stockCardAuditStocks)
        .groupBy(stockCardAuditStocks.materialNumber)
        .as("audit_aggregated_all")

    const aggregatedMovements = db
        .select({
            auditStockId: stockCardAuditMovements.auditStockId,
            totalIn: sql<number>`coalesce(sum(case when ${stockCardAuditMovements.direction} = 'IN' then ${stockCardAuditMovements.quantity} else 0 end), 0)`
                .mapWith(Number)
                .as("audit_total_in"),
            totalOut: sql<number>`coalesce(sum(case when ${stockCardAuditMovements.direction} = 'OUT' then ${stockCardAuditMovements.quantity} else 0 end), 0)`
                .mapWith(Number)
                .as("audit_total_out"),
        })
        .from(stockCardAuditMovements)
        .groupBy(stockCardAuditMovements.auditStockId)
        .as("audit_aggregated_movements")

    const baseQuery = db
        .select({
            auditStockId: stockCardAuditStocks.id,
            stockId: stockCardAuditStocks.stockId,
            productId: stockCardAuditStocks.productId,
            warehouseId: stockCardAuditStocks.warehouseId,
            category: stockCardAuditStocks.category,
            materialNumber: stockCardAuditStocks.materialNumber,
            oldMaterialNo: stockCardAuditStocks.oldMaterialNo,
            materialDescription: stockCardAuditStocks.materialDescription,
            warehouseCode: stockCardAuditStocks.warehouseCode,
            warehouseName: stockCardAuditStocks.warehouseName,
            warehouseType: stockCardAuditStocks.warehouseType,
            openingQty: stockCardAuditStocks.openingQty,
            sapQty: stockCardAuditStocks.sapQty,
            currentQty: stockCardAuditStocks.currentQty,
            totalIn: sql<number>`coalesce(${aggregatedMovements.totalIn}, 0)`.mapWith(Number),
            totalOut: sql<number>`coalesce(${aggregatedMovements.totalOut}, 0)`.mapWith(Number),
            totalQtyAllWarehouses: sql<number>`coalesce(${aggregatedAll.totalQtyAllWarehouses}, 0)`.mapWith(Number),
        })
        .from(stockCardAuditStocks)
        .leftJoin(aggregatedAll, eq(stockCardAuditStocks.materialNumber, aggregatedAll.materialNumber))
        .leftJoin(aggregatedMovements, eq(stockCardAuditStocks.id, aggregatedMovements.auditStockId))

    const rows =
        warehouseIds && warehouseIds.length > 0
            ? await baseQuery
                .where(inArray(stockCardAuditStocks.warehouseId, warehouseIds))
                .orderBy(stockCardAuditStocks.materialNumber, stockCardAuditStocks.warehouseCode)
            : await baseQuery.orderBy(stockCardAuditStocks.materialNumber, stockCardAuditStocks.warehouseCode)

    return rows.map((row) => {
        const currentQty = toNumber(row.currentQty)
        const sapQty = toNumber(row.sapQty)
        const stockId = row.stockId ?? 0

        return {
            stockId,
            auditStockId: row.auditStockId,
            productId: row.productId ?? 0,
            warehouseId: row.warehouseId ?? 0,
            category: row.category,
            materialNumber: row.materialNumber,
            oldMaterialNo: row.oldMaterialNo,
            materialDescription: row.materialDescription,
            warehouseCode: row.warehouseCode,
            warehouseName: row.warehouseName,
            warehouseType: row.warehouseType,
            totalIn: toNumber(row.totalIn),
            totalOut: toNumber(row.totalOut),
            currentQty,
            openingQty: toNumber(row.openingQty),
            sapQty,
            variance: sapQty - currentQty,
            totalQtyAllWarehouses: toNumber(row.totalQtyAllWarehouses),
            scanUrl: stockId > 0 ? getStockCardScanUrl(stockId) : "",
            mode: "audit",
        }
    })
}

async function buildAuditStockDetail(row: typeof stockCardAuditStocks.$inferSelect): Promise<StockCardDetail> {
    const [warehouseRows, movementsRaw] = await Promise.all([
        db
            .select()
            .from(stockCardAuditStocks)
            .where(eq(stockCardAuditStocks.materialNumber, row.materialNumber))
            .orderBy(desc(stockCardAuditStocks.currentQty)),
        db
            .select()
            .from(stockCardAuditMovements)
            .where(eq(stockCardAuditMovements.auditStockId, row.id))
            .orderBy(desc(stockCardAuditMovements.movementDate), desc(stockCardAuditMovements.id)),
    ])

    const warehouseStocks: StockCardWarehouseStock[] = warehouseRows.map((item) => ({
        warehouseId: item.warehouseId ?? item.id,
        warehouseCode: item.warehouseCode,
        warehouseName: item.warehouseName,
        warehouseType: item.warehouseType,
        qty: toNumber(item.currentQty),
    }))

    const warehouseLabel = row.warehouseCode
        ? `${row.warehouseCode}${row.warehouseName ? ` - ${row.warehouseName}` : ""}`
        : row.warehouseName || null

    const inHistory: StockCardMovementHistoryItem[] = []
    const outHistory: StockCardMovementHistoryItem[] = []
    let totalIn = 0
    let totalOut = 0

    for (const mv of movementsRaw) {
        const qty = Math.abs(toNumber(mv.quantity))
        const direction = mv.direction === "OUT" ? "OUT" : "IN"

        const item: StockCardMovementHistoryItem = {
            id: mv.id,
            direction,
            quantity: qty,
            type: mv.type,
            referenceNumber: mv.referenceNumber || null,
            notes: mv.notes || null,
            warehouseLabel,
            movementDate: formatDate(mv.movementDate),
            sortTimestamp: toTimestamp(mv.movementDate),
        }

        if (direction === "IN") {
            totalIn += qty
            inHistory.push(item)
        } else {
            totalOut += qty
            outHistory.push(item)
        }
    }

    const totalQtyAllWarehouses = warehouseRows.reduce((sum, item) => sum + toNumber(item.currentQty), 0)
    const currentQty = toNumber(row.currentQty)
    const sapQty = toNumber(row.sapQty)

    return {
        stockId: row.stockId ?? 0,
        auditStockId: row.id,
        productId: row.productId ?? 0,
        warehouseId: row.warehouseId ?? 0,
        category: row.category,
        materialNumber: row.materialNumber,
        oldMaterialNo: row.oldMaterialNo,
        materialDescription: row.materialDescription,
        warehouseCode: row.warehouseCode,
        warehouseName: row.warehouseName,
        warehouseType: row.warehouseType,
        totalIn,
        totalOut,
        currentQty,
        openingQty: toNumber(row.openingQty),
        sapQty,
        variance: sapQty - currentQty,
        totalQtyAllWarehouses,
        scanUrl: row.stockId ? getStockCardScanUrl(row.stockId) : "",
        mode: "audit",
        warehouseStocks,
        history: [],
        inHistory,
        outHistory,
        uniqueCustomerCount: 0,
        latestDeliveryDate: outHistory[0]?.movementDate || inHistory[0]?.movementDate || null,
    }
}

export async function getAuditStockDetailByStockId(stockId: number): Promise<StockCardDetail | null> {
    const row = await db.query.stockCardAuditStocks.findFirst({
        where: eq(stockCardAuditStocks.stockId, stockId),
    })

    if (!row) return null
    return buildAuditStockDetail(row)
}

export async function getAuditStockDetailById(auditStockId: number): Promise<StockCardDetail | null> {
    const row = await db.query.stockCardAuditStocks.findFirst({
        where: eq(stockCardAuditStocks.id, auditStockId),
    })

    if (!row) return null
    return buildAuditStockDetail(row)
}

export async function syncAuditFromSap(userId: string) {
    const [sapRows, allProducts, allWarehouses, allStockLevels] = await Promise.all([
        db.select().from(zmc9StockSap),
        db
            .select({
                id: products.id,
                materialNumber: products.materialNumber,
                oldMaterialNo: products.oldMaterialNo,
                materialDescription: products.materialDescription,
                category: products.category,
                sloc: products.sloc,
            })
            .from(products),
        db
            .select({
                id: warehouses.id,
                sloc: warehouses.sloc,
                description: warehouses.description,
                type: warehouses.type,
            })
            .from(warehouses),
        db
            .select({
                id: stockLevels.id,
                productId: stockLevels.productId,
                warehouseId: stockLevels.warehouseId,
            })
            .from(stockLevels),
    ])

    const warehouseBySloc = new Map<string, (typeof allWarehouses)[number]>()
    for (const wh of allWarehouses) {
        warehouseBySloc.set(normalizeSloc(wh.sloc), wh)
    }

    const productByMatSloc = new Map<string, (typeof allProducts)[number]>()
    const productByMat = new Map<string, (typeof allProducts)[number]>()
    for (const prod of allProducts) {
        const key = `${prod.materialNumber.trim().toUpperCase()}::${normalizeSloc(prod.sloc || "")}`
        productByMatSloc.set(key, prod)
        if (!productByMat.has(prod.materialNumber.trim().toUpperCase())) {
            productByMat.set(prod.materialNumber.trim().toUpperCase(), prod)
        }
    }

    const stockLevelByProdWh = new Map<string, number>()
    for (const sl of allStockLevels) {
        stockLevelByProdWh.set(`${sl.productId}::${sl.warehouseId}`, sl.id)
    }

    // Aggregate SAP rows per material + sloc in case there are duplicates
    const aggregatedSap = new Map<
        string,
        {
            materialNumber: string
            oldMaterialNo: string | null
            materialDescription: string | null
            warehouseCode: string
            warehouseName: string | null
            sapQty: number
        }
    >()

    for (const sap of sapRows) {
        const materialNumber = (sap.materialNo || "").trim()
        const warehouseCode = normalizeSloc(sap.storLoc || "")
        if (!materialNumber || !warehouseCode) continue

        const key = `${materialNumber.toUpperCase()}::${warehouseCode}`
        const existing = aggregatedSap.get(key)
        const qty = Math.round(toNumber(sap.totalStock))

        if (existing) {
            existing.sapQty += qty
        } else {
            aggregatedSap.set(key, {
                materialNumber,
                oldMaterialNo: sap.oldMaterialNo?.trim() || null,
                materialDescription: sap.materialDesc?.trim() || null,
                warehouseCode,
                warehouseName: sap.storLocDesc?.trim() || null,
                sapQty: qty,
            })
        }
    }

    let syncedCount = 0
    let newlySeededMovements = 0

    for (const item of aggregatedSap.values()) {
        const wh = warehouseBySloc.get(item.warehouseCode)
        const prod =
            productByMatSloc.get(`${item.materialNumber.toUpperCase()}::${item.warehouseCode}`) ||
            productByMat.get(item.materialNumber.toUpperCase())
        const matchedStockId =
            prod && wh ? stockLevelByProdWh.get(`${prod.id}::${wh.id}`) ?? null : null

        const existingAudit = await db.query.stockCardAuditStocks.findFirst({
            where: and(
                eq(stockCardAuditStocks.materialNumber, item.materialNumber),
                eq(stockCardAuditStocks.warehouseCode, item.warehouseCode),
            ),
        })

        let auditStockId: number
        const isNew = !existingAudit

        if (existingAudit) {
            auditStockId = existingAudit.id
            await db
                .update(stockCardAuditStocks)
                .set({
                    stockId: matchedStockId ?? existingAudit.stockId,
                    productId: prod?.id ?? existingAudit.productId,
                    warehouseId: wh?.id ?? existingAudit.warehouseId,
                    category: prod?.category || existingAudit.category,
                    oldMaterialNo: item.oldMaterialNo ?? prod?.oldMaterialNo ?? existingAudit.oldMaterialNo,
                    materialDescription:
                        item.materialDescription ?? prod?.materialDescription ?? existingAudit.materialDescription,
                    warehouseName: wh?.description ?? item.warehouseName ?? existingAudit.warehouseName,
                    warehouseType: wh?.type ?? existingAudit.warehouseType,
                    sapQty: item.sapQty,
                    lastSyncedAt: new Date(),
                    updatedAt: new Date(),
                })
                .where(eq(stockCardAuditStocks.id, auditStockId))
        } else {
            const [inserted] = await db
                .insert(stockCardAuditStocks)
                .values({
                    stockId: matchedStockId,
                    productId: prod?.id ?? null,
                    warehouseId: wh?.id ?? null,
                    category: prod?.category || "Uncategorized",
                    materialNumber: item.materialNumber,
                    oldMaterialNo: item.oldMaterialNo ?? prod?.oldMaterialNo ?? null,
                    materialDescription: item.materialDescription ?? prod?.materialDescription ?? null,
                    warehouseCode: item.warehouseCode,
                    warehouseName: wh?.description ?? item.warehouseName ?? null,
                    warehouseType: wh?.type ?? null,
                    openingQty: 0,
                    sapQty: item.sapQty,
                    currentQty: 0,
                    lastSyncedAt: new Date(),
                })
                .returning({ id: stockCardAuditStocks.id })

            auditStockId = inserted.id
        }

        if (isNew && prod && wh) {
            const movements = await db
                .select()
                .from(stockMovements)
                .where(and(eq(stockMovements.productId, prod.id), eq(stockMovements.warehouseId, wh.id)))

            if (movements.length > 0) {
                await db.insert(stockCardAuditMovements).values(
                    movements
                        .filter((mv) => mv.quantity !== 0)
                        .map((mv) => ({
                            auditStockId,
                            direction: mv.quantity > 0 ? "IN" : "OUT",
                            quantity: Math.abs(mv.quantity),
                            type: mv.type,
                            referenceNumber: mv.referenceNumber,
                            notes: mv.notes,
                            movementDate: mv.createdAt,
                            recordedBy: mv.recordedBy || userId,
                        })),
                )
                newlySeededMovements += movements.length
            }
        }

        await recalculateAuditStock(db, auditStockId)
        syncedCount++
    }

    return { syncedCount, newlySeededMovements }
}

export async function importAuditStocksFromCsv(rows: AuditCsvImportRow[], userId: string) {
    const [allProducts, allWarehouses, allStockLevels] = await Promise.all([
        db
            .select({
                id: products.id,
                materialNumber: products.materialNumber,
                oldMaterialNo: products.oldMaterialNo,
                materialDescription: products.materialDescription,
                category: products.category,
                sloc: products.sloc,
            })
            .from(products),
        db
            .select({
                id: warehouses.id,
                sloc: warehouses.sloc,
                description: warehouses.description,
                type: warehouses.type,
            })
            .from(warehouses),
        db
            .select({
                id: stockLevels.id,
                productId: stockLevels.productId,
                warehouseId: stockLevels.warehouseId,
            })
            .from(stockLevels),
    ])

    const warehouseBySloc = new Map<string, (typeof allWarehouses)[number]>()
    for (const wh of allWarehouses) {
        warehouseBySloc.set(normalizeSloc(wh.sloc), wh)
    }

    const productByMatSloc = new Map<string, (typeof allProducts)[number]>()
    const productByMat = new Map<string, (typeof allProducts)[number]>()
    for (const prod of allProducts) {
        productByMatSloc.set(`${prod.materialNumber.trim().toUpperCase()}::${normalizeSloc(prod.sloc || "")}`, prod)
        if (!productByMat.has(prod.materialNumber.trim().toUpperCase())) {
            productByMat.set(prod.materialNumber.trim().toUpperCase(), prod)
        }
    }

    const stockLevelByProdWh = new Map<string, number>()
    for (const sl of allStockLevels) {
        stockLevelByProdWh.set(`${sl.productId}::${sl.warehouseId}`, sl.id)
    }

    let importedCount = 0

    for (const raw of rows) {
        const materialNumber = raw.materialNumber.trim()
        const warehouseCode = normalizeSloc(raw.warehouseCode)
        if (!materialNumber || !warehouseCode) continue

        const wh = warehouseBySloc.get(warehouseCode)
        const prod =
            productByMatSloc.get(`${materialNumber.toUpperCase()}::${warehouseCode}`) ||
            productByMat.get(materialNumber.toUpperCase())
        const matchedStockId = prod && wh ? stockLevelByProdWh.get(`${prod.id}::${wh.id}`) ?? null : null

        const existing = await db.query.stockCardAuditStocks.findFirst({
            where: and(
                eq(stockCardAuditStocks.materialNumber, materialNumber),
                eq(stockCardAuditStocks.warehouseCode, warehouseCode),
            ),
        })

        let auditStockId: number

        if (existing) {
            auditStockId = existing.id
            await db
                .update(stockCardAuditStocks)
                .set({
                    stockId: matchedStockId ?? existing.stockId,
                    productId: prod?.id ?? existing.productId,
                    warehouseId: wh?.id ?? existing.warehouseId,
                    category: raw.category?.trim() || existing.category,
                    oldMaterialNo: raw.oldMaterialNo?.trim() || existing.oldMaterialNo,
                    materialDescription: raw.materialDescription?.trim() || existing.materialDescription,
                    warehouseName: raw.warehouseName?.trim() || wh?.description || existing.warehouseName,
                    warehouseType: wh?.type || existing.warehouseType,
                    openingQty: raw.openingQty !== undefined && raw.openingQty !== null ? Math.round(raw.openingQty) : existing.openingQty,
                    sapQty: raw.sapQty !== undefined && raw.sapQty !== null ? Math.round(raw.sapQty) : existing.sapQty,
                    updatedAt: new Date(),
                })
                .where(eq(stockCardAuditStocks.id, auditStockId))
        } else {
            const [inserted] = await db
                .insert(stockCardAuditStocks)
                .values({
                    stockId: matchedStockId,
                    productId: prod?.id ?? null,
                    warehouseId: wh?.id ?? null,
                    category: raw.category?.trim() || prod?.category || "Uncategorized",
                    materialNumber,
                    oldMaterialNo: raw.oldMaterialNo?.trim() || prod?.oldMaterialNo || null,
                    materialDescription: raw.materialDescription?.trim() || prod?.materialDescription || null,
                    warehouseCode,
                    warehouseName: raw.warehouseName?.trim() || wh?.description || null,
                    warehouseType: wh?.type || null,
                    openingQty: raw.openingQty !== undefined && raw.openingQty !== null ? Math.round(raw.openingQty) : 0,
                    sapQty: raw.sapQty !== undefined && raw.sapQty !== null ? Math.round(raw.sapQty) : 0,
                    currentQty: 0,
                })
                .returning({ id: stockCardAuditStocks.id })

            auditStockId = inserted.id
        }

        const recalculated = await recalculateAuditStock(db, auditStockId)
        if (recalculated && raw.targetQty !== undefined && raw.targetQty !== null) {
            const targetQty = Math.round(raw.targetQty)
            const diff = targetQty - recalculated.currentQty
            if (diff !== 0) {
                await db.insert(stockCardAuditMovements).values({
                    auditStockId,
                    direction: diff > 0 ? "IN" : "OUT",
                    quantity: Math.abs(diff),
                    type: "AUDIT_ADJUSTMENT",
                    referenceNumber: "CSV-IMPORT",
                    notes: "Penyesuaian otomatis dari Import CSV Audit",
                    movementDate: new Date(),
                    recordedBy: userId,
                })
                await recalculateAuditStock(db, auditStockId)
            }
        }

        importedCount++
    }

    return { importedCount }
}

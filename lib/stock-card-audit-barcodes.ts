import { db } from "@/db"
import { products, stockCardAuditStocks, stockLevels, warehouses } from "@/db/schema"
import { normalizeSloc } from "@/lib/sloc"
import { and, eq, inArray, isNull, lte, or } from "drizzle-orm"

export type AuditWarehouseRecord = {
    id: number
    sloc: string
    description: string | null
    type: string | null
}

export type AuditProductRecord = {
    id: number
    materialNumber: string
    oldMaterialNo: string | null
    materialDescription: string | null
    category: string
    sloc: string | null
}

export type AuditStockLookupMaps = {
    warehouseBySloc: Map<string, AuditWarehouseRecord>
    productByMatSloc: Map<string, AuditProductRecord>
    productByMat: Map<string, AuditProductRecord>
    stockLevelByProdWh: Map<string, number>
    stockLevelByMatWh: Map<string, { stockId: number; productId: number }>
}

export function buildAuditMaterialWarehouseKey(materialNumber: string, warehouseId: number) {
    return `${materialNumber.trim().toUpperCase()}::${warehouseId}`
}

export function buildAuditMaterialSlocKey(materialNumber: string, sloc: string | null | undefined) {
    return `${materialNumber.trim().toUpperCase()}::${normalizeSloc(sloc || "")}`
}

export async function loadAuditStockLookupMaps(): Promise<AuditStockLookupMaps> {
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
                materialNumber: products.materialNumber,
            })
            .from(stockLevels)
            .leftJoin(products, eq(stockLevels.productId, products.id)),
    ])

    const warehouseBySloc = new Map<string, AuditWarehouseRecord>()
    for (const wh of allWarehouses) {
        warehouseBySloc.set(normalizeSloc(wh.sloc), wh)
    }

    const productByMatSloc = new Map<string, AuditProductRecord>()
    const productByMat = new Map<string, AuditProductRecord>()
    for (const prod of allProducts) {
        const matKey = prod.materialNumber.trim().toUpperCase()
        productByMatSloc.set(buildAuditMaterialSlocKey(prod.materialNumber, prod.sloc), prod)
        if (!productByMat.has(matKey)) {
            productByMat.set(matKey, prod)
        }
    }

    const stockLevelByProdWh = new Map<string, number>()
    const stockLevelByMatWh = new Map<string, { stockId: number; productId: number }>()
    for (const sl of allStockLevels) {
        stockLevelByProdWh.set(`${sl.productId}::${sl.warehouseId}`, sl.id)
        if (sl.materialNumber) {
            const matWhKey = buildAuditMaterialWarehouseKey(sl.materialNumber, sl.warehouseId)
            if (!stockLevelByMatWh.has(matWhKey)) {
                stockLevelByMatWh.set(matWhKey, { stockId: sl.id, productId: sl.productId })
            }
        }
    }

    return {
        warehouseBySloc,
        productByMatSloc,
        productByMat,
        stockLevelByProdWh,
        stockLevelByMatWh,
    }
}

export async function resolveOrCreateAuditStockMapping(
    maps: AuditStockLookupMaps,
    input: {
        materialNumber: string
        warehouseCode: string
        warehouseId?: number | null
        category?: string | null
        oldMaterialNo?: string | null
        materialDescription?: string | null
        warehouseName?: string | null
        warehouseType?: string | null
    },
): Promise<{
    wh: AuditWarehouseRecord | undefined
    prod: AuditProductRecord | undefined
    stockId: number | null
    status: "linked" | "created" | "skipped_no_wh"
}> {
    const matUpper = input.materialNumber.trim().toUpperCase()
    const normCode = normalizeSloc(input.warehouseCode)
    const wh =
        maps.warehouseBySloc.get(normCode) ??
        (input.warehouseId
            ? Array.from(maps.warehouseBySloc.values()).find((item) => item.id === input.warehouseId)
            : undefined)

    const existingMatSlocProd =
        maps.productByMatSloc.get(buildAuditMaterialSlocKey(input.materialNumber, normCode)) ??
        maps.productByMat.get(matUpper)

    if (!wh) {
        return {
            wh: undefined,
            prod: existingMatSlocProd,
            stockId: null,
            status: "skipped_no_wh",
        }
    }

    // Prioritize existing stock_levels for (materialNumber, warehouseId) even across duplicate SLOC product rows
    const existingByMatWh = maps.stockLevelByMatWh.get(buildAuditMaterialWarehouseKey(input.materialNumber, wh.id))
    if (existingByMatWh) {
        const matchedProd =
            Array.from(maps.productByMatSloc.values()).find((p) => p.id === existingByMatWh.productId) ??
            existingMatSlocProd
        return {
            wh,
            prod: matchedProd,
            stockId: existingByMatWh.stockId,
            status: "linked",
        }
    }

    let prod = existingMatSlocProd
    if (!prod) {
        const [insertedProd] = await db
            .insert(products)
            .values({
                category: input.category?.trim() || "Uncategorized",
                materialNumber: input.materialNumber.trim(),
                oldMaterialNo: input.oldMaterialNo?.trim() || null,
                materialDescription: input.materialDescription?.trim() || null,
                sloc: normCode || wh.sloc,
                slocDescription: wh.description ?? input.warehouseName?.trim() ?? null,
                typeWarehouse: wh.type ?? input.warehouseType?.trim() ?? null,
            })
            .onConflictDoNothing({ target: [products.materialNumber, products.sloc] })
            .returning({
                id: products.id,
                materialNumber: products.materialNumber,
                oldMaterialNo: products.oldMaterialNo,
                materialDescription: products.materialDescription,
                category: products.category,
                sloc: products.sloc,
            })

        if (insertedProd) {
            prod = insertedProd
        } else {
            const [fallbackProd] = await db
                .select({
                    id: products.id,
                    materialNumber: products.materialNumber,
                    oldMaterialNo: products.oldMaterialNo,
                    materialDescription: products.materialDescription,
                    category: products.category,
                    sloc: products.sloc,
                })
                .from(products)
                .where(eq(products.materialNumber, input.materialNumber.trim()))
                .limit(1)
            prod = fallbackProd
        }

        if (prod) {
            maps.productByMatSloc.set(buildAuditMaterialSlocKey(prod.materialNumber, prod.sloc), prod)
            if (!maps.productByMat.has(matUpper)) {
                maps.productByMat.set(matUpper, prod)
            }
        }
    }

    if (!prod) {
        return { wh, prod: undefined, stockId: null, status: "skipped_no_wh" }
    }

    const directStockId = maps.stockLevelByProdWh.get(`${prod.id}::${wh.id}`)
    if (directStockId) {
        maps.stockLevelByMatWh.set(buildAuditMaterialWarehouseKey(input.materialNumber, wh.id), {
            stockId: directStockId,
            productId: prod.id,
        })
        return { wh, prod, stockId: directStockId, status: "linked" }
    }

    // Create stock_levels with totalStock = 0 so operational inventory stays intact while QR stockId is provisioned
    const [insertedSl] = await db
        .insert(stockLevels)
        .values({
            warehouseId: wh.id,
            productId: prod.id,
            totalStock: 0,
            bookedStock: 0,
            draftBookedStock: 0,
            minStock: 0,
        })
        .onConflictDoNothing({ target: [stockLevels.warehouseId, stockLevels.productId] })
        .returning({ id: stockLevels.id })

    let resolvedStockId = insertedSl?.id ?? null
    if (!resolvedStockId) {
        const [existingSl] = await db
            .select({ id: stockLevels.id })
            .from(stockLevels)
            .where(and(eq(stockLevels.warehouseId, wh.id), eq(stockLevels.productId, prod.id)))
            .limit(1)
        resolvedStockId = existingSl?.id ?? null
    }

    if (resolvedStockId) {
        maps.stockLevelByProdWh.set(`${prod.id}::${wh.id}`, resolvedStockId)
        maps.stockLevelByMatWh.set(buildAuditMaterialWarehouseKey(input.materialNumber, wh.id), {
            stockId: resolvedStockId,
            productId: prod.id,
        })
        return { wh, prod, stockId: resolvedStockId, status: "created" }
    }

    return { wh, prod, stockId: null, status: "skipped_no_wh" }
}

export async function ensureAuditStockBarcodes(options?: {
    auditStockIds?: number[]
    warehouseCodes?: string[]
    warehouseIds?: number[]
}) {
    const conditions = [or(isNull(stockCardAuditStocks.stockId), lte(stockCardAuditStocks.stockId, 0))]

    if (options?.auditStockIds && options.auditStockIds.length > 0) {
        conditions.push(inArray(stockCardAuditStocks.id, options.auditStockIds))
    }

    if (options?.warehouseCodes && options.warehouseCodes.length > 0) {
        const normalizedCodes = options.warehouseCodes.map((c) => normalizeSloc(c)).filter(Boolean)
        if (normalizedCodes.length > 0) {
            conditions.push(inArray(stockCardAuditStocks.warehouseCode, normalizedCodes))
        }
    }

    if (options?.warehouseIds && options.warehouseIds.length > 0) {
        conditions.push(inArray(stockCardAuditStocks.warehouseId, options.warehouseIds))
    }

    const targets = await db
        .select()
        .from(stockCardAuditStocks)
        .where(and(...conditions))
        .orderBy(stockCardAuditStocks.id)

    if (targets.length === 0) {
        return {
            processedCount: 0,
            linkedCount: 0,
            createdCount: 0,
            skippedNoWarehouseCount: 0,
            generated: [] as Array<{ auditStockId: number; stockId: number; materialNumber: string; warehouseCode: string }>,
        }
    }

    const maps = await loadAuditStockLookupMaps()
    let linkedCount = 0
    let createdCount = 0
    let skippedNoWarehouseCount = 0
    const generated: Array<{ auditStockId: number; stockId: number; materialNumber: string; warehouseCode: string }> = []

    for (const row of targets) {
        const resolved = await resolveOrCreateAuditStockMapping(maps, {
            materialNumber: row.materialNumber,
            warehouseCode: row.warehouseCode,
            warehouseId: row.warehouseId,
            category: row.category,
            oldMaterialNo: row.oldMaterialNo,
            materialDescription: row.materialDescription,
            warehouseName: row.warehouseName,
            warehouseType: row.warehouseType,
        })

        if (!resolved.stockId) {
            skippedNoWarehouseCount++
            continue
        }

        await db
            .update(stockCardAuditStocks)
            .set({
                stockId: resolved.stockId,
                productId: resolved.prod?.id ?? row.productId,
                warehouseId: resolved.wh?.id ?? row.warehouseId,
                warehouseName: resolved.wh?.description ?? row.warehouseName,
                warehouseType: resolved.wh?.type ?? row.warehouseType,
                updatedAt: new Date(),
            })
            .where(eq(stockCardAuditStocks.id, row.id))

        if (resolved.status === "linked") linkedCount++
        if (resolved.status === "created") createdCount++

        generated.push({
            auditStockId: row.id,
            stockId: resolved.stockId,
            materialNumber: row.materialNumber,
            warehouseCode: row.warehouseCode,
        })
    }

    return {
        processedCount: generated.length,
        linkedCount,
        createdCount,
        skippedNoWarehouseCount,
        generated,
    }
}

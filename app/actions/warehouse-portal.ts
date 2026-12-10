"use server"

import { headers } from "next/headers"
import { db } from "@/db"
import { stockCardAuditMovements, stockCardAuditStocks } from "@/db/schema"
import { auth } from "@/lib/auth"
import {
    type AuditCsvImportRow,
    getAuditStockCatalog,
    getAuditStockDetailById,
    importAuditStocksFromCsv,
    recalculateAuditStock,
    syncAuditFromSap,
} from "@/lib/stock-card-audit"
import { ensureAuditStockBarcodes } from "@/lib/stock-card-audit-barcodes"
import { normalizeSloc } from "@/lib/sloc"
import {
    canUserInputForWarehouseInPortal,
    getWarehousePortalContext,
    type WarehouseTenantRole,
} from "@/lib/warehouse-tenant"
import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"

async function requirePortalSession(tenantId?: number, requiredRoles?: WarehouseTenantRole[]) {
    const session = await auth.api.getSession({
        headers: await headers(),
    })

    if (!session?.user?.id) {
        throw new Error("Silakan login terlebih dahulu")
    }

    const ctx = await getWarehousePortalContext(session.user.id, tenantId)
    if (!ctx || !ctx.activeTenant) {
        throw new Error("Akun Anda belum terdaftar pada Tenant Warehouse aktif")
    }

    if (requiredRoles && !ctx.isGlobalAdmin && !requiredRoles.includes(ctx.activeTenant.role)) {
        throw new Error("Anda tidak memiliki izin untuk aksi ini pada tenant aktif")
    }

    return { session, ctx, activeTenant: ctx.activeTenant }
}

function revalidatePortalPaths(stockId?: number | null) {
    revalidatePath("/warehouse-portal")
    revalidatePath("/dashboard/stock-card")
    if (stockId && stockId > 0) {
        revalidatePath(`/stock-card/${stockId}`)
    }
}

export async function checkWarehouseLoginMembershipAction() {
    const session = await auth.api.getSession({
        headers: await headers(),
    })

    if (!session?.user?.id) {
        return { allowed: false, error: "Sesi tidak ditemukan" }
    }

    const ctx = await getWarehousePortalContext(session.user.id)
    if (!ctx || !ctx.activeTenant) {
        return {
            allowed: false,
            error: "Akun Anda belum memiliki akses ke Portal Warehouse. Hubungi Admin.",
        }
    }

    return { allowed: true, tenantName: ctx.activeTenant.name }
}

export async function getWarehousePortalDataAction(tenantId?: number) {
    const { ctx, activeTenant } = await requirePortalSession(tenantId)
    const warehouseFilter =
        (ctx.isGlobalAdmin || activeTenant.id === 0) && activeTenant.warehouseIds.length === 0
            ? null
            : activeTenant.warehouseIds

    const items = await getAuditStockCatalog(warehouseFilter)
    return { ctx, items }
}

export async function getWarehousePortalDetailAction(auditStockId: number, tenantId?: number) {
    const { ctx, activeTenant } = await requirePortalSession(tenantId)
    const detail = await getAuditStockDetailById(auditStockId)
    if (!detail) return null

    if (
        !ctx.isGlobalAdmin &&
        activeTenant.id !== 0 &&
        activeTenant.warehouseIds.length > 0 &&
        detail.warehouseId > 0 &&
        !activeTenant.warehouseIds.includes(detail.warehouseId)
    ) {
        throw new Error("Item ini berada di luar cakupan warehouse tenant Anda")
    }

    return detail
}

export async function submitMobileAuditMovementAction(input: {
    auditStockId: number
    direction: "IN" | "OUT"
    quantity: number
    type?: string
    referenceNumber?: string
    notes?: string
    tenantId?: number
}) {
    const session = await auth.api.getSession({
        headers: await headers(),
    })
    if (!session?.user?.id) {
        return { success: false, error: "Silakan login terlebih dahulu" }
    }

    const qty = Math.abs(Math.round(Number(input.quantity) || 0))
    if (qty <= 0) {
        return { success: false, error: "Quantity harus lebih besar dari 0" }
    }

    const [stock] = await db
        .select({
            id: stockCardAuditStocks.id,
            stockId: stockCardAuditStocks.stockId,
            warehouseId: stockCardAuditStocks.warehouseId,
        })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, input.auditStockId))
        .limit(1)

    if (!stock) {
        return { success: false, error: "Data Stock Card tidak ditemukan" }
    }

    const access = await canUserInputForWarehouseInPortal(session.user.id, stock.warehouseId)
    if (!access.allowed) {
        return { success: false, error: "Anda tidak memiliki hak input untuk warehouse ini" }
    }

    const direction = input.direction === "OUT" ? "OUT" : "IN"
    const movementType =
        input.type?.trim() || (direction === "IN" ? "GR_MANUAL" : "DELIVERY")

    await db.insert(stockCardAuditMovements).values({
        auditStockId: stock.id,
        direction,
        quantity: qty,
        type: movementType,
        referenceNumber: input.referenceNumber?.trim() || null,
        notes: input.notes?.trim() || null,
        movementDate: new Date(),
        recordedBy: session.user.id,
    })

    const summary = await recalculateAuditStock(db, stock.id)
    revalidatePortalPaths(stock.stockId)
    return { success: true, ...summary }
}

export async function portalUpdateAuditOpeningQtyAction(
    auditStockId: number,
    openingQty: number,
    tenantId?: number,
) {
    await requirePortalSession(tenantId, ["admin"])
    const normalizedQty = Math.round(Number(openingQty) || 0)

    const [updated] = await db
        .update(stockCardAuditStocks)
        .set({ openingQty: normalizedQty, updatedAt: new Date() })
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .returning({ id: stockCardAuditStocks.id, stockId: stockCardAuditStocks.stockId })

    if (!updated) return { success: false, error: "Data stok tidak ditemukan" }

    const summary = await recalculateAuditStock(db, auditStockId)
    revalidatePortalPaths(updated.stockId)
    return { success: true, ...summary }
}

export async function portalAdjustAuditTargetQtyAction(
    auditStockId: number,
    targetQty: number,
    notes?: string,
    tenantId?: number,
) {
    const { session } = await requirePortalSession(tenantId, ["admin"])
    const target = Math.round(Number(targetQty) || 0)

    const [stock] = await db
        .select()
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .limit(1)

    if (!stock) return { success: false, error: "Data stok tidak ditemukan" }

    const currentCalc = await recalculateAuditStock(db, auditStockId)
    const currentQty = currentCalc?.currentQty ?? stock.currentQty
    const diff = target - currentQty

    if (diff !== 0) {
        await db.insert(stockCardAuditMovements).values({
            auditStockId,
            direction: diff > 0 ? "IN" : "OUT",
            quantity: Math.abs(diff),
            type: "AUDIT_ADJUSTMENT",
            referenceNumber: "ADJ-PORTAL",
            notes: notes?.trim() || `Penyesuaian Qty Akhir (${currentQty} -> ${target})`,
            movementDate: new Date(),
            recordedBy: session.user.id,
        })
    }

    const summary = await recalculateAuditStock(db, auditStockId)
    revalidatePortalPaths(stock.stockId)
    return { success: true, diff, ...summary }
}

export async function portalUpdateAuditMovementAction(
    movementId: number,
    input: {
        direction: "IN" | "OUT"
        quantity: number
        type: string
        referenceNumber?: string
        notes?: string
    },
    tenantId?: number,
) {
    await requirePortalSession(tenantId, ["admin"])
    const qty = Math.abs(Math.round(Number(input.quantity) || 0))
    if (qty <= 0) return { success: false, error: "Quantity harus lebih besar dari 0" }

    const [existing] = await db
        .select({ id: stockCardAuditMovements.id, auditStockId: stockCardAuditMovements.auditStockId })
        .from(stockCardAuditMovements)
        .where(eq(stockCardAuditMovements.id, movementId))
        .limit(1)

    if (!existing) return { success: false, error: "Baris history tidak ditemukan" }

    await db
        .update(stockCardAuditMovements)
        .set({
            direction: input.direction === "OUT" ? "OUT" : "IN",
            quantity: qty,
            type: input.type || "AUDIT_ADJUSTMENT",
            referenceNumber: input.referenceNumber?.trim() || null,
            notes: input.notes?.trim() || null,
        })
        .where(eq(stockCardAuditMovements.id, movementId))

    const summary = await recalculateAuditStock(db, existing.auditStockId)
    const [stock] = await db
        .select({ stockId: stockCardAuditStocks.stockId })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, existing.auditStockId))
        .limit(1)

    revalidatePortalPaths(stock?.stockId)
    return { success: true, ...summary }
}

export async function portalDeleteAuditMovementAction(movementId: number, tenantId?: number) {
    await requirePortalSession(tenantId, ["admin"])

    const [deleted] = await db
        .delete(stockCardAuditMovements)
        .where(eq(stockCardAuditMovements.id, movementId))
        .returning({ auditStockId: stockCardAuditMovements.auditStockId })

    if (!deleted) return { success: false, error: "Baris history tidak ditemukan" }

    const summary = await recalculateAuditStock(db, deleted.auditStockId)
    const [stock] = await db
        .select({ stockId: stockCardAuditStocks.stockId })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, deleted.auditStockId))
        .limit(1)

    revalidatePortalPaths(stock?.stockId)
    return { success: true, ...summary }
}

export async function portalSyncAuditFromSapAction(tenantId?: number) {
    const { session } = await requirePortalSession(tenantId, ["admin"])
    const result = await syncAuditFromSap(session.user.id)
    revalidatePortalPaths()
    return { success: true, ...result }
}

export async function portalImportAuditCsvAction(rows: AuditCsvImportRow[], tenantId?: number) {
    const { session } = await requirePortalSession(tenantId, ["admin"])
    if (!Array.isArray(rows) || rows.length === 0) {
        return { success: false, error: "Data CSV kosong", importedCount: 0 }
    }
    const result = await importAuditStocksFromCsv(rows, session.user.id)
    revalidatePortalPaths()
    return { success: true, ...result }
}

export async function portalGenerateAuditBarcodeAction(auditStockId: number, tenantId?: number) {
    const { ctx, activeTenant } = await requirePortalSession(tenantId, ["auditor", "admin"])

    const [row] = await db
        .select({
            id: stockCardAuditStocks.id,
            stockId: stockCardAuditStocks.stockId,
            warehouseId: stockCardAuditStocks.warehouseId,
        })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .limit(1)

    if (!row) {
        return { success: false, error: "Data Stock Card tidak ditemukan" }
    }

    if (
        !ctx.isGlobalAdmin &&
        activeTenant.id !== 0 &&
        activeTenant.warehouseIds.length > 0 &&
        row.warehouseId &&
        !activeTenant.warehouseIds.includes(row.warehouseId)
    ) {
        return { success: false, error: "Item berada di luar cakupan warehouse tenant Anda" }
    }

    if (row.stockId && row.stockId > 0) {
        return { success: true, stockId: row.stockId, alreadyExisted: true }
    }

    const result = await ensureAuditStockBarcodes({ auditStockIds: [auditStockId] })
    const generatedStockId = result.generated[0]?.stockId
    if (!generatedStockId) {
        return {
            success: false,
            error: "Warehouse pada item ini belum terdaftar di master warehouse sehingga barcode belum bisa dibuat",
        }
    }

    revalidatePortalPaths(generatedStockId)
    return { success: true, stockId: generatedStockId, alreadyExisted: false }
}

export async function portalGenerateMissingBarcodesAction(input?: {
    warehouseCode?: string
    auditStockIds?: number[]
    tenantId?: number
}) {
    const { ctx, activeTenant } = await requirePortalSession(input?.tenantId, ["auditor", "admin"])

    const warehouseIds =
        !ctx.isGlobalAdmin && activeTenant.id !== 0 && activeTenant.warehouseIds.length > 0
            ? activeTenant.warehouseIds
            : undefined

    const warehouseCodes =
        input?.warehouseCode && input.warehouseCode !== "all"
            ? [normalizeSloc(input.warehouseCode)]
            : undefined

    const result = await ensureAuditStockBarcodes({
        warehouseIds,
        warehouseCodes,
        auditStockIds: input?.auditStockIds,
    })

    revalidatePortalPaths()
    return { success: true, ...result }
}

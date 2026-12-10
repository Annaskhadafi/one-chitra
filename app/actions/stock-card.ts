"use server"

import { db } from "@/db"
import { stockCardAuditMovements, stockCardAuditStocks } from "@/db/schema"
import { checkPermission, getAuthenticatedSession, getUserRoleCached } from "@/lib/rbac"
import { getAllowedWarehouseIdsForCurrentUser } from "@/lib/warehouse-access"
import {
    getStockCardCatalog,
    getStockCardDetail,
    getStockCardLabelsByIds,
} from "@/lib/stock-card"
import {
    type AuditCsvImportRow,
    getAuditStockCatalog,
    getAuditStockDetailById,
    getAuditStockDetailByStockId,
    getStockCardActiveMode,
    importAuditStocksFromCsv,
    recalculateAuditStock,
    setStockCardActiveMode,
    type StockCardMode,
    syncAuditFromSap,
} from "@/lib/stock-card-audit"
import { ensureAuditStockBarcodes } from "@/lib/stock-card-audit-barcodes"
import { normalizeSloc } from "@/lib/sloc"
import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"

async function canCurrentUserManageAudit(userId?: string): Promise<boolean> {
    if (!userId) return false
    try {
        const role = await getUserRoleCached(userId)
        if (role && role.toLowerCase().includes("admin")) {
            return true
        }
        await checkPermission("stock-card", "edit")
        return true
    } catch {
        return false
    }
}

async function requireAuditManager() {
    const session = await getAuthenticatedSession("stock-card", "edit")
    const allowed = await canCurrentUserManageAudit(session.user.id)
    if (!allowed) {
        throw new Error("Permission denied: Hanya Admin yang dapat mengelola mode Audit")
    }
    return session
}

function revalidateStockCardPaths(stockId?: number | null) {
    revalidatePath("/dashboard/stock-card")
    if (stockId && stockId > 0) {
        revalidatePath(`/stock-card/${stockId}`)
    }
}

export async function getStockCardDashboardDataAction() {
    const session = await getAuthenticatedSession("stock-card", "view")
    const allowedWarehouseIds = await getAllowedWarehouseIdsForCurrentUser("view")
    const activeMode = await getStockCardActiveMode()
    const canManageAudit = await canCurrentUserManageAudit(session.user.id)

    const items =
        activeMode === "audit"
            ? await getAuditStockCatalog(allowedWarehouseIds)
            : await getStockCardCatalog(allowedWarehouseIds)

    return {
        activeMode,
        canManageAudit,
        items,
    }
}

export async function getStockCardCatalogAction() {
    await getAuthenticatedSession("stock-card", "view")
    const allowedWarehouseIds = await getAllowedWarehouseIdsForCurrentUser("view")
    const activeMode = await getStockCardActiveMode()
    return activeMode === "audit"
        ? getAuditStockCatalog(allowedWarehouseIds)
        : getStockCardCatalog(allowedWarehouseIds)
}

export async function getStockCardLabelsByIdsAction(stockIds: number[]) {
    await getAuthenticatedSession("stock-card", "view")
    const allowedWarehouseIds = await getAllowedWarehouseIdsForCurrentUser("view")
    return getStockCardLabelsByIds(stockIds, allowedWarehouseIds)
}

export async function getStockCardDetailAction(
    id: number,
    options?: { mode?: StockCardMode; isAuditId?: boolean },
) {
    await getAuthenticatedSession("stock-card", "view")
    const activeMode = options?.mode ?? (await getStockCardActiveMode())

    if (activeMode === "audit") {
        if (options?.isAuditId) {
            return getAuditStockDetailById(id)
        }
        return getAuditStockDetailByStockId(id)
    }

    return getStockCardDetail(id)
}

export async function setStockCardModeAction(mode: StockCardMode) {
    const session = await requireAuditManager()
    const updatedMode = await setStockCardActiveMode(mode, session.user.id)
    revalidateStockCardPaths()
    revalidatePath("/stock-card/[stockId]", "page")
    return { success: true, activeMode: updatedMode }
}

export async function syncAuditFromSapAction() {
    const session = await requireAuditManager()
    const result = await syncAuditFromSap(session.user.id)
    revalidateStockCardPaths()
    revalidatePath("/stock-card/[stockId]", "page")
    return { success: true, ...result }
}

export async function importAuditCsvAction(rows: AuditCsvImportRow[]) {
    const session = await requireAuditManager()
    if (!Array.isArray(rows) || rows.length === 0) {
        return { success: false, error: "Data CSV kosong", importedCount: 0 }
    }
    const result = await importAuditStocksFromCsv(rows, session.user.id)
    revalidateStockCardPaths()
    revalidatePath("/stock-card/[stockId]", "page")
    return { success: true, ...result }
}

export async function updateAuditOpeningQtyAction(auditStockId: number, openingQty: number) {
    await requireAuditManager()
    const normalizedQty = Math.round(Number(openingQty) || 0)

    const [updated] = await db
        .update(stockCardAuditStocks)
        .set({
            openingQty: normalizedQty,
            updatedAt: new Date(),
        })
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .returning({ id: stockCardAuditStocks.id, stockId: stockCardAuditStocks.stockId })

    if (!updated) {
        return { success: false, error: "Data audit tidak ditemukan" }
    }

    const summary = await recalculateAuditStock(db, auditStockId)
    revalidateStockCardPaths(updated.stockId)
    return { success: true, ...summary }
}

export async function adjustAuditTargetQtyAction(
    auditStockId: number,
    targetQty: number,
    notes?: string,
) {
    const session = await requireAuditManager()
    const target = Math.round(Number(targetQty) || 0)

    const [stock] = await db
        .select()
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .limit(1)

    if (!stock) {
        return { success: false, error: "Data audit tidak ditemukan" }
    }

    const currentCalc = await recalculateAuditStock(db, auditStockId)
    const currentQty = currentCalc?.currentQty ?? stock.currentQty
    const diff = target - currentQty

    if (diff !== 0) {
        await db.insert(stockCardAuditMovements).values({
            auditStockId,
            direction: diff > 0 ? "IN" : "OUT",
            quantity: Math.abs(diff),
            type: "AUDIT_ADJUSTMENT",
            referenceNumber: "ADJ-AUDIT",
            notes: notes?.trim() || `Penyesuaian Qty Akhir (${currentQty} -> ${target})`,
            movementDate: new Date(),
            recordedBy: session.user.id,
        })
    }

    const summary = await recalculateAuditStock(db, auditStockId)
    revalidateStockCardPaths(stock.stockId)
    return { success: true, diff, ...summary }
}

export async function addAuditMovementAction(input: {
    auditStockId: number
    direction: "IN" | "OUT"
    quantity: number
    type: string
    referenceNumber?: string
    notes?: string
    movementDate?: string
}) {
    const session = await requireAuditManager()
    const qty = Math.abs(Math.round(Number(input.quantity) || 0))
    if (qty <= 0) {
        return { success: false, error: "Quantity harus lebih besar dari 0" }
    }

    const [stock] = await db
        .select({ id: stockCardAuditStocks.id, stockId: stockCardAuditStocks.stockId })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, input.auditStockId))
        .limit(1)

    if (!stock) {
        return { success: false, error: "Data audit tidak ditemukan" }
    }

    const parsedDate = input.movementDate ? new Date(input.movementDate) : new Date()
    const movementDate = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate

    await db.insert(stockCardAuditMovements).values({
        auditStockId: input.auditStockId,
        direction: input.direction === "OUT" ? "OUT" : "IN",
        quantity: qty,
        type: input.type || "AUDIT_ADJUSTMENT",
        referenceNumber: input.referenceNumber?.trim() || null,
        notes: input.notes?.trim() || null,
        movementDate,
        recordedBy: session.user.id,
    })

    const summary = await recalculateAuditStock(db, input.auditStockId)
    revalidateStockCardPaths(stock.stockId)
    return { success: true, ...summary }
}

export async function updateAuditMovementAction(
    movementId: number,
    input: {
        direction: "IN" | "OUT"
        quantity: number
        type: string
        referenceNumber?: string
        notes?: string
        movementDate?: string
    },
) {
    await requireAuditManager()
    const qty = Math.abs(Math.round(Number(input.quantity) || 0))
    if (qty <= 0) {
        return { success: false, error: "Quantity harus lebih besar dari 0" }
    }

    const [existing] = await db
        .select({
            id: stockCardAuditMovements.id,
            auditStockId: stockCardAuditMovements.auditStockId,
        })
        .from(stockCardAuditMovements)
        .where(eq(stockCardAuditMovements.id, movementId))
        .limit(1)

    if (!existing) {
        return { success: false, error: "Baris history movement tidak ditemukan" }
    }

    const parsedDate = input.movementDate ? new Date(input.movementDate) : undefined
    const validDate = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : undefined

    await db
        .update(stockCardAuditMovements)
        .set({
            direction: input.direction === "OUT" ? "OUT" : "IN",
            quantity: qty,
            type: input.type || "AUDIT_ADJUSTMENT",
            referenceNumber: input.referenceNumber?.trim() || null,
            notes: input.notes?.trim() || null,
            ...(validDate ? { movementDate: validDate } : {}),
        })
        .where(eq(stockCardAuditMovements.id, movementId))

    const summary = await recalculateAuditStock(db, existing.auditStockId)
    const [stock] = await db
        .select({ stockId: stockCardAuditStocks.stockId })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, existing.auditStockId))
        .limit(1)

    revalidateStockCardPaths(stock?.stockId)
    return { success: true, ...summary }
}

export async function deleteAuditMovementAction(movementId: number) {
    await requireAuditManager()

    const [deleted] = await db
        .delete(stockCardAuditMovements)
        .where(eq(stockCardAuditMovements.id, movementId))
        .returning({ auditStockId: stockCardAuditMovements.auditStockId })

    if (!deleted) {
        return { success: false, error: "Baris history movement tidak ditemukan" }
    }

    const summary = await recalculateAuditStock(db, deleted.auditStockId)
    const [stock] = await db
        .select({ stockId: stockCardAuditStocks.stockId })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, deleted.auditStockId))
        .limit(1)

    revalidateStockCardPaths(stock?.stockId)
    return { success: true, ...summary }
}

export async function generateAuditBarcodeAction(auditStockId: number) {
    await requireAuditManager()

    const [row] = await db
        .select({
            id: stockCardAuditStocks.id,
            stockId: stockCardAuditStocks.stockId,
        })
        .from(stockCardAuditStocks)
        .where(eq(stockCardAuditStocks.id, auditStockId))
        .limit(1)

    if (!row) {
        return { success: false, error: "Data audit tidak ditemukan" }
    }

    if (row.stockId && row.stockId > 0) {
        return { success: true, stockId: row.stockId, alreadyExisted: true }
    }

    const result = await ensureAuditStockBarcodes({ auditStockIds: [auditStockId] })
    const generatedStockId = result.generated[0]?.stockId
    if (!generatedStockId) {
        return {
            success: false,
            error: "Warehouse belum terdaftar di master warehouse sehingga barcode belum bisa dibuat",
        }
    }

    revalidateStockCardPaths(generatedStockId)
    revalidatePath("/stock-card/[stockId]", "page")
    return { success: true, stockId: generatedStockId, alreadyExisted: false }
}

export async function generateMissingAuditBarcodesAction(warehouseCode?: string) {
    await requireAuditManager()

    const warehouseCodes =
        warehouseCode && warehouseCode !== "all" ? [normalizeSloc(warehouseCode)] : undefined

    const result = await ensureAuditStockBarcodes({ warehouseCodes })
    revalidateStockCardPaths()
    revalidatePath("/stock-card/[stockId]", "page")
    return { success: true, ...result }
}

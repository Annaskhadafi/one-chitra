import { and, desc, eq, sql } from "drizzle-orm"
import { db } from "@/db"
import { customers } from "@/db/schema/customers"
import { products } from "@/db/schema/products"
import { stockCustomerBookings } from "@/db/schema/stock-bookings"
import { stockLevels } from "@/db/schema/stock-levels"
import { warehouses } from "@/db/schema/warehouses"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { findCisUser } from "@/lib/cis/identity"
import { cisSecret, verifyCisToken } from "@/lib/cis/service-token"
import { checkPermission } from "@/lib/rbac"

export const dynamic = "force-dynamic"

async function authCis(request: Request, action: "create" | "delete") {
    const secret = cisSecret()
    if (!secret) throw new CisError(503, "API CIS belum diaktifkan")

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
    const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
    if (!email) throw new CisError(401, "Token layanan tidak sah")

    const user = await findCisUser(email)
    if (!user) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")

    try {
        const session = { user: { id: user.id } } as Parameters<typeof checkPermission>[2]
        await checkPermission("stocks", action, session)
    } catch (err) {
        const msg = err instanceof Error ? err.message : ""
        if (msg.startsWith("Permission denied") || msg === "User has no assigned role") {
            const session = { user: { id: user.id } } as Parameters<typeof checkPermission>[2]
            try {
                await checkPermission("quotations", "create", session)
            } catch {
                throw new CisError(403, "Akun Anda belum punya izin booking stok di ONE-CHITRA")
            }
        } else {
            throw err
        }
    }
    return user
}

export const GET = cisRoute(async (user) => {
    await requirePermission(user, "stocks")

    const [bookingRows, readyStockRows] = await Promise.all([
        db
            .select({
                id: stockCustomerBookings.id,
                stockLevelId: stockCustomerBookings.stockLevelId,
                customerId: stockCustomerBookings.customerId,
                customerName: customers.name,
                quantity: stockCustomerBookings.quantity,
                remark: stockCustomerBookings.remark,
                updatedAt: stockCustomerBookings.updatedAt,
                materialNumber: products.materialNumber,
                description: products.materialDescription,
                sloc: warehouses.sloc,
                warehouse: warehouses.description,
                totalStock: stockLevels.totalStock,
                bookedStock: stockLevels.bookedStock,
            })
            .from(stockCustomerBookings)
            .innerJoin(stockLevels, eq(stockCustomerBookings.stockLevelId, stockLevels.id))
            .innerJoin(products, eq(stockLevels.productId, products.id))
            .innerJoin(warehouses, eq(stockLevels.warehouseId, warehouses.id))
            .innerJoin(customers, eq(stockCustomerBookings.customerId, customers.id))
            .orderBy(desc(stockCustomerBookings.updatedAt), desc(stockCustomerBookings.id))
            .limit(300),
        db
            .select({
                stockLevelId: stockLevels.id,
                materialNumber: products.materialNumber,
                description: products.materialDescription,
                sloc: warehouses.sloc,
                warehouse: warehouses.description,
                totalStock: stockLevels.totalStock,
                bookedStock: stockLevels.bookedStock,
                available: sql<number>`(${stockLevels.totalStock} - ${stockLevels.bookedStock})`,
            })
            .from(stockLevels)
            .innerJoin(products, eq(stockLevels.productId, products.id))
            .innerJoin(warehouses, eq(stockLevels.warehouseId, warehouses.id))
            .where(sql`(${stockLevels.totalStock} - ${stockLevels.bookedStock}) > 0`)
            .orderBy(desc(sql`(${stockLevels.totalStock} - ${stockLevels.bookedStock})`))
            .limit(200),
    ])

    return {
        bookings: bookingRows.map((b) => ({
            id: b.id,
            stockLevelId: b.stockLevelId,
            customerId: b.customerId,
            customerName: b.customerName,
            quantity: b.quantity,
            remark: b.remark ?? "",
            materialNumber: b.materialNumber,
            description: b.description ?? "",
            sloc: b.sloc,
            warehouse: b.warehouse ?? b.sloc,
            available: Math.max(0, b.totalStock - b.bookedStock),
            updatedAt: b.updatedAt.toISOString(),
        })),
        readyStocks: readyStockRows.map((s) => ({
            stockLevelId: s.stockLevelId,
            materialNumber: s.materialNumber,
            description: s.description ?? "",
            sloc: s.sloc,
            warehouse: s.warehouse ?? s.sloc,
            available: Number(s.available) || 0,
        })),
        updatedAt: new Date().toISOString(),
    }
})

type BookingBody = {
    stockLevelId?: number
    customerId?: number
    quantity?: number
    remark?: string
}

export async function POST(request: Request) {
    try {
        await authCis(request, "create")
        const body = (await request.json().catch(() => null)) as BookingBody | null
        const stockLevelId = Number(body?.stockLevelId)
        const customerId = Number(body?.customerId)
        const quantity = Math.floor(Number(body?.quantity))
        const remark = (body?.remark ?? "").trim()

        if (!Number.isInteger(stockLevelId) || stockLevelId <= 0) throw new CisError(400, "Stok SKU wajib dipilih")
        if (!Number.isInteger(customerId) || customerId <= 0) throw new CisError(400, "Customer wajib dipilih")
        if (!Number.isFinite(quantity) || quantity <= 0) throw new CisError(400, "Qty booking minimal 1")

        const [sl] = await db.select().from(stockLevels).where(eq(stockLevels.id, stockLevelId)).limit(1)
        if (!sl) throw new CisError(404, "Data stok tidak ditemukan")

        const [existing] = await db
            .select()
            .from(stockCustomerBookings)
            .where(and(eq(stockCustomerBookings.stockLevelId, stockLevelId), eq(stockCustomerBookings.customerId, customerId)))
            .limit(1)

        const available = sl.totalStock - sl.bookedStock + (existing?.quantity ?? 0)
        if (quantity > available) {
            throw new CisError(400, `Qty booking (${quantity}) melebihi stok tersedia (${Math.max(0, available)})`)
        }

        const delta = quantity - (existing?.quantity ?? 0)

        await db.transaction(async (tx) => {
            if (existing) {
                await tx
                    .update(stockCustomerBookings)
                    .set({ quantity, remark: remark || existing.remark, updatedAt: new Date() })
                    .where(eq(stockCustomerBookings.id, existing.id))
            } else {
                await tx.insert(stockCustomerBookings).values({
                    stockLevelId,
                    customerId,
                    quantity,
                    remark: remark || null,
                })
            }
            await tx
                .update(stockLevels)
                .set({ bookedStock: Math.max(0, sl.bookedStock + delta), updatedAt: new Date() })
                .where(eq(stockLevels.id, stockLevelId))
        })

        return Response.json({ success: true }, { status: 201 })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/stock-bookings POST]", error)
        return Response.json({ error: "Gagal menyimpan booking stok" }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        await authCis(request, "delete")
        const url = new URL(request.url)
        const id = Number.parseInt(url.searchParams.get("id") ?? "", 10)
        if (!Number.isInteger(id) || id <= 0) throw new CisError(400, "ID booking tidak valid")

        const [booking] = await db.select().from(stockCustomerBookings).where(eq(stockCustomerBookings.id, id)).limit(1)
        if (!booking) throw new CisError(404, "Booking tidak ditemukan")

        await db.transaction(async (tx) => {
            await tx.delete(stockCustomerBookings).where(eq(stockCustomerBookings.id, id))
            const [sl] = await tx.select().from(stockLevels).where(eq(stockLevels.id, booking.stockLevelId)).limit(1)
            if (sl) {
                await tx
                    .update(stockLevels)
                    .set({ bookedStock: Math.max(0, sl.bookedStock - booking.quantity), updatedAt: new Date() })
                    .where(eq(stockLevels.id, sl.id))
            }
        })

        return Response.json({ success: true, id })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/stock-bookings DELETE]", error)
        return Response.json({ error: "Gagal melepas booking stok" }, { status: 500 })
    }
}

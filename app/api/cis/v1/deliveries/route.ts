import { desc } from "drizzle-orm"
import { db } from "@/db"
import { deliveries } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

function toIsoDate(value: Date | string | null | undefined): string | null {
    if (!value) return null
    const d = typeof value === "string" ? new Date(value) : value
    if (Number.isNaN(d.getTime())) return null
    return d.toISOString().slice(0, 10)
}

/**
 * Mirror read-only dari /dashboard/deliveries untuk aplikasi mobile CIS.
 * Termasuk lookup nama Sales dari /dashboard/sales-orders -> /dashboard/security/users (email/nama).
 * Biaya operasional pengiriman tidak dikirim ke ponsel.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "deliveries")

    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const statusFilter = url.searchParams.get("status")?.trim().toLowerCase() ?? ""
    const doStatusFilter = url.searchParams.get("doStatus")?.trim().toLowerCase() ?? ""
    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "500", 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(2000, limitRaw) : 500

    const rows = await db.query.deliveries.findMany({
        with: {
            salesOrder: {
                columns: { invoiceNumber: true, customerPo: true },
                with: {
                    customer: { columns: { name: true } },
                    salesPerson: { columns: { name: true, email: true } },
                    createdByUser: { columns: { name: true, email: true } },
                },
            },
            warehouse: { columns: { sloc: true, description: true } },
            items: { columns: { orderedQuantity: true, deliveredQuantity: true } },
        },
        orderBy: [desc(deliveries.scheduledDate), desc(deliveries.id)],
        limit: 2000,
    })

    const normalized = rows.map((r) => {
        const totalOrderedQty = r.items.reduce((s, i) => s + (Number(i.orderedQuantity) || 0), 0)
        const totalDeliveredQty = r.items.reduce((s, i) => s + (Number(i.deliveredQuantity) || 0), 0)
        const salesUser = r.salesOrder?.salesPerson ?? r.salesOrder?.createdByUser ?? null
        const salesEmail = (salesUser?.email ?? "").trim()
        const salesName = (salesUser?.name ?? salesEmail ?? "").trim()
        return {
            id: r.id,
            deliveryNumber: r.deliveryNumber ?? "",
            doSap: r.doSap ?? "",
            salesOrderNumber: r.salesOrder?.invoiceNumber ?? "",
            customerPo: r.salesOrder?.customerPo ?? "",
            customerName: r.salesOrder?.customer?.name ?? "",
            salesName,
            salesEmail,
            status: r.status ?? "scheduled",
            doStatus: r.doStatus ?? "Pending",
            deliveryType: r.deliveryType ?? "full",
            scheduledDate: toIsoDate(r.scheduledDate),
            deliveryDate: toIsoDate(r.deliveryDate),
            returnDoDate: toIsoDate(r.returnDoDate),
            driverName: r.driverName ?? "",
            vehicleNumber: r.vehicleNumber ?? "",
            vehicleType: r.vehicleType ?? "",
            isExternal: Boolean(r.isExternal),
            vendorName: r.vendorName ?? "",
            awbNumber: r.awbNumber ?? "",
            warehouse: r.warehouse?.description || r.warehouse?.sloc || "",
            sloc: r.warehouse?.sloc ?? "",
            shippingAddress: r.shippingAddress ?? "",
            itemCount: r.items.length,
            totalOrderedQty,
            totalDeliveredQty,
            hasScanDo: Boolean(r.scanDoDocument),
            remark: r.remark ?? "",
            notes: r.notes ?? "",
        }
    })

    const filtered = normalized.filter((item) => {
        if (statusFilter && statusFilter !== "all" && item.status.toLowerCase() !== statusFilter) return false
        if (doStatusFilter && doStatusFilter !== "all" && item.doStatus.toLowerCase() !== doStatusFilter) return false
        if (!q) return true
        return [
            item.deliveryNumber,
            item.doSap,
            item.salesOrderNumber,
            item.customerPo,
            item.customerName,
            item.salesName,
            item.salesEmail,
            item.driverName,
            item.vehicleNumber,
            item.vendorName,
            item.awbNumber,
            item.warehouse,
            item.sloc,
            item.shippingAddress,
        ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q)
    })

    const summary = {
        total: filtered.length,
        scheduled: filtered.filter((i) => i.status.toLowerCase() === "scheduled").length,
        inTransit: filtered.filter((i) => {
            const st = i.status.toLowerCase()
            return st === "in_transit" || st === "in-transit" || st === "on_delivery" || st === "shipped"
        }).length,
        delivered: filtered.filter((i) => {
            const st = i.status.toLowerCase()
            return st === "delivered" || st === "completed"
        }).length,
        cancelled: filtered.filter((i) => i.status.toLowerCase() === "cancelled").length,
        pendingDo: filtered.filter((i) => i.doStatus.toLowerCase() === "pending" && !i.returnDoDate).length,
        external: filtered.filter((i) => i.isExternal).length,
        internal: filtered.filter((i) => !i.isExternal).length,
        totalDeliveredQty: filtered.reduce((s, i) => s + i.totalDeliveredQty, 0),
    }

    const uniq = (vals: string[]) => Array.from(new Set(vals.map((v) => v.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b))

    return {
        items: filtered.slice(0, limit),
        summary,
        options: {
            statuses: uniq(normalized.map((i) => i.status)),
            doStatuses: uniq(normalized.map((i) => i.doStatus)),
            warehouses: uniq(normalized.map((i) => i.warehouse)),
            sales: uniq(normalized.map((i) => i.salesName)),
        },
        updatedAt: new Date().toISOString(),
    }
})

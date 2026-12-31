import { desc, inArray } from "drizzle-orm"
import { db } from "@/db"
import { deliveries, salesOrders, stockLevels } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

const APP_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || "https://one.chitraparatama.com").replace(/\/+$/, "")

function toIsoDate(value: Date | string | null | undefined): string | null {
    if (!value) return null
    const d = typeof value === "string" ? new Date(value) : value
    if (Number.isNaN(d.getTime())) return null
    return d.toISOString().slice(0, 10)
}

function toDocUrl(doc: string | null | undefined): string | null {
    const raw = (doc ?? "").trim()
    if (!raw) return null
    if (/^https?:\/\//i.test(raw)) return raw
    return `${APP_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`
}

/**
 * Mirror read-only dari /dashboard/deliveries + tab SO Belum Kirim.
 * Termasuk lookup nama & email Sales dari /dashboard/sales-orders -> /dashboard/security/users.
 * Biaya operasional pengiriman tidak dikirim ke ponsel.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "deliveries")

    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const statusFilter = url.searchParams.get("status")?.trim().toLowerCase() ?? ""
    const doStatusFilter = url.searchParams.get("doStatus")?.trim().toLowerCase() ?? ""
    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "1000", 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(2000, limitRaw) : 1000

    const [rows, soRows] = await Promise.all([
        db.query.deliveries.findMany({
            with: {
                salesOrder: {
                    columns: { id: true, invoiceNumber: true, customerPo: true, poDocument: true },
                    with: {
                        customer: { columns: { name: true } },
                        salesPerson: { columns: { name: true, email: true } },
                        createdByUser: { columns: { name: true, email: true } },
                    },
                },
                warehouse: { columns: { sloc: true, description: true } },
                items: { columns: { salesOrderItemId: true, productId: true, orderedQuantity: true, deliveredQuantity: true } },
            },
            orderBy: [desc(deliveries.scheduledDate), desc(deliveries.id)],
            limit: 2000,
        }),
        db.query.salesOrders.findMany({
            with: {
                customer: { columns: { name: true } },
                salesPerson: { columns: { name: true, email: true } },
                createdByUser: { columns: { name: true, email: true } },
                warehouse: { columns: { id: true, sloc: true, description: true } },
                items: {
                    with: { product: { columns: { id: true, materialNumber: true, materialDescription: true } } },
                },
            },
            orderBy: [desc(salesOrders.salesDate), desc(salesOrders.id)],
            limit: 1000,
        }),
    ])

    // Aggregate delivered qty per salesOrderId + productId (non-cancelled deliveries).
    const deliveredBySo = new Map<number, number>()
    const deliveredBySoProduct = new Map<string, number>()
    for (const del of rows) {
        if ((del.status ?? "").toLowerCase() === "cancelled") continue
        for (const item of del.items) {
            const qty = Number(item.deliveredQuantity) || 0
            deliveredBySo.set(del.salesOrderId, (deliveredBySo.get(del.salesOrderId) ?? 0) + qty)
            const key = `${del.salesOrderId}:${item.productId}`
            deliveredBySoProduct.set(key, (deliveredBySoProduct.get(key) ?? 0) + qty)
        }
    }

    // Collect product IDs from unshipped SOs to check real stock availability.
    const candidateSos = soRows.filter((so) => {
        const st = (so.status ?? "").toLowerCase()
        if (st === "cancelled" || st === "draft") return false
        const ordered = so.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)
        const delivered = deliveredBySo.get(so.id) ?? 0
        return ordered > 0 && ordered > delivered
    })

    const productIds = Array.from(
        new Set(
            candidateSos.flatMap((so) => so.items.map((i) => i.productId).filter((id): id is number => typeof id === "number")),
        ),
    )

    const stockByProduct = new Map<number, number>()
    if (productIds.length > 0) {
        const stocks = await db
            .select({
                productId: stockLevels.productId,
                total: stockLevels.totalStock,
                booked: stockLevels.bookedStock,
                draftBooked: stockLevels.draftBookedStock,
            })
            .from(stockLevels)
            .where(inArray(stockLevels.productId, productIds))
        for (const st of stocks) {
            const avail = Math.max(0, (Number(st.total) || 0) - (Number(st.booked) || 0) - (Number(st.draftBooked) || 0))
            stockByProduct.set(st.productId, (stockByProduct.get(st.productId) ?? 0) + avail)
        }
    }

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
            poDocumentUrl: toDocUrl(r.salesOrder?.poDocument),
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

    const unshippedOrders = candidateSos.map((so) => {
        const salesUser = so.salesPerson ?? so.createdByUser ?? null
        const salesEmail = (salesUser?.email ?? "").trim()
        const salesName = (salesUser?.name ?? salesEmail ?? "").trim()
        const items = so.items.map((item) => {
            const orderedQty = Number(item.quantity) || 0
            const deliveredQty = item.productId ? deliveredBySoProduct.get(`${so.id}:${item.productId}`) ?? 0 : 0
            const remainingQty = Math.max(0, orderedQty - deliveredQty)
            const availableStock = item.productId ? stockByProduct.get(item.productId) ?? 0 : 0
            return {
                materialNumber: item.product?.materialNumber ?? "",
                description: item.description || item.product?.materialDescription || "-",
                orderedQty,
                deliveredQty,
                remainingQty,
                availableStock,
            }
        }).filter((i) => i.remainingQty > 0)

        const totalOrderedQty = so.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)
        const totalDeliveredQty = deliveredBySo.get(so.id) ?? 0
        const remainingQty = Math.max(0, totalOrderedQty - totalDeliveredQty)

        const outItems = items.filter((i) => i.availableStock <= 0)
        const partialItems = items.filter((i) => i.availableStock > 0 && i.availableStock < i.remainingQty)
        const stockIssue = outItems.length > 0 ? "out" : partialItems.length > 0 ? "partial" : "ready"
        const stockNote =
            outItems.length > 0
                ? `Stok habis: ${outItems[0].materialNumber || outItems[0].description} (0/${outItems[0].remainingQty})`
                : partialItems.length > 0
                  ? `Stok kurang: ${partialItems[0].materialNumber || partialItems[0].description} (${partialItems[0].availableStock}/${partialItems[0].remainingQty})`
                  : "Stok tersedia, siap dikirim"

        return {
            id: so.id,
            invoiceNumber: so.invoiceNumber ?? `SO-${so.id}`,
            customerPo: so.customerPo ?? "",
            poDocumentUrl: toDocUrl(so.poDocument),
            customerName: so.customer?.name ?? "",
            salesName,
            salesEmail,
            status: so.status ?? "pending",
            salesDate: toIsoDate(so.salesDate),
            warehouse: so.warehouse?.description || so.warehouse?.sloc || "",
            totalOrderedQty,
            totalDeliveredQty,
            remainingQty,
            stockIssue,
            stockNote,
            items: items.slice(0, 10),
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

    const uniq = (vals: string[]) => Array.from(new Set(vals.map((v) => v.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b))
    const allSalesNames = uniq([
        ...normalized.map((i) => i.salesName),
        ...unshippedOrders.map((i) => i.salesName),
    ])

    // Match logged-in user's email/name against sales list for smart default filter.
    const userEmailLower = (user.email ?? "").trim().toLowerCase()
    const userNameLower = (user.name ?? "").trim().toLowerCase()
    const matchedFromDeliveries = normalized.find(
        (i) => (userEmailLower && i.salesEmail.toLowerCase() === userEmailLower) || (userNameLower && i.salesName.toLowerCase() === userNameLower),
    )?.salesName
    const matchedFromUnshipped = unshippedOrders.find(
        (i) => (userEmailLower && i.salesEmail.toLowerCase() === userEmailLower) || (userNameLower && i.salesName.toLowerCase() === userNameLower),
    )?.salesName
    const matchedUserSalesName = matchedFromDeliveries || matchedFromUnshipped || ""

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
        unshippedCount: unshippedOrders.length,
    }

    return {
        items: filtered.slice(0, limit),
        unshippedOrders,
        matchedUserSalesName,
        summary,
        options: {
            statuses: uniq(normalized.map((i) => i.status)),
            doStatuses: uniq(normalized.map((i) => i.doStatus)),
            warehouses: uniq(normalized.map((i) => i.warehouse)),
            sales: allSalesNames,
        },
        updatedAt: new Date().toISOString(),
    }
})

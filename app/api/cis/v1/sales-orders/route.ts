import { desc } from "drizzle-orm"
import { db } from "@/db"
import { salesOrders } from "@/db/schema"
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
 * Daftar Sales Order read-only dari /dashboard/sales-orders untuk tab Pesanan di CIS Mobile.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "sales-orders")

    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const statusFilter = url.searchParams.get("status")?.trim().toLowerCase() ?? ""
    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "200", 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(500, limitRaw) : 200

    const rows = await db.query.salesOrders.findMany({
        with: {
            customer: { columns: { name: true } },
            salesPerson: { columns: { name: true, email: true } },
            createdByUser: { columns: { name: true, email: true } },
            warehouse: { columns: { sloc: true, description: true } },
            items: { columns: { quantity: true, description: true } },
        },
        orderBy: [desc(salesOrders.salesDate), desc(salesOrders.id)],
        limit: 500,
    })

    const normalized = rows.map((so) => {
        const salesUser = so.salesPerson ?? so.createdByUser ?? null
        const totalQty = so.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)
        return {
            id: so.id,
            invoiceNumber: so.invoiceNumber ?? `SO-${so.id}`,
            customerPo: so.customerPo ?? "",
            poDocumentUrl: toDocUrl(so.poDocument),
            customerName: so.customer?.name ?? "-",
            salesName: salesUser?.name || salesUser?.email || "",
            warehouse: so.warehouse?.description || so.warehouse?.sloc || "",
            status: so.status ?? "draft",
            currency: so.currency ?? "IDR",
            salesDate: toIsoDate(so.salesDate),
            itemCount: so.items.length,
            totalQty,
            notes: so.notes ?? "",
        }
    })

    const filtered = normalized.filter((so) => {
        if (statusFilter && statusFilter !== "all" && so.status.toLowerCase() !== statusFilter) return false
        if (!q) return true
        return [
            so.invoiceNumber,
            so.customerPo,
            so.customerName,
            so.salesName,
            so.warehouse,
            so.status,
            so.notes,
        ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(q)
    })

    return {
        items: filtered.slice(0, limit),
        summary: {
            total: filtered.length,
            totalQty: filtered.reduce((s, i) => s + i.totalQty, 0),
        },
        updatedAt: new Date().toISOString(),
    }
})

import { asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm"
import { db } from "@/db"
import { customers, quotations, salesOrders } from "@/db/schema"
import { salesRevenueSap } from "@/db/schema/sap"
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
 * Customer 360 read-only untuk aplikasi mobile CIS.
 * - Tanpa ?id=: mengembalikan daftar customer (dengan flag isMine berdasarkan SO user login).
 * - Dengan ?id=<customerId>: mengembalikan profil 1 layar (info PIC, revenue, SO, quotation).
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "customers")

    const idParam = url.searchParams.get("id")?.trim()
    if (idParam) {
        const customerId = Number.parseInt(idParam, 10)
        if (!Number.isInteger(customerId) || customerId <= 0) {
            throw new CisError(400, "ID customer tidak valid")
        }

        const [customer] = await db
            .select({
                id: customers.id,
                customerCode: customers.customerCode,
                name: customers.name,
                contactName: customers.contactName,
                email: customers.email,
                address1: customers.address1,
                businessCategory: customers.businessCategory,
            })
            .from(customers)
            .where(eq(customers.id, customerId))
            .limit(1)

        if (!customer) throw new CisError(404, "Customer tidak ditemukan")

        const [soRows, qtRows, revRows] = await Promise.all([
            db.query.salesOrders.findMany({
                where: eq(salesOrders.customerId, customerId),
                with: { salesPerson: { columns: { name: true, email: true } } },
                orderBy: [desc(salesOrders.salesDate), desc(salesOrders.id)],
                limit: 30,
            }),
            db.query.quotations.findMany({
                where: eq(quotations.customerId, customerId),
                with: { items: { columns: { quantity: true, unitPrice: true, discount: true } } },
                orderBy: [desc(quotations.quotationDate), desc(quotations.id)],
                limit: 30,
            }),
            db
                .select({
                    totalRevenue: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`,
                    totalProfit: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0) - COALESCE(${salesRevenueSap.costOfSales}, 0)), 0)`,
                })
                .from(salesRevenueSap)
                .where(
                    or(
                        eq(salesRevenueSap.customer, customer.customerCode),
                        ilike(salesRevenueSap.customerName, customer.name),
                    ),
                ),
        ])

        const rev = revRows[0] ?? { totalRevenue: 0, totalProfit: 0 }

        return {
            customer: {
                id: customer.id,
                customerCode: customer.customerCode,
                name: customer.name,
                contactName: customer.contactName ?? "",
                email: customer.email ?? "",
                address: customer.address1 ?? "",
                businessCategory: customer.businessCategory ?? "",
            },
            summary: {
                totalRevenue: Number(rev.totalRevenue) || 0,
                totalProfit: Number(rev.totalProfit) || 0,
                salesOrderCount: soRows.length,
                quotationCount: qtRows.length,
            },
            salesOrders: soRows.map((so) => ({
                id: so.id,
                invoiceNumber: so.invoiceNumber ?? `SO-${so.id}`,
                customerPo: so.customerPo ?? "",
                poDocumentUrl: toDocUrl(so.poDocument),
                status: so.status ?? "draft",
                salesDate: toIsoDate(so.salesDate),
                salesName: so.salesPerson?.name || so.salesPerson?.email || "",
            })),
            quotations: qtRows.map((q) => {
                const sub = q.items.reduce(
                    (s, it) => s + Math.max(0, (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0) - (Number(it.discount) || 0)),
                    0,
                )
                const disc = q.discountType === "percentage" ? sub * ((Number(q.discount) || 0) / 100) : Number(q.discount) || 0
                const after = Math.max(0, sub - disc)
                const total = Math.max(0, after + after * ((Number(q.tax) || 0) / 100) + (Number(q.shipping) || 0))
                return {
                    id: q.id,
                    quotationNumber: q.quotationNumber ?? `QT-${q.id}`,
                    subject: q.subject ?? "",
                    status: q.status ?? "draft",
                    currency: q.currency ?? "IDR",
                    quotationDate: toIsoDate(q.quotationDate),
                    grandTotal: total,
                    detailUrl: `${APP_ORIGIN}/dashboard/quotations/${q.id}`,
                }
            }),
        }
    }

    // List mode
    const q = url.searchParams.get("q")?.trim() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const mySoRows = await db
        .selectDistinct({ customerId: salesOrders.customerId })
        .from(salesOrders)
        .where(or(eq(salesOrders.salesPersonId, user.id), eq(salesOrders.createdBy, user.id)))

    const myCustomerIds = new Set(mySoRows.map((r) => r.customerId))

    const customerRows = await db
        .select({
            id: customers.id,
            customerCode: customers.customerCode,
            name: customers.name,
            contactName: customers.contactName,
            businessCategory: customers.businessCategory,
        })
        .from(customers)
        .where(q ? or(ilike(customers.name, `%${q}%`), ilike(customers.customerCode, `%${q}%`)) : undefined)
        .orderBy(asc(customers.name))
        .limit(500)

    const items = customerRows.map((c) => ({
        id: c.id,
        customerCode: c.customerCode,
        name: c.name,
        contactName: c.contactName ?? "",
        businessCategory: c.businessCategory ?? "",
        isMine: myCustomerIds.has(c.id),
    }))

    return {
        items,
        hasMyCustomers: items.some((i) => i.isMine),
        totalCount: items.length,
        updatedAt: new Date().toISOString(),
    }
})

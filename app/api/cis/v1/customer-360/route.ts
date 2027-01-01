import { asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm"
import { db } from "@/db"
import { customers, deliveries, quotations, salesOrders, stockLevels } from "@/db/schema"
import { salesRevenueSap } from "@/db/schema/sap"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { calcCisQuotationGrandTotal } from "@/lib/cis/quotation-math"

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
 * Customer 360 CRM lengkap untuk aplikasi mobile CIS:
 * - Tanpa ?id=: daftar customer (flag isMine berdasarkan SO user login).
 * - Dengan ?id=<customerId>: info PIC, health signal, Revenue per tahun/grup, Outstanding SO (belum kirim + stok),
 *   70 produk terakhir dibeli, Quotation, dan riwayat Sales Order.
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

        const custWhere = or(
            eq(salesRevenueSap.customer, customer.customerCode),
            ilike(salesRevenueSap.customerName, customer.name),
        )
        const yearExpr = sql<string>`EXTRACT(YEAR FROM ${salesRevenueSap.billingDate})::int::text`
        const groupExpr = sql<string>`
            CASE
                WHEN TRIM(${salesRevenueSap.revType}) IN ('Trading') AND ${salesRevenueSap.matGrp1Desc} = 'CP TIRE' THEN 'Tire'
                WHEN TRIM(${salesRevenueSap.revType}) IN ('Repair', 'Service') THEN 'Services'
                WHEN ${salesRevenueSap.matGrp1Desc} = 'CP ACCESSORIES' THEN 'Accessories'
                ELSE 'Others'
            END
        `

        const [soRows, qtRows, revRows, revByYearRows, revByGroupRows, lastProductsRows] = await Promise.all([
            db.query.salesOrders.findMany({
                where: eq(salesOrders.customerId, customerId),
                with: {
                    salesPerson: { columns: { name: true, email: true } },
                    items: { with: { product: { columns: { id: true, materialNumber: true, materialDescription: true } } } },
                },
                orderBy: [desc(salesOrders.salesDate), desc(salesOrders.id)],
                limit: 50,
            }),
            db.query.quotations.findMany({
                where: eq(quotations.customerId, customerId),
                with: { items: { columns: { quantity: true, unitPrice: true, discount: true, tax: true } } },
                orderBy: [desc(quotations.quotationDate), desc(quotations.id)],
                limit: 40,
            }),
            db
                .select({
                    totalRevenue: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`,
                    totalProfit: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0) - COALESCE(${salesRevenueSap.costOfSales}, 0)), 0)`,
                    lastBillingDate: sql<string | null>`MAX(${salesRevenueSap.billingDate})::text`,
                })
                .from(salesRevenueSap)
                .where(custWhere),
            db
                .select({
                    year: yearExpr,
                    revenue: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`,
                    profit: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0) - COALESCE(${salesRevenueSap.costOfSales}, 0)), 0)`,
                })
                .from(salesRevenueSap)
                .where(custWhere)
                .groupBy(yearExpr)
                .orderBy(yearExpr),
            db
                .select({
                    group: groupExpr,
                    revenue: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`,
                })
                .from(salesRevenueSap)
                .where(custWhere)
                .groupBy(groupExpr)
                .orderBy(desc(sql`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`)),
            db
                .select({
                    id: salesRevenueSap.salesRevId,
                    billingDate: salesRevenueSap.billingDate,
                    billingNo: salesRevenueSap.billingNo,
                    materialNo: salesRevenueSap.materialNo,
                    materialDescription: salesRevenueSap.materialDescription,
                    revType: salesRevenueSap.revType,
                    qty: salesRevenueSap.qty,
                    uom: salesRevenueSap.uom,
                    curr: salesRevenueSap.curr,
                    revenueInDocCurr: salesRevenueSap.revenueInDocCurr,
                })
                .from(salesRevenueSap)
                .where(custWhere)
                .orderBy(desc(salesRevenueSap.billingDate), desc(salesRevenueSap.salesRevId))
                .limit(70),
        ])

        // Build outstanding (unshipped) deliveries for this customer's SOs
        const soIds = soRows.map((s) => s.id)
        const deliveredBySo = new Map<number, number>()
        const deliveredBySoProd = new Map<string, number>()
        if (soIds.length > 0) {
            const delRows = await db.query.deliveries.findMany({
                where: inArray(deliveries.salesOrderId, soIds),
                with: { items: { columns: { productId: true, deliveredQuantity: true } } },
            })
            for (const d of delRows) {
                if ((d.status ?? "").toLowerCase() === "cancelled") continue
                for (const it of d.items) {
                    const q = Number(it.deliveredQuantity) || 0
                    deliveredBySo.set(d.salesOrderId, (deliveredBySo.get(d.salesOrderId) ?? 0) + q)
                    const key = `${d.salesOrderId}:${it.productId}`
                    deliveredBySoProd.set(key, (deliveredBySoProd.get(key) ?? 0) + q)
                }
            }
        }

        const candidateOutstanding = soRows.filter((so) => {
            const st = (so.status ?? "").toLowerCase()
            if (st === "cancelled" || st === "draft") return false
            const ordered = so.items.reduce((s, i) => s + (Number(i.quantity) || 0), 0)
            const delivered = deliveredBySo.get(so.id) ?? 0
            return ordered > 0 && ordered > delivered
        })

        const prodIds = Array.from(
            new Set(
                candidateOutstanding.flatMap((so) => so.items.map((i) => i.productId).filter((pid): pid is number => typeof pid === "number")),
            ),
        )
        const stockByProd = new Map<number, number>()
        if (prodIds.length > 0) {
            const stocks = await db
                .select({
                    productId: stockLevels.productId,
                    total: stockLevels.totalStock,
                    booked: stockLevels.bookedStock,
                    draftBooked: stockLevels.draftBookedStock,
                })
                .from(stockLevels)
                .where(inArray(stockLevels.productId, prodIds))
            for (const st of stocks) {
                const avail = Math.max(0, (Number(st.total) || 0) - (Number(st.booked) || 0) - (Number(st.draftBooked) || 0))
                stockByProd.set(st.productId, (stockByProd.get(st.productId) ?? 0) + avail)
            }
        }

        const outstanding = candidateOutstanding.map((so) => {
            const items = so.items
                .map((it) => {
                    const orderedQty = Number(it.quantity) || 0
                    const deliveredQty = it.productId ? deliveredBySoProd.get(`${so.id}:${it.productId}`) ?? 0 : 0
                    const remainingQty = Math.max(0, orderedQty - deliveredQty)
                    const availableStock = it.productId ? stockByProd.get(it.productId) ?? 0 : 0
                    return {
                        materialNumber: it.product?.materialNumber ?? "",
                        description: it.description || it.product?.materialDescription || "-",
                        remainingQty,
                        availableStock,
                    }
                })
                .filter((i) => i.remainingQty > 0)

            const hasOut = items.some((i) => i.availableStock <= 0)
            const hasPartial = items.some((i) => i.availableStock > 0 && i.availableStock < i.remainingQty)
            const stockIssue = hasOut ? "out" : hasPartial ? "partial" : "ready"
            return {
                id: so.id,
                invoiceNumber: so.invoiceNumber ?? `SO-${so.id}`,
                customerPo: so.customerPo ?? "",
                poDocumentUrl: toDocUrl(so.poDocument),
                salesDate: toIsoDate(so.salesDate),
                salesName: so.salesPerson?.name || so.salesPerson?.email || "",
                remainingQty: items.reduce((s, i) => s + i.remainingQty, 0),
                stockIssue,
                items: items.slice(0, 6),
            }
        })

        const rev = revRows[0] ?? { totalRevenue: 0, totalProfit: 0, lastBillingDate: null }
        const totalRevenue = Number(rev.totalRevenue) || 0
        const totalProfit = Number(rev.totalProfit) || 0
        const lastOrderDate = toIsoDate(rev.lastBillingDate || soRows[0]?.salesDate || null)
        const daysSinceLastOrder = lastOrderDate
            ? Math.max(0, Math.floor((Date.now() - new Date(lastOrderDate).getTime()) / 86_400_000))
            : null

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
                totalRevenue,
                totalProfit,
                grossMarginPct: totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0,
                salesOrderCount: soRows.length,
                outstandingCount: outstanding.length,
                quotationCount: qtRows.length,
                lastOrderDate,
                daysSinceLastOrder,
                healthStatus:
                    daysSinceLastOrder === null
                        ? "new"
                        : daysSinceLastOrder <= 45
                          ? "active"
                          : daysSinceLastOrder <= 120
                            ? "warm"
                            : "at_risk",
            },
            revenueByYear: revByYearRows
                .filter((r) => r.year)
                .map((r) => ({
                    year: String(r.year),
                    revenue: Number(r.revenue) || 0,
                    profit: Number(r.profit) || 0,
                })),
            revenueByGroup: revByGroupRows.map((r) => {
                const revenue = Number(r.revenue) || 0
                return {
                    name: r.group,
                    revenue,
                    sharePct: totalRevenue > 0 ? (revenue / totalRevenue) * 100 : 0,
                }
            }),
            outstanding,
            lastProducts: lastProductsRows.map((p) => ({
                id: p.id,
                billingDate: toIsoDate(p.billingDate),
                billingNo: p.billingNo ?? "",
                materialNo: p.materialNo ?? "",
                description: p.materialDescription ?? "-",
                revType: p.revType ?? "",
                qty: Number(p.qty) || 0,
                uom: p.uom ?? "",
                currency: p.curr ?? "IDR",
                revenue: Number(p.revenueInDocCurr) || 0,
            })),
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
                const { grandTotal } = calcCisQuotationGrandTotal(q)
                return {
                    id: q.id,
                    quotationNumber: q.quotationNumber ?? `QT-${q.id}`,
                    subject: q.subject ?? "",
                    status: q.status ?? "draft",
                    currency: q.currency ?? "IDR",
                    quotationDate: toIsoDate(q.quotationDate),
                    grandTotal,
                    detailUrl: `${APP_ORIGIN}/dashboard/quotations/${q.id}`,
                }
            }),
        }
    }

    // List mode
    const q = url.searchParams.get("q")?.trim() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")
    const rawLimit = Number.parseInt(url.searchParams.get("limit") ?? "5000", 10)
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 10000) : 5000
    const sortParam = (url.searchParams.get("sort") ?? "name").trim().toLowerCase()

    const [mySoRows, customerRows, lastSoDates, lastBillingDates] = await Promise.all([
        db
            .selectDistinct({ customerId: salesOrders.customerId })
            .from(salesOrders)
            .where(or(eq(salesOrders.salesPersonId, user.id), eq(salesOrders.createdBy, user.id))),
        db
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
            .limit(limit),
        db
            .select({
                customerId: salesOrders.customerId,
                lastDate: sql<string | null>`MAX(${salesOrders.salesDate})::date::text`,
            })
            .from(salesOrders)
            .groupBy(salesOrders.customerId),
        db
            .select({
                customerCode: salesRevenueSap.customer,
                lastDate: sql<string | null>`MAX(${salesRevenueSap.billingDate})::text`,
            })
            .from(salesRevenueSap)
            .groupBy(salesRevenueSap.customer),
    ])

    const myCustomerIds = new Set(mySoRows.map((r) => r.customerId))
    const soDateById = new Map<number, string>()
    for (const r of lastSoDates) {
        if (r.customerId && r.lastDate) soDateById.set(r.customerId, r.lastDate.slice(0, 10))
    }
    const billDateByCode = new Map<string, string>()
    for (const r of lastBillingDates) {
        const code = (r.customerCode ?? "").trim().toUpperCase()
        if (code && r.lastDate) billDateByCode.set(code, r.lastDate.slice(0, 10))
    }

    const cutoff = new Date()
    cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 5)
    const cutoffIso = cutoff.toISOString().slice(0, 10)

    const items = customerRows.map((c) => {
        const dSo = soDateById.get(c.id) ?? null
        const dBill = billDateByCode.get((c.customerCode ?? "").trim().toUpperCase()) ?? null
        const lastOrderDate = dSo && dBill ? (dSo > dBill ? dSo : dBill) : dSo ?? dBill
        const active5y = lastOrderDate ? lastOrderDate >= cutoffIso : false
        return {
            id: c.id,
            customerCode: c.customerCode,
            name: c.name,
            contactName: c.contactName ?? "",
            businessCategory: c.businessCategory ?? "",
            isMine: myCustomerIds.has(c.id),
            lastOrderDate,
            active5y,
        }
    })

    if (sortParam === "active5y" || sortParam === "active") {
        items.sort((a, b) => {
            if (a.active5y !== b.active5y) return a.active5y ? -1 : 1
            if (a.lastOrderDate && b.lastOrderDate && a.lastOrderDate !== b.lastOrderDate) {
                return b.lastOrderDate.localeCompare(a.lastOrderDate)
            }
            return a.name.localeCompare(b.name, "id", { sensitivity: "base" })
        })
    }

    return {
        items,
        hasMyCustomers: items.some((i) => i.isMine),
        totalCount: items.length,
        updatedAt: new Date().toISOString(),
    }
})

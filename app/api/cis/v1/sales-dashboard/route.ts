import { and, desc, ilike, isNotNull, notIlike, or, sql, type SQL } from "drizzle-orm"
import { db } from "@/db"
import { salesRevenueSap } from "@/db/schema/sap"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { salesRevenueCountableQty } from "@/lib/sales-revenue-sql"

export const dynamic = "force-dynamic"

const areaCaseSql = sql<string>`
    CASE
        WHEN ${salesRevenueSap.plant} IN ('2001', '2002') THEN 'KALIMANTAN TIMUR'
        WHEN ${salesRevenueSap.plant} = '3001' THEN 'KALIMANTAN SELATAN'
        WHEN ${salesRevenueSap.plant} = '4001' THEN 'SUMATERA SELATAN'
        WHEN ${salesRevenueSap.plant} = '5001' THEN 'SULAWESI'
        WHEN ${salesRevenueSap.plant} = '1001' THEN 'JAWA BARAT'
        WHEN ${salesRevenueSap.plant} = '6001' THEN 'PEKANBARU'
        WHEN ${salesRevenueSap.plant} = '7001' THEN 'SANGATA'
        WHEN ${salesRevenueSap.plant} = '8001' THEN 'KENDARI'
        ELSE 'OTHER'
    END
`

const groupRevenueSql = sql<string>`
    CASE
        WHEN TRIM(${salesRevenueSap.revType}) IN ('Trading') AND ${salesRevenueSap.matGrp1Desc} = 'CP TIRE' THEN 'Tire'
        WHEN TRIM(${salesRevenueSap.revType}) IN ('Repair', 'Service') THEN 'Services'
        WHEN ${salesRevenueSap.matGrp1Desc} = 'CP ACCESSORIES' THEN 'Product Accessories'
        ELSE 'Others'
    END
`

const baseExclusion = () =>
    and(
        isNotNull(salesRevenueSap.billingDate),
        or(
            sql`${salesRevenueSap.customerName} IS NULL`,
            notIlike(salesRevenueSap.customerName, "%Chitra Paratama Singapore Branch%"),
        ),
        notIlike(salesRevenueSap.customer, "%ITC008%"),
        notIlike(salesRevenueSap.customer, "%1000289A%"),
        notIlike(salesRevenueSap.customerName, "%Chitra Paratama%"),
        notIlike(salesRevenueSap.customerName, "%Transityre b.v%"),
        notIlike(salesRevenueSap.customerName, "%TRANSITYRE B.V%"),
    )

/**
 * Mirror read-only dari /dashboard/sales-dashboard untuk aplikasi mobile CIS.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "sales-dashboard")

    const q = url.searchParams.get("q")?.trim() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const year = url.searchParams.get("year")?.trim() ?? ""
    const month = url.searchParams.get("month")?.trim() ?? ""
    const area = url.searchParams.get("area")?.trim().toUpperCase() ?? ""
    const salesman = url.searchParams.get("salesman")?.trim() ?? ""
    const revType = url.searchParams.get("revType")?.trim() ?? ""

    const clauses: Array<SQL | undefined> = [baseExclusion()]
    if (year && /^\d{4}$/.test(year)) {
        clauses.push(sql`EXTRACT(YEAR FROM ${salesRevenueSap.billingDate}) = ${Number(year)}`)
    }
    if (month && /^(0[1-9]|1[0-2])$/.test(month)) {
        clauses.push(sql`EXTRACT(MONTH FROM ${salesRevenueSap.billingDate}) = ${Number(month)}`)
    }
    if (area) {
        clauses.push(sql`${areaCaseSql} = ${area}`)
    }
    if (salesman) {
        clauses.push(sql`LOWER(TRIM(${salesRevenueSap.salesman})) = ${salesman.toLowerCase()}`)
    }
    if (revType) {
        clauses.push(sql`LOWER(TRIM(${salesRevenueSap.revType})) = ${revType.toLowerCase()}`)
    }
    if (q) {
        const pattern = `%${q}%`
        clauses.push(
            or(
                ilike(salesRevenueSap.customerName, pattern),
                ilike(salesRevenueSap.salesman, pattern),
                ilike(salesRevenueSap.revType, pattern),
                ilike(salesRevenueSap.plant, pattern),
                sql`${areaCaseSql} ILIKE ${pattern}`,
            ),
        )
    }

    const whereClause = and(...clauses)
    const revExpr = sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`
    const profitExpr = sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0) - COALESCE(${salesRevenueSap.costOfSales}, 0)), 0)`
    const qtyExpr = sql<number>`COALESCE(SUM(${salesRevenueCountableQty}), 0)`
    const yearExpr = sql<string>`EXTRACT(YEAR FROM ${salesRevenueSap.billingDate})::int::text`

    const [
        summaryRows,
        byYearRows,
        byAreaRows,
        byGroupRows,
        bySalesmanRows,
        topCustomerRows,
        filterYears,
        filterSalesmen,
        filterRevTypes,
        filterAreas,
    ] = await Promise.all([
        db
            .select({
                revenue: revExpr,
                profit: profitExpr,
                qty: qtyExpr,
                customers: sql<number>`COUNT(DISTINCT ${salesRevenueSap.customerName})::int`,
            })
            .from(salesRevenueSap)
            .where(whereClause),
        db
            .select({ year: yearExpr, revenue: revExpr, profit: profitExpr, qty: qtyExpr })
            .from(salesRevenueSap)
            .where(whereClause)
            .groupBy(yearExpr)
            .orderBy(yearExpr),
        db
            .select({ area: areaCaseSql, revenue: revExpr, profit: profitExpr, qty: qtyExpr })
            .from(salesRevenueSap)
            .where(whereClause)
            .groupBy(areaCaseSql)
            .orderBy(desc(revExpr)),
        db
            .select({ group: groupRevenueSql, revenue: revExpr, profit: profitExpr, qty: qtyExpr })
            .from(salesRevenueSap)
            .where(whereClause)
            .groupBy(groupRevenueSql)
            .orderBy(desc(revExpr)),
        db
            .select({
                salesman: sql<string>`COALESCE(NULLIF(TRIM(${salesRevenueSap.salesman}), ''), 'Unknown')`,
                revenue: revExpr,
                profit: profitExpr,
                qty: qtyExpr,
            })
            .from(salesRevenueSap)
            .where(whereClause)
            .groupBy(sql`COALESCE(NULLIF(TRIM(${salesRevenueSap.salesman}), ''), 'Unknown')`)
            .orderBy(desc(revExpr))
            .limit(20),
        db
            .select({
                customer: sql<string>`COALESCE(NULLIF(TRIM(${salesRevenueSap.customerName}), ''), 'Unknown')`,
                revenue: revExpr,
                profit: profitExpr,
                qty: qtyExpr,
            })
            .from(salesRevenueSap)
            .where(whereClause)
            .groupBy(sql`COALESCE(NULLIF(TRIM(${salesRevenueSap.customerName}), ''), 'Unknown')`)
            .orderBy(desc(revExpr))
            .limit(25),
        db.selectDistinct({ y: yearExpr }).from(salesRevenueSap).where(baseExclusion()).orderBy(desc(yearExpr)),
        db
            .selectDistinct({ v: sql<string>`TRIM(${salesRevenueSap.salesman})` })
            .from(salesRevenueSap)
            .where(and(baseExclusion(), isNotNull(salesRevenueSap.salesman)))
            .orderBy(sql`TRIM(${salesRevenueSap.salesman})`),
        db
            .selectDistinct({ v: sql<string>`TRIM(${salesRevenueSap.revType})` })
            .from(salesRevenueSap)
            .where(and(baseExclusion(), isNotNull(salesRevenueSap.revType)))
            .orderBy(sql`TRIM(${salesRevenueSap.revType})`),
        db.selectDistinct({ v: areaCaseSql }).from(salesRevenueSap).where(baseExclusion()),
    ])

    const tot = summaryRows[0] ?? { revenue: 0, profit: 0, qty: 0, customers: 0 }
    const totalRevenue = Number(tot.revenue) || 0
    const totalProfit = Number(tot.profit) || 0
    const totalQty = Number(tot.qty) || 0
    const grossMarginPct = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0

    const shareOf = (val: number) => (totalRevenue > 0 ? (val / totalRevenue) * 100 : 0)

    return {
        summary: {
            totalRevenue,
            totalProfit,
            grossMarginPct,
            totalQty,
            totalCustomers: Number(tot.customers) || 0,
        },
        byYear: byYearRows.map((r) => ({
            year: String(r.year),
            revenue: Number(r.revenue) || 0,
            profit: Number(r.profit) || 0,
            qty: Number(r.qty) || 0,
        })),
        byArea: byAreaRows
            .filter((r) => r.area && r.area !== "OTHER")
            .map((r) => {
                const revenue = Number(r.revenue) || 0
                return {
                    name: r.area,
                    revenue,
                    profit: Number(r.profit) || 0,
                    qty: Number(r.qty) || 0,
                    sharePct: shareOf(revenue),
                }
            }),
        byGroup: byGroupRows.map((r) => {
            const revenue = Number(r.revenue) || 0
            return {
                name: r.group,
                revenue,
                profit: Number(r.profit) || 0,
                qty: Number(r.qty) || 0,
                sharePct: shareOf(revenue),
            }
        }),
        bySalesman: bySalesmanRows.map((r) => {
            const revenue = Number(r.revenue) || 0
            const profit = Number(r.profit) || 0
            return {
                name: r.salesman,
                revenue,
                profit,
                qty: Number(r.qty) || 0,
                marginPct: revenue > 0 ? (profit / revenue) * 100 : 0,
                sharePct: shareOf(revenue),
            }
        }),
        topCustomers: topCustomerRows.map((r) => {
            const revenue = Number(r.revenue) || 0
            const profit = Number(r.profit) || 0
            return {
                name: r.customer,
                revenue,
                profit,
                qty: Number(r.qty) || 0,
                marginPct: revenue > 0 ? (profit / revenue) * 100 : 0,
                sharePct: shareOf(revenue),
            }
        }),
        options: {
            years: filterYears.map((r) => String(r.y)).filter(Boolean),
            salesmen: filterSalesmen.map((r) => r.v).filter(Boolean),
            revTypes: filterRevTypes.map((r) => r.v).filter(Boolean),
            areas: filterAreas.map((r) => r.v).filter((v) => v && v !== "OTHER").sort(),
        },
        updatedAt: new Date().toISOString(),
    }
})

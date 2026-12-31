import { and, desc, isNotNull, notIlike, or, sql, type SQL } from "drizzle-orm"
import { db } from "@/db"
import { forecasts } from "@/db/schema/forecasts"
import { salesRevenueSap } from "@/db/schema/sap"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"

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

function norm(value: string | null | undefined): string {
    return (value ?? "").trim().toLowerCase().replace(/\s+/g, " ")
}

function parseForecastPeriod(period: string): { year: string; month: string | null } {
    const p = period.trim()
    const mmYyyy = p.match(/^(\d{2})\.(\d{4})$/)
    if (mmYyyy) return { month: mmYyyy[1]!, year: mmYyyy[2]! }
    const yyyyMm = p.match(/^(\d{4})-(\d{2})$/)
    if (yyyyMm) return { year: yyyyMm[1]!, month: yyyyMm[2]! }
    const yyyyOnly = p.match(/^(\d{4})$/)
    if (yyyyOnly) return { year: yyyyOnly[1]!, month: null }
    return { year: "", month: null }
}

function remainingDaysInPeriod(year: string, month: string | null): number {
    const now = new Date()
    const y = Number(year)
    if (!Number.isInteger(y)) return 0
    if (month && /^\d{2}$/.test(month)) {
        const m = Number(month) // 1..12
        const end = new Date(Date.UTC(y, m, 0, 23, 59, 59))
        if (now > end) return 0
        const start = now.getUTCFullYear() === y && now.getUTCMonth() + 1 === m ? now : new Date(Date.UTC(y, m - 1, 1))
        return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000))
    }
    const end = new Date(Date.UTC(y, 11, 31, 23, 59, 59))
    if (now > end) return 0
    const start = now.getUTCFullYear() === y ? now : new Date(Date.UTC(y, 0, 1))
    return Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86_400_000))
}

function matchAreaAlias(targetName: string): string {
    const t = norm(targetName)
    if (t === "kal" || t.includes("kaltim") || t.includes("kalimantan timur")) return "KALIMANTAN TIMUR"
    if (t.includes("kalsel") || t.includes("kalimantan selatan")) return "KALIMANTAN SELATAN"
    if (t.includes("sumsel") || t.includes("sumatera selatan") || t.includes("palembang")) return "SUMATERA SELATAN"
    if (t.includes("sulawesi")) return "SULAWESI"
    if (t.includes("jabar") || t.includes("jawa barat") || t.includes("jakarta")) return "JAWA BARAT"
    if (t.includes("pekanbaru") || t.includes("riau")) return "PEKANBARU"
    if (t.includes("sangata") || t.includes("sangatta")) return "SANGATA"
    if (t.includes("kendari")) return "KENDARI"
    return targetName.trim().toUpperCase()
}

export const GET = cisRoute(async (user, url) => {
    try {
        await requirePermission(user, "forecasts")
    } catch {
        // Fallback to sales-dashboard permission for sales reps who can see their own sales
        await requirePermission(user, "sales-dashboard")
    }

    const nowYear = String(new Date().getUTCFullYear())
    const yearParam = url.searchParams.get("year")?.trim() || nowYear
    const monthParam = url.searchParams.get("month")?.trim() || ""
    const targetTypeParam = url.searchParams.get("targetType")?.trim().toUpperCase() || ""
    const targetNameParam = url.searchParams.get("targetName")?.trim() || ""

    if (yearParam && !/^\d{4}$/.test(yearParam)) throw new CisError(400, "Format tahun tidak valid")
    if (monthParam && !/^(0[1-9]|1[0-2])$/.test(monthParam)) throw new CisError(400, "Format bulan tidak valid")

    const revClauses: Array<SQL | undefined> = [
        baseExclusion(),
        sql`EXTRACT(YEAR FROM ${salesRevenueSap.billingDate}) = ${Number(yearParam)}`,
    ]
    if (monthParam) {
        revClauses.push(sql`EXTRACT(MONTH FROM ${salesRevenueSap.billingDate}) = ${Number(monthParam)}`)
    }
    const revWhere = and(...revClauses)
    const revExpr = sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`
    const profitExpr = sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0) - COALESCE(${salesRevenueSap.costOfSales}, 0)), 0)`

    const [allForecasts, overallRows, salesmanRows, areaRows, customerRows, revTypeRows, matGrpRows] = await Promise.all([
        db.select().from(forecasts).orderBy(desc(forecasts.period), forecasts.targetType, forecasts.targetName),
        db.select({ revenue: revExpr, profit: profitExpr }).from(salesRevenueSap).where(revWhere),
        db
            .select({
                name: sql<string>`COALESCE(NULLIF(TRIM(${salesRevenueSap.salesman}), ''), 'Unknown')`,
                revenue: revExpr,
                profit: profitExpr,
            })
            .from(salesRevenueSap)
            .where(revWhere)
            .groupBy(sql`COALESCE(NULLIF(TRIM(${salesRevenueSap.salesman}), ''), 'Unknown')`),
        db
            .select({ name: areaCaseSql, revenue: revExpr, profit: profitExpr })
            .from(salesRevenueSap)
            .where(revWhere)
            .groupBy(areaCaseSql),
        db
            .select({
                name: sql<string>`COALESCE(NULLIF(TRIM(${salesRevenueSap.customerName}), ''), 'Unknown')`,
                revenue: revExpr,
                profit: profitExpr,
            })
            .from(salesRevenueSap)
            .where(revWhere)
            .groupBy(sql`COALESCE(NULLIF(TRIM(${salesRevenueSap.customerName}), ''), 'Unknown')`),
        db
            .select({
                name: sql<string>`COALESCE(NULLIF(TRIM(${salesRevenueSap.revType}), ''), 'Unknown')`,
                revenue: revExpr,
                profit: profitExpr,
            })
            .from(salesRevenueSap)
            .where(revWhere)
            .groupBy(sql`COALESCE(NULLIF(TRIM(${salesRevenueSap.revType}), ''), 'Unknown')`),
        db
            .select({
                name: sql<string>`COALESCE(NULLIF(TRIM(${salesRevenueSap.matGrp1Desc}), ''), 'Unknown')`,
                revenue: revExpr,
                profit: profitExpr,
            })
            .from(salesRevenueSap)
            .where(revWhere)
            .groupBy(sql`COALESCE(NULLIF(TRIM(${salesRevenueSap.matGrp1Desc}), ''), 'Unknown')`),
    ])

    const yearsSet = new Set<string>([nowYear])
    const typesSet = new Set<string>()
    for (const f of allForecasts) {
        const parsed = parseForecastPeriod(f.period)
        if (parsed.year) yearsSet.add(parsed.year)
        if (f.targetType) typesSet.add(f.targetType.toUpperCase())
    }

    const overallActual = {
        revenue: Number(overallRows[0]?.revenue) || 0,
        profit: Number(overallRows[0]?.profit) || 0,
    }
    const salesmanMap = new Map(salesmanRows.map((r) => [norm(r.name), { revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0 }]))
    const areaMap = new Map(areaRows.map((r) => [r.name.toUpperCase(), { revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0 }]))
    const customerMap = new Map(customerRows.map((r) => [norm(r.name), { revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0 }]))
    const revTypeMap = new Map(revTypeRows.map((r) => [norm(r.name), { revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0 }]))
    const matGrpMap = new Map(matGrpRows.map((r) => [norm(r.name), { revenue: Number(r.revenue) || 0, profit: Number(r.profit) || 0 }]))

    // Determine if logged-in user matches a salesman name
    const userNameNorm = norm(user.name)
    const emailLocal = norm((user.email || "").split("@")[0]?.replace(/[._-]+/g, " "))
    let matchedSalesman: string | null = null
    for (const r of salesmanRows) {
        const rn = norm(r.name)
        if (!rn || rn === "unknown") continue
        if (userNameNorm && (rn === userNameNorm || rn.includes(userNameNorm) || userNameNorm.includes(rn))) {
            matchedSalesman = r.name
            break
        }
        if (emailLocal && emailLocal.length >= 4 && rn.includes(emailLocal)) {
            matchedSalesman = r.name
            break
        }
    }

    // Aggregate forecast rows for the selected year (and month if chosen)
    const grouped = new Map<
        string,
        { id: number; targetType: string; targetName: string; period: string; isYearly: boolean; targetAmount: number }
    >()
    for (const f of allForecasts) {
        const parsed = parseForecastPeriod(f.period)
        if (parsed.year !== yearParam) continue
        if (monthParam) {
            if (f.isYearly || !parsed.month) continue
            if (parsed.month !== monthParam) continue
        } else {
            // For full-year view, prefer yearly rows when present, otherwise sum monthly rows
            if (!f.isYearly && parsed.month) {
                const key = `${f.targetType.toUpperCase()}|${norm(f.targetName)}`
                const existing = grouped.get(key)
                if (existing?.isYearly) continue
                if (existing) {
                    existing.targetAmount += Number(f.amount) || 0
                    continue
                }
                grouped.set(key, {
                    id: f.id,
                    targetType: f.targetType.toUpperCase(),
                    targetName: f.targetName,
                    period: yearParam,
                    isYearly: false,
                    targetAmount: Number(f.amount) || 0,
                })
                continue
            }
        }
        const key = `${f.targetType.toUpperCase()}|${norm(f.targetName)}`
        grouped.set(key, {
            id: f.id,
            targetType: f.targetType.toUpperCase(),
            targetName: f.targetName,
            period: monthParam ? `${monthParam}.${yearParam}` : yearParam,
            isYearly: Boolean(f.isYearly),
            targetAmount: Number(f.amount) || 0,
        })
    }

    const remainingDays = remainingDaysInPeriod(yearParam, monthParam || null)

    const resolveActual = (targetType: string, targetName: string): { revenue: number; profit: number } => {
        const t = targetType.toUpperCase()
        const nameNorm = norm(targetName)
        if (t === "OVERALL" || nameNorm === "consolidate") return overallActual
        if (t === "SALESMAN") {
            const exact = salesmanMap.get(nameNorm)
            if (exact) return exact
            for (const [k, v] of salesmanMap.entries()) {
                if (k.includes(nameNorm) || nameNorm.includes(k)) return v
            }
            return { revenue: 0, profit: 0 }
        }
        if (t === "AREA") {
            return areaMap.get(matchAreaAlias(targetName)) ?? { revenue: 0, profit: 0 }
        }
        if (t === "CUSTOMER") {
            const exact = customerMap.get(nameNorm)
            if (exact) return exact
            for (const [k, v] of customerMap.entries()) {
                if (k.includes(nameNorm) || nameNorm.includes(k)) return v
            }
            return { revenue: 0, profit: 0 }
        }
        if (t === "PRODUCT") {
            return revTypeMap.get(nameNorm) ?? matGrpMap.get(nameNorm) ?? { revenue: 0, profit: 0 }
        }
        return { revenue: 0, profit: 0 }
    }

    let items = Array.from(grouped.values()).map((row) => {
        const actual = resolveActual(row.targetType, row.targetName)
        const targetAmount = Number(row.targetAmount) || 0
        const gapAmount = Math.max(0, targetAmount - actual.revenue)
        const achievementPct = targetAmount > 0 ? (actual.revenue / targetAmount) * 100 : 0
        const requiredDailyRunRate = remainingDays > 0 && gapAmount > 0 ? gapAmount / remainingDays : 0
        return {
            id: row.id,
            targetType: row.targetType,
            targetName: row.targetName,
            period: row.period,
            isYearly: row.isYearly,
            targetAmount,
            actualRevenue: actual.revenue,
            actualProfit: actual.profit,
            gapAmount,
            achievementPct,
            remainingDays,
            requiredDailyRunRate,
            isMine: Boolean(
                matchedSalesman &&
                    row.targetType === "SALESMAN" &&
                    (norm(row.targetName) === norm(matchedSalesman) ||
                        norm(row.targetName).includes(norm(matchedSalesman)) ||
                        norm(matchedSalesman).includes(norm(row.targetName))),
            ),
        }
    })

    if (targetTypeParam) {
        items = items.filter((it) => it.targetType === targetTypeParam)
    }
    if (targetNameParam) {
        const needle = norm(targetNameParam)
        items = items.filter((it) => norm(it.targetName).includes(needle))
    }

    items.sort((a, b) => b.targetAmount - a.targetAmount)

    const overallItem =
        items.find((it) => it.targetType === "OVERALL" && norm(it.targetName) === "consolidate") ??
        items.find((it) => it.targetType === "OVERALL") ??
        null

    const totalTarget = overallItem ? overallItem.targetAmount : items.reduce((s, i) => s + i.targetAmount, 0)
    const totalActual = overallItem ? overallItem.actualRevenue : overallActual.revenue
    const totalGap = Math.max(0, totalTarget - totalActual)

    return {
        matchedSalesman,
        year: yearParam,
        month: monthParam,
        remainingDays,
        summary: {
            totalTarget,
            totalActual,
            totalProfit: overallActual.profit,
            achievementPct: totalTarget > 0 ? (totalActual / totalTarget) * 100 : 0,
            gapAmount: totalGap,
            requiredDailyRunRate: remainingDays > 0 && totalGap > 0 ? totalGap / remainingDays : 0,
        },
        items,
        options: {
            years: Array.from(yearsSet).sort((a, b) => b.localeCompare(a)),
            targetTypes: Array.from(typesSet).sort(),
            salesmen: salesmanRows.map((r) => r.name).filter((n) => n && n !== "Unknown").sort(),
            areas: areaRows.map((r) => r.name).filter((n) => n && n !== "OTHER").sort(),
        },
        updatedAt: new Date().toISOString(),
    }
})

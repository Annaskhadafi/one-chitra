import { desc } from "drizzle-orm"
import { db } from "@/db"
import { competitorActivities, competitorPrices, lostSales } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const YEAR_RE = /^\d{4}$/
const MAX_YEAR = new Date().getUTCFullYear() + 1

function validDate(date: Date | string | null | undefined): Date | null {
    if (!date) return null
    const d = typeof date === "string" ? new Date(date) : date
    if (Number.isNaN(d.getTime())) return null
    const y = d.getUTCFullYear()
    if (y < 2018 || y > MAX_YEAR) return null
    return d
}

function monthKey(date: Date | string | null | undefined): string {
    const d = validDate(date)
    if (!d) return ""
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

function yearKey(date: Date | string | null | undefined): string {
    const d = validDate(date)
    if (!d) return ""
    return String(d.getUTCFullYear())
}

function toIsoDate(date: Date | string | null | undefined): string {
    const d = validDate(date)
    if (!d) return ""
    return d.toISOString().slice(0, 10)
}

/**
 * Mirror read-only dari /dashboard/competitor-info-new untuk aplikasi mobile CIS.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "competitor-info-new")

    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const month = url.searchParams.get("month")?.trim() ?? ""
    if (month && !MONTH_RE.test(month)) {
        throw new CisError(400, "Format bulan harus YYYY-MM")
    }

    const year = url.searchParams.get("year")?.trim() ?? ""
    if (year && !YEAR_RE.test(year)) {
        throw new CisError(400, "Format tahun harus YYYY")
    }

    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "5000", 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(10000, limitRaw) : 5000

    const [rawPrices, rawActivities, rawLost] = await Promise.all([
        db.query.competitorPrices.findMany({
            with: { businessConsultant: { columns: { name: true } } },
            orderBy: [desc(competitorPrices.infoDate), desc(competitorPrices.createdAt)],
            limit: 10000,
        }),
        db.query.competitorActivities.findMany({
            with: { businessConsultant: { columns: { name: true } } },
            orderBy: [desc(competitorActivities.infoDate), desc(competitorActivities.createdAt)],
            limit: 10000,
        }),
        db.query.lostSales.findMany({
            with: { businessConsultant: { columns: { name: true } } },
            orderBy: [desc(lostSales.offeringDate), desc(lostSales.createdAt)],
            limit: 10000,
        }),
    ])

    const matchQuery = (parts: Array<string | null | undefined>) => {
        if (!q) return true
        return parts.filter(Boolean).join(" ").toLowerCase().includes(q)
    }

    const matchPeriod = (mKey: string, yKey: string) => {
        if (month && mKey !== month) return false
        if (year && yKey !== year) return false
        return true
    }

    const prices = rawPrices
        .map((r) => ({
            id: r.id,
            infoDate: toIsoDate(r.infoDate),
            month: monthKey(r.infoDate),
            year: yearKey(r.infoDate),
            consultantName: (r.consultantName || r.businessConsultant?.name || "").trim(),
            customerName: (r.customerName || "").trim(),
            productSize: (r.productSize || "").trim(),
            category: (r.category || "").trim(),
            brand: (r.brand || "").trim(),
            supplier: (r.supplier || "").trim(),
            currency: (r.currency || "IDR").trim().toUpperCase(),
            price: String(r.price ?? "").trim(),
            remark: (r.remark ?? "").trim(),
        }))
        .filter((r) => matchPeriod(r.month, r.year) && matchQuery([r.customerName, r.productSize, r.brand, r.supplier, r.category, r.consultantName, r.remark]))

    const activities = rawActivities
        .map((r) => ({
            id: r.id,
            infoDate: toIsoDate(r.infoDate),
            month: monthKey(r.infoDate),
            year: yearKey(r.infoDate),
            consultantName: (r.businessConsultant?.name || "").trim(),
            competitorName: (r.competitorName || "").trim(),
            customerName: (r.customerName || "").trim(),
            industryCategory: (r.industryCategory || "").trim(),
            location: (r.location || "").trim(),
            activityType: (r.activityType || "").trim(),
            marketResponse: (r.marketResponse || "").trim(),
            businessImpact: (r.businessImpact || "").trim(),
            description: (r.description ?? "").trim(),
        }))
        .filter((r) => matchPeriod(r.month, r.year) && matchQuery([r.competitorName, r.customerName, r.location, r.activityType, r.industryCategory, r.marketResponse, r.businessImpact, r.description]))

    const lost = rawLost
        .map((r) => ({
            id: r.id,
            offeringDate: toIsoDate(r.offeringDate),
            month: monthKey(r.offeringDate),
            year: yearKey(r.offeringDate),
            consultantName: (r.businessConsultant?.name || "").trim(),
            productType: (r.productType || "").trim(),
            customerName: (r.customerName || "").trim(),
            productDetail: (r.productDetail || "").trim(),
            totalOffering: String(r.totalOffering ?? "").trim(),
            reason: (r.reason || "").trim(),
            remark: (r.remark ?? "").trim(),
        }))
        .filter((r) => matchPeriod(r.month, r.year) && matchQuery([r.customerName, r.productType, r.productDetail, r.reason, r.consultantName, r.remark]))

    const allMonths = Array.from(
        new Set([
            ...rawPrices.map((r) => monthKey(r.infoDate)),
            ...rawActivities.map((r) => monthKey(r.infoDate)),
            ...rawLost.map((r) => monthKey(r.offeringDate)),
        ].filter(Boolean)),
    ).sort((a, b) => b.localeCompare(a))

    const allYears = Array.from(
        new Set(allMonths.map((m) => m.slice(0, 4)).filter(Boolean)),
    ).sort((a, b) => b.localeCompare(a))

    return {
        prices: prices.slice(0, limit),
        activities: activities.slice(0, limit),
        lostSales: lost.slice(0, limit),
        months: allMonths,
        years: allYears,
        summary: {
            priceCount: prices.length,
            activityCount: activities.length,
            lostSaleCount: lost.length,
        },
        updatedAt: new Date().toISOString(),
    }
})

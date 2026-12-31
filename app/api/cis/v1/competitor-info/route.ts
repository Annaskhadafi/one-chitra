import { desc } from "drizzle-orm"
import { db } from "@/db"
import { competitorActivities, competitorPrices, lostSales } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/

function monthKey(date: Date | string | null | undefined): string {
    if (!date) return ""
    const d = typeof date === "string" ? new Date(date) : date
    if (Number.isNaN(d.getTime())) return ""
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

function toIsoDate(date: Date | string | null | undefined): string {
    if (!date) return ""
    const d = typeof date === "string" ? new Date(date) : date
    if (Number.isNaN(d.getTime())) return ""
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

    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "250", 10)
    const limit = Number.isFinite(limitRaw) ? Math.min(500, Math.max(1, limitRaw)) : 250

    const [rawPrices, rawActivities, rawLost] = await Promise.all([
        db.query.competitorPrices.findMany({
            with: { businessConsultant: { columns: { name: true } } },
            orderBy: [desc(competitorPrices.infoDate), desc(competitorPrices.createdAt)],
            limit: 1000,
        }),
        db.query.competitorActivities.findMany({
            with: { businessConsultant: { columns: { name: true } } },
            orderBy: [desc(competitorActivities.infoDate), desc(competitorActivities.createdAt)],
            limit: 1000,
        }),
        db.query.lostSales.findMany({
            with: { businessConsultant: { columns: { name: true } } },
            orderBy: [desc(lostSales.offeringDate), desc(lostSales.createdAt)],
            limit: 1000,
        }),
    ])

    const matchQuery = (parts: Array<string | null | undefined>) => {
        if (!q) return true
        return parts.filter(Boolean).join(" ").toLowerCase().includes(q)
    }

    const prices = rawPrices
        .map((r) => ({
            id: r.id,
            infoDate: toIsoDate(r.infoDate),
            month: monthKey(r.infoDate),
            consultantName: r.consultantName || r.businessConsultant?.name || "",
            customerName: r.customerName,
            productSize: r.productSize,
            category: r.category,
            brand: r.brand,
            supplier: r.supplier,
            currency: r.currency,
            price: r.price,
            remark: r.remark ?? "",
        }))
        .filter((r) => (!month || r.month === month) && matchQuery([r.customerName, r.productSize, r.brand, r.supplier, r.category, r.consultantName, r.remark]))

    const activities = rawActivities
        .map((r) => ({
            id: r.id,
            infoDate: toIsoDate(r.infoDate),
            month: monthKey(r.infoDate),
            consultantName: r.businessConsultant?.name || "",
            competitorName: r.competitorName,
            customerName: r.customerName,
            industryCategory: r.industryCategory,
            location: r.location,
            activityType: r.activityType,
            marketResponse: r.marketResponse,
            businessImpact: r.businessImpact,
            description: r.description ?? "",
        }))
        .filter((r) => (!month || r.month === month) && matchQuery([r.competitorName, r.customerName, r.location, r.activityType, r.industryCategory, r.marketResponse, r.businessImpact, r.description]))

    const lost = rawLost
        .map((r) => ({
            id: r.id,
            offeringDate: toIsoDate(r.offeringDate),
            month: monthKey(r.offeringDate),
            consultantName: r.businessConsultant?.name || "",
            productType: r.productType,
            customerName: r.customerName,
            productDetail: r.productDetail,
            totalOffering: r.totalOffering,
            reason: r.reason,
            remark: r.remark ?? "",
        }))
        .filter((r) => (!month || r.month === month) && matchQuery([r.customerName, r.productType, r.productDetail, r.reason, r.consultantName, r.remark]))

    const allMonths = Array.from(
        new Set([
            ...rawPrices.map((r) => monthKey(r.infoDate)),
            ...rawActivities.map((r) => monthKey(r.infoDate)),
            ...rawLost.map((r) => monthKey(r.offeringDate)),
        ].filter(Boolean)),
    ).sort((a, b) => b.localeCompare(a))

    return {
        prices: prices.slice(0, limit),
        activities: activities.slice(0, limit),
        lostSales: lost.slice(0, limit),
        months: allMonths,
        summary: {
            priceCount: prices.length,
            activityCount: activities.length,
            lostSaleCount: lost.length,
        },
        updatedAt: new Date().toISOString(),
    }
})

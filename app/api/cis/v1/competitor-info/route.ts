import { desc } from "drizzle-orm"
import { db } from "@/db"
import { competitorActivities, competitorPrices, lostSales } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

const ACTIVITY_SHEET_URL =
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vTFCYrDPugIyxFQMQaUS2e11OY8NIGSOqd-jz5jznHSMGORjl0SSFEFNA2p0Iw_r8FHz3PGJ78IncXk/pub?output=csv&gid=98214477"
const LOST_SALE_SHEET_URL =
    "https://docs.google.com/spreadsheets/d/e/2PACX-1vTFCYrDPugIyxFQMQaUS2e11OY8NIGSOqd-jz5jznHSMGORjl0SSFEFNA2p0Iw_r8FHz3PGJ78IncXk/pub?output=csv&gid=1550828239"

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const YEAR_RE = /^\d{4}$/
const MAX_YEAR = new Date().getUTCFullYear() + 1

function cleanText(value?: string | null): string {
    return (value ?? "").replace(/\s+/g, " ").trim()
}

function parseCsvRows(csvText: string): Array<Record<string, string>> {
    const rows: string[][] = []
    let currentRow: string[] = []
    let currentField = ""
    let inQuotes = false

    for (let i = 0; i < csvText.length; i++) {
        const ch = csvText[i]!
        const next = csvText[i + 1]
        if (inQuotes) {
            if (ch === '"' && next === '"') {
                currentField += '"'
                i++
            } else if (ch === '"') {
                inQuotes = false
            } else {
                currentField += ch
            }
        } else {
            if (ch === '"') {
                inQuotes = true
            } else if (ch === ",") {
                currentRow.push(currentField)
                currentField = ""
            } else if (ch === "\n") {
                currentRow.push(currentField.replace(/\r$/, ""))
                rows.push(currentRow)
                currentRow = []
                currentField = ""
            } else {
                currentField += ch
            }
        }
    }
    if (currentField.length > 0 || currentRow.length > 0) {
        currentRow.push(currentField.replace(/\r$/, ""))
        rows.push(currentRow)
    }
    if (rows.length < 2) return []
    const headers = rows[0]!.map((h) => cleanText(h))
    return rows.slice(1).map((cols) => {
        const obj: Record<string, string> = {}
        headers.forEach((h, idx) => {
            if (h) obj[h] = cleanText(cols[idx])
        })
        return obj
    })
}

function getField(row: Record<string, string>, ...keys: string[]): string {
    const normalized: Record<string, string> = {}
    for (const [k, v] of Object.entries(row)) {
        normalized[cleanText(k).toLowerCase()] = cleanText(v)
    }
    for (const key of keys) {
        const val = normalized[cleanText(key).toLowerCase()]
        if (val) return val
    }
    return ""
}

function parseFlexibleDate(value?: string | Date | null): Date | null {
    if (!value) return null
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null
        const y = value.getUTCFullYear()
        return y >= 2018 && y <= MAX_YEAR ? value : null
    }
    const text = cleanText(value)
    if (!text) return null
    const datePart = text.split(" ")[0] ?? ""
    const slash = datePart.split("/")
    let d: Date
    if (slash.length === 3) {
        const [a, b, c] = slash.map((n) => Number.parseInt(n, 10))
        if (c && c >= 2018 && c <= MAX_YEAR) {
            // DD/MM/YYYY (default Indonesia)
            d = new Date(Date.UTC(c, (b || 1) - 1, a || 1))
        } else {
            d = new Date(text)
        }
    } else {
        d = new Date(text)
    }
    if (Number.isNaN(d.getTime())) return null
    const y = d.getUTCFullYear()
    return y >= 2018 && y <= MAX_YEAR ? d : null
}

function monthKey(date: Date | string | null | undefined): string {
    const d = parseFlexibleDate(date)
    if (!d) return ""
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`
}

function yearKey(date: Date | string | null | undefined): string {
    const d = parseFlexibleDate(date)
    return d ? String(d.getUTCFullYear()) : ""
}

function toIsoDate(date: Date | string | null | undefined): string {
    const d = parseFlexibleDate(date)
    return d ? d.toISOString().slice(0, 10) : ""
}

async function fetchSheetCsv(url: string): Promise<Array<Record<string, string>>> {
    try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12_000) })
        if (!res.ok) return []
        const text = await res.text()
        return parseCsvRows(text)
    } catch (err) {
        console.error("[cis/v1/competitor-info] CSV fetch error:", err)
        return []
    }
}

/**
 * Mirror read-only dari /dashboard/competitor-info-new untuk aplikasi mobile CIS.
 * Price dari DB, sedangkan Activity & Lost Sale menggabungkan live Google Sheet (sumber utama dashboard web) + DB.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "competitor-info-new")

    const q = url.searchParams.get("q")?.trim().toLowerCase() ?? ""
    if (q.length > 100) throw new CisError(400, "Kata kunci terlalu panjang")

    const month = url.searchParams.get("month")?.trim() ?? ""
    if (month && !MONTH_RE.test(month)) throw new CisError(400, "Format bulan harus YYYY-MM")

    const year = url.searchParams.get("year")?.trim() ?? ""
    if (year && !YEAR_RE.test(year)) throw new CisError(400, "Format tahun harus YYYY")

    const limitRaw = Number.parseInt(url.searchParams.get("limit") ?? "5000", 10)
    const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? Math.min(10000, limitRaw) : 5000

    const [rawPrices, rawActivitiesDb, rawLostDb, actSheetRows, lostSheetRows] = await Promise.all([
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
        fetchSheetCsv(ACTIVITY_SHEET_URL),
        fetchSheetCsv(LOST_SALE_SHEET_URL),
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

    const allPrices = rawPrices.map((r) => ({
        id: r.id,
        infoDate: toIsoDate(r.infoDate),
        month: monthKey(r.infoDate),
        year: yearKey(r.infoDate),
        consultantName: cleanText(r.consultantName || r.businessConsultant?.name),
        customerName: cleanText(r.customerName),
        productSize: cleanText(r.productSize),
        category: cleanText(r.category),
        brand: cleanText(r.brand),
        supplier: cleanText(r.supplier),
        currency: cleanText(r.currency || "IDR").toUpperCase(),
        price: cleanText(r.price),
        remark: cleanText(r.remark),
    }))

    const sheetActivities = actSheetRows
        .map((row, idx) => {
            const competitorName = getField(row, "Competitor")
            const activityType = getField(row, "Jenis Aktivitas")
            if (!competitorName && !activityType) return null
            const rawDate = getField(row, "Tanggal Informasi", "Timestamp")
            return {
                id: `sheet-act-${idx}`,
                infoDate: toIsoDate(rawDate),
                month: monthKey(rawDate),
                year: yearKey(rawDate),
                consultantName: getField(row, "Business Consultant"),
                competitorName,
                customerName: getField(row, "Customer"),
                industryCategory: getField(row, "Industri / Kategori"),
                location: getField(row, "Lokasi"),
                activityType,
                marketResponse: getField(row, "Respon Pasar"),
                businessImpact: getField(row, "Perkiraan Pengaruh ke Bisnis"),
                description: getField(row, "Deskripsi Competitor Activity"),
            }
        })
        .filter((r): r is NonNullable<typeof r> => r !== null)

    const dbActivities = rawActivitiesDb.map((r) => ({
        id: r.id,
        infoDate: toIsoDate(r.infoDate),
        month: monthKey(r.infoDate),
        year: yearKey(r.infoDate),
        consultantName: cleanText(r.businessConsultant?.name),
        competitorName: cleanText(r.competitorName),
        customerName: cleanText(r.customerName),
        industryCategory: cleanText(r.industryCategory),
        location: cleanText(r.location),
        activityType: cleanText(r.activityType),
        marketResponse: cleanText(r.marketResponse),
        businessImpact: cleanText(r.businessImpact),
        description: cleanText(r.description),
    }))

    const allActivities = [...sheetActivities, ...dbActivities].sort((a, b) =>
        (b.infoDate || "").localeCompare(a.infoDate || ""),
    )

    const sheetLostSales = lostSheetRows
        .map((row, idx) => {
            const customerName = getField(row, "Nama Customer", "Customer")
            const productDetail = getField(row, "Size / Detail Product", "Product Detail", "Detail Product", "Product")
            const reason = getField(row, "Alasan Lost Sale", "Reason", "Alasan")
            if (!customerName && !productDetail && !reason) return null
            const rawDate = getField(row, "Tanggal Penawaran", "Offering Date", "Timestamp")
            return {
                id: `sheet-lost-${idx}`,
                offeringDate: toIsoDate(rawDate),
                month: monthKey(rawDate),
                year: yearKey(rawDate),
                consultantName: getField(row, "Business Consultant"),
                productType: getField(row, "Jenis Product", "Product Type", "Kategori"),
                customerName,
                productDetail,
                totalOffering: getField(row, "Total Penawaran", "Total Offering", "Qty", "Jumlah"),
                reason,
                remark: getField(row, "Remark", "Keterangan", "Action Plan"),
            }
        })
        .filter((r): r is NonNullable<typeof r> => r !== null)

    const dbLostSales = rawLostDb.map((r) => ({
        id: r.id,
        offeringDate: toIsoDate(r.offeringDate),
        month: monthKey(r.offeringDate),
        year: yearKey(r.offeringDate),
        consultantName: cleanText(r.businessConsultant?.name),
        productType: cleanText(r.productType),
        customerName: cleanText(r.customerName),
        productDetail: cleanText(r.productDetail),
        totalOffering: cleanText(r.totalOffering),
        reason: cleanText(r.reason),
        remark: cleanText(r.remark),
    }))

    const allLostSales = [...sheetLostSales, ...dbLostSales].sort((a, b) =>
        (b.offeringDate || "").localeCompare(a.offeringDate || ""),
    )

    const prices = allPrices.filter(
        (r) =>
            matchPeriod(r.month, r.year) &&
            matchQuery([r.customerName, r.productSize, r.brand, r.supplier, r.category, r.consultantName, r.remark]),
    )
    const activities = allActivities.filter(
        (r) =>
            matchPeriod(r.month, r.year) &&
            matchQuery([
                r.competitorName,
                r.customerName,
                r.location,
                r.activityType,
                r.industryCategory,
                r.marketResponse,
                r.businessImpact,
                r.description,
                r.consultantName,
            ]),
    )
    const lost = allLostSales.filter(
        (r) =>
            matchPeriod(r.month, r.year) &&
            matchQuery([r.customerName, r.productType, r.productDetail, r.reason, r.consultantName, r.remark]),
    )

    const allMonths = Array.from(
        new Set(
            [
                ...allPrices.map((r) => r.month),
                ...allActivities.map((r) => r.month),
                ...allLostSales.map((r) => r.month),
            ].filter(Boolean),
        ),
    ).sort((a, b) => b.localeCompare(a))

    const allYears = Array.from(new Set(allMonths.map((m) => m.slice(0, 4)).filter(Boolean))).sort((a, b) =>
        b.localeCompare(a),
    )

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

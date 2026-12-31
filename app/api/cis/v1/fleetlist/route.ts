import { NextRequest, NextResponse } from "next/server"
import { requireCisUser } from "@/lib/api/cis-auth"

export const dynamic = "force-dynamic"

const FLEETLIST_API_URL = "https://ics.chitraparatama.com/product/get_api.php?function=fleetlist"

interface RawFleetItem {
    id_fleet_list?: string | number
    customer?: string | null
    site?: string | null
    status?: string | null
    location?: string | null
    kabupaten?: string | null
    kecamatan?: string | null
    unit_manufacture?: string | null
    model?: string | null
    tire_size?: string | null
    tire_quantity?: string | number | null
    unit_qty?: string | number | null
    totaltire?: string | number | null
    annual?: string | number | null
    forecast?: string | number | null
    lastupdate?: string | null
}

function toStr(value: unknown): string {
    if (value === null || value === undefined) return ""
    return String(value).trim()
}

function toNum(value: unknown): number {
    if (typeof value === "number" && Number.isFinite(value)) return value
    const cleaned = String(value ?? "").replace(/,/g, "").trim()
    const parsed = Number.parseFloat(cleaned)
    return Number.isFinite(parsed) ? parsed : 0
}

export async function GET(request: NextRequest) {
    const auth = await requireCisUser(request)
    if (!auth.ok) return auth.response

    try {
        const response = await fetch(FLEETLIST_API_URL, {
            cache: "no-store",
            signal: AbortSignal.timeout(15_000),
        })
        if (!response.ok) {
            return NextResponse.json(
                { error: `Upstream Fleetlist gagal (${response.status})` },
                { status: 502 },
            )
        }

        const result = (await response.json()) as { data?: RawFleetItem[] }
        const rawList = Array.isArray(result?.data) ? result.data : []

        const allRecords = rawList.map((item, idx) => ({
            id_fleet_list: toStr(item.id_fleet_list) || String(idx + 1),
            customer: toStr(item.customer),
            site: toStr(item.site),
            status: toStr(item.status) || "Unknown",
            location: toStr(item.location),
            kabupaten: item.kabupaten ? toStr(item.kabupaten) : null,
            kecamatan: item.kecamatan ? toStr(item.kecamatan) : null,
            unit_manufacture: toStr(item.unit_manufacture),
            model: toStr(item.model),
            tire_size: toStr(item.tire_size),
            tire_quantity: toStr(item.tire_quantity),
            unit_qty: toStr(item.unit_qty),
            totaltire: toStr(item.totaltire),
            annual: toStr(item.annual),
            forecast: toStr(item.forecast),
            lastupdate: toStr(item.lastupdate),
        }))

        const { searchParams } = new URL(request.url)
        const q = searchParams.get("q")?.trim().toLowerCase() || ""
        const statusParam = searchParams.get("status")?.trim().toLowerCase() || ""
        const locationParam = searchParams.get("location")?.trim().toLowerCase() || ""
        const customerParam = searchParams.get("customer")?.trim().toLowerCase() || ""
        const siteParam = searchParams.get("site")?.trim().toLowerCase() || ""
        const manufactureParam = searchParams.get("manufacture")?.trim().toLowerCase() || ""
        const tireSizeParam = searchParams.get("tire_size")?.trim().toLowerCase() || ""

        const splitList = (val: string) =>
            val
                ? val.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
                : []

        const statuses = splitList(statusParam)
        const locations = splitList(locationParam)
        const customers = splitList(customerParam)
        const sites = splitList(siteParam)
        const manufactures = splitList(manufactureParam)
        const tireSizes = splitList(tireSizeParam)

        const records = allRecords.filter((item) => {
            if (statuses.length && !statuses.includes(item.status.toLowerCase())) return false
            if (locations.length && !locations.includes(item.location.toLowerCase())) return false
            if (customers.length && !customers.includes(item.customer.toLowerCase())) return false
            if (sites.length && !sites.includes(item.site.toLowerCase())) return false
            if (manufactures.length && !manufactures.includes(item.unit_manufacture.toLowerCase())) return false
            if (tireSizes.length && !tireSizes.includes(item.tire_size.toLowerCase())) return false
            if (!q) return true
            return [
                item.customer,
                item.site,
                item.location,
                item.kabupaten,
                item.kecamatan,
                item.unit_manufacture,
                item.model,
                item.tire_size,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
                .includes(q)
        })

        const activeCount = allRecords.filter((r) => r.status.toLowerCase() === "active").length
        const totalUnits = records.reduce((sum, r) => sum + toNum(r.unit_qty), 0)
        const totalTires = records.reduce((sum, r) => sum + toNum(r.totaltire), 0)
        const totalForecast = records.reduce((sum, r) => sum + toNum(r.forecast), 0)

        const uniq = (fn: (r: (typeof allRecords)[number]) => string) =>
            Array.from(new Set(allRecords.map(fn).filter(Boolean))).sort((a, b) => a.localeCompare(b))

        return NextResponse.json({
            records,
            summary: {
                totalCount: allRecords.length,
                activeCount,
                filteredCount: records.length,
                totalUnits,
                totalTires,
                totalForecast,
                totalSites: new Set(records.map((r) => r.site).filter(Boolean)).size,
                totalCustomers: new Set(records.map((r) => r.customer).filter(Boolean)).size,
            },
            options: {
                status: uniq((r) => r.status),
                location: uniq((r) => r.location),
                customer: uniq((r) => r.customer),
                site: uniq((r) => r.site),
                manufacture: uniq((r) => r.unit_manufacture),
                tireSize: uniq((r) => r.tire_size),
            },
            updatedAt: new Date().toISOString(),
        })
    } catch (error) {
        console.error("[cis/v1/fleetlist] Error:", error)
        return NextResponse.json(
            { error: "Gagal mengambil data Fleetlist" },
            { status: 500 },
        )
    }
}

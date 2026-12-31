import { NextRequest, NextResponse } from "next/server"
import {
    fetchAllSalesRevenueData,
    fetchDashboardInventory,
    fetchDashboardRevenueForecast,
} from "@/app/actions/dashboard-revenue-logic"
import { requireCisUser } from "@/lib/api/cis-auth"

export const dynamic = "force-dynamic"

const PERIOD_RE = /^(\d{4}|(0[1-9]|1[0-2])\.\d{4})$/

function defaultPeriod() {
    const now = new Date()
    const mm = String(now.getMonth() + 1).padStart(2, "0")
    return `${mm}.${now.getFullYear()}`
}

export async function GET(request: NextRequest) {
    const auth = await requireCisUser(request)
    if (!auth.ok) return auth.response

    try {
        const { searchParams } = new URL(request.url)
        const rawPeriod = searchParams.get("period")?.trim() || defaultPeriod()
        if (!PERIOD_RE.test(rawPeriod)) {
            return NextResponse.json(
                { error: "Format periode harus MM.YYYY atau YYYY" },
                { status: 400 },
            )
        }

        const q = searchParams.get("q")?.trim().toLowerCase() || ""
        const salesman = searchParams.get("salesman")?.trim().toLowerCase() || ""
        const limitRaw = Number.parseInt(searchParams.get("limit") || "100", 10)
        const limit = Number.isFinite(limitRaw) ? Math.min(500, Math.max(1, limitRaw)) : 100

        const [forecastRes, salesRes, inventoryRes] = await Promise.all([
            fetchDashboardRevenueForecast({ period: rawPeriod }),
            fetchAllSalesRevenueData({ period: rawPeriod }),
            fetchDashboardInventory(),
        ])

        const allRecords =
            salesRes.success && "data" in salesRes && Array.isArray(salesRes.data)
                ? salesRes.data
                : []

        const filteredRecords = allRecords.filter((row) => {
            if (salesman && (row.salesman ?? "").trim().toLowerCase() !== salesman) {
                return false
            }
            if (!q) return true
            const haystack = [
                row.customer,
                row.customerName,
                row.salesman,
                row.billingNo,
                row.materialNo,
                row.materialDescription,
                row.poNo,
            ]
                .filter(Boolean)
                .join(" ")
                .toLowerCase()
            return haystack.includes(q)
        })

        const salesmen = Array.from(
            new Set(
                allRecords
                    .map((row) => row.salesman?.trim())
                    .filter((name): name is string => Boolean(name)),
            ),
        ).sort((a, b) => a.localeCompare(b))

        const records = filteredRecords.slice(0, limit).map((row) => ({
            salesRevId: Number(row.salesRevId),
            revType: row.revType ?? null,
            customer: row.customer ?? null,
            customerName: row.customerName ?? null,
            salesman: row.salesman ?? null,
            plant: row.plant ?? null,
            sloc: row.sloc ?? null,
            materialNo: row.materialNo ?? null,
            materialDescription: row.materialDescription ?? null,
            matGrp1Desc: row.matGrp1Desc ?? null,
            qty: row.qty !== null && row.qty !== undefined ? Number(row.qty) : null,
            uom: row.uom ?? null,
            curr: row.curr ?? null,
            revenueInDocCurr:
                row.revenueInDocCurr !== null && row.revenueInDocCurr !== undefined
                    ? Number(row.revenueInDocCurr)
                    : null,
            revenueInLocCurr:
                row.revenueInLocCurr !== null && row.revenueInLocCurr !== undefined
                    ? Number(row.revenueInLocCurr)
                    : null,
            billingNo: row.billingNo ?? null,
            billingDate: row.billingDate ? String(row.billingDate).split("T")[0] : null,
            poNo: row.poNo ?? null,
            profitMargin:
                row.profitMargin !== null && row.profitMargin !== undefined
                    ? Number(row.profitMargin)
                    : null,
            cancelled: row.cancelled ?? null,
        }))

        const forecast = forecastRes.success && "data" in forecastRes ? forecastRes.data : null
        const inventory = inventoryRes.success && "data" in inventoryRes ? inventoryRes.data : null
        const totalRevenueLoc = filteredRecords.reduce(
            (sum, row) => sum + (Number(row.revenueInLocCurr) || 0),
            0,
        )

        return NextResponse.json({
            period: rawPeriod,
            forecast,
            inventory,
            salesmen,
            records,
            summary: {
                totalCount: allRecords.length,
                filteredCount: filteredRecords.length,
                returnedCount: records.length,
                totalRevenueLoc,
            },
            updatedAt: new Date().toISOString(),
        })
    } catch (error) {
        console.error("[cis/v1/revenue] Error:", error)
        return NextResponse.json(
            { error: "Gagal mengambil data Sales Revenue" },
            { status: 500 },
        )
    }
}

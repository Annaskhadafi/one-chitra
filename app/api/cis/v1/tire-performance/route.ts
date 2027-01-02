import { db } from "@/db"
import { tirePerformanceRecords } from "@/db/schema"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { buildAnonymizedTireBenchmarks } from "@/lib/cis/tire-benchmarks"

export const dynamic = "force-dynamic"

/**
 * Endpoint benchmark lifetime ban (read-only & teranonimisasi) untuk Kalkulator CPK di CIS.
 * Tidak pernah mengirim nama `endUser` atau `mineSite` mentah ke klien.
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "sales-dashboard")

    const spec = url.searchParams.get("spec")?.trim() ?? ""
    const brand = url.searchParams.get("brand")?.trim() ?? ""
    const rawType = (url.searchParams.get("type")?.trim().toLowerCase() ?? "all")
    if (spec.length > 100 || brand.length > 100) {
        throw new CisError(400, "Kata kunci terlalu panjang")
    }
    if (rawType !== "all" && rawType !== "scrap" && rawType !== "running") {
        throw new CisError(400, "Parameter type harus scrap, running, atau all")
    }

    const rows = await db
        .select({
            type: tirePerformanceRecords.type,
            performanceDate: tirePerformanceRecords.performanceDate,
            endUser: tirePerformanceRecords.endUser,
            mineSite: tirePerformanceRecords.mineSite,
            manufacture: tirePerformanceRecords.manufacture,
            specification: tirePerformanceRecords.specification,
            avgHours: tirePerformanceRecords.avgHours,
            recordCount: tirePerformanceRecords.recordCount,
        })
        .from(tirePerformanceRecords)

    return buildAnonymizedTireBenchmarks(rows, {
        spec,
        brand,
        type: rawType,
    })
})

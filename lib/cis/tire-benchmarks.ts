import {
    buildManufactureNormalizationMap,
    extractTireSize,
    normalizeManufacture,
    type TirePerformanceType,
} from "@/lib/tire-performance"

export type RawTireBenchmarkRow = {
    type: string
    performanceDate: string
    endUser: string
    mineSite: string
    manufacture: string
    specification: string
    avgHours: string | number
    recordCount: number
}

export type TireBenchmarkItem = {
    manufacture: string
    specification: string
    tireSize: string
    type: TirePerformanceType
    weightedAvgHours: number
    minHours: number
    maxHours: number
    sampleCount: number
    siteCount: number
    latestPeriod: string
    benchmarkLabel: string
}

export type TireBenchmarkOptions = {
    specifications: string[]
    sizes: string[]
    brands: string[]
}

export type TireBenchmarkFilter = {
    spec?: string
    brand?: string
    type?: "scrap" | "running" | "all"
}

function normalizeSpecKey(raw: string): string {
    return raw.trim().replace(/\s+/g, " ").toUpperCase()
}

function parsePeriodSortValue(raw: string): number {
    const clean = raw.trim()
    if (!clean) return 0
    const parsed = Date.parse(clean)
    if (Number.isFinite(parsed)) return parsed
    const yearMatch = clean.match(/\b(20\d{2})\b/)
    return yearMatch ? Date.parse(`${yearMatch[1]}-01-01T00:00:00Z`) : 0
}

/**
 * Aggregates tire performance records into anonymized site-agnostic benchmarks
 * keyed by normalized manufacture + specification + record type (`scrap` / `running`).
 * Never exposes raw `endUser` or `mineSite` names in the output.
 */
export function buildAnonymizedTireBenchmarks(
    rows: RawTireBenchmarkRow[],
    filter: TireBenchmarkFilter = {},
): { items: TireBenchmarkItem[]; options: TireBenchmarkOptions; updatedAt: string } {
    const validRows = rows.filter((r) => {
        const hours = Number(r.avgHours)
        return Number.isFinite(hours) && hours > 0 && (r.type === "scrap" || r.type === "running")
    })

    const manufactureMap = buildManufactureNormalizationMap(validRows)
    const specSet = new Set<string>()
    const sizeSet = new Set<string>()
    const brandSet = new Set<string>()

    const specNeedle = (filter.spec ?? "").trim().toLowerCase()
    const brandNeedle = (filter.brand ?? "").trim().toLowerCase()
    const typeFilter = filter.type ?? "all"

    type Acc = {
        manufacture: string
        specification: string
        tireSize: string
        type: TirePerformanceType
        weightedHours: number
        sampleCount: number
        minHours: number
        maxHours: number
        sites: Set<string>
        latestPeriod: string
        latestPeriodTs: number
    }

    const grouped = new Map<string, Acc>()

    for (const row of validRows) {
        const manufacture = normalizeManufacture(row.manufacture, manufactureMap)
        const specification = row.specification.trim().replace(/\s+/g, " ") || "Unknown"
        const tireSize = extractTireSize(specification)
        const type: TirePerformanceType = row.type === "running" ? "running" : "scrap"

        if (specification !== "Unknown") specSet.add(specification)
        if (tireSize !== "Unknown") sizeSet.add(tireSize)
        if (manufacture !== "Unknown") brandSet.add(manufacture)

        if (typeFilter !== "all" && type !== typeFilter) continue
        if (
            specNeedle &&
            !specification.toLowerCase().includes(specNeedle) &&
            !tireSize.toLowerCase().includes(specNeedle)
        ) {
            continue
        }
        if (brandNeedle && !manufacture.toLowerCase().includes(brandNeedle)) continue

        const hours = Number(row.avgHours)
        const count = Math.max(1, Number(row.recordCount) || 1)
        const key = `${type}||${manufacture.toLowerCase()}||${normalizeSpecKey(specification)}`
        const siteKey = `${row.endUser.trim().toLowerCase()}||${row.mineSite.trim().toLowerCase()}`
        const period = row.performanceDate.trim()
        const periodTs = parsePeriodSortValue(period)

        const current = grouped.get(key)
        if (!current) {
            grouped.set(key, {
                manufacture,
                specification,
                tireSize,
                type,
                weightedHours: hours * count,
                sampleCount: count,
                minHours: hours,
                maxHours: hours,
                sites: new Set(siteKey === "||" ? [] : [siteKey]),
                latestPeriod: period,
                latestPeriodTs: periodTs,
            })
            continue
        }

        current.weightedHours += hours * count
        current.sampleCount += count
        current.minHours = Math.min(current.minHours, hours)
        current.maxHours = Math.max(current.maxHours, hours)
        if (siteKey !== "||") current.sites.add(siteKey)
        if (periodTs > current.latestPeriodTs || (!current.latestPeriod && period)) {
            current.latestPeriod = period
            current.latestPeriodTs = periodTs
        }
    }

    const items: TireBenchmarkItem[] = Array.from(grouped.values())
        .map((acc) => {
            const siteCount = Math.max(1, acc.sites.size)
            const weightedAvgHours = Math.round(acc.weightedHours / acc.sampleCount)
            const statusLabel = acc.type === "scrap" ? "scrap" : "running"
            return {
                manufacture: acc.manufacture,
                specification: acc.specification,
                tireSize: acc.tireSize,
                type: acc.type,
                weightedAvgHours,
                minHours: Math.round(acc.minHours),
                maxHours: Math.round(acc.maxHours),
                sampleCount: acc.sampleCount,
                siteCount,
                latestPeriod: acc.latestPeriod,
                benchmarkLabel: `Benchmark ${siteCount} site · ${statusLabel} (N=${acc.sampleCount} ban)`,
            }
        })
        .sort((a, b) => {
            if (a.type !== b.type) return a.type === "scrap" ? -1 : 1
            if (b.sampleCount !== a.sampleCount) return b.sampleCount - a.sampleCount
            return b.weightedAvgHours - a.weightedAvgHours
        })

    return {
        items,
        options: {
            specifications: Array.from(specSet).sort((a, b) => a.localeCompare(b)),
            sizes: Array.from(sizeSet).sort((a, b) => a.localeCompare(b)),
            brands: Array.from(brandSet).sort((a, b) => a.localeCompare(b)),
        },
        updatedAt: new Date().toISOString(),
    }
}

import { describe, expect, it } from "vitest"
import { buildAnonymizedTireBenchmarks } from "@/lib/cis/tire-benchmarks"

describe("buildAnonymizedTireBenchmarks", () => {
    it("menghitung rata-rata berbobot recordCount, menormalisasi merk, dan menyembunyikan nama klien/site", () => {
        const result = buildAnonymizedTireBenchmarks([
            {
                type: "scrap",
                performanceDate: "Jan 2026",
                endUser: "PT Rahasia Tambang A",
                mineSite: "Site Kalimantan Barat",
                manufacture: "BRIDGESTONE",
                specification: "27.00R49 VRDP",
                avgHours: "6000",
                recordCount: 10,
            },
            {
                type: "scrap",
                performanceDate: "Jun 2026",
                endUser: "PT Rahasia Tambang B",
                mineSite: "Site Berau",
                manufacture: "Bridgestone",
                specification: "27.00R49 VRDP",
                avgHours: "9000",
                recordCount: 20,
            },
            {
                type: "running",
                performanceDate: "Oct 2026",
                endUser: "PT Rahasia Tambang A",
                mineSite: "Site Berau",
                manufacture: "MICHELIN",
                specification: "27.00R49 XDR3",
                avgHours: "4200",
                recordCount: 5,
            },
            {
                type: "scrap",
                performanceDate: "Oct 2026",
                endUser: "PT Kosong",
                mineSite: "Site X",
                manufacture: "Maxam",
                specification: "24.00R35",
                avgHours: "0",
                recordCount: 3,
            },
        ])

        expect(result.items).toHaveLength(2)
        const bs = result.items[0]!
        expect(bs.manufacture).toBe("Bridgestone")
        expect(bs.specification).toBe("27.00R49 VRDP")
        expect(bs.tireSize).toBe("27.00R49")
        expect(bs.type).toBe("scrap")
        // (6000 * 10 + 9000 * 20) / 30 = 8000
        expect(bs.weightedAvgHours).toBe(8000)
        expect(bs.minHours).toBe(6000)
        expect(bs.maxHours).toBe(9000)
        expect(bs.sampleCount).toBe(30)
        expect(bs.siteCount).toBe(2)
        expect(bs.latestPeriod).toBe("Jun 2026")
        expect(bs.benchmarkLabel).toBe("Benchmark 2 site · scrap (N=30 ban)")

        // Pastikan tidak ada nama endUser / mineSite yang bocor ke output JSON
        const json = JSON.stringify(result)
        expect(json).not.toContain("Rahasia Tambang")
        expect(json).not.toContain("Kalimantan Barat")
        expect(json).not.toContain("Site Berau")
        expect(json).not.toContain("endUser")
        expect(json).not.toContain("mineSite")
    })

    it("mendukung filter spec, brand, dan type", () => {
        const rows = [
            {
                type: "scrap",
                performanceDate: "2026",
                endUser: "A",
                mineSite: "S1",
                manufacture: "Michelin",
                specification: "27.00R49 XDR3",
                avgHours: "7000",
                recordCount: 4,
            },
            {
                type: "running",
                performanceDate: "2026",
                endUser: "B",
                mineSite: "S2",
                manufacture: "Maxam",
                specification: "24.00R35 MS401",
                avgHours: "3500",
                recordCount: 8,
            },
        ]
        const onlyScrap = buildAnonymizedTireBenchmarks(rows, { type: "scrap" })
        expect(onlyScrap.items.map((i) => i.manufacture)).toEqual(["Michelin"])

        const bySize = buildAnonymizedTireBenchmarks(rows, { spec: "24.00R35" })
        expect(bySize.items.map((i) => i.manufacture)).toEqual(["Maxam"])

        const byBrand = buildAnonymizedTireBenchmarks(rows, { brand: "michelin" })
        expect(byBrand.items).toHaveLength(1)
    })
})

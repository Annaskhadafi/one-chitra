import { describe, expect, it } from "vitest"
import {
    formatSalesOrderCurrency,
    getSalesOrderCurrencyStep,
    getSalesOrderCurrencySymbol,
    normalizeSalesOrderCurrency,
} from "../sales-order-currency"
import { calculateOutstandingTotalsByCurrency } from "../sales-order-outstanding"

describe("sales-order-currency", () => {
    it("normalizes primary and fallback currency safely", () => {
        expect(normalizeSalesOrderCurrency("usd")).toBe("USD")
        expect(normalizeSalesOrderCurrency(null, "USD")).toBe("USD")
        expect(normalizeSalesOrderCurrency("INVALID", "IDR")).toBe("IDR")
        expect(normalizeSalesOrderCurrency(undefined, undefined)).toBe("IDR")
    })

    it("returns expected symbols and input steps", () => {
        expect(getSalesOrderCurrencySymbol("IDR")).toBe("Rp")
        expect(getSalesOrderCurrencySymbol("USD")).toBe("$")
        expect(getSalesOrderCurrencyStep("IDR")).toBe("1")
        expect(getSalesOrderCurrencyStep("USD")).toBe("0.01")
    })

    it("formats IDR and USD consistently", () => {
        expect(formatSalesOrderCurrency(1250000, "IDR")).toContain("1.250.000")
        expect(formatSalesOrderCurrency(1250.5, "USD")).toBe("$1,250.50")
        expect(formatSalesOrderCurrency(1250.5, "USD", { showSymbol: false })).toBe("1,250.50")
    })

    it("separates IDR and USD outstanding totals", () => {
        const totals = calculateOutstandingTotalsByCurrency([
            {
                id: 1,
                currency: "IDR",
                items: [{ id: 10, quantity: 4, unitPrice: 100000, discount: 0, tax: 0 }],
                remarks: { items: [{ itemId: 10, remainingQuantity: 2 }] },
            },
            {
                id: 2,
                currency: "USD",
                items: [{ id: 20, quantity: 5, unitPrice: 120.5, discount: 0, tax: 0 }],
                remarks: { items: [{ itemId: 20, remainingQuantity: 3 }] },
            },
        ])

        expect(totals.qty).toBe(5)
        expect(totals.idrValue).toBe(200000)
        expect(totals.usdValue).toBeCloseTo(361.5, 2)
    })
})

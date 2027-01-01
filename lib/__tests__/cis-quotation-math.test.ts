import { describe, expect, it } from "vitest"
import {
    calcCisQuotationGrandTotal,
    normalizeCisHeaderTaxForStorage,
    resolveCisTaxAmount,
} from "@/lib/cis/quotation-math"

describe("cis quotation math", () => {
    it("menghitung grandTotal akurat saat quotations.tax berupa nominal (QUO/CP/55047/12/2026)", () => {
        const res = calcCisQuotationGrandTotal({
            discountType: "fixed",
            discount: "0",
            tax: "4400000.00",
            shipping: "0",
            items: [{ quantity: 10, unitPrice: "4000000.00", discount: "0", tax: "0" }],
        })
        expect(res.subtotal).toBe(40_000_000)
        expect(res.taxAmount).toBe(4_400_000)
        expect(res.grandTotal).toBe(44_400_000)
    })

    it("memakai jumlah pajak item bila item.tax terisi", () => {
        const res = calcCisQuotationGrandTotal({
            discountType: "fixed",
            discount: "0",
            tax: "999999.00",
            shipping: "100000",
            items: [
                { quantity: 2, unitPrice: "1000000", discount: "0", tax: "220000" },
                { quantity: 1, unitPrice: "2000000", discount: "0", tax: "220000" },
            ],
        })
        expect(res.taxAmount).toBe(440_000)
        expect(res.grandTotal).toBe(4_540_000)
    })

    it("menangani quotation USD kecil dengan pajak nominal tanpa salah dianggap persen", () => {
        // $454 subtotal, $50 nominal tax (~11%) -> must stay $50, not 50%
        expect(resolveCisTaxAmount(454, 50, 0)).toBe(50)
    })

    it("kompatibel mundur untuk baris lama CIS mobile yang menyimpan persen 11", () => {
        expect(resolveCisTaxAmount(40_000_000, 11, 0)).toBe(4_400_000)
    })

    it("mengonversi tax persen POST menjadi nominal untuk disimpan di DB", () => {
        expect(normalizeCisHeaderTaxForStorage(40_000_000, 11)).toBe(4_400_000)
        expect(normalizeCisHeaderTaxForStorage(40_000_000, 4_400_000)).toBe(4_400_000)
        expect(normalizeCisHeaderTaxForStorage(40_000_000, 0)).toBe(0)
    })
})

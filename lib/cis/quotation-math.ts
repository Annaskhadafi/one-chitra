export type CisQuotationItemLike = {
    quantity: number | string | null | undefined
    unitPrice: number | string | null | undefined
    discount?: number | string | null | undefined
    tax?: number | string | null | undefined
}

export type CisQuotationLike = {
    discountType?: string | null
    discount?: number | string | null | undefined
    tax?: number | string | null | undefined
    shipping?: number | string | null | undefined
    items: CisQuotationItemLike[]
}

export function toCisNum(v: unknown): number {
    if (typeof v === "number") return Number.isFinite(v) ? v : 0
    const cleaned = String(v ?? "").replace(/,/g, "").trim()
    const n = Number.parseFloat(cleaned)
    return Number.isFinite(n) ? n : 0
}

/**
 * Resolves the nominal tax amount for a One Chitra quotation.
 *
 * One Chitra web UI (`quotation-table.tsx`) stores `quotations.tax` as a nominal
 * currency amount (e.g. 4,400,000.00), NOT as a percentage (11).
 * Previously, CIS API endpoints treated `quotations.tax` as a percentage and
 * multiplied `afterDisc * (tax / 100)`, inflating totals by orders of magnitude.
 *
 * For backward compatibility with any legacy rows created via CIS mobile POST
 * (which previously stored `11.00` as a raw percentage), a tiny header tax
 * (`0 < rawTax <= 100`) that is less than 0.5% of `afterDisc` is interpreted as
 * a percentage; all other positive values are treated as nominal amounts.
 */
export function resolveCisTaxAmount(
    afterDisc: number,
    rawHeaderTax: number,
    itemTaxTotal: number,
): number {
    if (itemTaxTotal > 0) return itemTaxTotal
    if (rawHeaderTax <= 0) return 0
    if (afterDisc > 0 && rawHeaderTax <= 100 && rawHeaderTax < afterDisc * 0.005) {
        return afterDisc * (rawHeaderTax / 100)
    }
    return rawHeaderTax
}

export function calcCisQuotationGrandTotal(q: CisQuotationLike): {
    subtotal: number
    discountAmount: number
    afterDiscount: number
    taxAmount: number
    shippingAmount: number
    grandTotal: number
} {
    const subtotal = q.items.reduce(
        (s, it) => s + Math.max(0, toCisNum(it.quantity) * toCisNum(it.unitPrice) - toCisNum(it.discount)),
        0,
    )
    const itemTaxTotal = q.items.reduce((s, it) => s + Math.max(0, toCisNum(it.tax)), 0)
    const rawDisc = toCisNum(q.discount)
    const discountAmount = q.discountType === "percentage" ? subtotal * (rawDisc / 100) : rawDisc
    const afterDiscount = Math.max(0, subtotal - discountAmount)
    const taxAmount = resolveCisTaxAmount(afterDiscount, Math.max(0, toCisNum(q.tax)), itemTaxTotal)
    const shippingAmount = Math.max(0, toCisNum(q.shipping))
    const grandTotal = Math.max(0, afterDiscount + taxAmount + shippingAmount)
    return { subtotal, discountAmount, afterDiscount, taxAmount, shippingAmount, grandTotal }
}

/**
 * Converts a header tax sent from CIS mobile POST /quotations into the nominal
 * amount stored in One Chitra's `quotations.tax` column.
 */
export function normalizeCisHeaderTaxForStorage(afterDiscount: number, headerTax: number): number {
    if (headerTax <= 0) return 0
    if (headerTax <= 100) return Math.max(0, afterDiscount) * (headerTax / 100)
    return headerTax
}

export type SalesOrderCurrency = "IDR" | "USD"

export function normalizeSalesOrderCurrency(
    value?: string | null,
    fallback?: string | null
): SalesOrderCurrency {
    const primary = value?.trim().toUpperCase()
    if (primary === "USD" || primary === "IDR") {
        return primary
    }

    const secondary = fallback?.trim().toUpperCase()
    if (secondary === "USD" || secondary === "IDR") {
        return secondary
    }

    return "IDR"
}

export function getSalesOrderCurrencySymbol(
    currency?: string | null,
    fallback?: string | null
): "Rp" | "$" {
    return normalizeSalesOrderCurrency(currency, fallback) === "USD" ? "$" : "Rp"
}

export function getSalesOrderCurrencyStep(
    currency?: string | null,
    fallback?: string | null
): string {
    return normalizeSalesOrderCurrency(currency, fallback) === "USD" ? "0.01" : "1"
}

export function formatSalesOrderCurrency(
    value: number,
    currency?: string | null,
    options?: {
        fallback?: string | null
        showSymbol?: boolean
    }
): string {
    const normalized = normalizeSalesOrderCurrency(currency, options?.fallback)
    const showSymbol = options?.showSymbol !== false
    const safeValue = Number.isFinite(value) ? value : 0

    if (normalized === "USD") {
        if (!showSymbol) {
            return new Intl.NumberFormat("en-US", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
            }).format(safeValue)
        }

        return new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: "USD",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(safeValue)
    }

    if (!showSymbol) {
        return new Intl.NumberFormat("id-ID", {
            minimumFractionDigits: 0,
            maximumFractionDigits: 0,
        }).format(safeValue)
    }

    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(safeValue)
}

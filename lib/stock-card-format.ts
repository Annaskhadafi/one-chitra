export function formatStockCardMovementType(type: string | null | undefined, direction: "IN" | "OUT"): string {
    if (!type) return direction === "IN" ? "Barang Masuk" : "Barang Keluar"

    const normalized = type.trim().toUpperCase().replace(/[\s-]+/g, "_")
    if (
        normalized === "MANUAL_ADJUSTMENT" ||
        normalized === "AUDIT_ADJUSTMENT" ||
        normalized === "ADJUSTMENT"
    ) {
        return direction === "IN" ? "Barang Masuk" : "Barang Keluar"
    }

    return type
}

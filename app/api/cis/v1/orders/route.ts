import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { findOrders } from "@/lib/cis/queries"

export const dynamic = "force-dynamic"

// Nomor dikirim lewat ?no= karena nomor PO pelanggan sering memuat garis miring.
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "sales-orders")
    const number = url.searchParams.get("no")?.trim() ?? ""
    if (!number || number.length > 100) throw new CisError(400, "Nomor SO atau PO wajib diisi")
    const orders = await findOrders(number)
    if (orders.length === 0) throw new CisError(404, "Sales order tidak ditemukan")
    return { orders }
})

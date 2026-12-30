import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { searchStock } from "@/lib/cis/queries"

export const dynamic = "force-dynamic"

export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "stocks")
    const query = url.searchParams.get("q")?.trim() ?? ""
    if (query.length < 2 || query.length > 100) throw new CisError(400, "Kata kunci minimal 2 huruf")
    return { items: await searchStock(user.id, query) }
})

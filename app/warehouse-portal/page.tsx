import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { auth } from "@/lib/auth"
import { getAuditStockCatalog } from "@/lib/stock-card-audit"
import { isWarehousePortalHost } from "@/lib/warehouse-host"
import { getWarehousePortalContext } from "@/lib/warehouse-tenant"
import { WarehousePortalClient } from "./_components/warehouse-portal-client"

export const dynamic = "force-dynamic"

export default async function WarehousePortalPage() {
    const reqHeaders = await headers()
    const rawHost = reqHeaders.get("x-forwarded-host") ?? reqHeaders.get("host")
    const loginPath = isWarehousePortalHost(rawHost) ? "/login" : "/warehouse-portal/login"

    const session = await auth.api.getSession({
        headers: reqHeaders,
    })

    if (!session?.user?.id) {
        redirect(loginPath)
    }

    const ctx = await getWarehousePortalContext(session.user.id)
    if (!ctx || !ctx.activeTenant) {
        redirect(loginPath)
    }

    const warehouseFilter =
        (ctx.isGlobalAdmin || ctx.activeTenant.id === 0) && ctx.activeTenant.warehouseIds.length === 0
            ? null
            : ctx.activeTenant.warehouseIds

    const items = await getAuditStockCatalog(warehouseFilter)

    return <WarehousePortalClient initialContext={ctx} initialItems={items} />
}

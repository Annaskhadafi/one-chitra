const DEFAULT_WAREHOUSE_HOSTS = ["warehouse.chitraparatama.com", "warehouse.localhost"]

export function normalizeRequestHost(rawHost: string | null | undefined): string {
    if (!rawHost) return ""
    return rawHost.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "")
}

export function isWarehousePortalHost(rawHost: string | null | undefined): boolean {
    const hostname = normalizeRequestHost(rawHost)
    if (!hostname) return false

    const extraHosts = (process.env.WAREHOUSE_PORTAL_HOSTS || "")
        .split(",")
        .map((item) => normalizeRequestHost(item))
        .filter(Boolean)

    return DEFAULT_WAREHOUSE_HOSTS.includes(hostname) || extraHosts.includes(hostname)
}

export type WarehouseRouteDecision =
    | { type: "next"; requiresAuth?: boolean; loginPath?: string }
    | { type: "rewrite"; target: string; requiresAuth?: boolean; loginPath?: string }
    | { type: "redirect"; target: string }

const WAREHOUSE_PASSTHROUGH_PREFIXES = [
    "/_next",
    "/favicon",
    "/logo",
    "/public",
    "/brand",
    "/manifest.webmanifest",
    "/sw.js",
    "/robots.txt",
    "/api/",
    "/stock-card",
    "/print/stock-card",
]

export function resolveWarehouseHostRoute(rawHost: string | null | undefined, pathname: string): WarehouseRouteDecision | null {
    const isWarehouseHost = isWarehousePortalHost(rawHost)

    if (!isWarehouseHost) {
        const hostname = normalizeRequestHost(rawHost)
        const isLocalDev = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1"

        if (!isLocalDev && pathname.startsWith("/warehouse-portal")) {
            const subPath = pathname === "/warehouse-portal/login" ? "/login" : "/"
            return { type: "redirect", target: `https://warehouse.chitraparatama.com${subPath}` }
        }

        if (pathname === "/warehouse-portal/login") {
            return { type: "next" }
        }
        if (pathname.startsWith("/warehouse-portal")) {
            return { type: "next", requiresAuth: true, loginPath: "/warehouse-portal/login" }
        }
        return null
    }

    if (WAREHOUSE_PASSTHROUGH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(prefix))) {
        return { type: "next" }
    }

    if (pathname.startsWith("/dashboard")) {
        return { type: "redirect", target: "/" }
    }

    if (pathname === "/sign-in" || pathname === "/sign-up") {
        return { type: "redirect", target: "/login" }
    }

    if (pathname === "/login" || pathname === "/warehouse-portal/login") {
        return { type: "rewrite", target: "/warehouse-portal/login" }
    }

    if (pathname === "/") {
        return { type: "rewrite", target: "/warehouse-portal", requiresAuth: true, loginPath: "/login" }
    }

    if (pathname.startsWith("/warehouse-portal")) {
        return { type: "next", requiresAuth: true, loginPath: "/login" }
    }

    return { type: "redirect", target: "/" }
}

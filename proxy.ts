import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { betterFetch } from "@better-fetch/fetch"
import { resolveWarehouseHostRoute } from "@/lib/warehouse-host"

type Session = {
    user: {
        id: string
        email: string
        name: string
        role?: string
    }
    session: {
        id: string
        expiresAt: string
    }
}

const PUBLIC_ROUTES = ["/sign-in", "/sign-up", "/api/auth", "/api/health"]
const PUBLIC_PREFIXES = ["/_next", "/favicon", "/logo", "/public", "/brand"]

function isPublicRoute(pathname: string): boolean {
    if (PUBLIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) return true
    if (PUBLIC_ROUTES.some((route) => pathname === route || pathname.startsWith(route + "/"))) return true
    return false
}

async function hasActiveSession(request: NextRequest, cookieHeader: string): Promise<boolean> {
    const hasAuthCookies = request.cookies.getAll().some(({ name }) =>
        name.includes("better-auth") ||
        name.endsWith("session_token") ||
        name.endsWith("session_data"),
    )

    try {
        const port = process.env.PORT ?? "3000"
        const internalBaseURL = process.env.INTERNAL_URL ?? `http://127.0.0.1:${port}`

        const { data: session } = await betterFetch<Session>("/api/auth/get-session", {
            baseURL: internalBaseURL,
            headers: {
                cookie: cookieHeader,
            },
        })

        if (session?.user?.id) {
            return true
        }

        return hasAuthCookies
    } catch (err) {
        console.error("[proxy] Session check failed:", err)
        return hasAuthCookies
    }
}

export async function proxy(request: NextRequest) {
    const { pathname } = request.nextUrl
    const cookieHeader = request.headers.get("cookie") ?? ""
    const rawHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host")

    const warehouseDecision = resolveWarehouseHostRoute(rawHost, pathname)
    if (warehouseDecision) {
        if (warehouseDecision.type === "redirect") {
            return NextResponse.redirect(new URL(warehouseDecision.target, request.url))
        }

        const forwardedHeaders = new Headers(request.headers)
        forwardedHeaders.set("x-pathname", pathname)

        if (warehouseDecision.requiresAuth) {
            const authenticated = await hasActiveSession(request, cookieHeader)
            if (!authenticated) {
                const loginUrl = new URL(warehouseDecision.loginPath || "/login", request.url)
                loginUrl.searchParams.set("callbackUrl", pathname)
                return NextResponse.redirect(loginUrl)
            }
        }

        if (warehouseDecision.type === "rewrite") {
            const rewriteUrl = request.nextUrl.clone()
            rewriteUrl.pathname = warehouseDecision.target
            return NextResponse.rewrite(rewriteUrl, {
                request: { headers: forwardedHeaders },
            })
        }

        return NextResponse.next({
            request: { headers: forwardedHeaders },
        })
    }

    if (isPublicRoute(pathname)) {
        return NextResponse.next()
    }

    if (!pathname.startsWith("/dashboard")) {
        return NextResponse.next()
    }

    const forwardedHeaders = new Headers(request.headers)
    forwardedHeaders.set("x-pathname", pathname)

    const authenticated = await hasActiveSession(request, cookieHeader)
    if (!authenticated) {
        const signInUrl = new URL("/sign-in", request.url)
        signInUrl.searchParams.set("callbackUrl", pathname)
        return NextResponse.redirect(signInUrl)
    }

    return NextResponse.next({
        request: {
            headers: forwardedHeaders,
        },
    })
}

export const config = {
    matcher: [
        "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
    ],
}

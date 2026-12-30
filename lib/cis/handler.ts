import { findCisUser, type CisUser } from "@/lib/cis/identity"
import { cisSecret, verifyCisToken } from "@/lib/cis/service-token"
import { checkPermission } from "@/lib/rbac"

export class CisError extends Error {
    constructor(readonly status: number, message: string) {
        super(message)
    }
}

function reply(body: unknown, status = 200) {
    return Response.json(body, { status, headers: { "cache-control": "no-store" } })
}

/** Hak akses mengikuti RBAC ONE-CHITRA milik pengguna itu sendiri. */
export async function requirePermission(user: CisUser, resource: string) {
    try {
        const session = { user: { id: user.id } } as Parameters<typeof checkPermission>[2]
        await checkPermission(resource, "view", session)
    } catch (error) {
        const message = error instanceof Error ? error.message : ""
        if (message.startsWith("Permission denied") || message === "User has no assigned role") {
            throw new CisError(403, `Akun Anda belum punya akses ${resource} di ONE-CHITRA`)
        }
        throw error
    }
}

/** Semua rute /api/cis/v1 lewat sini: periksa token, petakan ke akun, lalu catat aksesnya. */
export function cisRoute(handle: (user: CisUser, url: URL) => Promise<unknown>) {
    return async (request: Request) => {
        const url = new URL(request.url)
        const secret = cisSecret()
        if (!secret) return reply({ error: "API CIS belum diaktifkan" }, 503)

        const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
        const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
        if (!email) return reply({ error: "Token layanan tidak sah" }, 401)

        let userId = "-"
        let status = 200
        try {
            const user = await findCisUser(email)
            if (!user) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")
            userId = user.id
            return reply(await handle(user, url))
        } catch (error) {
            if (error instanceof CisError) {
                status = error.status
                return reply({ error: error.message }, status)
            }
            status = 500
            console.error("[cis]", url.pathname, error)
            return reply({ error: "Data ONE-CHITRA gagal dibaca" }, status)
        } finally {
            console.info(`[cis] GET ${url.pathname} user=${userId} status=${status}`)
        }
    }
}

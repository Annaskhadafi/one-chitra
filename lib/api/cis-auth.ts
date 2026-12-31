import { createHmac, timingSafeEqual } from "node:crypto"
import { NextResponse } from "next/server"
import { eq, sql } from "drizzle-orm"
import { db } from "@/db"
import { user } from "@/db/schema/auth"

export type CisUser = {
    id: string
    email: string
    name: string
    role: string
    department: string | null
    jobTitle: string | null
}

export type CisAuthResult =
    | { ok: true; user: CisUser }
    | { ok: false; response: NextResponse }

type JwtHeader = { alg?: string; typ?: string }
type JwtPayload = { iss?: string; aud?: string; email?: string; iat?: number; exp?: number }

function decodeBase64UrlJson<T>(segment: string): T | null {
    try {
        return JSON.parse(Buffer.from(segment, "base64url").toString("utf8")) as T
    } catch {
        return null
    }
}

/**
 * Verifies short-lived HS256 service JWTs signed by CIS Gateway (`chitra/upstream.ts`)
 * and maps `payload.email` to an active user in one-chitra.
 * Zero fallback secret: fails closed (503) if CIS_ONECHITRA_SECRET is not configured.
 */
export async function requireCisUser(request: Request): Promise<CisAuthResult> {
    const secret = process.env.CIS_ONECHITRA_SECRET?.trim()
    if (!secret || secret.length < 32) {
        return {
            ok: false,
            response: NextResponse.json({ error: "CIS_ONECHITRA_SECRET belum diatur di one-chitra" }, { status: 503 }),
        }
    }

    const authHeader = request.headers.get("authorization") || ""
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : ""
    const parts = token.split(".")
    if (parts.length !== 3) {
        return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
    }

    const [headerB64, payloadB64, signatureB64] = parts
    const expectedSig = createHmac("sha256", secret).update(`${headerB64}.${payloadB64}`).digest("base64url")
    const a = Buffer.from(signatureB64)
    const b = Buffer.from(expectedSig)
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
        return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
    }

    const header = decodeBase64UrlJson<JwtHeader>(headerB64)
    const payload = decodeBase64UrlJson<JwtPayload>(payloadB64)
    const now = Math.floor(Date.now() / 1000)
    if (
        !header ||
        header.alg !== "HS256" ||
        !payload ||
        payload.iss !== "cis-gateway" ||
        payload.aud !== "one-chitra" ||
        typeof payload.email !== "string" ||
        typeof payload.exp !== "number" ||
        payload.exp < now
    ) {
        return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) }
    }

    const normalizedEmail = payload.email.trim().toLowerCase()
    const [found] = await db
        .select({
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role,
            department: user.department,
            jobTitle: user.jobTitle,
            banned: user.banned,
        })
        .from(user)
        .where(sql`LOWER(TRIM(${user.email})) = ${normalizedEmail}`)
        .limit(1)

    if (!found) {
        return {
            ok: false,
            response: NextResponse.json({ error: "Akun belum terdaftar di one-chitra" }, { status: 403 }),
        }
    }
    if (found.banned) {
        return {
            ok: false,
            response: NextResponse.json({ error: "Akun Anda dinonaktifkan di one-chitra" }, { status: 403 }),
        }
    }

    return {
        ok: true,
        user: {
            id: found.id,
            email: found.email,
            name: found.name,
            role: found.role,
            department: found.department,
            jobTitle: found.jobTitle,
        },
    }
}

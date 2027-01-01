import { createHmac, timingSafeEqual } from "node:crypto"

// Token layanan dari gateway CIS: JWT HS256 berumur pendek yang memuat email pengguna.
const MIN_SECRET_LENGTH = 32
const MAX_LIFETIME_SECONDS = 120
const CLOCK_SKEW_SECONDS = 60

/** Rahasia bersama dengan gateway CIS. Null berarti API CIS dimatikan. */
export function cisSecret(env: NodeJS.ProcessEnv = process.env): string | null {
    const secret = env.CIS_SERVICE_SECRET ?? ""
    return secret.length >= MIN_SECRET_LENGTH ? secret : null
}

function decode(part: string): Record<string, unknown> {
    return JSON.parse(Buffer.from(part, "base64url").toString("utf8"))
}

/** Mengembalikan email di dalam token, atau null bila token tidak sah. */
export function verifyCisToken(token: string, secret: string, audience: string, nowMs = Date.now()): string | null {
    const parts = token.split(".")
    if (parts.length !== 3) return null
    const [header, payload, signature] = parts

    const expected = Buffer.from(createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url"))
    const received = Buffer.from(signature)
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null

    try {
        const claims = decode(payload)
        const { iss, aud, iat, exp, email } = claims
        if (decode(header).alg !== "HS256" || iss !== "cis-gateway" || aud !== audience) return null
        if (typeof iat !== "number" || typeof exp !== "number") return null
        const now = Math.floor(nowMs / 1000)
        if (exp <= now || iat > now + CLOCK_SKEW_SECONDS || exp - iat > MAX_LIFETIME_SECONDS) return null
        if (typeof email !== "string" || !email.includes("@")) return null
        return email.trim().toLowerCase()
    } catch {
        return null
    }
}

function uploadSignature(filename: string, secret: string): string {
    return createHmac("sha256", secret).update(`cis-upload:${filename}`).digest("base64url")
}

/** Verifies an HMAC signature attached to a CIS-issued /api/uploads/<filename>?sig=... URL. */
export function verifyCisUploadSignature(
    filename: string,
    sig: string | null | undefined,
    env: NodeJS.ProcessEnv = process.env,
): boolean {
    const secret = cisSecret(env)
    if (!secret || !filename || !sig) return false
    const expected = Buffer.from(uploadSignature(filename, secret))
    const received = Buffer.from(sig)
    if (received.length !== expected.length) return false
    return timingSafeEqual(expected, received)
}

/** Signs /api/uploads/<filename> URLs with a deterministic HMAC so mobile <Image> and downloads work without web cookies. */
export function signCisUploadUrl(rawUrl: string, env: NodeJS.ProcessEnv = process.env): string {
    const secret = cisSecret(env)
    if (!secret || !rawUrl || rawUrl.startsWith("data:")) return rawUrl
    try {
        const parsed = new URL(rawUrl)
        const match = parsed.pathname.match(/^\/api\/uploads\/([^/]+)$/)
        if (!match?.[1]) return rawUrl
        const filename = decodeURIComponent(match[1])
        parsed.searchParams.set("sig", uploadSignature(filename, secret))
        return parsed.toString()
    } catch {
        return rawUrl
    }
}


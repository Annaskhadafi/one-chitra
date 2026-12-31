import { sql } from "drizzle-orm"

import { db } from "@/db"
import { user } from "@/db/schema"

export type CisUser = { id: string; email: string; name: string; role: string }

/**
 * Akun aktif ONE-CHITRA dengan email yang sama dengan email login HERO/CIS (case-insensitive & trimmed).
 * Role & hak akses RBAC selalu mengikuti akun email tersebut di ONE-CHITRA.
 */
export async function findCisUser(email: string): Promise<CisUser | null> {
    const normalized = email.trim().toLowerCase()
    if (!normalized) return null
    const rows = await db
        .select({ id: user.id, email: user.email, name: user.name, role: user.role, banned: user.banned, banExpires: user.banExpires })
        .from(user)
        .where(sql`lower(trim(${user.email})) = ${normalized}`)
        .limit(2)
    if (rows.length !== 1) return null
    const [found] = rows
    if (found.banned && (!found.banExpires || found.banExpires > new Date())) return null
    return { id: found.id, email: found.email, name: found.name, role: found.role }
}
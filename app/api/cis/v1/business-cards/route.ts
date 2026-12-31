import { desc, eq, ilike, or } from "drizzle-orm"
import { db } from "@/db"
import { businessCards } from "@/db/schema/business-cards"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { findCisUser } from "@/lib/cis/identity"
import { cisSecret, verifyCisToken } from "@/lib/cis/service-token"
import { checkPermission } from "@/lib/rbac"

export const dynamic = "force-dynamic"

async function authCis(request: Request, action: "create" | "delete") {
    const secret = cisSecret()
    if (!secret) throw new CisError(503, "API CIS belum diaktifkan")

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
    const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
    if (!email) throw new CisError(401, "Token layanan tidak sah")

    const user = await findCisUser(email)
    if (!user) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")

    try {
        const session = { user: { id: user.id } } as Parameters<typeof checkPermission>[2]
        await checkPermission("business-cards", action, session)
    } catch (err) {
        const msg = err instanceof Error ? err.message : ""
        // Allow sales reps who have quotation create access if business-cards RBAC isn't synced yet
        if (msg.startsWith("Permission denied") || msg === "User has no assigned role") {
            const session = { user: { id: user.id } } as Parameters<typeof checkPermission>[2]
            try {
                await checkPermission("quotations", "create", session)
            } catch {
                throw new CisError(403, "Akun Anda belum punya izin mengelola Kartu Nama di ONE-CHITRA")
            }
        } else {
            throw err
        }
    }
    return user
}

export const GET = cisRoute(async (user, url) => {
    try {
        await requirePermission(user, "business-cards")
    } catch {
        await requirePermission(user, "quotations")
    }

    const q = url.searchParams.get("q")?.trim() ?? ""
    if (q.length > 120) throw new CisError(400, "Kata kunci terlalu panjang")

    const rows = q
        ? await db
              .select()
              .from(businessCards)
              .where(
                  or(
                      ilike(businessCards.name, `%${q}%`),
                      ilike(businessCards.company, `%${q}%`),
                      ilike(businessCards.jobTitle, `%${q}%`),
                      ilike(businessCards.phone, `%${q}%`),
                      ilike(businessCards.email, `%${q}%`),
                      ilike(businessCards.businessCategory, `%${q}%`),
                  ),
              )
              .orderBy(desc(businessCards.createdAt), desc(businessCards.id))
              .limit(300)
        : await db
              .select()
              .from(businessCards)
              .orderBy(desc(businessCards.createdAt), desc(businessCards.id))
              .limit(300)

    return {
        items: rows.map((r) => ({
            id: r.id,
            name: r.name,
            company: r.company ?? "",
            jobTitle: r.jobTitle ?? "",
            phone: r.phone ?? "",
            email: r.email ?? "",
            address: r.address ?? "",
            businessCategory: r.businessCategory ?? "",
            imageUrl: r.imageUrl ?? null,
            createdAt: r.createdAt?.toISOString() ?? null,
        })),
        updatedAt: new Date().toISOString(),
    }
})

type CreateBody = {
    name?: string
    company?: string
    jobTitle?: string
    phone?: string
    email?: string
    address?: string
    businessCategory?: string
    imageUrl?: string | null
}

export async function POST(request: Request) {
    try {
        await authCis(request, "create")
        const body = (await request.json().catch(() => null)) as CreateBody | null
        const name = (body?.name ?? "").trim()
        if (!name) throw new CisError(400, "Nama kontak wajib diisi")

        const [created] = await db
            .insert(businessCards)
            .values({
                name: name.slice(0, 255),
                company: (body?.company ?? "").trim().slice(0, 255) || null,
                jobTitle: (body?.jobTitle ?? "").trim().slice(0, 255) || null,
                phone: (body?.phone ?? "").trim().slice(0, 255) || null,
                email: (body?.email ?? "").trim().slice(0, 255) || null,
                address: (body?.address ?? "").trim() || null,
                businessCategory: (body?.businessCategory ?? "").trim().slice(0, 255) || null,
                imageUrl: (body?.imageUrl ?? "").trim().slice(0, 500) || null,
            })
            .returning()

        return Response.json(
            {
                success: true,
                item: {
                    id: created.id,
                    name: created.name,
                    company: created.company ?? "",
                    jobTitle: created.jobTitle ?? "",
                    phone: created.phone ?? "",
                    email: created.email ?? "",
                    address: created.address ?? "",
                    businessCategory: created.businessCategory ?? "",
                    imageUrl: created.imageUrl ?? null,
                    createdAt: created.createdAt?.toISOString() ?? null,
                },
            },
            { status: 201 },
        )
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/business-cards POST]", error)
        return Response.json({ error: "Gagal menyimpan Kartu Nama" }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        await authCis(request, "delete")
        const url = new URL(request.url)
        const id = Number.parseInt(url.searchParams.get("id") ?? "", 10)
        if (!Number.isInteger(id) || id <= 0) throw new CisError(400, "ID kartu nama tidak valid")

        const [deleted] = await db.delete(businessCards).where(eq(businessCards.id, id)).returning({ id: businessCards.id })
        if (!deleted) throw new CisError(404, "Kartu nama tidak ditemukan")

        return Response.json({ success: true, id: deleted.id })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/business-cards DELETE]", error)
        return Response.json({ error: "Gagal menghapus Kartu Nama" }, { status: 500 })
    }
}

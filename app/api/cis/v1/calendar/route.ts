import { and, asc, eq, gte, ilike, lte, or, type SQL } from "drizzle-orm"
import { db } from "@/db"
import { user } from "@/db/schema/auth"
import { calendarEvents } from "@/db/schema/calendar-events"
import { customers } from "@/db/schema/customers"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { findCisUser } from "@/lib/cis/identity"
import { cisSecret, verifyCisToken } from "@/lib/cis/service-token"
import { checkPermission } from "@/lib/rbac"

export const dynamic = "force-dynamic"

async function authCis(request: Request, action: "create" | "edit" | "delete") {
    const secret = cisSecret()
    if (!secret) throw new CisError(503, "API CIS belum diaktifkan")

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
    const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
    if (!email) throw new CisError(401, "Token layanan tidak sah")

    const cisUser = await findCisUser(email)
    if (!cisUser) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")

    try {
        const session = { user: { id: cisUser.id } } as Parameters<typeof checkPermission>[2]
        await checkPermission("calendar", action, session)
    } catch (err) {
        const msg = err instanceof Error ? err.message : ""
        if (msg.startsWith("Permission denied") || msg === "User has no assigned role") {
            const session = { user: { id: cisUser.id } } as Parameters<typeof checkPermission>[2]
            try {
                await checkPermission("quotations", "view", session)
            } catch {
                throw new CisError(403, "Akun Anda belum punya izin mengelola Kalender di ONE-CHITRA")
            }
        } else {
            throw err
        }
    }
    return cisUser
}

function parseDate(raw: unknown): Date | null {
    if (!raw || typeof raw !== "string") return null
    const d = new Date(raw.trim())
    return Number.isNaN(d.getTime()) ? null : d
}

export const GET = cisRoute(async (cisUser, url) => {
    try {
        await requirePermission(cisUser, "calendar")
    } catch {
        await requirePermission(cisUser, "quotations")
    }

    const fromParam = url.searchParams.get("from")?.trim() ?? ""
    const toParam = url.searchParams.get("to")?.trim() ?? ""
    const typeParam = url.searchParams.get("type")?.trim().toLowerCase() ?? ""
    const q = url.searchParams.get("q")?.trim() ?? ""

    const clauses: Array<SQL | undefined> = []
    const fromDate = fromParam ? parseDate(fromParam) : null
    const toDate = toParam ? parseDate(toParam) : null
    if (fromDate) clauses.push(gte(calendarEvents.startDate, fromDate))
    if (toDate) clauses.push(lte(calendarEvents.startDate, toDate))
    if (typeParam === "marketing" || typeParam === "reminder") {
        clauses.push(eq(calendarEvents.type, typeParam))
    }
    if (q) {
        clauses.push(or(ilike(calendarEvents.title, `%${q}%`), ilike(calendarEvents.description, `%${q}%`)))
    }

    const rows = await db
        .select({
            id: calendarEvents.id,
            title: calendarEvents.title,
            description: calendarEvents.description,
            startDate: calendarEvents.startDate,
            endDate: calendarEvents.endDate,
            allDay: calendarEvents.allDay,
            type: calendarEvents.type,
            color: calendarEvents.color,
            relatedCustomerId: calendarEvents.relatedCustomerId,
            customerName: customers.name,
            emailReminderAt: calendarEvents.emailReminderAt,
            emailReminderTo: calendarEvents.emailReminderTo,
            createdBy: calendarEvents.createdBy,
            creatorName: user.name,
        })
        .from(calendarEvents)
        .leftJoin(customers, eq(calendarEvents.relatedCustomerId, customers.id))
        .leftJoin(user, eq(calendarEvents.createdBy, user.id))
        .where(clauses.length ? and(...clauses) : undefined)
        .orderBy(asc(calendarEvents.startDate))
        .limit(300)

    return {
        items: rows.map((r) => ({
            id: r.id,
            title: r.title,
            description: r.description ?? "",
            startDate: r.startDate.toISOString(),
            endDate: r.endDate?.toISOString() ?? null,
            allDay: Boolean(r.allDay),
            type: r.type,
            color: r.color ?? "#3b82f6",
            relatedCustomerId: r.relatedCustomerId,
            customerName: r.customerName ?? "",
            emailReminderAt: r.emailReminderAt?.toISOString() ?? null,
            emailReminderTo: r.emailReminderTo ?? "",
            createdBy: r.createdBy,
            creatorName: r.creatorName ?? "",
            isMine: r.createdBy === cisUser.id,
        })),
        currentUserEmail: cisUser.email,
        updatedAt: new Date().toISOString(),
    }
})

type EventBody = {
    id?: number
    title?: string
    description?: string
    startDate?: string
    endDate?: string | null
    allDay?: boolean
    type?: "marketing" | "reminder"
    color?: string
    relatedCustomerId?: number | null
    emailReminderAt?: string | null
    emailReminderTo?: string | null
}

export async function POST(request: Request) {
    try {
        const cisUser = await authCis(request, "create")
        const body = (await request.json().catch(() => null)) as EventBody | null
        const title = (body?.title ?? "").trim()
        if (!title) throw new CisError(400, "Judul agenda wajib diisi")
        const startDate = parseDate(body?.startDate)
        if (!startDate) throw new CisError(400, "Tanggal mulai tidak valid")
        const endDate = body?.endDate ? parseDate(body.endDate) : null
        const type = body?.type === "reminder" ? "reminder" : "marketing"
        const emailReminderAt = body?.emailReminderAt ? parseDate(body.emailReminderAt) : null
        const relatedCustomerId =
            body?.relatedCustomerId && Number.isInteger(body.relatedCustomerId) && body.relatedCustomerId > 0
                ? body.relatedCustomerId
                : null

        const [created] = await db
            .insert(calendarEvents)
            .values({
                title: title.slice(0, 255),
                description: (body?.description ?? "").trim() || null,
                startDate,
                endDate,
                allDay: Boolean(body?.allDay),
                type,
                color: (body?.color ?? (type === "reminder" ? "#f59e0b" : "#3b82f6")).slice(0, 20),
                relatedCustomerId,
                emailReminderAt,
                emailReminderTo: emailReminderAt ? (body?.emailReminderTo ?? cisUser.email).trim().slice(0, 255) : null,
                createdBy: cisUser.id,
            })
            .returning()

        return Response.json({ success: true, id: created.id }, { status: 201 })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/calendar POST]", error)
        return Response.json({ error: "Gagal menyimpan agenda" }, { status: 500 })
    }
}

export async function PATCH(request: Request) {
    try {
        const cisUser = await authCis(request, "edit")
        const body = (await request.json().catch(() => null)) as EventBody | null
        const id = body?.id
        if (!id || !Number.isInteger(id) || id <= 0) throw new CisError(400, "ID agenda tidak valid")

        const [existing] = await db.select().from(calendarEvents).where(eq(calendarEvents.id, id)).limit(1)
        if (!existing) throw new CisError(404, "Agenda tidak ditemukan")

        const patch: Partial<typeof calendarEvents.$inferInsert> = { updatedAt: new Date() }
        if (body.title !== undefined) {
            const t = body.title.trim()
            if (!t) throw new CisError(400, "Judul agenda tidak boleh kosong")
            patch.title = t.slice(0, 255)
        }
        if (body.description !== undefined) patch.description = body.description.trim() || null
        if (body.startDate !== undefined) {
            const sd = parseDate(body.startDate)
            if (!sd) throw new CisError(400, "Tanggal mulai tidak valid")
            patch.startDate = sd
        }
        if (body.endDate !== undefined) patch.endDate = body.endDate ? parseDate(body.endDate) : null
        if (body.allDay !== undefined) patch.allDay = Boolean(body.allDay)
        if (body.type === "marketing" || body.type === "reminder") patch.type = body.type
        if (body.color !== undefined) patch.color = body.color.slice(0, 20)
        if (body.relatedCustomerId !== undefined) {
            patch.relatedCustomerId =
                body.relatedCustomerId && Number.isInteger(body.relatedCustomerId) && body.relatedCustomerId > 0
                    ? body.relatedCustomerId
                    : null
        }
        if (body.emailReminderAt !== undefined) {
            const er = body.emailReminderAt ? parseDate(body.emailReminderAt) : null
            patch.emailReminderAt = er
            patch.emailReminderSent = false
            patch.emailReminderTo = er ? (body.emailReminderTo ?? cisUser.email).trim().slice(0, 255) : null
        }

        await db.update(calendarEvents).set(patch).where(eq(calendarEvents.id, id))
        return Response.json({ success: true, id })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/calendar PATCH]", error)
        return Response.json({ error: "Gagal memperbarui agenda" }, { status: 500 })
    }
}

export async function DELETE(request: Request) {
    try {
        await authCis(request, "delete")
        const url = new URL(request.url)
        const id = Number.parseInt(url.searchParams.get("id") ?? "", 10)
        if (!Number.isInteger(id) || id <= 0) throw new CisError(400, "ID agenda tidak valid")

        const [deleted] = await db.delete(calendarEvents).where(eq(calendarEvents.id, id)).returning({ id: calendarEvents.id })
        if (!deleted) throw new CisError(404, "Agenda tidak ditemukan")

        return Response.json({ success: true, id: deleted.id })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/calendar DELETE]", error)
        return Response.json({ error: "Gagal menghapus agenda" }, { status: 500 })
    }
}

import { NextRequest, NextResponse } from "next/server"
import { headers } from "next/headers"
import { auth } from "@/lib/auth"
import { db } from "@/db"
import { userPageVisits } from "@/db/schema/user-page-visits"
import { session as sessionTable } from "@/db/schema/auth"
import { and, desc, eq, gte } from "drizzle-orm"

export async function POST(req: NextRequest) {
    try {
        const reqHeaders = await headers()
        const sessionData = await auth.api.getSession({ headers: reqHeaders })
        if (!sessionData?.user?.id) {
            return NextResponse.json({ ok: false }, { status: 401 })
        }

        const body = await req.json().catch(() => null)
        const rawPath = typeof body?.path === "string" ? body.path.trim() : ""
        if (!rawPath || !rawPath.startsWith("/")) {
            return NextResponse.json({ ok: false, error: "Invalid path" }, { status: 400 })
        }

        const path = rawPath.slice(0, 500)
        const pageTitle =
            typeof body?.pageTitle === "string" && body.pageTitle.trim()
                ? body.pageTitle.trim().slice(0, 255)
                : null

        const sessionId =
            (sessionData as { session?: { id?: string } }).session?.id ?? null

        const forwardedFor = reqHeaders.get("x-forwarded-for")
        const ipAddress =
            (forwardedFor ? forwardedFor.split(",")[0]?.trim() : null) ||
            reqHeaders.get("x-real-ip") ||
            null
        const userAgent = reqHeaders.get("user-agent") || null

        const now = new Date()
        const dedupeSince = new Date(now.getTime() - 30 * 1000)

        const recent = await db
            .select({ id: userPageVisits.id })
            .from(userPageVisits)
            .where(
                and(
                    eq(userPageVisits.userId, sessionData.user.id),
                    eq(userPageVisits.path, path),
                    gte(userPageVisits.visitedAt, dedupeSince)
                )
            )
            .orderBy(desc(userPageVisits.visitedAt))
            .limit(1)

        if (recent.length > 0) {
            await db
                .update(userPageVisits)
                .set({
                    visitedAt: now,
                    pageTitle: pageTitle ?? undefined,
                })
                .where(eq(userPageVisits.id, recent[0].id))
        } else {
            await db.insert(userPageVisits).values({
                userId: sessionData.user.id,
                sessionId,
                path,
                pageTitle,
                ipAddress,
                userAgent,
                visitedAt: now,
            })
        }

        if (sessionId) {
            await db
                .update(sessionTable)
                .set({ updatedAt: now })
                .where(eq(sessionTable.id, sessionId))
                .catch(() => {})
        }

        return NextResponse.json({ ok: true })
    } catch (error) {
        console.error("[page-visit] failed:", error)
        return NextResponse.json({ ok: false }, { status: 500 })
    }
}

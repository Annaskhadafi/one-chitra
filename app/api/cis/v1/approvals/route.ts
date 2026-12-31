import { and, asc, desc, eq } from "drizzle-orm"
import { db } from "@/db"
import { quotationApprovalProgress } from "@/db/schema/approval-quotation-engine"
import { quotations } from "@/db/schema/quotations"
import { CisError, cisRoute } from "@/lib/cis/handler"
import { findCisUser } from "@/lib/cis/identity"
import { cisSecret, verifyCisToken } from "@/lib/cis/service-token"

export const dynamic = "force-dynamic"

const APP_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || "https://one.chitraparatama.com").replace(/\/+$/, "")

function toNum(v: unknown): number {
    const n = Number.parseFloat(String(v ?? "").replace(/,/g, "").trim())
    return Number.isFinite(n) ? n : 0
}

export const GET = cisRoute(async (user, url) => {
    const statusParam = url.searchParams.get("status")?.trim().toLowerCase() ?? "all"

    const rows = await db
        .select({
            progressId: quotationApprovalProgress.id,
            quotationId: quotationApprovalProgress.quotationId,
            stepOrder: quotationApprovalProgress.stepOrder,
            stepRole: quotationApprovalProgress.stepRole,
            stepLabel: quotationApprovalProgress.stepLabel,
            status: quotationApprovalProgress.status,
            actedAt: quotationApprovalProgress.actedAt,
            comment: quotationApprovalProgress.comment,
            requiredByMargin: quotationApprovalProgress.requiredByMargin,
            createdAt: quotationApprovalProgress.createdAt,
        })
        .from(quotationApprovalProgress)
        .where(
            statusParam === "pending"
                ? and(eq(quotationApprovalProgress.assignedUserId, user.id), eq(quotationApprovalProgress.status, "pending"))
                : eq(quotationApprovalProgress.assignedUserId, user.id),
        )
        .orderBy(desc(quotationApprovalProgress.createdAt), desc(quotationApprovalProgress.id))
        .limit(150)

    const qtIds = Array.from(new Set(rows.map((r) => r.quotationId)))
    const qtRows = qtIds.length
        ? await db.query.quotations.findMany({
              where: (q, { inArray }) => inArray(q.id, qtIds),
              with: {
                  customer: { columns: { name: true } },
                  salesPerson: { columns: { name: true, email: true } },
                  items: { columns: { quantity: true, unitPrice: true, discount: true } },
              },
          })
        : []

    const qtMap = new Map(
        qtRows.map((q) => {
            const subtotal = q.items.reduce((s, it) => s + Math.max(0, toNum(it.quantity) * toNum(it.unitPrice) - toNum(it.discount)), 0)
            const disc = q.discountType === "percentage" ? subtotal * (toNum(q.discount) / 100) : toNum(q.discount)
            const afterDisc = Math.max(0, subtotal - disc)
            const grandTotal = Math.max(0, afterDisc + afterDisc * (toNum(q.tax) / 100) + toNum(q.shipping))
            return [
                q.id,
                {
                    quotationNumber: q.quotationNumber ?? `QT-${q.id}`,
                    customerName: q.customer?.name ?? "-",
                    salesName: q.salesPerson?.name || q.salesPerson?.email || "",
                    subject: q.subject ?? "",
                    currency: q.currency ?? "IDR",
                    quotationStatus: q.status ?? "draft",
                    itemCount: q.items.length,
                    grandTotal,
                },
            ]
        }),
    )

    const items = rows.map((r) => {
        const q = qtMap.get(r.quotationId)
        return {
            progressId: r.progressId,
            quotationId: r.quotationId,
            quotationNumber: q?.quotationNumber ?? `QT-${r.quotationId}`,
            customerName: q?.customerName ?? "-",
            salesName: q?.salesName ?? "",
            subject: q?.subject ?? "",
            currency: q?.currency ?? "IDR",
            grandTotal: q?.grandTotal ?? 0,
            itemCount: q?.itemCount ?? 0,
            quotationStatus: q?.quotationStatus ?? "",
            stepOrder: r.stepOrder,
            stepRole: r.stepRole,
            stepLabel: r.stepLabel,
            status: r.status,
            requiredByMargin: r.requiredByMargin ? toNum(r.requiredByMargin) : null,
            comment: r.comment ?? "",
            actedAt: r.actedAt?.toISOString() ?? null,
            createdAt: r.createdAt.toISOString(),
            detailUrl: `${APP_ORIGIN}/dashboard/quotations/${r.quotationId}`,
        }
    })

    const pendingCount = items.filter((i) => i.status === "pending").length
    return {
        items,
        summary: { total: items.length, pending: pendingCount },
        updatedAt: new Date().toISOString(),
    }
})

type ApprovalActionBody = {
    progressId?: number
    decision?: "approved" | "rejected"
    comment?: string
}

export async function POST(request: Request) {
    const secret = cisSecret()
    if (!secret) return Response.json({ error: "API CIS belum diaktifkan" }, { status: 503 })

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
    const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
    if (!email) return Response.json({ error: "Token layanan tidak sah" }, { status: 401 })

    try {
        const user = await findCisUser(email)
        if (!user) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")

        const body = (await request.json().catch(() => null)) as ApprovalActionBody | null
        const progressId = body?.progressId
        const decision = body?.decision
        const comment = (body?.comment ?? "").trim()

        if (!progressId || !Number.isInteger(progressId) || progressId <= 0) {
            throw new CisError(400, "ID approval tidak valid")
        }
        if (decision !== "approved" && decision !== "rejected") {
            throw new CisError(400, "Keputusan harus approved atau rejected")
        }
        if (decision === "rejected" && !comment) {
            throw new CisError(400, "Alasan penolakan wajib diisi")
        }

        const [step] = await db
            .select()
            .from(quotationApprovalProgress)
            .where(eq(quotationApprovalProgress.id, progressId))
            .limit(1)
        if (!step) throw new CisError(404, "Item approval tidak ditemukan")
        if (step.assignedUserId !== user.id) {
            throw new CisError(403, "Approval ini bukan ditugaskan ke akun Anda")
        }
        if (step.status !== "pending") {
            throw new CisError(400, `Approval sudah diproses (${step.status})`)
        }

        await db.transaction(async (tx) => {
            await tx
                .update(quotationApprovalProgress)
                .set({ status: decision, actedAt: new Date(), comment: comment || null })
                .where(eq(quotationApprovalProgress.id, progressId))

            if (decision === "rejected") {
                await tx.update(quotations).set({ status: "rejected", updatedAt: new Date() }).where(eq(quotations.id, step.quotationId))
            } else {
                const remaining = await tx
                    .select({ id: quotationApprovalProgress.id })
                    .from(quotationApprovalProgress)
                    .where(
                        and(
                            eq(quotationApprovalProgress.quotationId, step.quotationId),
                            eq(quotationApprovalProgress.status, "pending"),
                        ),
                    )
                    .orderBy(asc(quotationApprovalProgress.stepOrder))
                if (remaining.length === 0) {
                    await tx.update(quotations).set({ status: "approved", updatedAt: new Date() }).where(eq(quotations.id, step.quotationId))
                }
            }
        })

        return Response.json({ success: true, progressId, decision })
    } catch (error) {
        if (error instanceof CisError) return Response.json({ error: error.message }, { status: error.status })
        console.error("[cis/v1/approvals POST]", error)
        return Response.json({ error: "Gagal memproses approval" }, { status: 500 })
    }
}

import { and, asc, desc, eq, gte, lt } from "drizzle-orm"
import { getSetting } from "@/app/actions/settings"
import { db } from "@/db"
import { customers, products, quotationItems, quotations } from "@/db/schema"
import { findCisUser } from "@/lib/cis/identity"
import { CisError, cisRoute, requirePermission } from "@/lib/cis/handler"
import { calcCisQuotationGrandTotal, normalizeCisHeaderTaxForStorage, toCisNum } from "@/lib/cis/quotation-math"
import { cisSecret, verifyCisToken } from "@/lib/cis/service-token"
import { DEFAULT_QUOTATION_TERMS, normalizeQuotationText } from "@/lib/quotation-text"
import { checkPermission } from "@/lib/rbac"

export const dynamic = "force-dynamic"

const APP_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || "https://one.chitraparatama.com").replace(/\/+$/, "")

function toNum(v: unknown): number {
    return toCisNum(v)
}

function parsePositiveRate(raw: string | null | undefined): number | null {
    if (!raw) return null
    const parsed = Number.parseFloat(raw.replace(/,/g, "").trim())
    return Number.isFinite(parsed) && parsed >= 1_000 && parsed <= 200_000 ? parsed : null
}

function toIsoDate(value: Date | string | null | undefined): string | null {
    if (!value) return null
    const d = typeof value === "string" ? new Date(value) : value
    if (Number.isNaN(d.getTime())) return null
    return d.toISOString().slice(0, 10)
}

function makeQuotationNumber(): string {
    const now = new Date()
    const y = now.getUTCFullYear()
    const m = String(now.getUTCMonth() + 1).padStart(2, "0")
    const d = String(now.getUTCDate()).padStart(2, "0")
    const rand = String(Math.floor(1000 + Math.random() * 9000))
    return `QT-${y}${m}${d}-${rand}`
}

/**
 * List quotations + lookup options (customers, products with costSap for margin check).
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "quotations")

    const customerIdParam = url.searchParams.get("customerId")?.trim()
    const customerId = customerIdParam ? Number.parseInt(customerIdParam, 10) : NaN
    const yearParam = url.searchParams.get("year")?.trim()
    const year = yearParam && /^\d{4}$/.test(yearParam) ? Number.parseInt(yearParam, 10) : NaN
    const salesFilter = (url.searchParams.get("sales") ?? "").trim().toLowerCase()
    const rawLimit = Number.parseInt(url.searchParams.get("limit") ?? "500", 10)
    const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 1000) : 500

    const filters = []
    if (Number.isInteger(customerId) && customerId > 0) {
        filters.push(eq(quotations.customerId, customerId))
    }
    if (Number.isInteger(year) && year >= 2000 && year <= 2100) {
        filters.push(gte(quotations.quotationDate, new Date(Date.UTC(year, 0, 1))))
        filters.push(lt(quotations.quotationDate, new Date(Date.UTC(year + 1, 0, 1))))
    }

    const [qtRows, customerRows, productRows, manualUsdRateRaw] = await Promise.all([
        db.query.quotations.findMany({
            where: filters.length > 0 ? and(...filters) : undefined,
            with: {
                customer: { columns: { name: true } },
                salesPerson: { columns: { name: true, email: true } },
                items: {
                    columns: {
                        productId: true,
                        description: true,
                        quantity: true,
                        unitPrice: true,
                        discount: true,
                        tax: true,
                    },
                    with: {
                        product: { columns: { materialNumber: true } },
                    },
                },
            },
            orderBy: [desc(quotations.quotationDate), desc(quotations.id)],
            limit,
        }),
        db
            .select({ id: customers.id, name: customers.name, address: customers.address1 })
            .from(customers)
            .orderBy(asc(customers.name))
            .limit(5000),
        db
            .select({
                id: products.id,
                materialNumber: products.materialNumber,
                description: products.materialDescription,
                brand: products.brand,
                category: products.category,
                costSap: products.costSap,
                sloc: products.sloc,
                slocDescription: products.slocDescription,
            })
            .from(products)
            .orderBy(asc(products.materialNumber), asc(products.sloc)),
        getSetting("manual_usd_rate"),
    ])

    const exchangeRate = parsePositiveRate(manualUsdRateRaw)

    const mapped = qtRows.map((q) => {
        const totals = calcCisQuotationGrandTotal(q)
        return {
            id: q.id,
            quotationNumber: q.quotationNumber ?? `QT-${q.id}`,
            customerId: q.customerId,
            customerName: q.customer?.name ?? "-",
            salesName: q.salesPerson?.name || q.salesPerson?.email || "",
            subject: q.subject ?? "",
            attn: q.attn ?? "",
            address: q.address ?? "",
            paymentTerms: q.paymentTerms ?? "",
            notes: q.notes ?? "",
            termsConditions: normalizeQuotationText(q.termsConditions) ?? "",
            status: q.status ?? "draft",
            currency: q.currency ?? "IDR",
            discountType: q.discountType ?? "fixed",
            discount: toNum(q.discount),
            tax: toNum(q.tax),
            shipping: toNum(q.shipping),
            subtotal: totals.subtotal,
            discountAmount: totals.discountAmount,
            taxAmount: totals.taxAmount,
            shippingAmount: totals.shippingAmount,
            quotationDate: toIsoDate(q.quotationDate),
            validUntil: toIsoDate(q.validUntil),
            itemCount: q.items.length,
            grandTotal: totals.grandTotal,
            items: q.items.map((it) => ({
                productId: it.productId ?? null,
                materialNumber: it.product?.materialNumber ?? "",
                description: it.description ?? "",
                quantity: toNum(it.quantity),
                unitPrice: toNum(it.unitPrice),
                discount: toNum(it.discount),
                tax: toNum(it.tax),
            })),
            detailUrl: `${APP_ORIGIN}/dashboard/quotations/${q.id}`,
        }
    })

    const list = salesFilter
        ? mapped.filter((q) => q.salesName.toLowerCase().includes(salesFilter))
        : mapped

    const descByMaterial = new Map<string, string>()
    for (const p of productRows) {
        const desc = (p.description ?? "").trim()
        if (desc && !descByMaterial.has(p.materialNumber)) {
            descByMaterial.set(p.materialNumber, desc)
        }
    }

    return {
        quotations: list,
        customers: customerRows.map((c) => ({ id: c.id, name: c.name, address: c.address ?? "" })),
        products: productRows.map((p) => ({
            id: p.id,
            materialNumber: p.materialNumber,
            description: (p.description ?? "").trim() || descByMaterial.get(p.materialNumber) || "",
            brand: p.brand ?? "",
            category: p.category ?? "",
            cost: toNum(p.costSap),
            costCurrency: "USD",
            sloc: p.sloc ?? "",
            slocDescription: p.slocDescription ?? "",
        })),
        exchangeRate,
        defaultNotes: DEFAULT_QUOTATION_TERMS,
        defaultTerms: DEFAULT_QUOTATION_TERMS,
        currentUser: { id: user.id, name: user.name, email: user.email, role: user.role },
        updatedAt: new Date().toISOString(),
    }
})

type CreateItemInput = {
    productId?: number | null
    description?: string
    quantity: number
    unitPrice: number
    discount?: number
    tax?: number
}

type CreateQuotationBody = {
    customerId: number
    subject?: string
    attn?: string
    currency?: string
    validUntil?: string | null
    paymentTerms?: string
    notes?: string
    termsConditions?: string
    discountType?: "fixed" | "percentage"
    discount?: number
    tax?: number
    shipping?: number
    items: CreateItemInput[]
}

/**
 * Buat Quotation baru langsung ke /dashboard/quotations dengan validasi ketat (tidak boleh minus & cek margin).
 */
export async function POST(request: Request) {
    const secret = cisSecret()
    if (!secret) return Response.json({ error: "API CIS belum diaktifkan" }, { status: 503 })

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
    const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
    if (!email) return Response.json({ error: "Token layanan tidak sah" }, { status: 401 })

    try {
        const user = await findCisUser(email)
        if (!user) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")

        try {
            const session = { user: { id: user.id } } as Parameters<typeof checkPermission>[2]
            await checkPermission("quotations", "create", session)
        } catch (err) {
            const msg = err instanceof Error ? err.message : ""
            if (msg.startsWith("Permission denied") || msg === "User has no assigned role") {
                throw new CisError(403, "Akun Anda belum punya izin membuat Quotation di ONE-CHITRA")
            }
            throw err
        }

        const body = (await request.json().catch(() => null)) as CreateQuotationBody | null
        if (!body || !Number.isInteger(body.customerId) || body.customerId <= 0) {
            throw new CisError(400, "Customer wajib dipilih")
        }
        if (!Array.isArray(body.items) || body.items.length === 0) {
            throw new CisError(400, "Minimal 1 item wajib ditambahkan")
        }

        const discountType = body.discountType === "percentage" ? "percentage" : "fixed"
        const headerDiscount = toNum(body.discount)
        const headerTax = toNum(body.tax)
        const shipping = toNum(body.shipping)
        if (headerDiscount < 0 || headerTax < 0 || shipping < 0) {
            throw new CisError(400, "Diskon, pajak, dan ongkir tidak boleh bernilai negatif")
        }
        if (discountType === "percentage" && headerDiscount > 100) {
            throw new CisError(400, "Diskon persentase tidak boleh lebih dari 100%")
        }

        const quoteCurrency = (body.currency ?? "IDR").trim().toUpperCase()
        const manualUsdRate = parsePositiveRate(await getSetting("manual_usd_rate"))

        let subtotal = 0
        const validatedItems: Array<{
            productId: number | null
            description: string
            quantity: number
            unitPrice: number
            discount: number
            tax: number
        }> = []

        for (let idx = 0; idx < body.items.length; idx++) {
            const raw = body.items[idx]!
            const qty = Math.floor(toNum(raw.quantity))
            const unitPrice = toNum(raw.unitPrice)
            const discount = toNum(raw.discount)
            const tax = toNum(raw.tax)
            if (qty < 1) throw new CisError(400, `Baris ${idx + 1}: qty minimal 1`)
            if (unitPrice < 0) throw new CisError(400, `Baris ${idx + 1}: harga satuan tidak boleh negatif`)
            if (discount < 0) throw new CisError(400, `Baris ${idx + 1}: diskon tidak boleh negatif`)
            if (tax < 0) throw new CisError(400, `Baris ${idx + 1}: pajak tidak boleh negatif`)
            const gross = qty * unitPrice
            if (discount > gross) throw new CisError(400, `Baris ${idx + 1}: diskon melebihi total harga baris`)

            let descText = (raw.description ?? "").trim()
            if (raw.productId && Number.isInteger(raw.productId) && raw.productId > 0) {
                const [prod] = await db
                    .select({
                        id: products.id,
                        materialNumber: products.materialNumber,
                        materialDescription: products.materialDescription,
                        costSap: products.costSap,
                    })
                    .from(products)
                    .where(eq(products.id, raw.productId))
                    .limit(1)
                if (prod) {
                    if (!descText) descText = `${prod.materialNumber} - ${prod.materialDescription ?? ""}`.trim()
                    const costUsd = toNum(prod.costSap)
                    const comparableCost = quoteCurrency === "IDR" && manualUsdRate ? costUsd * manualUsdRate : costUsd
                    const effectivePrice = (gross - discount) / qty
                    if (comparableCost > 0 && effectivePrice < comparableCost) {
                        throw new CisError(400, `Baris ${idx + 1} (${prod.materialNumber}): margin negatif! Harga bersih di bawah modal.`)
                    }
                }
            }

            subtotal += gross - discount
            validatedItems.push({
                productId: raw.productId && raw.productId > 0 ? raw.productId : null,
                description: descText || "Item",
                quantity: qty,
                unitPrice,
                discount,
                tax,
            })
        }

        const discAmt = discountType === "percentage" ? subtotal * (headerDiscount / 100) : headerDiscount
        if (discAmt > subtotal) {
            throw new CisError(400, "Diskon total tidak boleh melebihi subtotal")
        }

        const storedTax = normalizeCisHeaderTaxForStorage(Math.max(0, subtotal - discAmt), headerTax)
        const quotationNumber = makeQuotationNumber()
        const validUntilDate = body.validUntil ? new Date(body.validUntil) : null
        const validUntil = validUntilDate && !Number.isNaN(validUntilDate.getTime()) ? validUntilDate : null
        const normalizedNotes = (body.notes ?? "").trim() || null
        const normalizedTerms =
            normalizeQuotationText((body.termsConditions ?? body.notes ?? "").trim()) || DEFAULT_QUOTATION_TERMS

        const created = await db.transaction(async (tx) => {
            const [inserted] = await tx
                .insert(quotations)
                .values({
                    quotationNumber,
                    customerId: body.customerId,
                    quotationDate: new Date(),
                    validUntil,
                    subject: (body.subject ?? "").trim() || null,
                    attn: (body.attn ?? "").trim() || null,
                    paymentTerms: (body.paymentTerms ?? "").trim() || null,
                    termsConditions: normalizedTerms,
                    notes: normalizedNotes,
                    currency: quoteCurrency,
                    discountType,
                    discount: headerDiscount.toFixed(2),
                    tax: storedTax.toFixed(2),
                    shipping: shipping.toFixed(2),
                    status: "draft",
                    createdBy: user.id,
                    salesPersonId: user.id,
                })
                .returning()

            await tx.insert(quotationItems).values(
                validatedItems.map((it) => ({
                    quotationId: inserted.id,
                    productId: it.productId,
                    description: it.description,
                    quantity: it.quantity,
                    unitPrice: it.unitPrice.toFixed(2),
                    discount: it.discount.toFixed(2),
                    tax: it.tax.toFixed(2),
                })),
            )
            return inserted
        })

        return Response.json(
            {
                success: true,
                quotation: {
                    id: created.id,
                    quotationNumber: created.quotationNumber,
                    status: created.status,
                    detailUrl: `${APP_ORIGIN}/dashboard/quotations/${created.id}`,
                },
            },
            { status: 201 },
        )
    } catch (error) {
        if (error instanceof CisError) {
            return Response.json({ error: error.message }, { status: error.status })
        }
        console.error("[cis/v1/quotations POST]", error)
        return Response.json({ error: "Gagal menyimpan Quotation" }, { status: 500 })
    }
}

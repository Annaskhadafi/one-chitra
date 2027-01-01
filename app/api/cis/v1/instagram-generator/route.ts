import { and, count, desc, eq } from "drizzle-orm"
import { promises as fs } from "fs"
import path from "path"
import sharp from "sharp"
import { db } from "@/db"
import { instagramImageHistory } from "@/db/schema/instagram-history"
import { CisError, cisRoute } from "@/lib/cis/handler"
import { findCisUser, type CisUser } from "@/lib/cis/identity"
import { cisSecret, signCisUploadUrl, verifyCisToken } from "@/lib/cis/service-token"
import {
    composeInstagramImage,
    getInstagramComposeSize,
    getInstagramTemplateName,
    type InstagramComposeFormat,
    type InstagramOverlayVariant,
} from "@/lib/instagram-compose-engine"
import {
    createManagedUploadFilename,
    readManagedUpload,
    saveManagedUpload,
    uploadBase64Image,
} from "@/lib/upload-storage"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"
export const maxDuration = 180

const APP_ORIGIN = (process.env.NEXT_PUBLIC_APP_URL || "https://one.chitraparatama.com").replace(/\/+$/, "")
const IMAGE_API_URL = process.env.INSTAGRAM_IMAGE_API_URL || "https://9router.chitraparatama.com/v1/images/generations"
const IMAGE_API_MODEL = process.env.INSTAGRAM_IMAGE_MODEL || "cx/gpt-5.4-image"
const ENHANCER_DEFAULT_BASE_URL = "https://9router.chitraparatama.com/v1"
const ENHANCER_MODEL = process.env.INSTAGRAM_PROMPT_ENHANCER_MODEL || "combo"
const HOLIDAY_API_URL = "https://libur.deno.dev/api"

const MAX_DATA_URL_LENGTH = 16 * 1024 * 1024
const HISTORY_LIMIT = 50
const PROVIDER_TIMEOUT_MS = 95_000
const OVERLAY_VARIANTS = new Set<InstagramOverlayVariant>(["standard", "white"])
const ALLOWED_FORMATS = new Set<InstagramComposeFormat>(["feed", "portrait", "story"])

type UploadedAssetInput = {
    url?: string
    dataUrl?: string
    filename?: string
    contentType?: string
}

type HistoryRow = typeof instagramImageHistory.$inferSelect

function toAbsoluteUrl(url: string | null | undefined): string {
    const raw = (url ?? "").trim()
    if (!raw) return ""
    if (raw.startsWith("data:image/")) return raw
    const abs = /^https?:\/\//i.test(raw) ? raw : `${APP_ORIGIN}${raw.startsWith("/") ? "" : "/"}${raw}`
    return signCisUploadUrl(abs)
}

function serializeHistory(row: HistoryRow) {
    return {
        id: row.id,
        prompt: row.prompt,
        enhancedPrompt: row.enhancedPrompt,
        format: row.format,
        contentType: row.contentType,
        visualStyle: row.visualStyle,
        width: row.width,
        height: row.height,
        mimeType: row.mimeType,
        sizeBytes: row.sizeBytes,
        imageUrl: toAbsoluteUrl(row.imageUrl),
        createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
        downloadCount: row.downloadCount,
    }
}

async function authenticateRequest(request: Request): Promise<CisUser> {
    const secret = cisSecret()
    if (!secret) throw new CisError(503, "API CIS belum diaktifkan")

    const bearer = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1]
    const email = bearer ? verifyCisToken(bearer, secret, "one-chitra") : null
    if (!email) throw new CisError(401, "Token layanan tidak sah")

    const user = await findCisUser(email)
    if (!user) throw new CisError(403, "Email ini tidak punya akun ONE-CHITRA yang aktif")
    return user
}

function getEnhancerUrl() {
    const configured = process.env.INSTAGRAM_PROMPT_ENHANCER_API_URL?.trim()
    if (configured) return configured
    const base = (process.env.INSTAGRAM_PROMPT_ENHANCER_BASE_URL || ENHANCER_DEFAULT_BASE_URL).replace(/\/$/, "")
    return `${base}/chat/completions`
}

/**
 * GET /api/cis/v1/instagram-generator
 * - ?action=holidays -> Indonesian national holidays (nearest + list)
 * - ?id=<uuid>       -> Single poster history entry belonging ONLY to current user
 * - default          -> Current user's own poster history ONLY (max 50, newest first)
 */
export const GET = cisRoute(async (user, url) => {
    const action = (url.searchParams.get("action") ?? "").trim().toLowerCase()

    if (action === "holidays") {
        try {
            const response = await fetch(HOLIDAY_API_URL, {
                headers: { Accept: "application/json" },
                next: { revalidate: 60 * 60 * 6 },
            })
            if (!response.ok) {
                return { holidays: [], nearestHoliday: null, error: `API Hari Nasional gagal: HTTP ${response.status}` }
            }
            const holidays = (await response.json()) as Array<{ date: string; name: string; is_national_holiday: boolean }>
            const validHolidays = holidays
                .filter((h) => h.date && h.name)
                .sort((a, b) => a.date.localeCompare(b.date))
            const today = new Date()
            today.setHours(0, 0, 0, 0)
            const nearestHoliday =
                validHolidays.find((h) => new Date(`${h.date}T00:00:00+08:00`).getTime() >= today.getTime() && h.is_national_holiday) ||
                validHolidays.find((h) => h.is_national_holiday) ||
                validHolidays[0] ||
                null
            return { holidays: validHolidays, nearestHoliday }
        } catch (err) {
            return { holidays: [], nearestHoliday: null, error: err instanceof Error ? err.message : "Gagal memuat hari nasional" }
        }
    }

    const id = url.searchParams.get("id")?.trim()
    if (id) {
        const [entry] = await db
            .select()
            .from(instagramImageHistory)
            .where(and(eq(instagramImageHistory.id, id), eq(instagramImageHistory.userId, user.id)))
            .limit(1)
        if (!entry) throw new CisError(404, "Poster tidak ditemukan atau bukan milik Anda")
        return { item: serializeHistory(entry) }
    }

    const rows = await db
        .select()
        .from(instagramImageHistory)
        .where(eq(instagramImageHistory.userId, user.id))
        .orderBy(desc(instagramImageHistory.createdAt))
        .limit(HISTORY_LIMIT)

    return {
        items: rows.map(serializeHistory),
        currentUser: { id: user.id, name: user.name, email: user.email },
        updatedAt: new Date().toISOString(),
    }
})

/**
 * POST /api/cis/v1/instagram-generator
 * Actions: enhance | generate | overlay | logo-fixer | upload-asset | download-count
 * Uses One Chitra's exact Instagram Generator engine and saves history strictly under user.id.
 */
export async function POST(request: Request) {
    try {
        const user = await authenticateRequest(request)
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
        if (!body || typeof body.action !== "string") {
            throw new CisError(400, "Parameter action wajib diisi")
        }

        const action = body.action.trim().toLowerCase()

        if (action === "download-count") {
            const id = typeof body.id === "string" ? body.id.trim() : ""
            if (!id) throw new CisError(400, "ID poster wajib diisi")
            const [entry] = await db
                .select({ id: instagramImageHistory.id, downloadCount: instagramImageHistory.downloadCount })
                .from(instagramImageHistory)
                .where(and(eq(instagramImageHistory.id, id), eq(instagramImageHistory.userId, user.id)))
                .limit(1)
            if (!entry) throw new CisError(404, "Poster tidak ditemukan atau bukan milik Anda")
            await db
                .update(instagramImageHistory)
                .set({ downloadCount: entry.downloadCount + 1 })
                .where(and(eq(instagramImageHistory.id, entry.id), eq(instagramImageHistory.userId, user.id)))
            return Response.json({ success: true, downloadCount: entry.downloadCount + 1 })
        }

        if (action === "upload-asset") {
            const dataUrl = typeof body.dataUrl === "string" ? body.dataUrl : ""
            const filename = typeof body.filename === "string" && body.filename.trim() ? body.filename.trim() : `ref-${Date.now()}.png`
            if (!dataUrl.startsWith("data:image/")) throw new CisError(400, "Format gambar tidak valid")
            if (dataUrl.length > MAX_DATA_URL_LENGTH) throw new CisError(413, "Ukuran gambar terlalu besar (maks 8 MB)")
            const base64 = dataUrl.split(",")[1] || ""
            const bytes = Buffer.from(base64, "base64")
            const meta = await sharp(bytes, { failOn: "warning" }).metadata()
            if (!meta.width || !meta.height || meta.width < 64 || meta.height < 64) {
                throw new CisError(400, "Resolusi gambar terlalu kecil. Minimal 64 × 64 px")
            }
            const optimized = await sharp(bytes)
                .rotate()
                .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
                .png({ quality: 100, compressionLevel: 9 })
                .toBuffer()
            const saved = await saveManagedUpload({
                filename: createManagedUploadFilename(filename).replace(/\.[^.]+$/, ".png"),
                buffer: optimized,
                contentType: "image/png",
            })
            const optMeta = await sharp(optimized).metadata()
            return Response.json({
                success: true,
                url: toAbsoluteUrl(saved.url),
                filename: saved.filename,
                contentType: "image/png",
                width: optMeta.width || meta.width,
                height: optMeta.height || meta.height,
                size: optimized.length,
            })
        }

        if (action === "overlay") {
            const imageDataUrl = typeof body.imageDataUrl === "string" ? body.imageDataUrl : ""
            const formatRaw = typeof body.format === "string" ? body.format : "feed"
            const format: InstagramComposeFormat = formatRaw === "story" ? "story" : "feed"
            const variantsRaw = Array.isArray(body.variants) ? body.variants : [String(body.overlayVariant || "standard")]
            const variants = Array.from(
                new Set(variantsRaw.map((v) => (v === "white" ? "white" : "standard")) as InstagramOverlayVariant[]),
            )
            if (!imageDataUrl.startsWith("data:image/")) throw new CisError(400, "Pilih gambar terlebih dahulu")
            if (imageDataUrl.length > MAX_DATA_URL_LENGTH) throw new CisError(413, "Ukuran gambar melebihi batas")
            const source = Buffer.from(imageDataUrl.split(",")[1] || "", "base64")
            const meta = await sharp(source, { failOn: "warning" }).metadata()
            if (!meta.width || !meta.height || meta.width < 64 || meta.height < 64) {
                throw new CisError(400, "Resolusi gambar terlalu kecil. Minimal 64 × 64 px")
            }
            const size = getInstagramComposeSize(format)
            const results = await Promise.all(
                variants.map(async (overlayVariant) => {
                    const output = await composeInstagramImage({ source, format, overlayVariant })
                    return {
                        image: `data:image/png;base64,${output.toString("base64")}`,
                        mimeType: "image/png",
                        width: size.width,
                        height: size.height,
                        format,
                        overlayVariant,
                        template: getInstagramTemplateName(format, overlayVariant),
                    }
                }),
            )
            return Response.json({ success: true, results })
        }

        const apiKey = process.env.INSTAGRAM_IMAGE_API_KEY
        if (!apiKey) {
            throw new CisError(500, "Konfigurasi API belum lengkap: INSTAGRAM_IMAGE_API_KEY belum diset di One Chitra")
        }

        if (action === "enhance") {
            const prompt = String(body.prompt ?? "").trim()
            if (!prompt) throw new CisError(400, "Prompt wajib diisi sebelum enhancement")
            const format = normalizeFormat(body.format)
            const contentType = String(body.contentType || "Edukasi")
            const visualStyle = String(body.visualStyle || "Modern & Clean")
            const referenceAssets = normalizeReferenceAssets(body.referenceAssets)

            const response = await fetch(getEnhancerUrl(), {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${apiKey}`,
                    Accept: "application/json, text/event-stream",
                },
                body: JSON.stringify({
                    model: ENHANCER_MODEL,
                    messages: [
                        { role: "system", content: buildEnhancerSystemPrompt() },
                        {
                            role: "user",
                            content: buildEnhancerUserPrompt({ prompt, format, contentType, visualStyle, referenceAssets }),
                        },
                    ],
                    temperature: 0.7,
                    stream: false,
                }),
                signal: AbortSignal.timeout(55_000),
            })
            const rawText = await response.text()
            if (!response.ok) {
                throw new CisError(502, `Provider gagal meningkatkan prompt: ${extractProviderError(rawText)}`)
            }
            const enhancedPrompt = extractAssistantText(rawText)
            if (!enhancedPrompt) throw new CisError(502, "Provider tidak mengembalikan prompt hasil enhancement")
            return Response.json({ prompt, enhancedPrompt })
        }

        if (action === "generate") {
            const prompt = String(body.prompt ?? "").trim()
            if (!prompt) throw new CisError(400, "Prompt wajib diisi")
            const format = normalizeFormat(body.format)
            const overlayVariant: InstagramOverlayVariant = OVERLAY_VARIANTS.has(body.overlayVariant as InstagramOverlayVariant)
                ? (body.overlayVariant as InstagramOverlayVariant)
                : "standard"
            const contentType = String(body.contentType || "Edukasi")
            const visualStyle = String(body.visualStyle || "Modern & Clean")
            const referenceAssets = normalizeReferenceAssets(body.referenceAssets)
            const mode = body.mode === "variations" ? "variations" : "single"

            if (mode === "variations") {
                const rawVars = await Promise.all([
                    generateOneImage({
                        apiKey,
                        prompt,
                        format,
                        overlayVariant,
                        contentType,
                        visualStyle,
                        referenceAssets,
                        variationInstruction:
                            "Variasi 1: gaya visual corporate premium, clean, elegan, komposisi seimbang, warna brand tegas, wajib ada headline utama besar yang relevan.",
                    }),
                    generateOneImage({
                        apiKey,
                        prompt,
                        format,
                        overlayVariant,
                        contentType,
                        visualStyle,
                        referenceAssets,
                        variationInstruction:
                            "Variasi 2: gaya visual modern editorial, dinamis, depth lebih kuat, angle berbeda, wajib ada headline utama besar yang relevan agar konten tidak kosong.",
                    }),
                ])
                const saved = await Promise.all(
                    rawVars.map(async (v) => {
                        const row = await saveToHistory(user.id, v, format, contentType, visualStyle)
                        return { ...v, historyId: row?.id ?? null, imageUrl: toAbsoluteUrl(row?.imageUrl) }
                    }),
                )
                return Response.json({ variations: saved })
            }

            const result = await generateOneImage({ apiKey, prompt, format, overlayVariant, contentType, visualStyle, referenceAssets })
            const saved = await saveToHistory(user.id, result, format, contentType, visualStyle)
            return Response.json({
                ...result,
                historyId: saved?.id ?? null,
                imageUrl: toAbsoluteUrl(saved?.imageUrl),
            })
        }

        if (action === "logo-fixer") {
            let sourceDataUrl = typeof body.sourceImage === "string" ? body.sourceImage : ""
            const historyId = typeof body.historyId === "string" ? body.historyId.trim() : ""
            let sourceName = typeof body.sourceName === "string" && body.sourceName.trim() ? body.sourceName.trim() : "poster.png"
            let baseMeta = { format: "feed", contentType: "Promosi produk", visualStyle: "Modern & Clean", prompt: "Logo Fixer AI" }

            if (!sourceDataUrl && historyId) {
                const [entry] = await db
                    .select()
                    .from(instagramImageHistory)
                    .where(and(eq(instagramImageHistory.id, historyId), eq(instagramImageHistory.userId, user.id)))
                    .limit(1)
                if (!entry) throw new CisError(404, "Poster sumber tidak ditemukan atau bukan milik Anda")
                sourceDataUrl = await loadImageAsDataUrl(entry.imageUrl)
                sourceName = `fixed-${entry.id.slice(0, 8)}.png`
                baseMeta = {
                    format: entry.format,
                    contentType: entry.contentType,
                    visualStyle: entry.visualStyle,
                    prompt: `[Logo Fixer] ${entry.prompt}`,
                }
            }

            if (!sourceDataUrl) throw new CisError(400, "Gambar sumber wajib diisi")
            const normalizedSource = await normalizeDataUrlImage(sourceDataUrl, "Gambar sumber")
            const hasCustomLogo = typeof body.customLogo === "string" && body.customLogo.startsWith("data:image/")
            const logoImage = hasCustomLogo
                ? await normalizeDataUrlImage(body.customLogo as string, "Logo custom")
                : await loadDefaultLogoDataUrl()

            const prompt = buildLogoFixerPrompt(hasCustomLogo)
            const fixed = await generateLogoFix({ apiKey, prompt, sourceImage: normalizedSource, logoImage })
            const meta = await sharp(fixed).metadata()
            const result = {
                image: `data:image/png;base64,${fixed.toString("base64")}`,
                mimeType: "image/png",
                width: meta.width || 0,
                height: meta.height || 0,
                sourceName,
                logoSource: hasCustomLogo ? "custom" : "cp_logo.png",
                prompt,
                enhancedPrompt: prompt,
            }
            const saved = await saveToHistory(user.id, result, baseMeta.format, baseMeta.contentType, baseMeta.visualStyle)
            return Response.json({
                ...result,
                historyId: saved?.id ?? null,
                imageUrl: toAbsoluteUrl(saved?.imageUrl),
            })
        }

        throw new CisError(400, `Aksi tidak dikenali: ${action}`)
    } catch (error) {
        if (error instanceof CisError) {
            return Response.json({ error: error.message }, { status: error.status })
        }
        console.error("[cis/v1/instagram-generator POST]", error)
        const message = error instanceof Error ? error.message : "Gagal memproses Poster Generator"
        return Response.json({ error: message }, { status: 500 })
    }
}

/**
 * DELETE /api/cis/v1/instagram-generator
 * - ?id=<uuid> -> Deletes ONLY if owned by current user
 * - ?all=1     -> Clears ONLY current user's own history
 */
export async function DELETE(request: Request) {
    try {
        const user = await authenticateRequest(request)
        const url = new URL(request.url)

        if (url.searchParams.get("all") === "1") {
            await db.delete(instagramImageHistory).where(eq(instagramImageHistory.userId, user.id))
            return Response.json({ success: true })
        }

        const id = url.searchParams.get("id")?.trim()
        if (!id) throw new CisError(400, "ID poster wajib diisi")

        const deleted = await db
            .delete(instagramImageHistory)
            .where(and(eq(instagramImageHistory.id, id), eq(instagramImageHistory.userId, user.id)))
            .returning({ id: instagramImageHistory.id })

        if (deleted.length === 0) throw new CisError(404, "Poster tidak ditemukan atau bukan milik Anda")
        return Response.json({ success: true, id: deleted[0]!.id })
    } catch (error) {
        if (error instanceof CisError) {
            return Response.json({ error: error.message }, { status: error.status })
        }
        console.error("[cis/v1/instagram-generator DELETE]", error)
        return Response.json({ error: "Gagal menghapus poster" }, { status: 500 })
    }
}

function normalizeFormat(raw: unknown): InstagramComposeFormat {
    const val = String(raw ?? "feed").trim().toLowerCase() as InstagramComposeFormat
    return ALLOWED_FORMATS.has(val) ? val : "feed"
}

function normalizeReferenceAssets(value: unknown): UploadedAssetInput[] {
    if (!Array.isArray(value)) return []
    return value
        .slice(0, 4)
        .map((asset) => {
            if (typeof asset === "string") {
                if (asset.startsWith("data:image/")) return { dataUrl: asset, filename: "referensi.png" }
                return { url: asset, filename: asset }
            }
            if (asset && typeof asset === "object") {
                const rec = asset as Record<string, unknown>
                return {
                    url: typeof rec.url === "string" ? rec.url : undefined,
                    dataUrl: typeof rec.dataUrl === "string" ? rec.dataUrl : undefined,
                    filename: typeof rec.filename === "string" ? rec.filename : "referensi.png",
                    contentType: typeof rec.contentType === "string" ? rec.contentType : undefined,
                }
            }
            return null
        })
        .filter((a): a is UploadedAssetInput => Boolean(a && (a.url || a.dataUrl)))
}

async function resolveAssetBuffer(asset: UploadedAssetInput): Promise<Buffer | null> {
    if (asset.dataUrl?.startsWith("data:image/")) {
        return Buffer.from(asset.dataUrl.split(",")[1] || "", "base64")
    }
    if (asset.url) {
        const read = await readManagedUpload(asset.url)
        if (read) return read.buffer
    }
    return null
}

async function loadImageAsDataUrl(rawUrl: string): Promise<string> {
    if (rawUrl.startsWith("data:image/")) return rawUrl
    const managed = await readManagedUpload(rawUrl)
    if (managed) {
        return `data:${managed.contentType || "image/png"};base64,${managed.buffer.toString("base64")}`
    }
    const absolute = toAbsoluteUrl(rawUrl)
    const res = await fetch(absolute)
    if (!res.ok) throw new CisError(400, "Gagal memuat gambar sumber dari penyimpanan")
    const buf = Buffer.from(await res.arrayBuffer())
    return `data:image/png;base64,${buf.toString("base64")}`
}

async function saveToHistory(
    userId: string,
    result: { image: string; mimeType: string; width: number; height: number; prompt: string; enhancedPrompt: string },
    format: string,
    contentType: string,
    visualStyle: string,
) {
    try {
        const filename = `instagram-gen-${userId}-${Date.now()}-${Math.floor(Math.random() * 1000)}.png`
        const uploadResult = await uploadBase64Image(result.image, filename)
        if (!uploadResult?.url) return null

        const base64Data = result.image.split(",")[1] || result.image
        const sizeBytes = Math.round(base64Data.length * 0.75)

        return await db.transaction(async (tx) => {
            const [{ value: existingCount }] = await tx
                .select({ value: count() })
                .from(instagramImageHistory)
                .where(eq(instagramImageHistory.userId, userId))

            if (existingCount >= HISTORY_LIMIT) {
                const oldest = await tx
                    .select({ id: instagramImageHistory.id })
                    .from(instagramImageHistory)
                    .where(eq(instagramImageHistory.userId, userId))
                    .orderBy(instagramImageHistory.createdAt)
                    .limit(existingCount - (HISTORY_LIMIT - 1))
                for (const entry of oldest) {
                    await tx.delete(instagramImageHistory).where(eq(instagramImageHistory.id, entry.id))
                }
            }

            const [inserted] = await tx
                .insert(instagramImageHistory)
                .values({
                    userId,
                    prompt: result.prompt,
                    enhancedPrompt: result.enhancedPrompt,
                    format,
                    contentType,
                    visualStyle,
                    width: result.width,
                    height: result.height,
                    mimeType: result.mimeType,
                    sizeBytes,
                    imageUrl: uploadResult.url,
                })
                .returning()
            return inserted ?? null
        })
    } catch (err) {
        console.error("[cis/v1/instagram-generator saveToHistory]", err)
        return null
    }
}

async function generateOneImage(input: {
    apiKey: string
    prompt: string
    format: InstagramComposeFormat
    overlayVariant: InstagramOverlayVariant
    contentType: string
    visualStyle: string
    referenceAssets: UploadedAssetInput[]
    variationInstruction?: string
}) {
    const resolvedBuffers = (
        await Promise.all(input.referenceAssets.slice(0, 4).map(async (asset) => ({ asset, buffer: await resolveAssetBuffer(asset) })))
    ).filter((x): x is { asset: UploadedAssetInput; buffer: Buffer } => Boolean(x.buffer))

    const referenceImages = await Promise.all(
        resolvedBuffers.map(async ({ buffer }) => {
            const normalized = await sharp(buffer)
                .rotate()
                .resize({ width: 1536, height: 1536, fit: "inside", withoutEnlargement: true })
                .png({ quality: 100, compressionLevel: 9 })
                .toBuffer()
            return `data:image/png;base64,${normalized.toString("base64")}`
        }),
    )

    const referenceSummaries = await Promise.all(
        resolvedBuffers.map(async ({ asset, buffer }) => {
            const metadata = await sharp(buffer).metadata()
            const stats = await sharp(buffer).resize(1, 1, { fit: "cover" }).raw().toBuffer()
            return `${asset.filename || "referensi"}: gambar referensi ${metadata.width || 0}x${metadata.height || 0}px, warna dominan sekitar rgb(${stats[0]}, ${stats[1]}, ${stats[2]})`
        }),
    )

    const enhancedPrompt = buildEnhancedPrompt({
        prompt: input.variationInstruction ? `${input.prompt}. ${input.variationInstruction}` : input.prompt,
        format: input.format,
        contentType: input.contentType,
        visualStyle: input.visualStyle,
        referenceSummaries,
    })

    const payload: Record<string, unknown> = {
        model: IMAGE_API_MODEL,
        prompt: enhancedPrompt,
        n: 1,
        size: "auto",
        quality: "auto",
        background: "auto",
        image_detail: "high",
        output_format: "png",
    }

    if (referenceImages.length > 0) {
        payload.image = referenceImages[0]
        payload.images = referenceImages
        payload.reference_images = referenceImages
        payload.input_images = referenceImages
    }

    const response = await fetch(IMAGE_API_URL, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${input.apiKey}`,
            Accept: "text/event-stream",
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
    })

    const rawText = await response.text()
    if (!response.ok) {
        throw new Error(`Provider gagal memproses gambar: ${extractProviderError(rawText)}`)
    }

    const sourceImage = await resolveImageBuffer(rawText)
    const branded = await composeInstagramImage({
        source: sourceImage,
        format: input.format,
        overlayVariant: input.overlayVariant,
    })
    const metadata = await sharp(branded).metadata()
    return {
        image: `data:image/png;base64,${branded.toString("base64")}`,
        mimeType: "image/png",
        width: metadata.width || 0,
        height: metadata.height || 0,
        prompt: input.prompt,
        enhancedPrompt,
    }
}

async function generateLogoFix(input: { apiKey: string; prompt: string; sourceImage: string; logoImage: string }) {
    let lastError: unknown
    for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
            const response = await fetch(IMAGE_API_URL, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${input.apiKey}`,
                    Accept: "application/json, text/event-stream",
                },
                body: JSON.stringify({
                    model: IMAGE_API_MODEL,
                    prompt: input.prompt,
                    image: input.sourceImage,
                    images: [input.sourceImage, input.logoImage],
                    reference_images: [input.sourceImage, input.logoImage],
                    input_images: [input.sourceImage, input.logoImage],
                    n: 1,
                    size: "auto",
                    output_format: "png",
                }),
                signal: AbortSignal.timeout(85_000),
            })
            const rawText = await response.text()
            if (!response.ok) {
                throw new Error(`Provider gagal memperbaiki logo: ${extractProviderError(rawText)}`)
            }
            return await resolveImageBuffer(rawText)
        } catch (err) {
            lastError = err
        }
    }
    throw lastError instanceof Error ? lastError : new Error("Provider gagal memperbaiki logo")
}

async function normalizeDataUrlImage(value: string, label: string) {
    if (!value.startsWith("data:image/")) throw new CisError(400, `${label} harus berupa data URL gambar`)
    if (value.length > MAX_DATA_URL_LENGTH) throw new CisError(413, `${label} terlalu besar`)
    const base64 = value.split(",")[1]
    if (!base64) throw new CisError(400, `${label} tidak valid`)
    const buffer = Buffer.from(base64, "base64")
    const metadata = await sharp(buffer, { failOn: "warning" }).metadata()
    if (!metadata.width || !metadata.height) throw new CisError(400, `${label} bukan gambar valid`)
    const normalized = await sharp(buffer)
        .rotate()
        .resize({ width: 1400, height: 1400, fit: "inside", withoutEnlargement: true })
        .png({ quality: 100, compressionLevel: 9 })
        .toBuffer()
    return `data:image/png;base64,${normalized.toString("base64")}`
}

async function loadDefaultLogoDataUrl() {
    const logoPath = path.join(process.cwd(), "public", "cp_logo.png")
    const logo = await fs.readFile(logoPath)
    const normalized = await sharp(logo)
        .rotate()
        .resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
        .png({ quality: 100, compressionLevel: 9 })
        .toBuffer()
    return `data:image/png;base64,${normalized.toString("base64")}`
}

function buildLogoFixerPrompt(hasCustomLogo: boolean) {
    const logoSource = hasCustomLogo
        ? "the custom logo in reference image #2"
        : "the official PT Chitra Paratama logo from cp_logo.png in reference image #2"
    return [
        "Logo Fixer AI task: repair only incorrect generated logos inside the scene, not the official branding overlay.",
        `Use ${logoSource} as the only valid replacement logo for generated logos inside the scene.`,
        "ONLY edit generated logos inside the scene: the left chest pocket patch on wearpack uniforms and safety helmet logo areas.",
        "Replace every malformed, fake, blurred, unreadable, or wrong logo patch on the left chest pocket of safety wearpack uniforms.",
        "Replace every malformed, fake, blurred, unreadable, or wrong logo on safety helmets; if the helmet logo area is empty, add the logo naturally on the front/side helmet surface.",
        "If a left chest patch area is empty but clearly belongs to the uniform, add a small realistic embroidered rectangular logo patch there.",
        "Do not modify the official overlay logo in the top-left corner, do not modify the footer, and do not modify any official frame or template branding.",
        "Protect the top-left logo overlay and bottom footer exactly as-is, pixel-for-pixel when possible.",
        "Preserve the original image composition, person identity, pose, background, lighting, colors, text, framing, footer, and all non-logo elements exactly as much as possible.",
        "Do not add new people, do not redesign the poster, do not change headline text, and do not alter official overlay/footer branding outside the generated logos inside the scene.",
        "Make replacements look natural: correct perspective, scale, fabric/helmet curvature, shadows, and clean readable logo details.",
    ].join(" ")
}

const WEARPACK_RULE =
    "WAJIB: Jika prompt SECARA EKSPLISIT meminta, menampilkan, atau melibatkan sosok manusia (pekerja, mekanik, teknisi, operator, karyawan, tim lapangan), mereka HARUS memakai wearpack safety TWO-TONE resmi: lengan BIRU NAVY GELAP (#002D56), panel dada/bahu atas HIJAU NEON (#8DC63F) berada DI ATAS strip reflektif atas, dua strip reflektif silver horizontal mengelilingi badan dengan strip utama tepat di atas pusar/udel, dan area perut sampai bawah DI BAWAH strip bawah berwarna BIRU NAVY GELAP (#002D56). WAJIB: di atas saku dada kiri wearpack, tempel patch logo Chitra Paratama berbentuk persegi panjang kecil dengan BACKGROUND PUTIH SOLID di belakang logo — logo CP berwarna asli di atas kotak putih, dijahit/bordir natural ke kain wearpack, terlihat jelas dan kontras. Patch ini harus tampak seperti name tag atau label bordir resmi yang menempel di atas saku, bukan stiker mengambang. Gunakan warna brand: Michelin Blue #004C98, Sky Blue #009EBE, Fresh Green #8DC63F, Navy #002D56. Komposisi profesional, pencahayaan natural. Jika prompt TIDAK meminta orang, jangan paksa ada orang dalam gambar."

function buildEnhancedPrompt(input: {
    prompt: string
    format: InstagramComposeFormat
    contentType: string
    visualStyle: string
    referenceSummaries: string[]
}) {
    const ratio =
        input.format === "story"
            ? "Instagram Story 9:16 vertical"
            : input.format === "portrait"
              ? "Instagram feed portrait 4:5"
              : "Instagram feed square 1:1"
    const references =
        input.referenceSummaries.length > 0
            ? ` Gunakan aset upload sebagai referensi visual, bukan ditempel mentah: ${input.referenceSummaries.join("; ")}. Adaptasi warna, objek, dan identitas visualnya secara natural ke desain.`
            : ""
    const vectorCartoonInstruction =
        input.visualStyle === "Vector Kartun Simple"
            ? "Mode Vector Kartun Simple: hasil harus berupa ilustrasi flat vector cartoon sederhana, clean, ramah, outline tegas, bentuk objek/karakter sederhana, warna solid brand PT Chitra Paratama, tanpa photorealistic, tanpa 3D render, tanpa tekstur kompleks, tanpa detail kecil berlebihan. Cocok untuk konten Instagram edukatif dan mudah dibaca."
            : ""
    const vectorDetailInstruction =
        input.visualStyle === "Vector Detail"
            ? `Mode Vector Detail - Inked Comic Cartoon: hasil WAJIB berupa ilustrasi vektor detail bergaya komik bertinta (inked comic cartoon). Gunakan outline tebal dan tegas seperti tinta, cross-hatching dan line-work untuk shading, karakter ekspresif bergaya komik buku, komposisi dinamis dengan kedalaman dan energi, warna cel-shaded solid menggunakan palet brand PT Chitra Paratama (Michelin Blue #004C98, Sky Blue #009EBE, Fresh Green #8DC63F, Navy #002D56). ${WEARPACK_RULE} DILARANG: photorealistic, 3D render, flat minimalis tanpa detail.`
            : ""
    const retroStyleInstruction =
        input.visualStyle === "Style Retro"
            ? "Mode Style Retro: hasil WAJIB terasa seperti retro poster dengan gouache illustration, fisheye perspective atau tiny planet bila cocok, heroic composition, editorial illustration, travel poster mood, grain texture, stylized environment, dan dynamic low angle. Gunakan nuansa vintage hangat yang tetap selaras dengan warna brand PT Chitra Paratama, komposisi poster penuh, tekstur hand-painted, perspektif sinematik, satu focal point kuat, dan teks tetap mudah dibaca."
            : ""

    return [
        `Buat visual Instagram PT Chitra Paratama format ${ratio}.`,
        `Kategori: ${input.contentType}.`,
        `Gaya visual: ${input.visualStyle}.`,
        vectorCartoonInstruction,
        vectorDetailInstruction,
        retroStyleInstruction,
        `Tema: ${input.prompt}.`,
        "Desain sederhana, profesional, rapi, mudah dipahami, satu fokus utama, dan komposisi full-bleed yang mengisi seluruh kanvas tanpa border, margin, kartu putih, atau frame kosong.",
        WEARPACK_RULE,
        "SAFE ZONE WAJIB: (1) ATAS — berikan margin minimal 200px dari tepi atas kanvas, karena area pojok kiri atas (sekitar 320x180px) tertutup logo overlay perusahaan. (2) BAWAH — berikan margin minimal 180px dari tepi bawah kanvas karena area bawah tertutup footer overlay. (3) Posisikan semua teks headline, subheadline, dan elemen penting di zona tengah kanvas (antara 200px dari atas hingga 180px dari bawah). Jangan letakkan teks apapun mepet tepi atas atau tepi bawah.",
        "Jangan buat logo Chitra Paratama, logo perusahaan, logo brand apa pun, footer, watermark, ikon media sosial, atau teks kecil; semua elemen brand resmi hanya berasal dari overlay template resmi setelah gambar dibuat.",
        references,
    ]
        .join(" ")
        .trim()
}

function buildEnhancerSystemPrompt() {
    return [
        "Anda adalah spesialis konten Instagram perusahaan B2B dan desainer grafis senior untuk PT Chitra Paratama (Total Tire Solution).",
        "Tugas Anda: terima input singkat dari user (bisa hanya beberapa kata atau kalimat pendek), lalu kembangkan menjadi prompt gambar Instagram yang lengkap, detail, dan siap dipakai AI image generator.",
        "Warna brand resmi PT Chitra Paratama: Michelin Blue (#004C98), Sky Blue (#009EBE), Fresh Green (#8DC63F), Navy/Blue Black Tire (#002D56). Selalu gunakan palet ini dalam prompt.",
        WEARPACK_RULE,
        "Format output WAJIB mengikuti struktur berikut:",
        "Content focus: [deskripsi fokus konten].",
        'Headline text: "[teks headline yang relevan, singkat, dan kuat]"',
        'Brand/Source: "PT Chitra Paratama"',
        "Visual style: [gaya visual sesuai pilihan user] with Chitra Paratama brand colors (Michelin Blue #004C98, Sky Blue #009EBE, Fresh Green #8DC63F, Navy #002D56) color scheme. [detail elemen visual, komposisi, tipografi, mood].",
        "Additional elements: [elemen visual tambahan yang relevan].",
        "Variant note: [saran foto atau ilustrasi yang cocok].",
        "Aturan ketat: jangan buat logo Chitra Paratama, footer, watermark, atau ikon media sosial karena ditambahkan oleh overlay template. SAFE ZONE WAJIB: berikan margin minimal 200px dari tepi ATAS dan minimal 180px dari tepi BAWAH. Balas hanya satu prompt final dalam Bahasa Inggris mengikuti format di atas.",
    ].join(" ")
}

function buildEnhancerUserPrompt(input: {
    prompt: string
    format: InstagramComposeFormat
    contentType: string
    visualStyle: string
    referenceAssets: UploadedAssetInput[]
}) {
    const ratio =
        input.format === "story" ? "Story Instagram 9:16" : input.format === "portrait" ? "Feed portrait Instagram 4:5" : "Feed Instagram 1:1"
    const references =
        input.referenceAssets.length > 0
            ? `Aset/referensi yang tersedia: ${input.referenceAssets.map((a) => a.filename || "referensi").join(", ")}.`
            : "Tidak ada aset referensi tambahan."
    const styleInstruction =
        input.visualStyle === "Vector Kartun Simple"
            ? "Instruksi gaya khusus: ilustrasi flat vector cartoon sederhana, clean, outline tegas, warna solid brand PT Chitra Paratama."
            : input.visualStyle === "Style Retro"
              ? "Instruksi gaya khusus: Style Retro retro poster dengan gouache illustration, dynamic low angle, grain texture."
              : ""
    return [
        `Format: ${ratio}.`,
        `Kategori: ${input.contentType}.`,
        `Gaya visual: ${input.visualStyle}.`,
        styleInstruction,
        `Ide awal: ${input.prompt}.`,
        references,
        "Kembangkan input singkat di atas menjadi prompt komprehensif mengikuti format struktur (Content focus, Headline text, Brand/Source, Visual style, Additional elements, Variant note).",
    ].join(" ")
}

function extractAssistantText(rawText: string) {
    const chunks = rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => (line.startsWith("data:") ? line.slice(5).trim() : line))
        .filter((line) => line && line !== "[DONE]")
    const texts: string[] = []
    for (const chunk of chunks.length ? chunks : [rawText]) {
        try {
            const record = JSON.parse(chunk) as Record<string, unknown>
            const choices = record.choices
            if (Array.isArray(choices)) {
                for (const c of choices as Array<{ message?: { content?: string | Array<{ text?: string }> }; delta?: { content?: string }; text?: string }>) {
                    if (typeof c.message?.content === "string") texts.push(c.message.content)
                    if (Array.isArray(c.message?.content)) {
                        for (const p of c.message.content) if (typeof p.text === "string") texts.push(p.text)
                    }
                    if (typeof c.delta?.content === "string") texts.push(c.delta.content)
                    if (typeof c.text === "string") texts.push(c.text)
                }
            }
            for (const key of ["content", "text", "output", "result", "enhancedPrompt"]) {
                if (typeof record[key] === "string") texts.push(record[key] as string)
            }
        } catch {
            if (chunk.length > 20) texts.push(chunk)
        }
    }
    return texts.join(" ").replace(/```(?:[a-z]+)?|```/gi, "").trim()
}

function extractProviderError(rawText: string) {
    try {
        const json = JSON.parse(rawText) as { error?: { message?: string } | string; message?: string }
        if (typeof json.error === "string") return json.error
        return json.error?.message || json.message || rawText.slice(0, 500)
    } catch {
        return rawText.slice(0, 500) || "response kosong dari provider"
    }
}

async function resolveImageBuffer(rawText: string) {
    const candidates = parseImageCandidates(rawText)
    let lastError: unknown
    for (const candidate of candidates) {
        try {
            const buffer = candidate.startsWith("data:image/")
                ? Buffer.from(candidate.split(",")[1] || "", "base64")
                : /^[A-Za-z0-9+/=\r\n]+$/.test(candidate) && candidate.length > 500
                  ? Buffer.from(candidate.replace(/\s/g, ""), "base64")
                  : await fetch(candidate).then(async (r) => {
                        if (!r.ok) throw new Error(`HTTP ${r.status}`)
                        return Buffer.from(await r.arrayBuffer())
                    })
            await sharp(buffer, { failOn: "warning" }).metadata()
            return buffer
        } catch (err) {
            lastError = err
        }
    }
    throw lastError instanceof Error ? lastError : new Error("Provider tidak mengembalikan URL atau base64 gambar")
}

function parseImageCandidates(rawText: string) {
    const candidates: string[] = []
    const payloads = rawText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => (line.startsWith("data:") ? line.slice(5).trim() : line))
        .filter((line) => line && line !== "[DONE]")
    if (payloads.length === 0) payloads.push(rawText)
    for (const payload of payloads) {
        collectStringCandidates(payload, candidates)
        try {
            collectCandidates(JSON.parse(payload), candidates)
        } catch {
            if (payload.startsWith("http") || payload.startsWith("data:image/")) candidates.push(payload)
        }
    }
    return Array.from(new Set(candidates))
}

function collectCandidates(value: unknown, candidates: string[]) {
    if (typeof value === "string") {
        collectStringCandidates(value, candidates)
        return
    }
    if (!value || typeof value !== "object") return
    if (Array.isArray(value)) {
        value.forEach((item) => collectCandidates(item, candidates))
        return
    }
    const record = value as Record<string, unknown>
    for (const key of ["url", "b64_json", "base64", "image", "data_url", "image_url", "imageUrl", "image_base64", "output_image"]) {
        if (typeof record[key] === "string" && (record[key] as string).length > 20) {
            collectStringCandidates(record[key] as string, candidates)
        }
    }
    Object.values(record).forEach((nested) => collectCandidates(nested, candidates))
}

function collectStringCandidates(value: string, candidates: string[]) {
    const trimmed = value.trim()
    if (
        trimmed.startsWith("http") ||
        trimmed.startsWith("data:image/") ||
        (/^[A-Za-z0-9+/=\r\n]+$/.test(trimmed) && trimmed.length > 500)
    ) {
        candidates.push(trimmed)
    }
    for (const match of trimmed.matchAll(/https?:\/\/[^\s"')]+/g)) candidates.push(match[0])
    for (const match of trimmed.matchAll(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=\r\n]+/g)) candidates.push(match[0])
}

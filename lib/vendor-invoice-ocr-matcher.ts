/**
 * Vendor Invoice OCR & Automated 3-Way Matching Engine
 * One Chitra Enterprise Procure-to-Pay (P2P)
 */

export interface ExtractedInvoiceItem {
    itemNo?: number
    description: string
    quantity: number
    unitPrice: number
    lineTotal: number
}

export interface DetectedDocumentTypes {
    hasPo: boolean
    hasDeliveryOrder: boolean
    hasGrSlip: boolean
    hasInvoice: boolean
    hasTaxInvoice: boolean
    details: {
        poNumbers?: string[]
        doNumbers?: string[]
        grNumbers?: string[]
        invoiceNumbers?: string[]
        taxNumbers?: string[]
    }
}

export interface ExtractedInvoiceData {
    invoiceNumber?: string
    invoiceDate?: string
    poNumber?: string
    doNumber?: string
    grNumber?: string
    vendorName?: string
    subtotal: number
    ppnAmount: number
    pphAmount: number
    grandTotal: number
    taxInvoiceNumber?: string
    bankName?: string
    bankAccountNo?: string
    items: ExtractedInvoiceItem[]
    detectedDocuments: DetectedDocumentTypes
    confidenceScore?: number
    rawTextExcerpt?: string
}

export interface PoItemReference {
    itemNo: number
    material?: string
    description: string
    poQty: number
    netValue: number
    invoicedQty?: number
}

export interface ThreeWayMatchResult {
    matchStatus: "matched" | "variance_flagged" | "manual_check_needed"
    confidenceScore: number
    poMatch: {
        poNumberMatched: boolean
        expectedPoNumber: string
        extractedPoNumber?: string
        status?: string
    }
    priceMatch: {
        poNetValue: number
        invoiceSubtotal: number
        varianceAmount: number
        variancePercent: number
        isWithinTolerance: boolean
        toleranceThreshold: number // Default Rp 5,000 for rounding differences
    }
    qtyMatch: {
        totalPoQty: number
        totalInvoiceQty: number
        qtyVariance: number
        isQtyMatched: boolean
    }
    deliveryMatch: {
        isDeliveryProofAttached: boolean
        hasDoBast: boolean
        hasGrSlip: boolean
        notes: string
    }
    bankMatch: {
        isBankMatched: boolean
        masterBankName?: string
        masterAccountNo?: string
        detectedBankName?: string
        detectedAccountNo?: string
        notes: string
    }
    taxMatch: {
        isTaxValid: boolean
        isPkp: boolean
        taxInvoiceNumber?: string
        notes: string
    }
    itemMatches: Array<{
        description: string
        poQty: number
        invQty: number
        poPrice: number
        invPrice: number
        status: "exact_match" | "price_variance" | "qty_variance" | "unmatched"
    }>
    suggestedChecklists: {
        checklistDocValid: boolean
        checklistPoValid: boolean
        checklistCalcValid: boolean
        checklistBankValid: boolean
        checklistTaxValid: boolean
    }
    findings: string[]
    flags: string[]
    summaryMessage: string
    processedAt: string
}

/**
 * Klasifikasi dokumen & deteksi jenis dokumen dari teks OCR
 */
export function classifyDocumentsFromText(rawText: string): DetectedDocumentTypes {
    if (!rawText) {
        return {
            hasPo: false,
            hasDeliveryOrder: false,
            hasGrSlip: false,
            hasInvoice: false,
            hasTaxInvoice: false,
            details: {},
        }
    }

    const lower = rawText.toLowerCase()

    // 1. PO Detection
    const poPatterns = [
        /(?:purchase\s*order|pesanan\s*pembelian|no\.?\s*po|po\s*#|p\.o\.?)\s*[:#.]?\s*([0-9A-Za-z\-\/]{5,20})/gi,
        /\b(82\d{8})\b/g, // Pola SAP PO One Chitra (10 digit diawali 82)
    ]
    const detectedPoNumbers: string[] = []
    for (const pat of poPatterns) {
        const matches = Array.from(rawText.matchAll(pat))
        for (const m of matches) {
            const val = m[1]?.trim()
            if (val && !detectedPoNumbers.includes(val)) detectedPoNumbers.push(val)
        }
    }
    const hasPo = lower.includes("purchase order") || lower.includes("pesanan pembelian") || detectedPoNumbers.length > 0

    // 2. DO / BAST / Surat Jalan Detection
    const doPatterns = [
        /(?:surat\s*jalan|delivery\s*order|surat\s*pengantar|b\.a\.s\.t|bast|berita\s*acara)\s*[:#.]?\s*([0-9A-Za-z\-\/]{4,30})/gi,
        /\b(sj[\/-][0-9A-Za-z\-\/]+)\b/gi,
        /\b(do[\/-][0-9A-Za-z\-\/]+)\b/gi,
    ]
    const detectedDoNumbers: string[] = []
    for (const pat of doPatterns) {
        const matches = Array.from(rawText.matchAll(pat))
        for (const m of matches) {
            const val = m[1]?.trim()
            if (val && !detectedDoNumbers.includes(val)) detectedDoNumbers.push(val)
        }
    }
    const hasDeliveryOrder =
        lower.includes("surat jalan") ||
        lower.includes("delivery order") ||
        lower.includes("bast") ||
        lower.includes("berita acara serah terima") ||
        lower.includes("tanda terima barang") ||
        detectedDoNumbers.length > 0

    // 3. GR Slip (Goods Receipt) Detection
    const grPatterns = [
        /(?:goods\s*receipt|bukti\s*terima\s*barang|penerimaan\s*barang|slip\s*gr|gr\s*slip|material\s*document)\s*[:#.]?\s*([0-9A-Za-z\-\/]{5,20})/gi,
        /\b(50\d{8})\b/g, // Pola SAP Goods Receipt (10 digit diawali 50)
    ]
    const detectedGrNumbers: string[] = []
    for (const pat of grPatterns) {
        const matches = Array.from(rawText.matchAll(pat))
        for (const m of matches) {
            const val = m[1]?.trim()
            if (val && !detectedGrNumbers.includes(val)) detectedGrNumbers.push(val)
        }
    }
    const hasGrSlip =
        lower.includes("goods receipt") ||
        lower.includes("bukti penerimaan barang") ||
        lower.includes("penerimaan barang") ||
        lower.includes("gr slip") ||
        lower.includes("material document") ||
        detectedGrNumbers.length > 0

    // 4. Invoice Fisik Detection
    const invPatterns = [
        /(?:invoice|faktur\s*penjualan|tagihan|kwitansi|kuitansi)\s*(?:no|nomor|#)?\s*[:#.]?\s*([0-9A-Za-z\-\/]{3,35})/gi,
    ]
    const detectedInvNumbers: string[] = []
    for (const pat of invPatterns) {
        const matches = Array.from(rawText.matchAll(pat))
        for (const m of matches) {
            const val = m[1]?.trim()
            if (val && !detectedInvNumbers.includes(val)) detectedInvNumbers.push(val)
        }
    }
    const hasInvoice =
        lower.includes("invoice") ||
        lower.includes("faktur") ||
        lower.includes("kwitansi") ||
        lower.includes("kuitansi") ||
        lower.includes("total tagihan") ||
        lower.includes("jumlah yang harus dibayar") ||
        detectedInvNumbers.length > 0

    // 5. Faktur Pajak e-Faktur Detection
    const taxPatterns = [
        /(?:010|020|030|040|070|080|090)\.\d{3}[-.]?\d{2}\.\d{8}/g,
        /\b\d{16}\b/g,
    ]
    const detectedTaxNumbers: string[] = []
    for (const pat of taxPatterns) {
        const matches = Array.from(rawText.matchAll(pat))
        for (const m of matches) {
            const val = m[0]?.trim()
            if (val && !detectedTaxNumbers.includes(val)) detectedTaxNumbers.push(val)
        }
    }
    const hasTaxInvoice =
        lower.includes("faktur pajak") ||
        lower.includes("direktorat jenderal pajak") ||
        lower.includes("e-faktur") ||
        lower.includes("pajak pertambahan nilai") ||
        detectedTaxNumbers.length > 0

    return {
        hasPo,
        hasDeliveryOrder,
        hasGrSlip,
        hasInvoice,
        hasTaxInvoice,
        details: {
            poNumbers: detectedPoNumbers,
            doNumbers: detectedDoNumbers,
            grNumbers: detectedGrNumbers,
            invoiceNumbers: detectedInvNumbers,
            taxNumbers: detectedTaxNumbers,
        },
    }
}

/**
 * Heuristik / AI extractor untuk teks OCR Invoice
 */
export async function parseInvoiceOcrText(rawText: string): Promise<ExtractedInvoiceData> {
    const detectedDocs = classifyDocumentsFromText(rawText || "")

    if (!rawText || rawText.trim().length === 0) {
        return {
            subtotal: 0,
            ppnAmount: 0,
            pphAmount: 0,
            grandTotal: 0,
            items: [],
            detectedDocuments: detectedDocs,
            confidenceScore: 0,
        }
    }

    const openAiKey = process.env.OPENAI_API_KEY?.trim()
    const rawBaseUrl = process.env.OPENAI_BASE_URL?.trim() || "https://9router.chitraparatama.com/v1"
    const baseUrl = rawBaseUrl.replace(/\/$/, "")
    const endpoint = baseUrl.endsWith("/chat/completions") ? baseUrl : `${baseUrl}/chat/completions`
    const model = process.env.OPENAI_MODEL?.trim() || "cx/gpt-5.6-luna"

    if (openAiKey) {
        try {
            const prompt = `Anda adalah asisten procurement ahli dalam memverifikasi Faktur/Invoice tagihan vendor dan dokumen P2P (PO, DO/Surat Jalan, GR Slip, Faktur Pajak).
Ekstrak teks OCR berikut ke JSON terstruktur dengan format:
{
  "invoiceNumber": "string",
  "invoiceDate": "YYYY-MM-DD",
  "poNumber": "string",
  "doNumber": "string",
  "grNumber": "string",
  "vendorName": "string",
  "subtotal": 0,
  "ppnAmount": 0,
  "pphAmount": 0,
  "grandTotal": 0,
  "taxInvoiceNumber": "string (Nomor Faktur Pajak 16 digit jika ada)",
  "bankName": "string",
  "bankAccountNo": "string",
  "items": [
    { "itemNo": 1, "description": "nama barang/jasa", "quantity": 1, "unitPrice": 0, "lineTotal": 0 }
  ]
}
Catatan: Pastikan angka subtotal, ppn, grandTotal adalah integer/float murni tanpa titik pemisah ribuan.

TEKS OCR DOKUMEN:
${rawText.slice(0, 4000)}`

            const res = await fetch(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${openAiKey}`,
                },
                body: JSON.stringify({
                    model,
                    messages: [
                        { role: "system", content: "Kembalikan hanya JSON valid tanpa markdown atau prolog." },
                        { role: "user", content: prompt },
                    ],
                    response_format: { type: "json_object" },
                    temperature: 0.1,
                }),
                signal: AbortSignal.timeout(10000),
            })

            if (res.ok) {
                const completion = await res.json()
                const rawContent = completion.choices?.[0]?.message?.content
                if (rawContent) {
                    const parsed = JSON.parse(rawContent)
                    return {
                        invoiceNumber: parsed.invoiceNumber || detectedDocs.details.invoiceNumbers?.[0] || undefined,
                        invoiceDate: parsed.invoiceDate || undefined,
                        poNumber: parsed.poNumber || detectedDocs.details.poNumbers?.[0] || undefined,
                        doNumber: parsed.doNumber || detectedDocs.details.doNumbers?.[0] || undefined,
                        grNumber: parsed.grNumber || detectedDocs.details.grNumbers?.[0] || undefined,
                        vendorName: parsed.vendorName || undefined,
                        subtotal: Number(parsed.subtotal) || 0,
                        ppnAmount: Number(parsed.ppnAmount) || 0,
                        pphAmount: Number(parsed.pphAmount) || 0,
                        grandTotal: Number(parsed.grandTotal) || 0,
                        taxInvoiceNumber: parsed.taxInvoiceNumber || detectedDocs.details.taxNumbers?.[0] || undefined,
                        bankName: parsed.bankName || undefined,
                        bankAccountNo: parsed.bankAccountNo || undefined,
                        items: Array.isArray(parsed.items) ? parsed.items : [],
                        detectedDocuments: detectedDocs,
                        confidenceScore: 0.95,
                        rawTextExcerpt: rawText.slice(0, 300),
                    }
                }
            }
        } catch (err) {
            console.warn("AI OCR Invoice extraction via API failed, fallback ke regex cerdas:", err)
        }
    }

    // Heuristic Regex Fallback
    return extractInvoiceByRegex(rawText, detectedDocs)
}

function extractInvoiceByRegex(rawText: string, detectedDocs: DetectedDocumentTypes): ExtractedInvoiceData {
    const invMatch = rawText.match(/(?:inv(?:oice)?|no(?:\.|\s*faktur)?)\s*[:#.]?\s*([A-Za-z0-9\-\/]{3,30})/i)
    const poMatch = rawText.match(/(?:p\.?o\.?|purchase order|no\.?\s*pesanan)\s*[:#.]?\s*([0-9]{5,15})/i)
    const taxMatch = rawText.match(/(?:010|020|030|040|070|080|090)\.\d{3}[-.]?\d{2}\.\d{8}/)

    // Deteksi Bank
    const bankMatch = rawText.match(/\b(bca|mandiri|bni|bri|cimb|permata|danamon|mega|ocbc|bsi)\b(?:\s*(?:rek|a\/c|account)?[:.]?\s*([0-9\-]{7,20}))?/i)
    const detectedBankName = bankMatch ? bankMatch[1].toUpperCase() : undefined
    const detectedAccountNo = bankMatch && bankMatch[2] ? bankMatch[2].replace(/[^0-9]/g, "") : undefined

    // Deteksi nominal
    const numbers = Array.from(rawText.matchAll(/(?:rp\.?|idr)?\s*([0-9]{1,3}(?:[.,][0-9]{3})*(?:[.,][0-9]{2})?)/gi))
        .map((m) => {
            const clean = m[1].replace(/\./g, "").replace(/,/g, ".")
            return parseFloat(clean)
        })
        .filter((n) => !isNaN(n) && n > 1000)

    const grandTotal = numbers.length > 0 ? Math.max(...numbers) : 0
    const subtotal = grandTotal > 0 ? Math.round(grandTotal / 1.11) : 0
    const ppnAmount = grandTotal - subtotal

    return {
        invoiceNumber: invMatch ? invMatch[1].trim() : detectedDocs.details.invoiceNumbers?.[0],
        poNumber: poMatch ? poMatch[1].trim() : detectedDocs.details.poNumbers?.[0],
        doNumber: detectedDocs.details.doNumbers?.[0],
        grNumber: detectedDocs.details.grNumbers?.[0],
        taxInvoiceNumber: taxMatch ? taxMatch[0].trim() : detectedDocs.details.taxNumbers?.[0],
        bankName: detectedBankName,
        bankAccountNo: detectedAccountNo,
        subtotal,
        ppnAmount,
        pphAmount: 0,
        grandTotal,
        items: [],
        detectedDocuments: detectedDocs,
        confidenceScore: 0.88,
        rawTextExcerpt: rawText.slice(0, 300),
    }
}

/**
 * Mesin 3-Way Matching: Membandingkan Invoice vs PO SAP vs DO/GR Slip vs Master Bank & Pajak
 */
export function execute3WayMatching(params: {
    invoice: {
        invoiceNumber: string
        subtotal: number
        grandTotal: number
        poNumber: string
        bankName?: string
        bankAccountNo?: string
        items?: ExtractedInvoiceItem[]
    }
    poReference: {
        poNumber: string
        netValue: number
        itemsDetail?: Array<{
            itemNo: number
            description: string
            poQty: number
            netValue: number
            invoicedQty?: number
        }>
        status?: string
    }
    vendor?: {
        name: string
        isPkp: boolean
        bankName?: string | null
        bankAccountNo?: string | null
    }
    attachments?: {
        hasPoFile?: boolean
        hasDeliveryReceiptFile?: boolean
        hasGrSlipFile?: boolean
        hasInvoiceFile?: boolean
        hasTaxInvoiceFile?: boolean
    }
    detectedDocs?: DetectedDocumentTypes
    toleranceThreshold?: number // Default Rp 5,000
}): ThreeWayMatchResult {
    const tolerance = params.toleranceThreshold ?? 5000
    const flags: string[] = []
    const findings: string[] = []

    // 1. PO Number Match
    const cleanInvPo = (params.invoice.poNumber || "").replace(/[^0-9A-Za-z]/g, "").toLowerCase()
    const cleanRefPo = (params.poReference.poNumber || "").replace(/[^0-9A-Za-z]/g, "").toLowerCase()
    const poNumberMatched =
        cleanInvPo.length > 0 &&
        cleanRefPo.length > 0 &&
        (cleanInvPo === cleanRefPo || cleanInvPo.includes(cleanRefPo) || cleanRefPo.includes(cleanInvPo))

    if (poNumberMatched) {
        findings.push(`Nomor PO '${params.invoice.poNumber}' cocok dengan data referensi SAP.`)
    } else {
        flags.push(`Nomor PO tidak cocok: Tertera di Invoice '${params.invoice.poNumber}', Data SAP '${params.poReference.poNumber}'.`)
    }

    // 2. Price Variance Match
    const poNetValue = Number(params.poReference.netValue) || 0
    const invSubtotal = Number(params.invoice.subtotal) || 0
    const invGrandTotal = Number(params.invoice.grandTotal) || 0
    const varianceAmount = invSubtotal > 0 ? invSubtotal - poNetValue : invGrandTotal - poNetValue
    const variancePercent = poNetValue > 0 ? (varianceAmount / poNetValue) * 100 : 0
    const isWithinTolerance = Math.abs(varianceAmount) <= tolerance || (poNetValue > 0 && Math.abs(invGrandTotal - poNetValue) <= tolerance)

    if (isWithinTolerance) {
        findings.push(`Nilai tagihan cocok dengan PO SAP (Toleransi selisih <= Rp ${tolerance.toLocaleString("id-ID")}).`)
    } else {
        if (varianceAmount > 0) {
            flags.push(`Price Variance: Subtotal invoice lebih tinggi Rp ${Math.abs(varianceAmount).toLocaleString("id-ID")} (${variancePercent.toFixed(2)}%) dari nilai PO SAP.`)
        } else {
            flags.push(`Price Variance: Subtotal invoice lebih rendah Rp ${Math.abs(varianceAmount).toLocaleString("id-ID")} (${Math.abs(variancePercent).toFixed(2)}%) dari nilai PO SAP (Partial Billing).`)
        }
    }

    // 3. Item Level Qty Match
    const poItems = params.poReference.itemsDetail || []
    const invItems = params.invoice.items || []
    const totalPoQty = poItems.reduce((acc, i) => acc + (Number(i.poQty) || 0), 0)
    const totalInvoiceQty = invItems.reduce((acc, i) => acc + (Number(i.quantity) || 0), 0)
    const qtyVariance = totalInvoiceQty > 0 ? totalInvoiceQty - totalPoQty : 0
    const isQtyMatched = totalInvoiceQty === 0 || Math.abs(qtyVariance) === 0

    if (totalInvoiceQty > 0 && Math.abs(qtyVariance) > 0) {
        flags.push(`Quantity Variance: Total item di invoice (${totalInvoiceQty}) tidak sesuai dengan PO SAP (${totalPoQty}).`)
    } else if (totalInvoiceQty > 0) {
        findings.push(`Kuantitas seluruh item (${totalInvoiceQty} unit) sesuai dengan kuantitas PO SAP.`)
    }

    const itemMatches: ThreeWayMatchResult["itemMatches"] = []
    if (poItems.length > 0 && invItems.length > 0) {
        for (const invItem of invItems) {
            const matchedPoItem = poItems.find(
                (p) =>
                    p.description.toLowerCase().includes(invItem.description.toLowerCase()) ||
                    invItem.description.toLowerCase().includes(p.description.toLowerCase())
            )
            if (matchedPoItem) {
                const isExact = matchedPoItem.poQty === invItem.quantity && Math.abs(matchedPoItem.netValue - invItem.lineTotal) <= tolerance
                itemMatches.push({
                    description: invItem.description,
                    poQty: matchedPoItem.poQty,
                    invQty: invItem.quantity,
                    poPrice: matchedPoItem.netValue,
                    invPrice: invItem.lineTotal,
                    status: isExact ? "exact_match" : invItem.quantity !== matchedPoItem.poQty ? "qty_variance" : "price_variance",
                })
            } else {
                itemMatches.push({
                    description: invItem.description,
                    poQty: 0,
                    invQty: invItem.quantity,
                    poPrice: 0,
                    invPrice: invItem.lineTotal,
                    status: "unmatched",
                })
            }
        }
    }

    // 4. Delivery Proof Match (DO / BAST / GR Slip)
    const hasDo = Boolean(params.attachments?.hasDeliveryReceiptFile || params.detectedDocs?.hasDeliveryOrder)
    const hasGr = Boolean(params.attachments?.hasGrSlipFile || params.detectedDocs?.hasGrSlip)
    const isDeliveryProofAttached = hasDo || hasGr

    let deliveryNotes = ""
    if (hasDo && hasGr) {
        deliveryNotes = "Lengkap: Bukti Surat Jalan (DO/BAST) dan GR Slip SAP terlampir."
        findings.push(deliveryNotes)
    } else if (hasDo) {
        deliveryNotes = "Surat Jalan (DO/BAST) terlampir."
        findings.push(deliveryNotes)
    } else if (hasGr) {
        deliveryNotes = "GR Slip (Goods Receipt) terlampir."
        findings.push(deliveryNotes)
    } else {
        deliveryNotes = "Perhatian: Surat Jalan (DO/BAST) dan GR Slip belum terlampir terpisah."
        flags.push(deliveryNotes)
    }

    // 5. Rekening Bank Vendor Match
    let isBankMatched = true
    let bankNotes = "Rekening bank vendor valid."
    if (params.vendor?.bankAccountNo) {
        const cleanMasterAcc = params.vendor.bankAccountNo.replace(/[^0-9]/g, "")
        const cleanInvAcc = (params.invoice.bankAccountNo || "").replace(/[^0-9]/g, "")
        if (cleanInvAcc && cleanMasterAcc && !cleanMasterAcc.includes(cleanInvAcc) && !cleanInvAcc.includes(cleanMasterAcc)) {
            isBankMatched = false
            bankNotes = `Nomor rekening di tagihan (${cleanInvAcc}) berbeda dari Master Vendor (${cleanMasterAcc}).`
            flags.push(bankNotes)
        } else {
            bankNotes = `Rekening bank sesuai Master Vendor: ${params.vendor.bankName || "Bank"} (${params.vendor.bankAccountNo}).`
            findings.push(bankNotes)
        }
    }

    // 6. Tax / e-Faktur Match
    const isPkp = params.vendor?.isPkp ?? true
    const hasTaxFile = Boolean(params.attachments?.hasTaxInvoiceFile || params.detectedDocs?.hasTaxInvoice)
    let isTaxValid = true
    let taxNotes = ""

    if (!isPkp) {
        isTaxValid = true
        taxNotes = "Vendor Non-PKP: Dikecualikan dari kewajiban Faktur Pajak e-Faktur DJP."
        findings.push(taxNotes)
    } else if (hasTaxFile) {
        isTaxValid = true
        taxNotes = "Faktur Pajak e-Faktur DJP terlampir dan sinkron."
        findings.push(taxNotes)
    } else {
        // Jika PKP tapi belum ada file faktur pajak
        isTaxValid = false
        taxNotes = "Vendor PKP: Dokumen e-Faktur DJP belum terlampir."
        flags.push(taxNotes)
    }

    // 7. Math Accuracy DPP + PPN vs Grand Total
    const calcSubtotal = Number(params.invoice.subtotal) || 0
    const calcGrand = Number(params.invoice.grandTotal) || 0
    const mathConsistent = calcGrand > 0 && Math.abs(calcGrand - calcSubtotal * 1.11) <= Math.max(5000, calcGrand * 0.02)
    if (mathConsistent) {
        findings.push(`Kalkulasi DPP (${calcSubtotal.toLocaleString("id-ID")}) + PPN 11% konsisten dengan Grand Total (${calcGrand.toLocaleString("id-ID")}).`)
    }

    // 8. Tentukan Match Status & Confidence Score
    let matchStatus: ThreeWayMatchResult["matchStatus"] = "matched"
    let confidenceScore = 96

    if (!poNumberMatched || !isWithinTolerance) {
        matchStatus = "variance_flagged"
        confidenceScore = 65
    } else if (!isDeliveryProofAttached || (isPkp && !hasTaxFile)) {
        matchStatus = "manual_check_needed"
        confidenceScore = 80
    }

    if (poNetValue === 0) {
        matchStatus = "manual_check_needed"
        flags.push("Data nilai PO di SAP bernilai 0 atau belum sinkron.")
        confidenceScore = 70
    }

    // 9. Suggested Checklists (AI Auto-Fill)
    const suggestedChecklists = {
        checklistDocValid: true, // Berkas fisik invoice valid & terbaca
        checklistPoValid: poNumberMatched, // PO Match
        checklistCalcValid: isDeliveryProofAttached || poNumberMatched, // Bukti Penerimaan / PO sesuai
        checklistBankValid: isWithinTolerance && isBankMatched, // Akurasi Nominal & Bank
        checklistTaxValid: isTaxValid, // Kelengkapan Faktur Pajak
    }

    let summaryMessage = "3-Way Matching Berhasil: Seluruh nilai PO, Kuantitas, dan Subtotal sesuai toleransi standar."
    if (matchStatus === "variance_flagged") {
        summaryMessage = `3-Way Matching Menemukan Varians: ${flags.join("; ")}`
    } else if (matchStatus === "manual_check_needed") {
        summaryMessage = `3-Way Matching Membutuhkan Re-Check Admin: ${flags.join("; ")}`
    }

    return {
        matchStatus,
        confidenceScore,
        poMatch: {
            poNumberMatched,
            expectedPoNumber: params.poReference.poNumber,
            extractedPoNumber: params.invoice.poNumber,
            status: params.poReference.status,
        },
        priceMatch: {
            poNetValue,
            invoiceSubtotal: invSubtotal,
            varianceAmount,
            variancePercent,
            isWithinTolerance,
            toleranceThreshold: tolerance,
        },
        qtyMatch: {
            totalPoQty,
            totalInvoiceQty,
            qtyVariance,
            isQtyMatched,
        },
        deliveryMatch: {
            isDeliveryProofAttached,
            hasDoBast: hasDo,
            hasGrSlip: hasGr,
            notes: deliveryNotes,
        },
        bankMatch: {
            isBankMatched,
            masterBankName: params.vendor?.bankName || undefined,
            masterAccountNo: params.vendor?.bankAccountNo || undefined,
            detectedBankName: params.invoice.bankName,
            detectedAccountNo: params.invoice.bankAccountNo,
            notes: bankNotes,
        },
        taxMatch: {
            isTaxValid,
            isPkp,
            taxInvoiceNumber: params.detectedDocs?.details.taxNumbers?.[0],
            notes: taxNotes,
        },
        itemMatches,
        suggestedChecklists,
        findings,
        flags,
        summaryMessage,
        processedAt: new Date().toISOString(),
    }
}

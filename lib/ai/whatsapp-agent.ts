import { db } from "@/db";
import {
    whatsappRegisteredNumbers,
    whatsappConversations,
    whatsappMessages,
    whatsappRoleConfigs,
    whatsappKnowledgeBase,
    whatsappKeywordRules,
    quotations,
    quotationApprovalProgress,
    type WorkingHoursMap,
} from "@/db/schema";
import { eq, desc, and, gte, sql } from "drizzle-orm";
import {
    NineRouterClient,
    AiChatMessage,
    AiToolDefinition,
} from "./9router-client";
import {
    checkStockInventory,
    getRevenueSummary,
    createSalesQuotation,
    generateQuotationPdfBuffer,
    getPendingApprovals,
    getQuotationDetail,
    getCustomerInfo,
    getDeliveryStatus,
} from "@/lib/mcp/tools";
import { notifySalesQuotationResult } from "@/lib/whatsapp/notifications";
import {
    DEFAULT_AWAY_MESSAGE,
    DEFAULT_SYSTEM_PROMPT,
    DEFAULT_UNREGISTERED_MESSAGE,
    DEFAULT_WORKING_HOURS,
    getEffectiveWhatsAppSettings,
} from "@/lib/whatsapp/config";
import { toCanonicalAppUrl } from "@/lib/app-url";

const WA_GATEWAY_URL = process.env.WA_GATEWAY_URL || "http://127.0.0.1:3001";

/**
 * Standardize Indonesian phone number to format 628xxx
 */
export function normalizePhoneNumber(raw: string): string {
    const cleaned = raw.replace(/[^0-9]/g, "");
    if (cleaned.startsWith("0")) {
        return `62${cleaned.slice(1)}`;
    }
    if (cleaned.startsWith("8")) {
        return `62${cleaned}`;
    }
    return cleaned;
}

/**
 * Send WhatsApp text message via Gateway
 */
export async function sendWhatsAppMessage(to: string, text: string) {
    try {
        const res = await fetch(`${WA_GATEWAY_URL}/api/send-message`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ to, text }),
        });
        return await res.json();
    } catch (err: any) {
        console.error("Gagal mengirim WhatsApp message via gateway:", err.message);
        return { success: false, error: err.message };
    }
}

/**
 * Send WhatsApp document / media via Gateway
 */
export async function sendWhatsAppDocument(
    to: string,
    options: {
        base64Data?: string;
        documentUrl?: string;
        fileName: string;
        caption?: string;
        mimeType?: string;
    }
) {
    try {
        const resolvedDocUrl = options.documentUrl
            ? options.documentUrl.startsWith("http")
                ? options.documentUrl
                : toCanonicalAppUrl(options.documentUrl)
            : undefined;

        const res = await fetch(`${WA_GATEWAY_URL}/api/send-document`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                to,
                base64Data: options.base64Data,
                documentUrl: resolvedDocUrl,
                fileName: options.fileName,
                caption: options.caption,
                mimeType: options.mimeType || "application/pdf",
            }),
        });
        return await res.json();
    } catch (err: any) {
        console.error("Gagal mengirim WhatsApp document via gateway:", err.message);
        return { success: false, error: err.message };
    }
}

function isWithinWorkingHours(config: WorkingHoursMap | null | undefined): boolean {
    const map = config || DEFAULT_WORKING_HOURS;
    const now = new Date();
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Asia/Makassar",
        weekday: "long",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
    }).formatToParts(now);

    const weekdayRaw = parts.find((p) => p.type === "weekday")?.value?.toLowerCase() || "monday";
    const hour = parts.find((p) => p.type === "hour")?.value || "09";
    const minute = parts.find((p) => p.type === "minute")?.value || "00";
    const currentHHmm = `${hour.padStart(2, "0")}:${minute.padStart(2, "0")}`;

    const dayKey = weekdayRaw as keyof WorkingHoursMap;
    const dayCfg = map[dayKey];
    if (!dayCfg || !dayCfg.enabled) return false;

    return currentHHmm >= dayCfg.start && currentHHmm <= dayCfg.end;
}

function matchesKeywordRule(
    text: string,
    pattern: string,
    matchType: string
): boolean {
    const normalizedText = text.trim().toLowerCase();
    const normalizedPattern = pattern.trim().toLowerCase();
    if (!normalizedPattern) return false;

    if (matchType === "exact") {
        return normalizedText === normalizedPattern;
    }
    if (matchType === "regex") {
        try {
            const re = new RegExp(pattern, "i");
            return re.test(text);
        } catch {
            return false;
        }
    }
    return normalizedText.includes(normalizedPattern);
}

function selectRelevantKnowledge(
    entries: Array<{
        id: string;
        title: string;
        category: string;
        keywords: string | null;
        content: string;
        attachmentUrl: string | null;
    }>,
    userText: string,
    maxEntries = 5
) {
    if (entries.length === 0) return [];
    const tokens = userText
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((t) => t.length >= 3);

    const scored = entries.map((entry) => {
        const haystack = `${entry.title} ${entry.category} ${entry.keywords || ""} ${entry.content}`.toLowerCase();
        let score = 0;
        for (const tok of tokens) {
            if (haystack.includes(tok)) score += 1;
            if ((entry.keywords || "").toLowerCase().includes(tok)) score += 2;
            if (entry.title.toLowerCase().includes(tok)) score += 2;
        }
        return { entry, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const matched = scored.filter((s) => s.score > 0).slice(0, maxEntries).map((s) => s.entry);
    if (matched.length > 0) return matched;
    return entries.slice(0, Math.min(3, entries.length));
}

function buildToolDefinitions(allowedToolNames: Set<string>): AiToolDefinition[] {
    const defs: AiToolDefinition[] = [];

    if (allowedToolNames.has("check_stock_inventory")) {
        defs.push({
            type: "function",
            function: {
                name: "check_stock_inventory",
                description: "Mengecek stok produk dan ketersediaan barang di gudang ONE-CHITRA.",
                parameters: {
                    type: "object",
                    properties: {
                        query: { type: "string", description: "Nama atau kode barang atau ukuran ban (misal: '12.00R24')" },
                        warehouseName: { type: "string", description: "Nama gudang jika spesifik (misal: Balikpapan)" },
                    },
                },
            },
        });
    }

    if (allowedToolNames.has("get_revenue_summary")) {
        defs.push({
            type: "function",
            function: {
                name: "get_revenue_summary",
                description: "Mengambil data omset penjualan dan performa finansial ONE-CHITRA.",
                parameters: {
                    type: "object",
                    properties: {
                        period: { type: "string", enum: ["today", "this_month", "this_year"], description: "Periode analisa omset" },
                    },
                },
            },
        });
    }

    if (allowedToolNames.has("create_sales_quotation")) {
        defs.push({
            type: "function",
            function: {
                name: "create_sales_quotation",
                description: "Membuat penawaran harga (Quotation) resmi dan nomor quotation di ONE-CHITRA.",
                parameters: {
                    type: "object",
                    properties: {
                        customerName: { type: "string", description: "Nama perusahaan / customer pembeli" },
                        items: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    productQuery: { type: "string", description: "Nama barang / part number" },
                                    quantity: { type: "number", description: "Jumlah unit barang" },
                                    unitPrice: { type: "number", description: "Harga satuan per unit jika diminta" },
                                },
                                required: ["productQuery", "quantity"],
                            },
                        },
                        clientNote: { type: "string", description: "Catatan penawaran" },
                    },
                    required: ["customerName", "items"],
                },
            },
        });
    }

    if (allowedToolNames.has("get_pending_approvals")) {
        defs.push({
            type: "function",
            function: {
                name: "get_pending_approvals",
                description: "Melihat daftar penawaran harga (Quotation) yang sedang menunggu persetujuan (approval) dari user pengirim.",
                parameters: {
                    type: "object",
                    properties: {},
                },
            },
        });
    }

    if (allowedToolNames.has("get_quotation_detail")) {
        defs.push({
            type: "function",
            function: {
                name: "get_quotation_detail",
                description: "Melihat rincian barang, harga, estimasi margin %, serta progress rantai approval untuk suatu quotation.",
                parameters: {
                    type: "object",
                    properties: {
                        quotationQuery: { type: "string", description: "Nomor quotation (misal QUO/2026/11/0001) atau ID angka" },
                    },
                    required: ["quotationQuery"],
                },
            },
        });
    }

    if (allowedToolNames.has("get_customer_info")) {
        defs.push({
            type: "function",
            function: {
                name: "get_customer_info",
                description: "Mencari profil pelanggan, alamat, kontak person, dan riwayat pesanan (Sales Orders) terakhir.",
                parameters: {
                    type: "object",
                    properties: {
                        query: { type: "string", description: "Nama pelanggan atau kode customer" },
                    },
                    required: ["query"],
                },
            },
        });
    }

    if (allowedToolNames.has("get_delivery_status")) {
        defs.push({
            type: "function",
            function: {
                name: "get_delivery_status",
                description: "Melacak status Surat Jalan pengiriman barang (DO), armada truk, nama supir, dan estimasi tiba.",
                parameters: {
                    type: "object",
                    properties: {
                        query: { type: "string", description: "Nomor Delivery / Surat Jalan, nomor DO SAP, atau nopol truk" },
                    },
                    required: ["query"],
                },
            },
        });
    }

    return defs;
}

/**
 * Main WhatsApp AI Agent Handler (Production Webhook & Simulator Dry-Run)
 */
export async function processWhatsAppIncomingMessage(params: {
    phoneNumber: string;
    senderName?: string;
    text: string;
    messageId?: string;
    dryRun?: boolean;
    simulateRole?: string;
    bypassWorkingHours?: boolean;
    simulatorHistory?: AiChatMessage[];
}) {
    const isDryRun = Boolean(params.dryRun);
    const phone = normalizePhoneNumber(params.phoneNumber);
    const userText = params.text.trim();

    console.log(
        `[WA Agent${isDryRun ? " SIMULATOR" : ""}] Memproses pesan dari ${phone} (${params.senderName || "-"}): "${userText}"`
    );

    const effective = await getEffectiveWhatsAppSettings();
    const settings = effective.row;

    // 1. Validasi Whitelist & Unregistered Mode
    let registered: any = null;
    let isGuestMode = false;

    if (isDryRun && params.simulateRole) {
        if (params.simulateRole === "guest") {
            isGuestMode = true;
        } else {
            registered = {
                phoneNumber: phone,
                contactName: params.senderName || `Simulator (${params.simulateRole})`,
                role: params.simulateRole,
                userId: null,
                canAccessRevenue: ["admin", "management"].includes(params.simulateRole),
                canAccessStock: true,
                canAccessQuotation: ["admin", "management", "sales"].includes(params.simulateRole),
                isActive: true,
            };
        }
    } else {
        registered = await db
            .select()
            .from(whatsappRegisteredNumbers)
            .where(eq(whatsappRegisteredNumbers.phoneNumber, phone))
            .limit(1)
            .then((res) => res[0]);
    }

    if (!registered && !isGuestMode) {
        const mode = settings.unregisteredMode || "reject";
        const unregMsg =
            settings.unregisteredMessage?.trim() ||
            DEFAULT_UNREGISTERED_MESSAGE;

        if (mode === "reject") {
            if (!isDryRun) {
                await sendWhatsAppMessage(phone, unregMsg);
            }
            return {
                success: false,
                reason: "unregistered",
                routeTaken: "unregistered_reject",
                reply: unregMsg,
            };
        }

        if (mode === "forward_inbox") {
            let conv = await db
                .select()
                .from(whatsappConversations)
                .where(eq(whatsappConversations.phoneNumber, phone))
                .limit(1)
                .then((r) => r[0]);

            if (!conv && !isDryRun) {
                const [created] = await db
                    .insert(whatsappConversations)
                    .values({
                        phoneNumber: phone,
                        contactName: params.senderName || phone,
                        isRegistered: false,
                        aiPaused: true,
                        unreadCount: 1,
                        lastMessageAt: new Date(),
                    })
                    .returning();
                conv = created;
            } else if (conv && !isDryRun) {
                await db
                    .update(whatsappConversations)
                    .set({
                        contactName: params.senderName || conv.contactName || phone,
                        unreadCount: (conv.unreadCount || 0) + 1,
                        lastMessageAt: new Date(),
                        updatedAt: new Date(),
                    })
                    .where(eq(whatsappConversations.id, conv.id));
            }

            if (conv && !isDryRun) {
                await db.insert(whatsappMessages).values({
                    conversationId: conv.id,
                    phoneNumber: phone,
                    direction: "inbound",
                    senderRole: "user",
                    messageType: "text",
                    content: userText,
                    status: "delivered",
                });
                if (unregMsg) {
                    await sendWhatsAppMessage(phone, unregMsg);
                    await db.insert(whatsappMessages).values({
                        conversationId: conv.id,
                        phoneNumber: phone,
                        direction: "outbound",
                        senderRole: "system",
                        messageType: "text",
                        content: unregMsg,
                        status: "sent",
                    });
                }
            }

            return {
                success: true,
                routeTaken: "unregistered_forward_inbox",
                reply: unregMsg,
            };
        }

        // guest_limited
        isGuestMode = true;
    }

    if (registered && !registered.isActive) {
        const inactiveReply = `Mohon maaf ${registered.contactName}, akun WhatsApp Anda saat ini berstatus *Non-Aktif*. Silakan hubungi Administrator ONE-CHITRA.`;
        if (!isDryRun) {
            await sendWhatsAppMessage(phone, inactiveReply);
        }
        return { success: false, reason: "inactive", routeTaken: "inactive", reply: inactiveReply };
    }

    // 2. Conversation & History (lewati DB insert jika dryRun)
    let conversation: any = null;
    if (!isDryRun) {
        conversation = await db
            .select()
            .from(whatsappConversations)
            .where(eq(whatsappConversations.phoneNumber, phone))
            .limit(1)
            .then((res) => res[0]);

        if (!conversation) {
            const [newConv] = await db
                .insert(whatsappConversations)
                .values({
                    phoneNumber: phone,
                    contactName: registered?.contactName || params.senderName || phone,
                    isRegistered: !isGuestMode,
                    unreadCount: 1,
                    context: {},
                    lastMessageAt: new Date(),
                })
                .returning();
            conversation = newConv;
        } else {
            await db
                .update(whatsappConversations)
                .set({
                    contactName: registered?.contactName || conversation.contactName || params.senderName || phone,
                    isRegistered: !isGuestMode,
                    unreadCount: (conversation.unreadCount || 0) + 1,
                    lastMessageAt: new Date(),
                    updatedAt: new Date(),
                })
                .where(eq(whatsappConversations.id, conversation.id));
        }

        await db.insert(whatsappMessages).values({
            conversationId: conversation.id,
            phoneNumber: phone,
            direction: "inbound",
            senderRole: "user",
            messageType: "text",
            content: userText,
            status: "delivered",
        });

        // 2B. Cek Human Takeover / Pause AI
        if (conversation.aiPaused) {
            return {
                success: true,
                processed: "ai_paused",
                routeTaken: "human_takeover",
            };
        }

        // 2C. Cek Rate Limit per Menit
        if (settings.rateLimitPerMinute > 0) {
            const oneMinuteAgo = new Date(Date.now() - 60 * 1000);
            const [rateRow] = await db
                .select({ count: sql<number>`count(*)::int` })
                .from(whatsappMessages)
                .where(
                    and(
                        eq(whatsappMessages.phoneNumber, phone),
                        eq(whatsappMessages.direction, "inbound"),
                        gte(whatsappMessages.createdAt, oneMinuteAgo)
                    )
                );

            if ((rateRow?.count || 0) > settings.rateLimitPerMinute) {
                const rateMsg = `Mohon tunggu sebentar, Anda mengirim terlalu banyak pesan dalam 1 menit (maksimal ${settings.rateLimitPerMinute} pesan/menit).`;
                await sendWhatsAppMessage(phone, rateMsg);
                await db.insert(whatsappMessages).values({
                    conversationId: conversation.id,
                    phoneNumber: phone,
                    direction: "outbound",
                    senderRole: "system",
                    content: rateMsg,
                    status: "sent",
                });
                return { success: false, reason: "rate_limited", routeTaken: "rate_limited" };
            }
        }
    }

    const contextObj = (conversation?.context as any) || {};

    // 3. INTERACTIVE TWO-WAY APPROVAL (Hanya untuk registered non-guest & non-dryRun)
    if (!isDryRun && registered && !isGuestMode) {
        if (contextObj.pendingApproval) {
            const pending = contextObj.pendingApproval;
            const isExpired = Date.now() > (pending.expiresAt || 0);

            if (isExpired) {
                await db.update(whatsappConversations).set({ context: {} }).where(eq(whatsappConversations.id, conversation.id));
                const expiredMsg = `⏱️ Sesi konfirmasi untuk penawaran *${pending.quotationNumber}* telah kedaluwarsa.\nSilakan ketik ulang perintah approval (contoh: *SETUJU ${pending.quotationNumber}*).`;
                await sendWhatsAppMessage(phone, expiredMsg);
                await db.insert(whatsappMessages).values({
                    conversationId: conversation.id,
                    phoneNumber: phone,
                    direction: "outbound",
                    senderRole: "system",
                    content: expiredMsg,
                });
                return { success: true, processed: "approval_expired", routeTaken: "approval_expired" };
            }

            const normalizedCmd = userText.toLowerCase().trim();
            if (/^(ya|yes|ok|setuju|confirm|lanjut)$/i.test(normalizedCmd)) {
                const isApproved = pending.action === "approve";
                const newStatus = isApproved ? "approved" : "rejected";

                await db
                    .update(quotationApprovalProgress)
                    .set({
                        status: newStatus,
                        actedAt: new Date(),
                        comment: pending.comment || (isApproved ? "Disetujui via WhatsApp Bot" : "Ditolak via WhatsApp Bot"),
                    })
                    .where(eq(quotationApprovalProgress.id, pending.progressId));

                if (isApproved) {
                    const remainingSteps = await db
                        .select()
                        .from(quotationApprovalProgress)
                        .where(
                            and(
                                eq(quotationApprovalProgress.quotationId, pending.quotationId),
                                eq(quotationApprovalProgress.status, "pending")
                            )
                        );

                    if (remainingSteps.length === 0) {
                        await db
                            .update(quotations)
                            .set({
                                status: "approved",
                                approvedAt: new Date(),
                                approvedBy: registered.userId || "whatsapp-bot",
                            })
                            .where(eq(quotations.id, pending.quotationId));
                    }
                } else {
                    await db
                        .update(quotations)
                        .set({
                            status: "rejected",
                            rejectedAt: new Date(),
                            rejectedBy: registered.userId || "whatsapp-bot",
                            rejectionReason: pending.comment || "Ditolak via WhatsApp",
                        })
                        .where(eq(quotations.id, pending.quotationId));
                }

                await db.update(whatsappConversations).set({ context: {} }).where(eq(whatsappConversations.id, conversation.id));

                const successReply = isApproved
                    ? `✅ *BERHASIL DISETUJUI!*\n\nPenawaran *${pending.quotationNumber}* telah resmi disetujui.\n• Catatan: ${pending.comment || "-"}\n\nNotifikasi otomatis telah dikirimkan ke Sales terkait.`
                    : `❌ *PENAWARAN DITOLAK!*\n\nPenawaran *${pending.quotationNumber}* telah ditandai ditolak.\n• Alasan: ${pending.comment || "-"}\n\nSales terkait telah diberitahu untuk melakukan revisi.`;

                await sendWhatsAppMessage(phone, successReply);
                await db.insert(whatsappMessages).values({
                    conversationId: conversation.id,
                    phoneNumber: phone,
                    direction: "outbound",
                    senderRole: "system",
                    content: successReply,
                });

                await notifySalesQuotationResult({
                    quotationId: pending.quotationId,
                    status: isApproved ? "approved" : "rejected",
                    approverName: registered.contactName,
                    comment: pending.comment,
                });

                return { success: true, processed: "approval_executed", routeTaken: "approval_executed" };
            } else if (/^(batal|cancel|tidak|no|stop)$/i.test(normalizedCmd)) {
                await db.update(whatsappConversations).set({ context: {} }).where(eq(whatsappConversations.id, conversation.id));
                const cancelReply = `Tindakan approval untuk *${pending.quotationNumber}* telah *DIBATALKAN*. Status penawaran tidak berubah.`;
                await sendWhatsAppMessage(phone, cancelReply);
                await db.insert(whatsappMessages).values({
                    conversationId: conversation.id,
                    phoneNumber: phone,
                    direction: "outbound",
                    senderRole: "system",
                    content: cancelReply,
                });
                return { success: true, processed: "approval_cancelled", routeTaken: "approval_cancelled" };
            }
        }

        const approveMatch = userText.match(/^(?:approve|setuju|acc)\s+(quo\/[a-zA-Z0-9\/\-_]+|\d+)(.*)$/i);
        const rejectMatch = userText.match(/^(?:reject|tolak)\s+(quo\/[a-zA-Z0-9\/\-_]+|\d+)(.*)$/i);

        if (approveMatch || rejectMatch) {
            const isApprove = !!approveMatch;
            const match = (approveMatch || rejectMatch)!;
            const targetQuery = match[1].trim();
            const userComment = match[2].trim();

            const quoRes = await getQuotationDetail({ quotationQuery: targetQuery });
            if (!quoRes.found || !quoRes.quotation) {
                const notFoundMsg = `Penawaran dengan nomor atau ID "*${targetQuery}*" tidak ditemukan di sistem.`;
                await sendWhatsAppMessage(phone, notFoundMsg);
                return { success: false, reason: "not_found", routeTaken: "approval_not_found" };
            }

            const quo = quoRes.quotation;
            const pendingStep = await db
                .select()
                .from(quotationApprovalProgress)
                .where(
                    and(
                        eq(quotationApprovalProgress.quotationId, quo.id),
                        eq(quotationApprovalProgress.status, "pending")
                    )
                )
                .orderBy(quotationApprovalProgress.stepOrder)
                .limit(1)
                .then((r) => r[0]);

            if (!pendingStep) {
                const notPendingMsg = `Penawaran *${quo.quotationNumber}* saat ini berstatus *${quo.status}* dan tidak sedang menunggu approval.`;
                await sendWhatsAppMessage(phone, notPendingMsg);
                return { success: false, reason: "no_pending_step", routeTaken: "approval_no_pending" };
            }

            const isAssigned = registered.userId && registered.userId === pendingStep.assignedUserId;
            const isExecutive = registered.role === "management" || registered.role === "admin";

            if (!isAssigned && !isExecutive) {
                const deniedMsg = `Mohon maaf ${registered.contactName}, penawaran *${quo.quotationNumber}* ini saat ini sedang ditugaskan kepada PIC approval lain (${pendingStep.stepLabel}).`;
                await sendWhatsAppMessage(phone, deniedMsg);
                return { success: false, reason: "unauthorized", routeTaken: "approval_unauthorized" };
            }

            const timeoutMs = (settings.approvalTimeoutMinutes || 10) * 60 * 1000;
            const pendingData = {
                quotationId: quo.id,
                quotationNumber: quo.quotationNumber,
                progressId: pendingStep.id,
                action: isApprove ? "approve" : "reject",
                comment: userComment || (isApprove ? "Disetujui via WhatsApp" : "Ditolak via WhatsApp"),
                expiresAt: Date.now() + timeoutMs,
            };

            await db
                .update(whatsappConversations)
                .set({ context: { ...contextObj, pendingApproval: pendingData } })
                .where(eq(whatsappConversations.id, conversation.id));

            const confirmPrompt =
                `⚠️ *KONFIRMASI ${isApprove ? "PERSETUJUAN" : "PENOLAKAN"} PENAWARAN*\n\n` +
                `Mohon konfirmasi tindakan Anda (berlaku ${settings.approvalTimeoutMinutes || 10} menit):\n` +
                `• *Nomor Quotation:* ${quo.quotationNumber}\n` +
                `• *Customer:* ${quo.customerName}\n` +
                `• *Sales Person:* ${quo.salesPersonName}\n` +
                `• *Total Nilai:* ${quo.formattedTotal}\n` +
                `• *Estimasi Margin:* ${quo.estimatedMarginPct}%\n` +
                `• *Tahap Approval:* ${pendingStep.stepLabel}\n` +
                `• *Tindakan:* ${isApprove ? "SETUJU (APPROVE)" : "TOLAK (REJECT)"}\n` +
                `• *Catatan:* ${pendingData.comment}\n\n` +
                `👉 Balas *YA* untuk memproses tindakan ini sekarang.\n` +
                `👉 Balas *BATAL* untuk membatalkan.`;

            await sendWhatsAppMessage(phone, confirmPrompt);
            await db.insert(whatsappMessages).values({
                conversationId: conversation.id,
                phoneNumber: phone,
                direction: "outbound",
                senderRole: "system",
                content: confirmPrompt,
            });

            return { success: true, processed: "confirmation_requested", routeTaken: "approval_confirm" };
        }
    }

    // 4. KEYWORD AUTO-REPLY INSTAN (Tanpa LLM)
    const activeKeywordRules = await db
        .select()
        .from(whatsappKeywordRules)
        .where(eq(whatsappKeywordRules.isActive, true))
        .orderBy(desc(whatsappKeywordRules.priority));

    for (const rule of activeKeywordRules) {
        if (matchesKeywordRule(userText, rule.pattern, rule.matchType)) {
            if (!isDryRun) {
                await db
                    .update(whatsappKeywordRules)
                    .set({ hitCount: (rule.hitCount || 0) + 1 })
                    .where(eq(whatsappKeywordRules.id, rule.id));

                await sendWhatsAppMessage(phone, rule.responseText);
                if (rule.attachmentUrl) {
                    const fileName = rule.attachmentUrl.split("/").pop() || "lampiran.pdf";
                    await sendWhatsAppDocument(phone, {
                        documentUrl: rule.attachmentUrl,
                        fileName,
                        caption: rule.name,
                    });
                }
                if (conversation) {
                    await db.insert(whatsappMessages).values({
                        conversationId: conversation.id,
                        phoneNumber: phone,
                        direction: "outbound",
                        senderRole: "system",
                        messageType: rule.attachmentUrl ? "document" : "text",
                        content: rule.responseText,
                        mediaUrl: rule.attachmentUrl || null,
                        status: "sent",
                    });
                }
            }
            return {
                success: true,
                reply: rule.responseText,
                routeTaken: `keyword_rule:${rule.name}`,
                toolCallsCount: 0,
                toolCalls: [],
            };
        }
    }

    // 5. GLOBAL AI MASTER SWITCH
    if (!settings.aiEnabled) {
        return {
            success: true,
            processed: "ai_disabled",
            routeTaken: "ai_disabled",
            reply: isDryRun ? "[AI Global dinonaktifkan pada pengaturan Automation]" : undefined,
        };
    }

    // 6. JAM OPERASIONAL & AWAY MESSAGE
    if (settings.workingHoursEnabled && !params.bypassWorkingHours) {
        if (!isWithinWorkingHours(settings.workingHoursConfig)) {
            const awayMsg = settings.awayMessage?.trim() || DEFAULT_AWAY_MESSAGE;
            if (!isDryRun) {
                await sendWhatsAppMessage(phone, awayMsg);
                if (conversation) {
                    await db.insert(whatsappMessages).values({
                        conversationId: conversation.id,
                        phoneNumber: phone,
                        direction: "outbound",
                        senderRole: "system",
                        content: awayMsg,
                        status: "sent",
                    });
                }
            }
            return {
                success: true,
                processed: "outside_working_hours",
                routeTaken: "away_message",
                reply: awayMsg,
            };
        }
    }

    // 7. SUSUN KONTEKS AI: HISTORY, ROLE OVERRIDE, KNOWLEDGE BASE & MCP TOOLS
    const historyLimit = Math.max(1, Math.min(30, settings.maxHistoryMessages || 8));
    let history: AiChatMessage[] = [];

    if (isDryRun) {
        history = [...(params.simulatorHistory || []), { role: "user" as const, content: userText }].slice(-historyLimit);
    } else if (conversation) {
        const recentMessages = await db
            .select()
            .from(whatsappMessages)
            .where(eq(whatsappMessages.conversationId, conversation.id))
            .orderBy(desc(whatsappMessages.createdAt))
            .limit(historyLimit);

        history = recentMessages.reverse().map((m) => ({
            role: (m.direction === "inbound" ? "user" : "assistant") as "user" | "assistant",
            content: m.content,
        }));
    }

    const activeRoleName = isGuestMode ? "guest" : registered?.role || "external";
    const roleConfig = !isGuestMode
        ? await db
              .select()
              .from(whatsappRoleConfigs)
              .where(eq(whatsappRoleConfigs.role, activeRoleName))
              .limit(1)
              .then((r) => r[0])
        : null;

    // Intersection antara Tool Matrix Role dan Flag per-nomor
    const allowedToolSet = new Set<string>();
    if (!isGuestMode && registered) {
        const roleTools = new Set<string>(
            roleConfig?.isActive && Array.isArray(roleConfig.allowedTools)
                ? roleConfig.allowedTools
                : [
                      "check_stock_inventory",
                      "get_revenue_summary",
                      "create_sales_quotation",
                      "get_pending_approvals",
                      "get_quotation_detail",
                      "get_customer_info",
                      "get_delivery_status",
                  ]
        );

        for (const t of roleTools) {
            if (t === "check_stock_inventory" && !registered.canAccessStock) continue;
            if (t === "get_revenue_summary" && !registered.canAccessRevenue) continue;
            if (t === "create_sales_quotation" && !registered.canAccessQuotation) continue;
            allowedToolSet.add(t);
        }
    }

    const availableTools = buildToolDefinitions(allowedToolSet);

    // Knowledge Base injection
    const kbRows = await db
        .select()
        .from(whatsappKnowledgeBase)
        .where(
            isGuestMode
                ? and(eq(whatsappKnowledgeBase.isActive, true), eq(whatsappKnowledgeBase.isPublicGuest, true))
                : eq(whatsappKnowledgeBase.isActive, true)
        );

    const relevantKb = selectRelevantKnowledge(kbRows, userText, 5);
    const kbSection =
        relevantKb.length > 0
            ? `\n\nReferensi Knowledge Base & SOP:\n` +
              relevantKb
                  .map(
                      (k, idx) =>
                          `${idx + 1}. [${k.category}] ${k.title}:\n${k.content.slice(0, 600)}${
                              k.attachmentUrl ? `\n(Lampiran: ${toCanonicalAppUrl(k.attachmentUrl)})` : ""
                          }`
                  )
                  .join("\n\n")
            : "";

    const basePrompt = settings.systemPrompt?.trim() || DEFAULT_SYSTEM_PROMPT;
    const rolePersona = roleConfig?.isActive && roleConfig.personaPrompt ? `\n\nInstruksi Khusus Role (${roleConfig.displayName}):\n${roleConfig.personaPrompt}` : "";
    const guestConstraint = isGuestMode
        ? `\n\nMODE TAMU TERBATAS: Pengirim belum terdaftar di sistem internal. Jawab hanya berdasarkan Referensi Knowledge Base publik di atas. JANGAN mengarang data stok, harga, atau transaksi ERP.`
        : `\n\nPengguna yang sedang berinteraksi:\n- Nama: ${registered.contactName}\n- Role: ${registered.role}\n- Nomor HP: ${phone}\n- Hak Akses: Revenue=${registered.canAccessRevenue}, Stok=${registered.canAccessStock}, Quotation=${registered.canAccessQuotation}`;

    const systemPrompt = `${basePrompt}${rolePersona}${guestConstraint}${kbSection}`;

    const messagesToSend: AiChatMessage[] = [
        { role: "system", content: systemPrompt },
        ...history,
    ];

    // 8. Eksekusi AI Client dengan Konfigurasi Dinamis
    const client = new NineRouterClient({
        primaryProvider: (settings.primaryProvider as "9router" | "ollama") || "9router",
        fallbackProvider: (settings.fallbackProvider as "ollama" | "9router" | "none") || "ollama",
        baseUrl: effective.resolvedPrimaryBaseUrl,
        apiKey: effective.resolvedPrimaryApiKey,
        model: effective.resolvedPrimaryModel,
        timeoutMs: settings.timeoutMs || 30000,
        ollamaUrl: effective.resolvedFallbackBaseUrl,
        ollamaModel: effective.resolvedFallbackModel,
        ollamaApiKey: effective.resolvedFallbackApiKey,
    });

    const overrideModel = roleConfig?.isActive && roleConfig.modelOverride ? roleConfig.modelOverride : undefined;
    const overrideTemp =
        roleConfig?.isActive && roleConfig.temperatureOverride !== null && roleConfig.temperatureOverride !== undefined
            ? roleConfig.temperatureOverride
            : settings.temperature ?? 0.2;

    const aiStartedAt = Date.now();
    const response = await client.chatCompletion(messagesToSend, availableTools, {
        model: overrideModel,
        temperature: overrideTemp,
    });

    let assistantReply = response.message?.content || "";
    let finalProvider = response.provider;
    let finalModel = response.modelUsed || overrideModel || effective.resolvedPrimaryModel;
    const executedToolCalls: any[] = [];
    let quotationToDeliver: { quotationId: number; quotationNumber: string } | null = null;

    if (response.message?.tool_calls && response.message.tool_calls.length > 0) {
        const toolCalls = response.message.tool_calls;
        messagesToSend.push(response.message);

        for (const tc of toolCalls) {
            const funcName = tc.function.name;
            let args: any = {};
            try {
                args = JSON.parse(tc.function.arguments);
            } catch {
                args = {};
            }

            console.log(`[WA Agent] Menjalankan tool: ${funcName}`, args);
            let toolOutput: any;

            if (!allowedToolSet.has(funcName)) {
                toolOutput = { error: `Akses ditolak: Tool ${funcName} tidak diizinkan untuk role ${activeRoleName}.` };
            } else if (funcName === "check_stock_inventory") {
                toolOutput = await checkStockInventory(args);
            } else if (funcName === "get_revenue_summary") {
                toolOutput = await getRevenueSummary(args);
            } else if (funcName === "create_sales_quotation") {
                if (isDryRun) {
                    toolOutput = {
                        dryRun: true,
                        note: "Simulasi create_sales_quotation berhasil divalidasi (tidak membuat quotation nyata di database saat mode Simulator).",
                        args,
                    };
                } else {
                    toolOutput = await createSalesQuotation({
                        ...args,
                        salesPersonId: registered?.userId || undefined,
                    });
                    if (toolOutput.success) {
                        quotationToDeliver = {
                            quotationId: toolOutput.quotationId,
                            quotationNumber: toolOutput.quotationNumber,
                        };
                    }
                }
            } else if (funcName === "get_pending_approvals") {
                toolOutput = await getPendingApprovals({
                    userId: registered?.userId || undefined,
                    phoneNumber: phone,
                });
            } else if (funcName === "get_quotation_detail") {
                toolOutput = await getQuotationDetail(args);
            } else if (funcName === "get_customer_info") {
                toolOutput = await getCustomerInfo(args);
            } else if (funcName === "get_delivery_status") {
                toolOutput = await getDeliveryStatus(args);
            }

            executedToolCalls.push({ name: funcName, args, result: toolOutput });

            messagesToSend.push({
                role: "tool",
                name: funcName,
                tool_call_id: tc.id,
                content: JSON.stringify(toolOutput),
            });
        }

        const secondTurn = await client.chatCompletion(messagesToSend, undefined, {
            model: overrideModel,
            temperature: overrideTemp,
        });
        assistantReply = secondTurn.message?.content || "Selesai diproses.";
        finalProvider = secondTurn.provider || finalProvider;
        finalModel = secondTurn.modelUsed || finalModel;
    }

    if (!assistantReply && !response.success) {
        assistantReply = `Mohon maaf, layanan AI sedang mengalami gangguan sementara (${response.rawError || "timeout"}). Silakan coba lagi beberapa saat.`;
    }

    const totalLatencyMs = Date.now() - aiStartedAt;

    // 9. Kirim Balasan & Simpan Outbound Message (kecuali dryRun)
    if (!isDryRun) {
        await sendWhatsAppMessage(phone, assistantReply);

        if (quotationToDeliver) {
            try {
                const pdf = await generateQuotationPdfBuffer(quotationToDeliver.quotationId);
                await sendWhatsAppDocument(phone, {
                    base64Data: pdf.buffer.toString("base64"),
                    fileName: pdf.fileName,
                    caption: `📄 Dokumen Resmi Penawaran: ${quotationToDeliver.quotationNumber}`,
                });
            } catch (pdfErr: any) {
                console.error("Gagal mengirim PDF quotation via WA:", pdfErr.message);
            }
        }

        if (conversation) {
            await db.insert(whatsappMessages).values({
                conversationId: conversation.id,
                phoneNumber: phone,
                direction: "outbound",
                senderRole: "ai",
                messageType: quotationToDeliver ? "document" : "text",
                content: assistantReply,
                toolCalls: executedToolCalls,
                providerUsed: finalProvider,
                modelUsed: finalModel,
                latencyMs: totalLatencyMs,
                status: "sent",
            });
        }
    }

    return {
        success: true,
        reply: assistantReply,
        toolCallsCount: executedToolCalls.length,
        toolCalls: executedToolCalls,
        deliveredPdf: !!quotationToDeliver,
        providerUsed: finalProvider,
        modelUsed: finalModel,
        latencyMs: totalLatencyMs,
        knowledgeUsed: relevantKb.map((k) => ({ id: k.id, title: k.title, category: k.category })),
        routeTaken: isGuestMode ? "ai_guest_limited" : `ai_role:${activeRoleName}`,
    };
}

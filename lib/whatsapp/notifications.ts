import { db } from "@/db";
import {
    whatsappRegisteredNumbers,
    whatsappNotificationLogs,
    whatsappNotificationTemplates,
    quotations,
    customers,
    products,
    stockLevels,
    warehouses,
    quotationApprovalProgress,
    user,
} from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";
import { sendWhatsAppDocument, sendWhatsAppMessage } from "@/lib/ai/whatsapp-agent";
import {
    DEFAULT_NOTIFICATION_TEMPLATES,
    ensureWhatsAppDefaults,
    interpolateTemplate,
} from "@/lib/whatsapp/config";

async function renderNotificationTemplate(
    eventType: string,
    variables: Record<string, string | number | null | undefined>
): Promise<{ enabled: boolean; message: string }> {
    await ensureWhatsAppDefaults();

    const [tpl] = await db
        .select()
        .from(whatsappNotificationTemplates)
        .where(eq(whatsappNotificationTemplates.eventType, eventType))
        .limit(1);

    if (tpl && !tpl.isActive) {
        return { enabled: false, message: "" };
    }

    const fallback = DEFAULT_NOTIFICATION_TEMPLATES.find((t) => t.eventType === eventType);
    const rawBody = tpl?.templateBody || fallback?.templateBody || "";

    return {
        enabled: true,
        message: interpolateTemplate(rawBody, variables).trim(),
    };
}

/**
 * 1. Notifikasi Pengajuan Approval Quotation ke Approver Aktif (Actionable WA)
 */
export async function notifyQuotationApproval(quotationId: number) {
    try {
        const [quo] = await db
            .select({
                id: quotations.id,
                quotationNumber: quotations.quotationNumber,
                total: quotations.discount,
                customerName: customers.name,
                validUntil: quotations.validUntil,
                salesPersonId: quotations.salesPersonId,
            })
            .from(quotations)
            .leftJoin(customers, eq(quotations.customerId, customers.id))
            .where(eq(quotations.id, quotationId));

        if (!quo) return { success: false, error: "Quotation tidak ditemukan" };

        const pendingStep = await db
            .select()
            .from(quotationApprovalProgress)
            .where(
                and(
                    eq(quotationApprovalProgress.quotationId, quotationId),
                    eq(quotationApprovalProgress.status, "pending")
                )
            )
            .orderBy(quotationApprovalProgress.stepOrder)
            .limit(1)
            .then((r) => r[0]);

        let approvers: Array<{ phoneNumber: string; contactName: string }> = [];

        if (pendingStep?.assignedUserId) {
            approvers = await db
                .select()
                .from(whatsappRegisteredNumbers)
                .where(
                    and(
                        eq(whatsappRegisteredNumbers.isActive, true),
                        eq(whatsappRegisteredNumbers.userId, pendingStep.assignedUserId)
                    )
                );
        }

        if (approvers.length === 0) {
            approvers = await db
                .select()
                .from(whatsappRegisteredNumbers)
                .where(
                    and(
                        eq(whatsappRegisteredNumbers.isActive, true),
                        sql`${whatsappRegisteredNumbers.role} IN ('management', 'admin')`
                    )
                );
        }

        if (approvers.length === 0) {
            console.log("[WA Notif] Tidak ada nomor approver/management yang terdaftar.");
            return { success: true, recipientsCount: 0 };
        }

        let salesName = "Tim Sales";
        if (quo.salesPersonId) {
            const sUser = await db
                .select({ name: user.name })
                .from(user)
                .where(eq(user.id, quo.salesPersonId))
                .limit(1)
                .then((r) => r[0]);
            if (sUser?.name) salesName = sUser.name;
        }

        const validDateStr = quo.validUntil ? new Date(quo.validUntil).toLocaleDateString("id-ID") : "-";
        const qNum = quo.quotationNumber || `QUO-${quo.id}`;
        const stepLabel = pendingStep?.stepLabel || "";
        const stepLabelLine = stepLabel ? `• *Tahap Approval:* ${stepLabel}\n` : "";

        const rendered = await renderNotificationTemplate("quotation_approval", {
            quotationNumber: qNum,
            customerName: quo.customerName || "Customer",
            salesName,
            validUntil: validDateStr,
            stepLabel,
            stepLabelLine,
        });

        if (!rendered.enabled) {
            return { success: true, recipientsCount: 0, skipped: "template_disabled" };
        }

        const webUrl = `${process.env.NEXT_PUBLIC_APP_URL || "https://one.chitraparatama.com"}/dashboard/quotations/${quo.id}`;
        const message = `${rendered.message}\n\nLihat dokumen: ${webUrl}`;

        for (const app of approvers) {
            const res = await sendWhatsAppMessage(app.phoneNumber, message);
            await db.insert(whatsappNotificationLogs).values({
                eventType: "quotation_approval",
                recipientNumber: app.phoneNumber,
                recipientName: app.contactName,
                messageContent: message,
                referenceId: String(quotationId),
                status: res?.success === false ? "failed" : "sent",
                errorMessage: res?.error || null,
            });
        }

        return { success: true, recipientsCount: approvers.length };
    } catch (err: any) {
        console.error("Gagal mengirim notifikasi approval quotation:", err);
        return { success: false, error: err.message };
    }
}

/**
 * 2. Notifikasi Hasil Approval ke Sales Person (WhatsApp)
 */
export async function notifySalesQuotationResult(params: {
    quotationId: number;
    status: "approved" | "rejected";
    approverName: string;
    comment?: string;
}) {
    try {
        const [quo] = await db
            .select({
                id: quotations.id,
                quotationNumber: quotations.quotationNumber,
                salesPersonId: quotations.salesPersonId,
                customerName: customers.name,
            })
            .from(quotations)
            .leftJoin(customers, eq(quotations.customerId, customers.id))
            .where(eq(quotations.id, params.quotationId));

        if (!quo || !quo.salesPersonId) return { success: false, reason: "Sales person not found" };

        const salesNumber = await db
            .select()
            .from(whatsappRegisteredNumbers)
            .where(
                and(
                    eq(whatsappRegisteredNumbers.isActive, true),
                    eq(whatsappRegisteredNumbers.userId, quo.salesPersonId)
                )
            )
            .limit(1)
            .then((r) => r[0]);

        if (!salesNumber) {
            console.log(`[WA Notif] Sales user ${quo.salesPersonId} tidak memiliki nomor WA terdaftar.`);
            return { success: false, reason: "No WA registered for sales" };
        }

        const isApproved = params.status === "approved";
        const statusIcon = isApproved ? "🎉" : "❌";
        const statusLabel = isApproved ? "TELAH DISETUJUI" : "DITOLAK";
        const qNum = quo.quotationNumber || `QUO-${quo.id}`;

        const rendered = await renderNotificationTemplate("quotation_result", {
            statusIcon,
            statusLabel,
            approverName: params.approverName,
            quotationNumber: qNum,
            customerName: quo.customerName || "Customer",
            comment: params.comment || "-",
        });

        if (!rendered.enabled) {
            return { success: true, skipped: "template_disabled" };
        }

        const footer = isApproved
            ? `\n\nLihat detail: ${process.env.NEXT_PUBLIC_APP_URL || "https://one.chitraparatama.com"}/dashboard/quotations/${quo.id}`
            : `\n\nSilakan lakukan penyesuaian penawaran pada dashboard web.`;
        const message = `${rendered.message}${footer}`;

        const res = await sendWhatsAppMessage(salesNumber.phoneNumber, message);
        await db.insert(whatsappNotificationLogs).values({
            eventType: isApproved ? "quotation_approved_result" : "quotation_rejected_result",
            recipientNumber: salesNumber.phoneNumber,
            recipientName: salesNumber.contactName,
            messageContent: message,
            referenceId: String(params.quotationId),
            status: res?.success === false ? "failed" : "sent",
            errorMessage: res?.error || null,
        });

        return { success: true };
    } catch (err: any) {
        console.error("Gagal mengirim notifikasi status ke sales:", err);
        return { success: false, error: err.message };
    }
}

/**
 * 3. Notifikasi Alert Stok Menipis (Di Bawah Min Stock)
 */
export async function notifyStockMinimumAlert(productId: number, warehouseId: number) {
    try {
        const [prod] = await db.select().from(products).where(eq(products.id, productId));
        const [wh] = await db.select().from(warehouses).where(eq(warehouses.id, warehouseId));
        const [stock] = await db
            .select()
            .from(stockLevels)
            .where(and(eq(stockLevels.productId, productId), eq(stockLevels.warehouseId, warehouseId)));

        if (!prod || !wh || !stock) return { success: false, error: "Data stok tidak lengkap" };

        const available = Math.max(0, (stock.totalStock || 0) - (stock.bookedStock || 0) - (stock.draftBookedStock || 0));

        const inventoryStaff = await db
            .select()
            .from(whatsappRegisteredNumbers)
            .where(
                and(
                    eq(whatsappRegisteredNumbers.isActive, true),
                    sql`${whatsappRegisteredNumbers.role} IN ('inventory', 'admin', 'management')`
                )
            );

        const rendered = await renderNotificationTemplate("stock_minimum_alert", {
            productName: prod.materialDescription,
            partNumber: prod.materialNumber,
            warehouseName: wh.description || wh.sloc,
            availableQty: available,
            minStock: stock.minStock || 0,
        });

        if (!rendered.enabled) {
            return { success: true, recipientsCount: 0, skipped: "template_disabled" };
        }

        for (const staff of inventoryStaff) {
            const res = await sendWhatsAppMessage(staff.phoneNumber, rendered.message);
            await db.insert(whatsappNotificationLogs).values({
                eventType: "stock_minimum_alert",
                recipientNumber: staff.phoneNumber,
                recipientName: staff.contactName,
                messageContent: rendered.message,
                referenceId: `${productId}-${warehouseId}`,
                status: res?.success === false ? "failed" : "sent",
                errorMessage: res?.error || null,
            });
        }

        return { success: true, recipientsCount: inventoryStaff.length };
    } catch (err: any) {
        console.error("Gagal mengirim notifikasi stok minimum:", err);
        return { success: false, error: err.message };
    }
}

/**
 * 4. Broadcast Pesan Manual / Media dari Admin
 */
export async function broadcastCustomMessage(params: {
    phoneNumbers: string[];
    message: string;
    attachmentUrl?: string;
    attachmentName?: string;
    senderAdminName?: string;
}) {
    const results = [];
    for (const phone of params.phoneNumbers) {
        let res: any;
        if (params.attachmentUrl) {
            res = await sendWhatsAppDocument(phone, {
                documentUrl: params.attachmentUrl,
                fileName: params.attachmentName || params.attachmentUrl.split("/").pop() || "lampiran",
                caption: params.message,
            });
        } else {
            res = await sendWhatsAppMessage(phone, params.message);
        }

        await db.insert(whatsappNotificationLogs).values({
            eventType: "broadcast",
            recipientNumber: phone,
            messageContent: params.attachmentUrl
                ? `${params.message}\n[Lampiran: ${params.attachmentUrl}]`
                : params.message,
            status: res?.success ? "sent" : "failed",
            errorMessage: res?.error || null,
        });
        results.push({ phone, ...res });
    }
    return { success: true, total: params.phoneNumbers.length, results };
}

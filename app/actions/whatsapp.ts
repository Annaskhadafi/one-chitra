"use server";

import { db } from "@/db";
import {
    whatsappRegisteredNumbers,
    whatsappConversations,
    whatsappMessages,
    whatsappNotificationLogs,
    whatsappSettings,
    whatsappRoleConfigs,
    whatsappKnowledgeBase,
    whatsappKeywordRules,
    whatsappNotificationTemplates,
    user,
    type WorkingHoursMap,
} from "@/db/schema";
import { eq, desc, asc, gte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { broadcastCustomMessage } from "@/lib/whatsapp/notifications";
import {
    normalizePhoneNumber,
    processWhatsAppIncomingMessage,
    sendWhatsAppDocument,
    sendWhatsAppMessage,
} from "@/lib/ai/whatsapp-agent";
import {
    DEFAULT_NOTIFICATION_TEMPLATES,
    ensureWhatsAppDefaults,
    getEffectiveWhatsAppSettings,
    sanitizeSettingsForClient,
} from "@/lib/whatsapp/config";
import { checkPermission, getAuthenticatedSession } from "@/lib/rbac";
import type { AiChatMessage } from "@/lib/ai/9router-client";

const WA_GATEWAY_URL = process.env.WA_GATEWAY_URL || "http://127.0.0.1:3001";

/**
 * 1. Gateway Status & QR
 */
export async function getGatewayStatusAction() {
    try {
        await checkPermission("whatsapp", "view");
        const res = await fetch(`${WA_GATEWAY_URL}/api/status`, {
            cache: "no-store",
        });
        if (!res.ok) {
            return { success: false, status: "offline", error: `HTTP ${res.status}` };
        }
        const data = await res.json();
        return { success: true, ...data };
    } catch (err: any) {
        return { success: false, status: "offline", error: err.message };
    }
}

export async function reconnectGatewayAction() {
    try {
        await checkPermission("whatsapp", "edit");
        const res = await fetch(`${WA_GATEWAY_URL}/api/reconnect`, {
            method: "POST",
        });
        const data = await res.json();
        revalidatePath("/dashboard/whatsapp");
        return data;
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function logoutGatewayAction() {
    try {
        await checkPermission("whatsapp", "edit");
        const res = await fetch(`${WA_GATEWAY_URL}/api/logout`, {
            method: "POST",
        });
        const data = await res.json();
        revalidatePath("/dashboard/whatsapp");
        return data;
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 2. Registered Numbers (Whitelist & RBAC)
 */
export async function getRegisteredNumbersAction() {
    try {
        await checkPermission("whatsapp", "view");
        const list = await db
            .select()
            .from(whatsappRegisteredNumbers)
            .orderBy(desc(whatsappRegisteredNumbers.createdAt));
        return { success: true, data: list };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function getSystemUsersAction() {
    try {
        await checkPermission("whatsapp", "view");
        const users = await db
            .select({
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            })
            .from(user)
            .orderBy(user.name);
        return { success: true, users };
    } catch (err: any) {
        return { success: false, error: err.message, users: [] };
    }
}

export async function createRegisteredNumberAction(params: {
    phoneNumber: string;
    contactName: string;
    role: string;
    userId?: string;
    canAccessRevenue?: boolean;
    canAccessStock?: boolean;
    canAccessQuotation?: boolean;
    canReceiveBroadcast?: boolean;
    isActive?: boolean;
    notes?: string;
}) {
    try {
        await checkPermission("whatsapp", "create");
        const phone = normalizePhoneNumber(params.phoneNumber);
        const [inserted] = await db
            .insert(whatsappRegisteredNumbers)
            .values({
                phoneNumber: phone,
                contactName: params.contactName.trim(),
                role: params.role || "sales",
                userId: params.userId || null,
                canAccessRevenue: params.canAccessRevenue ?? false,
                canAccessStock: params.canAccessStock ?? true,
                canAccessQuotation: params.canAccessQuotation ?? false,
                canReceiveBroadcast: params.canReceiveBroadcast ?? true,
                isActive: params.isActive ?? true,
                notes: params.notes,
            })
            .returning();

        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: inserted };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function updateRegisteredNumberAction(
    id: string,
    params: Partial<{
        contactName: string;
        role: string;
        userId: string | null;
        canAccessRevenue: boolean;
        canAccessStock: boolean;
        canAccessQuotation: boolean;
        canReceiveBroadcast: boolean;
        isActive: boolean;
        notes: string;
    }>
) {
    try {
        await checkPermission("whatsapp", "edit");
        const [updated] = await db
            .update(whatsappRegisteredNumbers)
            .set({
                ...params,
                updatedAt: new Date(),
            })
            .where(eq(whatsappRegisteredNumbers.id, id))
            .returning();

        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: updated };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function deleteRegisteredNumberAction(id: string) {
    try {
        await checkPermission("whatsapp", "delete");
        await db.delete(whatsappRegisteredNumbers).where(eq(whatsappRegisteredNumbers.id, id));
        revalidatePath("/dashboard/whatsapp");
        return { success: true };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 3. Live Inbox & Human Takeover
 */
export async function getConversationsAction() {
    try {
        await checkPermission("whatsapp", "view");
        const list = await db
            .select()
            .from(whatsappConversations)
            .orderBy(desc(whatsappConversations.lastMessageAt))
            .limit(200);
        return { success: true, data: list };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function getConversationMessagesAction(conversationId: string) {
    try {
        await checkPermission("whatsapp", "view");
        const messages = await db
            .select()
            .from(whatsappMessages)
            .where(eq(whatsappMessages.conversationId, conversationId))
            .orderBy(asc(whatsappMessages.createdAt))
            .limit(300);

        await db
            .update(whatsappConversations)
            .set({ unreadCount: 0 })
            .where(eq(whatsappConversations.id, conversationId));

        return { success: true, data: messages };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function sendManualReplyAction(params: {
    conversationId: string;
    phoneNumber: string;
    content: string;
    mediaUrl?: string;
    mediaName?: string;
}) {
    try {
        await checkPermission("whatsapp", "edit");
        const text = params.content.trim();
        if (!text && !params.mediaUrl) {
            return { success: false, error: "Pesan atau lampiran tidak boleh kosong." };
        }

        let gwRes: any;
        if (params.mediaUrl) {
            gwRes = await sendWhatsAppDocument(params.phoneNumber, {
                documentUrl: params.mediaUrl,
                fileName: params.mediaName || params.mediaUrl.split("/").pop() || "lampiran",
                caption: text || undefined,
            });
        } else {
            gwRes = await sendWhatsAppMessage(params.phoneNumber, text);
        }

        const isSuccess = gwRes?.success !== false;
        const [inserted] = await db
            .insert(whatsappMessages)
            .values({
                conversationId: params.conversationId,
                phoneNumber: params.phoneNumber,
                direction: "outbound",
                senderRole: "admin",
                messageType: params.mediaUrl ? "document" : "text",
                content: text || `[Lampiran: ${params.mediaName || "file"}]`,
                mediaUrl: params.mediaUrl || null,
                status: isSuccess ? "sent" : "failed",
            })
            .returning();

        await db
            .update(whatsappConversations)
            .set({ lastMessageAt: new Date(), unreadCount: 0, updatedAt: new Date() })
            .where(eq(whatsappConversations.id, params.conversationId));

        if (!isSuccess) {
            return {
                success: false,
                error: gwRes?.error || "Gateway gagal mengirim pesan.",
                data: inserted,
            };
        }

        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: inserted };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function toggleAiPauseAction(conversationId: string, aiPaused: boolean) {
    try {
        await checkPermission("whatsapp", "edit");
        const session = await getAuthenticatedSession();
        const actorName = session?.user?.name || session?.user?.email || "Admin";
        const [updated] = await db
            .update(whatsappConversations)
            .set({
                aiPaused,
                aiPausedBy: aiPaused ? actorName : null,
                aiPausedAt: aiPaused ? new Date() : null,
                updatedAt: new Date(),
            })
            .where(eq(whatsappConversations.id, conversationId))
            .returning();

        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: updated };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 4. AI Bot Simulator (Dry-Run)
 */
export async function runSimulatorChatAction(params: {
    text: string;
    simulateRole: string;
    bypassWorkingHours?: boolean;
    history?: AiChatMessage[];
}) {
    try {
        await checkPermission("whatsapp", "view");
        const result = await processWhatsAppIncomingMessage({
            phoneNumber: "628110000000",
            senderName: `Simulator (${params.simulateRole})`,
            text: params.text,
            dryRun: true,
            simulateRole: params.simulateRole,
            bypassWorkingHours: params.bypassWorkingHours ?? true,
            simulatorHistory: params.history || [],
        });
        return { success: true, data: result };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 5. AI Studio Settings & Role Configs (Hybrid API Key Masking)
 */
export async function getWhatsAppSettingsAction() {
    try {
        await checkPermission("whatsapp", "view");
        const effective = await getEffectiveWhatsAppSettings();
        return { success: true, data: sanitizeSettingsForClient(effective) };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function updateWhatsAppSettingsAction(params: {
    aiEnabled?: boolean;
    primaryProvider?: string;
    primaryBaseUrl?: string;
    primaryModel?: string;
    primaryApiKey?: string;
    clearPrimaryApiKey?: boolean;
    fallbackProvider?: string;
    fallbackBaseUrl?: string;
    fallbackModel?: string;
    fallbackApiKey?: string;
    clearFallbackApiKey?: boolean;
    temperature?: number;
    maxHistoryMessages?: number;
    timeoutMs?: number;
    systemPrompt?: string;
    workingHoursEnabled?: boolean;
    workingHoursConfig?: WorkingHoursMap;
    awayMessage?: string;
    unregisteredMode?: string;
    unregisteredMessage?: string;
    rateLimitPerMinute?: number;
    approvalTimeoutMinutes?: number;
}) {
    try {
        await checkPermission("whatsapp", "edit");
        await ensureWhatsAppDefaults();

        const [existing] = await db
            .select()
            .from(whatsappSettings)
            .where(eq(whatsappSettings.id, "default"))
            .limit(1);

        const nextPrimaryKey = params.clearPrimaryApiKey
            ? null
            : params.primaryApiKey && params.primaryApiKey.trim().length > 0
              ? params.primaryApiKey.trim()
              : existing?.primaryApiKey ?? null;

        const nextFallbackKey = params.clearFallbackApiKey
            ? null
            : params.fallbackApiKey && params.fallbackApiKey.trim().length > 0
              ? params.fallbackApiKey.trim()
              : existing?.fallbackApiKey ?? null;

        await db
            .update(whatsappSettings)
            .set({
                aiEnabled: params.aiEnabled ?? existing.aiEnabled,
                primaryProvider: params.primaryProvider ?? existing.primaryProvider,
                primaryBaseUrl: params.primaryBaseUrl ?? existing.primaryBaseUrl,
                primaryModel: params.primaryModel ?? existing.primaryModel,
                primaryApiKey: nextPrimaryKey,
                fallbackProvider: params.fallbackProvider ?? existing.fallbackProvider,
                fallbackBaseUrl: params.fallbackBaseUrl ?? existing.fallbackBaseUrl,
                fallbackModel: params.fallbackModel ?? existing.fallbackModel,
                fallbackApiKey: nextFallbackKey,
                temperature: params.temperature ?? existing.temperature,
                maxHistoryMessages: params.maxHistoryMessages ?? existing.maxHistoryMessages,
                timeoutMs: params.timeoutMs ?? existing.timeoutMs,
                systemPrompt: params.systemPrompt ?? existing.systemPrompt,
                workingHoursEnabled: params.workingHoursEnabled ?? existing.workingHoursEnabled,
                workingHoursConfig: params.workingHoursConfig ?? existing.workingHoursConfig,
                awayMessage: params.awayMessage ?? existing.awayMessage,
                unregisteredMode: params.unregisteredMode ?? existing.unregisteredMode,
                unregisteredMessage: params.unregisteredMessage ?? existing.unregisteredMessage,
                rateLimitPerMinute: params.rateLimitPerMinute ?? existing.rateLimitPerMinute,
                approvalTimeoutMinutes: params.approvalTimeoutMinutes ?? existing.approvalTimeoutMinutes,
                updatedAt: new Date(),
            })
            .where(eq(whatsappSettings.id, "default"));

        const effective = await getEffectiveWhatsAppSettings();
        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: sanitizeSettingsForClient(effective) };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function getRoleConfigsAction() {
    try {
        await checkPermission("whatsapp", "view");
        await ensureWhatsAppDefaults();
        const rows = await db
            .select()
            .from(whatsappRoleConfigs)
            .orderBy(asc(whatsappRoleConfigs.role));
        return { success: true, data: rows };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function updateRoleConfigAction(
    id: string,
    params: {
        personaPrompt?: string | null;
        modelOverride?: string | null;
        temperatureOverride?: number | null;
        allowedTools?: string[];
        isActive?: boolean;
    }
) {
    try {
        await checkPermission("whatsapp", "edit");
        const [updated] = await db
            .update(whatsappRoleConfigs)
            .set({
                personaPrompt: params.personaPrompt,
                modelOverride: params.modelOverride || null,
                temperatureOverride: params.temperatureOverride ?? null,
                allowedTools: params.allowedTools,
                isActive: params.isActive,
                updatedAt: new Date(),
            })
            .where(eq(whatsappRoleConfigs.id, id))
            .returning();

        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: updated };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 6. Knowledge Base CRUD
 */
export async function getKnowledgeBaseAction() {
    try {
        await checkPermission("whatsapp", "view");
        const rows = await db
            .select()
            .from(whatsappKnowledgeBase)
            .orderBy(desc(whatsappKnowledgeBase.updatedAt));
        return { success: true, data: rows };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function upsertKnowledgeBaseAction(params: {
    id?: string;
    title: string;
    category: string;
    keywords?: string;
    content: string;
    attachmentUrl?: string | null;
    isPublicGuest?: boolean;
    isActive?: boolean;
}) {
    try {
        await checkPermission("whatsapp", params.id ? "edit" : "create");
        if (params.id) {
            const [updated] = await db
                .update(whatsappKnowledgeBase)
                .set({
                    title: params.title.trim(),
                    category: params.category.trim() || "general",
                    keywords: params.keywords?.trim() || null,
                    content: params.content.trim(),
                    attachmentUrl: params.attachmentUrl || null,
                    isPublicGuest: params.isPublicGuest ?? false,
                    isActive: params.isActive ?? true,
                    updatedAt: new Date(),
                })
                .where(eq(whatsappKnowledgeBase.id, params.id))
                .returning();
            revalidatePath("/dashboard/whatsapp");
            return { success: true, data: updated };
        } else {
            const [created] = await db
                .insert(whatsappKnowledgeBase)
                .values({
                    title: params.title.trim(),
                    category: params.category.trim() || "general",
                    keywords: params.keywords?.trim() || null,
                    content: params.content.trim(),
                    attachmentUrl: params.attachmentUrl || null,
                    isPublicGuest: params.isPublicGuest ?? false,
                    isActive: params.isActive ?? true,
                })
                .returning();
            revalidatePath("/dashboard/whatsapp");
            return { success: true, data: created };
        }
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function deleteKnowledgeBaseAction(id: string) {
    try {
        await checkPermission("whatsapp", "delete");
        await db.delete(whatsappKnowledgeBase).where(eq(whatsappKnowledgeBase.id, id));
        revalidatePath("/dashboard/whatsapp");
        return { success: true };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 7. Keyword Auto-Reply Rules CRUD
 */
export async function getKeywordRulesAction() {
    try {
        await checkPermission("whatsapp", "view");
        const rows = await db
            .select()
            .from(whatsappKeywordRules)
            .orderBy(desc(whatsappKeywordRules.priority), desc(whatsappKeywordRules.createdAt));
        return { success: true, data: rows };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function upsertKeywordRuleAction(params: {
    id?: string;
    name: string;
    pattern: string;
    matchType: string;
    responseText: string;
    attachmentUrl?: string | null;
    priority?: number;
    isActive?: boolean;
}) {
    try {
        await checkPermission("whatsapp", params.id ? "edit" : "create");
        if (params.id) {
            const [updated] = await db
                .update(whatsappKeywordRules)
                .set({
                    name: params.name.trim(),
                    pattern: params.pattern.trim(),
                    matchType: params.matchType || "contains",
                    responseText: params.responseText.trim(),
                    attachmentUrl: params.attachmentUrl || null,
                    priority: params.priority ?? 0,
                    isActive: params.isActive ?? true,
                    updatedAt: new Date(),
                })
                .where(eq(whatsappKeywordRules.id, params.id))
                .returning();
            revalidatePath("/dashboard/whatsapp");
            return { success: true, data: updated };
        } else {
            const [created] = await db
                .insert(whatsappKeywordRules)
                .values({
                    name: params.name.trim(),
                    pattern: params.pattern.trim(),
                    matchType: params.matchType || "contains",
                    responseText: params.responseText.trim(),
                    attachmentUrl: params.attachmentUrl || null,
                    priority: params.priority ?? 0,
                    isActive: params.isActive ?? true,
                })
                .returning();
            revalidatePath("/dashboard/whatsapp");
            return { success: true, data: created };
        }
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function deleteKeywordRuleAction(id: string) {
    try {
        await checkPermission("whatsapp", "delete");
        await db.delete(whatsappKeywordRules).where(eq(whatsappKeywordRules.id, id));
        revalidatePath("/dashboard/whatsapp");
        return { success: true };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 8. Notification Templates CRUD
 */
export async function getNotificationTemplatesAction() {
    try {
        await checkPermission("whatsapp", "view");
        await ensureWhatsAppDefaults();
        const rows = await db
            .select()
            .from(whatsappNotificationTemplates)
            .orderBy(asc(whatsappNotificationTemplates.eventType));
        return { success: true, data: rows };
    } catch (err: any) {
        return { success: false, error: err.message, data: [] };
    }
}

export async function updateNotificationTemplateAction(
    id: string,
    params: { templateBody: string; isActive: boolean }
) {
    try {
        await checkPermission("whatsapp", "edit");
        const [updated] = await db
            .update(whatsappNotificationTemplates)
            .set({
                templateBody: params.templateBody,
                isActive: params.isActive,
                updatedAt: new Date(),
            })
            .where(eq(whatsappNotificationTemplates.id, id))
            .returning();
        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: updated };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function resetNotificationTemplateAction(eventType: string) {
    try {
        await checkPermission("whatsapp", "edit");
        const def = DEFAULT_NOTIFICATION_TEMPLATES.find((t) => t.eventType === eventType);
        if (!def) return { success: false, error: "Template default tidak ditemukan." };

        const [updated] = await db
            .update(whatsappNotificationTemplates)
            .set({
                templateBody: def.templateBody,
                isActive: true,
                updatedAt: new Date(),
            })
            .where(eq(whatsappNotificationTemplates.eventType, eventType))
            .returning();

        revalidatePath("/dashboard/whatsapp");
        return { success: true, data: updated };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

/**
 * 9. Logs, Broadcast Media & Analytics
 */
export async function getWhatsAppLogsAction() {
    try {
        await checkPermission("whatsapp", "view");
        const messages = await db
            .select()
            .from(whatsappMessages)
            .orderBy(desc(whatsappMessages.createdAt))
            .limit(100);

        const notifLogs = await db
            .select()
            .from(whatsappNotificationLogs)
            .orderBy(desc(whatsappNotificationLogs.createdAt))
            .limit(100);

        return { success: true, messages, notifLogs };
    } catch (err: any) {
        return { success: false, error: err.message, messages: [], notifLogs: [] };
    }
}

export async function sendBroadcastAction(params: {
    phoneNumbers: string[];
    message: string;
    attachmentUrl?: string;
    attachmentName?: string;
}) {
    try {
        await checkPermission("whatsapp", "create");
        const res = await broadcastCustomMessage(params);
        revalidatePath("/dashboard/whatsapp");
        return res;
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

export async function getWhatsAppAnalyticsAction(days = 7) {
    try {
        await checkPermission("whatsapp", "view");
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

        const msgs = await db
            .select()
            .from(whatsappMessages)
            .where(gte(whatsappMessages.createdAt, since))
            .orderBy(asc(whatsappMessages.createdAt));

        const notifs = await db
            .select()
            .from(whatsappNotificationLogs)
            .where(gte(whatsappNotificationLogs.createdAt, since));

        let inboundCount = 0;
        let outboundAiCount = 0;
        let outboundAdminCount = 0;
        let outboundSystemCount = 0;
        let latencySum = 0;
        let latencyCount = 0;
        const toolFreq: Record<string, number> = {};
        const dailyMap: Record<string, { date: string; inbound: number; outbound: number }> = {};

        for (const m of msgs) {
            const dayKey = new Date(m.createdAt).toISOString().slice(0, 10);
            if (!dailyMap[dayKey]) {
                dailyMap[dayKey] = { date: dayKey, inbound: 0, outbound: 0 };
            }
            if (m.direction === "inbound") {
                inboundCount++;
                dailyMap[dayKey].inbound++;
            } else {
                dailyMap[dayKey].outbound++;
                if (m.senderRole === "ai") outboundAiCount++;
                else if (m.senderRole === "admin") outboundAdminCount++;
                else outboundSystemCount++;
            }
            if (typeof m.latencyMs === "number" && m.latencyMs > 0) {
                latencySum += m.latencyMs;
                latencyCount++;
            }
            if (Array.isArray(m.toolCalls)) {
                for (const tc of m.toolCalls) {
                    if (tc?.name) {
                        toolFreq[tc.name] = (toolFreq[tc.name] || 0) + 1;
                    }
                }
            }
        }

        const notifSent = notifs.filter((n) => n.status === "sent").length;
        const notifFailed = notifs.filter((n) => n.status === "failed").length;

        const [convStats] = await db
            .select({
                total: sql<number>`count(*)::int`,
                paused: sql<number>`count(*) filter (where ai_paused = true)::int`,
            })
            .from(whatsappConversations);

        return {
            success: true,
            data: {
                days,
                inboundCount,
                outboundAiCount,
                outboundAdminCount,
                outboundSystemCount,
                avgLatencyMs: latencyCount > 0 ? Math.round(latencySum / latencyCount) : 0,
                notifSent,
                notifFailed,
                totalConversations: convStats?.total || 0,
                pausedConversations: convStats?.paused || 0,
                toolUsage: Object.entries(toolFreq)
                    .map(([name, count]) => ({ name, count }))
                    .sort((a, b) => b.count - a.count),
                dailyTraffic: Object.values(dailyMap),
            },
        };
    } catch (err: any) {
        return { success: false, error: err.message };
    }
}

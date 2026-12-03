import {
    boolean,
    doublePrecision,
    index,
    integer,
    jsonb,
    pgTable,
    text,
    timestamp,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

export const whatsappRegisteredNumbers = pgTable(
    "whatsapp_registered_numbers",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        phoneNumber: text("phone_number").notNull().unique(),
        contactName: text("contact_name").notNull(),
        userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
        role: text("role").notNull().default("sales"), // "admin" | "management" | "sales" | "inventory" | "technician" | "external"
        canAccessRevenue: boolean("can_access_revenue").notNull().default(false),
        canAccessStock: boolean("can_access_stock").notNull().default(true),
        canAccessQuotation: boolean("can_access_quotation").notNull().default(false),
        canReceiveBroadcast: boolean("can_receive_broadcast").notNull().default(true),
        isActive: boolean("is_active").notNull().default(true),
        notes: text("notes"),
        createdAt: timestamp("created_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (table) => [
        index("whatsapp_reg_phone_idx").on(table.phoneNumber),
        index("whatsapp_reg_role_idx").on(table.role),
        index("whatsapp_reg_user_idx").on(table.userId),
    ]
);

export const whatsappConversations = pgTable(
    "whatsapp_conversations",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        phoneNumber: text("phone_number").notNull().unique(),
        contactName: text("contact_name"),
        isRegistered: boolean("is_registered").notNull().default(false),
        aiPaused: boolean("ai_paused").notNull().default(false),
        aiPausedBy: text("ai_paused_by"),
        aiPausedAt: timestamp("ai_paused_at"),
        unreadCount: integer("unread_count").notNull().default(0),
        context: jsonb("context").$type<Record<string, any>>().default({}),
        lastMessageAt: timestamp("last_message_at").notNull().defaultNow(),
        createdAt: timestamp("created_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (table) => [
        index("whatsapp_conv_phone_idx").on(table.phoneNumber),
        index("whatsapp_conv_last_msg_idx").on(table.lastMessageAt),
    ]
);

export const whatsappMessages = pgTable(
    "whatsapp_messages",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        conversationId: text("conversation_id").references(() => whatsappConversations.id, {
            onDelete: "cascade",
        }),
        phoneNumber: text("phone_number").notNull(),
        direction: text("direction").notNull(), // "inbound" | "outbound"
        senderRole: text("sender_role").notNull().default("user"), // "user" | "ai" | "admin" | "system"
        messageType: text("message_type").notNull().default("text"), // "text" | "document" | "image"
        content: text("content").notNull(),
        mediaUrl: text("media_url"),
        toolCalls: jsonb("tool_calls").$type<any[]>().default([]),
        providerUsed: text("provider_used"),
        modelUsed: text("model_used"),
        latencyMs: integer("latency_ms"),
        status: text("status").notNull().default("sent"), // "pending" | "sent" | "delivered" | "failed"
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (table) => [
        index("whatsapp_msg_conv_idx").on(table.conversationId),
        index("whatsapp_msg_phone_idx").on(table.phoneNumber),
        index("whatsapp_msg_created_idx").on(table.createdAt),
    ]
);

export const whatsappNotificationLogs = pgTable(
    "whatsapp_notification_logs",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        eventType: text("event_type").notNull(), // "quotation_approval" | "stock_minimum_alert" | "delivery_status" | "broadcast" | "system"
        recipientNumber: text("recipient_number").notNull(),
        recipientName: text("recipient_name"),
        messageContent: text("message_content").notNull(),
        referenceId: text("reference_id"),
        status: text("status").notNull().default("sent"), // "sent" | "failed"
        errorMessage: text("error_message"),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (table) => [
        index("whatsapp_notif_type_idx").on(table.eventType),
        index("whatsapp_notif_phone_idx").on(table.recipientNumber),
        index("whatsapp_notif_created_idx").on(table.createdAt),
    ]
);

export type WorkingHoursDayConfig = {
    enabled: boolean;
    start: string; // "HH:mm"
    end: string; // "HH:mm"
};

export type WorkingHoursMap = Record<
    "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday",
    WorkingHoursDayConfig
>;

export const whatsappSettings = pgTable("whatsapp_settings", {
    id: text("id").primaryKey().default("default"),
    aiEnabled: boolean("ai_enabled").notNull().default(true),
    primaryProvider: text("primary_provider").notNull().default("9router"), // "9router" | "ollama"
    primaryBaseUrl: text("primary_base_url"),
    primaryModel: text("primary_model"),
    primaryApiKey: text("primary_api_key"),
    fallbackProvider: text("fallback_provider").notNull().default("ollama"), // "ollama" | "9router" | "none"
    fallbackBaseUrl: text("fallback_base_url"),
    fallbackModel: text("fallback_model"),
    fallbackApiKey: text("fallback_api_key"),
    temperature: doublePrecision("temperature").notNull().default(0.2),
    maxHistoryMessages: integer("max_history_messages").notNull().default(8),
    timeoutMs: integer("timeout_ms").notNull().default(30000),
    systemPrompt: text("system_prompt"),
    workingHoursEnabled: boolean("working_hours_enabled").notNull().default(false),
    workingHoursConfig: jsonb("working_hours_config").$type<WorkingHoursMap>(),
    awayMessage: text("away_message"),
    unregisteredMode: text("unregistered_mode").notNull().default("reject"), // "reject" | "forward_inbox" | "guest_limited"
    unregisteredMessage: text("unregistered_message"),
    rateLimitPerMinute: integer("rate_limit_per_minute").notNull().default(15),
    approvalTimeoutMinutes: integer("approval_timeout_minutes").notNull().default(10),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const whatsappRoleConfigs = pgTable("whatsapp_role_configs", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    role: text("role").notNull().unique(), // "admin" | "management" | "sales" | "inventory" | "technician" | "external"
    displayName: text("display_name").notNull(),
    personaPrompt: text("persona_prompt"),
    modelOverride: text("model_override"),
    temperatureOverride: doublePrecision("temperature_override"),
    allowedTools: jsonb("allowed_tools").$type<string[]>().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const whatsappKnowledgeBase = pgTable(
    "whatsapp_knowledge_base",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        title: text("title").notNull(),
        category: text("category").notNull().default("general"),
        keywords: text("keywords"),
        content: text("content").notNull(),
        attachmentUrl: text("attachment_url"),
        isPublicGuest: boolean("is_public_guest").notNull().default(false),
        isActive: boolean("is_active").notNull().default(true),
        createdAt: timestamp("created_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (table) => [
        index("whatsapp_kb_category_idx").on(table.category),
        index("whatsapp_kb_active_idx").on(table.isActive),
    ]
);

export const whatsappKeywordRules = pgTable(
    "whatsapp_keyword_rules",
    {
        id: text("id")
            .primaryKey()
            .$defaultFn(() => crypto.randomUUID()),
        name: text("name").notNull(),
        pattern: text("pattern").notNull(),
        matchType: text("match_type").notNull().default("contains"), // "exact" | "contains" | "regex"
        responseText: text("response_text").notNull(),
        attachmentUrl: text("attachment_url"),
        priority: integer("priority").notNull().default(0),
        isActive: boolean("is_active").notNull().default(true),
        hitCount: integer("hit_count").notNull().default(0),
        createdAt: timestamp("created_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (table) => [
        index("whatsapp_kw_active_idx").on(table.isActive),
        index("whatsapp_kw_priority_idx").on(table.priority),
    ]
);

export const whatsappNotificationTemplates = pgTable("whatsapp_notification_templates", {
    id: text("id")
        .primaryKey()
        .$defaultFn(() => crypto.randomUUID()),
    eventType: text("event_type").notNull().unique(), // "quotation_approval" | "quotation_result" | "stock_minimum_alert" | "delivery_status"
    title: text("title").notNull(),
    templateBody: text("template_body").notNull(),
    availableVariables: jsonb("available_variables").$type<string[]>().notNull().default([]),
    isActive: boolean("is_active").notNull().default(true),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

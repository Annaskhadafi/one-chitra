import { db } from "@/db";
import {
    whatsappSettings,
    whatsappRoleConfigs,
    whatsappNotificationTemplates,
    type WorkingHoursMap,
} from "@/db/schema/whatsapp";
import { eq } from "drizzle-orm";

export const ALL_WHATSAPP_MCP_TOOLS = [
    {
        name: "check_stock_inventory",
        label: "Cek Stok Gudang",
        description: "Mengecek ketersediaan stok ban/produk dan posisi gudang.",
    },
    {
        name: "get_revenue_summary",
        label: "Ringkasan Revenue",
        description: "Mengakses laporan omset penjualan hari ini, bulan ini, atau tahun ini.",
    },
    {
        name: "create_sales_quotation",
        label: "Buat Quotation & PDF",
        description: "Membuat penawaran harga resmi dan mengirim PDF ke WhatsApp.",
    },
    {
        name: "get_pending_approvals",
        label: "Antrean Approval",
        description: "Melihat daftar quotation yang menunggu persetujuan.",
    },
    {
        name: "get_quotation_detail",
        label: "Detail & Margin Quotation",
        description: "Melihat rincian item, harga, estimasi margin %, dan progress approval.",
    },
    {
        name: "get_customer_info",
        label: "Profil & Riwayat Customer",
        description: "Mencari profil pelanggan, PIC, alamat, dan riwayat Sales Order.",
    },
    {
        name: "get_delivery_status",
        label: "Lacak Surat Jalan (DO)",
        description: "Melacak status pengiriman, armada truk, supir, dan estimasi tiba.",
    },
] as const;

export type WhatsAppMcpToolName = (typeof ALL_WHATSAPP_MCP_TOOLS)[number]["name"];

export const DEFAULT_SYSTEM_PROMPT = `Anda adalah ONE-CHITRA Executive Assistant, AI bot cerdas terintegrasi ERP PT Chitra Paratama.

Kemampuan Sistem Anda:
1. Cek Stok Produk aktual di gudang (check_stock_inventory).
2. Laporan Revenue & Omset penjualan perusahaan (get_revenue_summary) - jika diizinkan.
3. Buat Quotation resmi & otomatis cetak kirim PDF ke WhatsApp (create_sales_quotation).
4. Cek antrean Approval pending bagi Approver / Direksi (get_pending_approvals).
5. Cek rincian penawaran & analisa margin keuntungan (get_quotation_detail).
6. Cek data pelanggan, PIC, dan riwayat belanja (get_customer_info).
7. Lacak status Surat Jalan (DO), supir, dan armada (get_delivery_status).
8. Approval Cepat: Jelaskan bahwa approver bisa langsung mengetik *SETUJU [Nomor QUO] [catatan]* atau *TOLAK [Nomor QUO] [alasan]* untuk memproses approval dengan konfirmasi instan.

Aturan Penting:
- Jawablah dengan format WhatsApp yang rapi, profesional, dan padat: gunakan *tebal* untuk angka/status penting dan bullet (-) untuk daftar.
- Selalu panggil tool fungsi aktual untuk mengecek fakta, dilarang menebak data.`;

export const DEFAULT_WORKING_HOURS: WorkingHoursMap = {
    monday: { enabled: true, start: "08:00", end: "17:00" },
    tuesday: { enabled: true, start: "08:00", end: "17:00" },
    wednesday: { enabled: true, start: "08:00", end: "17:00" },
    thursday: { enabled: true, start: "08:00", end: "17:00" },
    friday: { enabled: true, start: "08:00", end: "17:00" },
    saturday: { enabled: true, start: "08:00", end: "13:00" },
    sunday: { enabled: false, start: "08:00", end: "17:00" },
};

export const DEFAULT_AWAY_MESSAGE =
    "Terima kasih telah menghubungi *ONE-CHITRA Assistant*. Saat ini pesan Anda masuk di luar jam operasional kami (Senin-Jumat 08:00-17:00, Sabtu 08:00-13:00 WITA). Tim kami akan segera menindaklanjuti pada jam kerja berikutnya.";

export const DEFAULT_UNREGISTERED_MESSAGE =
    "Halo, nomor WhatsApp Anda belum terdaftar di sistem ONE-CHITRA AI Bot. Silakan hubungi Administrator untuk mendaftarkan nomor dan hak akses Anda.";

export const DEFAULT_ROLE_CONFIGS: Array<{
    role: string;
    displayName: string;
    personaPrompt: string;
    allowedTools: WhatsAppMcpToolName[];
}> = [
    {
        role: "admin",
        displayName: "Administrator",
        personaPrompt: "Berikan jawaban teknis dan manajerial secara lengkap serta proaktif menawarkan ringkasan status sistem.",
        allowedTools: ALL_WHATSAPP_MCP_TOOLS.map((t) => t.name),
    },
    {
        role: "management",
        displayName: "Management / Direksi",
        personaPrompt: "Sajikan ringkasan eksekutif yang padat, fokus pada omset, margin keuntungan, dan antrean approval prioritas.",
        allowedTools: ALL_WHATSAPP_MCP_TOOLS.map((t) => t.name),
    },
    {
        role: "sales",
        displayName: "Sales Representative",
        personaPrompt: "Bantu tim sales dengan cepat terkait ketersediaan stok, info pelanggan, pembuatan quotation, dan pelacakan DO.",
        allowedTools: [
            "check_stock_inventory",
            "create_sales_quotation",
            "get_quotation_detail",
            "get_customer_info",
            "get_delivery_status",
            "get_pending_approvals",
        ],
    },
    {
        role: "inventory",
        displayName: "Inventory / Gudang",
        personaPrompt: "Fokus pada akurasi stok per gudang, part number, dan status pengiriman barang.",
        allowedTools: ["check_stock_inventory", "get_delivery_status"],
    },
    {
        role: "technician",
        displayName: "Teknisi / Lapangan",
        personaPrompt: "Berikan informasi singkat mengenai ketersediaan part/ban dan status pengiriman ke lokasi kerja.",
        allowedTools: ["check_stock_inventory", "get_delivery_status"],
    },
    {
        role: "external",
        displayName: "Eksternal / Partner",
        personaPrompt: "Jawab dengan ramah dan profesional, hanya berikan informasi publik/stok & status pengiriman tanpa membocorkan data internal finansial atau margin.",
        allowedTools: ["check_stock_inventory", "get_delivery_status"],
    },
];

export const DEFAULT_NOTIFICATION_TEMPLATES: Array<{
    eventType: string;
    title: string;
    templateBody: string;
    availableVariables: string[];
}> = [
    {
        eventType: "quotation_approval",
        title: "Pengajuan Approval Quotation",
        templateBody: `🔔 *PENGAJUAN APPROVAL QUOTATION*

Terdapat penawaran harga baru yang membutuhkan persetujuan Anda:
• *Nomor Penawaran:* {{quotationNumber}}
• *Customer:* {{customerName}}
• *Sales Person:* {{salesName}}
• *Berlaku s/d:* {{validUntil}}
{{stepLabelLine}}
⚡ *Aksi Cepat via WhatsApp:*
Balas *SETUJU {{quotationNumber}} [catatan]* untuk menyetujui, atau *TOLAK {{quotationNumber}} [alasan]* untuk menolak.`,
        availableVariables: ["quotationNumber", "customerName", "salesName", "validUntil", "stepLabel", "stepLabelLine"],
    },
    {
        eventType: "quotation_result",
        title: "Hasil Keputusan Approval Quotation",
        templateBody: `{{statusIcon}} *STATUS PENAWARAN: {{statusLabel}}*

Penawaran Anda telah diproses oleh *{{approverName}}*:
• *Nomor Penawaran:* {{quotationNumber}}
• *Customer:* {{customerName}}
• *Catatan:* {{comment}}`,
        availableVariables: ["statusIcon", "statusLabel", "approverName", "quotationNumber", "customerName", "comment"],
    },
    {
        eventType: "stock_minimum_alert",
        title: "Peringatan Stok Minimum Gudang",
        templateBody: `⚠️ *PERINGATAN STOK MINIMUM*

Produk berikut telah menyentuh batas stok minimum:
• *Produk:* {{productName}} ({{partNumber}})
• *Gudang:* {{warehouseName}}
• *Stok Tersedia:* {{availableQty}} unit (Min: {{minStock}} unit)`,
        availableVariables: ["productName", "partNumber", "warehouseName", "availableQty", "minStock"],
    },
    {
        eventType: "delivery_status",
        title: "Update Status Pengiriman (DO)",
        templateBody: `🚚 *UPDATE PENGIRIMAN BARANG*

• *Nomor DO:* {{deliveryNumber}}
• *Customer:* {{customerName}}
• *Status:* {{status}}
• *Armada / Supir:* {{vehicleInfo}}`,
        availableVariables: ["deliveryNumber", "customerName", "status", "vehicleInfo"],
    },
];

export function maskApiKey(key?: string | null): string | null {
    const trimmed = (key || "").trim();
    if (!trimmed) return null;
    if (trimmed.length <= 4) return "••••";
    return `••••${trimmed.slice(-4)}`;
}

export function interpolateTemplate(
    templateBody: string,
    variables: Record<string, string | number | null | undefined>
): string {
    return templateBody.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        const val = variables[key];
        return val === undefined || val === null ? "" : String(val);
    });
}

export async function ensureWhatsAppDefaults() {
    await db
        .insert(whatsappSettings)
        .values({
            id: "default",
            aiEnabled: true,
            primaryProvider: "9router",
            primaryBaseUrl: process.env.OPENAI_BASE_URL || process.env.NINEROUTER_URL || "https://9router.chitraparatama.com",
            primaryModel: process.env.OPENAI_MODEL || process.env.NINEROUTER_MODEL || "cx/gpt-5.6-luna",
            primaryApiKey: null,
            fallbackProvider: "ollama",
            fallbackBaseUrl: process.env.OLLAMA_URL || "http://localhost:11434",
            fallbackModel: process.env.OLLAMA_MODEL || "glm-5.3-flash:cloud",
            fallbackApiKey: null,
            temperature: 0.2,
            maxHistoryMessages: 8,
            timeoutMs: 30000,
            systemPrompt: DEFAULT_SYSTEM_PROMPT,
            workingHoursEnabled: false,
            workingHoursConfig: DEFAULT_WORKING_HOURS,
            awayMessage: DEFAULT_AWAY_MESSAGE,
            unregisteredMode: "reject",
            unregisteredMessage: DEFAULT_UNREGISTERED_MESSAGE,
            rateLimitPerMinute: 15,
            approvalTimeoutMinutes: 10,
        })
        .onConflictDoNothing({ target: whatsappSettings.id });

    for (const rc of DEFAULT_ROLE_CONFIGS) {
        await db
            .insert(whatsappRoleConfigs)
            .values({
                role: rc.role,
                displayName: rc.displayName,
                personaPrompt: rc.personaPrompt,
                allowedTools: rc.allowedTools,
                isActive: true,
            })
            .onConflictDoNothing({ target: whatsappRoleConfigs.role });
    }

    for (const tpl of DEFAULT_NOTIFICATION_TEMPLATES) {
        await db
            .insert(whatsappNotificationTemplates)
            .values({
                eventType: tpl.eventType,
                title: tpl.title,
                templateBody: tpl.templateBody,
                availableVariables: tpl.availableVariables,
                isActive: true,
            })
            .onConflictDoNothing({ target: whatsappNotificationTemplates.eventType });
    }
}

export async function getEffectiveWhatsAppSettings() {
    await ensureWhatsAppDefaults();

    const [row] = await db
        .select()
        .from(whatsappSettings)
        .where(eq(whatsappSettings.id, "default"))
        .limit(1);

    const envPrimaryKey =
        process.env.OPENAI_API_KEY ||
        process.env.NINEROUTER_KEY ||
        process.env.INSTAGRAM_IMAGE_API_KEY ||
        "";
    const envFallbackKey = process.env.OLLAMA_API_KEY || "";

    const resolvedPrimaryKey = row?.primaryApiKey?.trim() || envPrimaryKey;
    const resolvedFallbackKey = row?.fallbackApiKey?.trim() || envFallbackKey;

    return {
        row: row!,
        resolvedPrimaryBaseUrl:
            row?.primaryBaseUrl?.trim() ||
            process.env.OPENAI_BASE_URL ||
            process.env.NINEROUTER_URL ||
            "https://9router.chitraparatama.com",
        resolvedPrimaryModel:
            row?.primaryModel?.trim() ||
            process.env.OPENAI_MODEL ||
            process.env.NINEROUTER_MODEL ||
            "cx/gpt-5.6-luna",
        resolvedPrimaryApiKey: resolvedPrimaryKey,
        resolvedFallbackBaseUrl:
            row?.fallbackBaseUrl?.trim() ||
            process.env.OLLAMA_URL ||
            "http://localhost:11434",
        resolvedFallbackModel:
            row?.fallbackModel?.trim() ||
            process.env.OLLAMA_MODEL ||
            "glm-5.3-flash:cloud",
        resolvedFallbackApiKey: resolvedFallbackKey,
    };
}

export function sanitizeSettingsForClient(effective: Awaited<ReturnType<typeof getEffectiveWhatsAppSettings>>) {
    const { row } = effective;
    const envPrimaryKey =
        process.env.OPENAI_API_KEY ||
        process.env.NINEROUTER_KEY ||
        process.env.INSTAGRAM_IMAGE_API_KEY ||
        "";
    const envFallbackKey = process.env.OLLAMA_API_KEY || "";

    const primaryFromDb = !!row.primaryApiKey?.trim();
    const fallbackFromDb = !!row.fallbackApiKey?.trim();

    return {
        id: row.id,
        aiEnabled: row.aiEnabled,
        primaryProvider: row.primaryProvider,
        primaryBaseUrl: effective.resolvedPrimaryBaseUrl,
        primaryModel: effective.resolvedPrimaryModel,
        hasPrimaryApiKey: Boolean(effective.resolvedPrimaryApiKey),
        primaryApiKeyMask: maskApiKey(effective.resolvedPrimaryApiKey),
        primaryKeySource: primaryFromDb ? ("db" as const) : envPrimaryKey ? ("env" as const) : ("none" as const),
        fallbackProvider: row.fallbackProvider,
        fallbackBaseUrl: effective.resolvedFallbackBaseUrl,
        fallbackModel: effective.resolvedFallbackModel,
        hasFallbackApiKey: Boolean(effective.resolvedFallbackApiKey),
        fallbackApiKeyMask: maskApiKey(effective.resolvedFallbackApiKey),
        fallbackKeySource: fallbackFromDb ? ("db" as const) : envFallbackKey ? ("env" as const) : ("none" as const),
        temperature: row.temperature,
        maxHistoryMessages: row.maxHistoryMessages,
        timeoutMs: row.timeoutMs,
        systemPrompt: row.systemPrompt || DEFAULT_SYSTEM_PROMPT,
        workingHoursEnabled: row.workingHoursEnabled,
        workingHoursConfig: row.workingHoursConfig || DEFAULT_WORKING_HOURS,
        awayMessage: row.awayMessage || DEFAULT_AWAY_MESSAGE,
        unregisteredMode: row.unregisteredMode,
        unregisteredMessage: row.unregisteredMessage || DEFAULT_UNREGISTERED_MESSAGE,
        rateLimitPerMinute: row.rateLimitPerMinute,
        approvalTimeoutMinutes: row.approvalTimeoutMinutes,
        updatedAt: row.updatedAt,
    };
}

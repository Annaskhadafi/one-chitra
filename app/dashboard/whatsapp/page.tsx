import React, { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { MessageSquareText } from "lucide-react";
import {
    getGatewayStatusAction,
    getRegisteredNumbersAction,
    getWhatsAppLogsAction,
    getSystemUsersAction,
    getConversationsAction,
    getWhatsAppSettingsAction,
    getRoleConfigsAction,
    getKnowledgeBaseAction,
    getKeywordRulesAction,
    getNotificationTemplatesAction,
    getWhatsAppAnalyticsAction,
} from "@/app/actions/whatsapp";
import { WhatsAppDashboardClient } from "./_components/whatsapp-dashboard-client";

export const dynamic = "force-dynamic";

export default async function WhatsAppCenterPage() {
    const [
        statusRes,
        numbersRes,
        logsRes,
        usersRes,
        convsRes,
        settingsRes,
        rolesRes,
        kbRes,
        kwRes,
        tplRes,
        analyticsRes,
    ] = await Promise.all([
        getGatewayStatusAction(),
        getRegisteredNumbersAction(),
        getWhatsAppLogsAction(),
        getSystemUsersAction(),
        getConversationsAction(),
        getWhatsAppSettingsAction(),
        getRoleConfigsAction(),
        getKnowledgeBaseAction(),
        getKeywordRulesAction(),
        getNotificationTemplatesAction(),
        getWhatsAppAnalyticsAction(7),
    ]);

    return (
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-8 lg:p-10">
            <div className="min-w-0 w-full">
                <PageHeader
                    title="WhatsApp Command Center & AI Studio"
                    subtitle="Live Inbox dengan Human Takeover, AI Bot Simulator, AI Engine & Prompt Studio, Otomasi Jam Kerja & Keyword, Knowledge Base, Template Notifikasi ERP, serta Analitik."
                    icon={MessageSquareText}
                />
            </div>

            <Suspense
                fallback={
                    <div className="p-8 text-center text-muted-foreground text-sm">
                        Memuat WhatsApp Command Center...
                    </div>
                }
            >
                <WhatsAppDashboardClient
                    initialStatus={statusRes}
                    initialNumbers={numbersRes.success ? numbersRes.data : []}
                    initialLogs={
                        logsRes.success
                            ? { messages: logsRes.messages, notifLogs: logsRes.notifLogs }
                            : { messages: [], notifLogs: [] }
                    }
                    initialConversations={convsRes.success ? convsRes.data : []}
                    initialSettings={settingsRes.success ? settingsRes.data : {}}
                    initialRoleConfigs={rolesRes.success ? rolesRes.data : []}
                    initialKnowledgeBase={kbRes.success ? kbRes.data : []}
                    initialKeywordRules={kwRes.success ? kwRes.data : []}
                    initialTemplates={tplRes.success ? tplRes.data : []}
                    initialAnalytics={analyticsRes.success ? analyticsRes.data : {}}
                    systemUsers={usersRes.success ? usersRes.users : []}
                />
            </Suspense>
        </div>
    );
}

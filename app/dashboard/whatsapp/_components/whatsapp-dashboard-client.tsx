"use client";

import React, { useState, useEffect } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
    MessageSquare,
    Sparkles,
    Cpu,
    Zap,
    BookOpen,
    BellRing,
    Shield,
    Smartphone,
    BarChart3,
    History,
    RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { usePermissions } from "@/hooks/use-permissions";
import {
    getGatewayStatusAction,
    getRegisteredNumbersAction,
    getWhatsAppLogsAction,
} from "@/app/actions/whatsapp";
import { LiveInboxTab } from "./live-inbox-tab";
import { BotSimulatorTab } from "./bot-simulator-tab";
import { AiStudioTab } from "./ai-studio-tab";
import { AutomationTab } from "./automation-tab";
import { KnowledgeBaseTab } from "./knowledge-base-tab";
import { NotificationsBroadcastTab } from "./notifications-broadcast-tab";
import { NumbersWhitelistTab } from "./numbers-whitelist-tab";
import { DeviceGatewayTab } from "./device-gateway-tab";
import { AnalyticsTab } from "./analytics-tab";
import { LogsTab } from "./logs-tab";

interface WhatsAppDashboardClientProps {
    initialStatus: any;
    initialNumbers: any[];
    initialLogs: { messages: any[]; notifLogs: any[] };
    initialConversations: any[];
    initialSettings: any;
    initialRoleConfigs: any[];
    initialKnowledgeBase: any[];
    initialKeywordRules: any[];
    initialTemplates: any[];
    initialAnalytics: any;
    systemUsers?: Array<{ id: string; name: string | null; email: string; role: string | null }>;
}

export function WhatsAppDashboardClient({
    initialStatus,
    initialNumbers,
    initialLogs,
    initialConversations,
    initialSettings,
    initialRoleConfigs,
    initialKnowledgeBase,
    initialKeywordRules,
    initialTemplates,
    initialAnalytics,
    systemUsers = [],
}: WhatsAppDashboardClientProps) {
    const { hasResourcePermission } = usePermissions();
    const canCreate = hasResourcePermission("whatsapp", "create");
    const canEdit = hasResourcePermission("whatsapp", "edit");
    const canDelete = hasResourcePermission("whatsapp", "delete");

    const [status, setStatus] = useState<any>(initialStatus);
    const [numbers, setNumbers] = useState<any[]>(initialNumbers);
    const [logs, setLogs] = useState<{ messages: any[]; notifLogs: any[] }>(initialLogs);
    const [settings, setSettings] = useState<any>(initialSettings);
    const [isRefreshing, setIsRefreshing] = useState(false);

    const refreshStatus = async () => {
        setIsRefreshing(true);
        try {
            const [st, numRes, logRes] = await Promise.all([
                getGatewayStatusAction(),
                getRegisteredNumbersAction(),
                getWhatsAppLogsAction(),
            ]);
            setStatus(st);
            if (numRes.success) setNumbers(numRes.data);
            if (logRes.success) {
                setLogs({ messages: logRes.messages, notifLogs: logRes.notifLogs });
            }
        } catch (err: any) {
            toast.error("Gagal memperbarui status: " + err.message);
        } finally {
            setIsRefreshing(false);
        }
    };

    useEffect(() => {
        let interval: NodeJS.Timeout;
        if (status?.status === "qr_ready" || status?.status === "connecting") {
            interval = setInterval(async () => {
                const st = await getGatewayStatusAction();
                setStatus(st);
            }, 4000);
        }
        return () => {
            if (interval) clearInterval(interval);
        };
    }, [status?.status]);

    const isConnected = status?.status === "connected";

    return (
        <div className="space-y-4">
            {/* Top Status Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2.5 text-xs">
                <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Gateway:</span>
                        <Badge
                            variant={isConnected ? "default" : "secondary"}
                            className={
                                isConnected
                                    ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30"
                                    : ""
                            }
                        >
                            {isConnected ? "Connected" : status?.status || "Offline"}
                        </Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">AI Bot:</span>
                        <Badge variant={settings?.aiEnabled ? "default" : "destructive"}>
                            {settings?.aiEnabled ? "Aktif" : "Dijeda Global"}
                        </Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Model:</span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                            {settings?.primaryProvider}: {settings?.primaryModel}
                        </Badge>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <span className="text-muted-foreground">Whitelist:</span>
                        <span className="font-semibold">{numbers.length} nomor</span>
                    </div>
                </div>

                <Button
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1.5 text-xs"
                    onClick={refreshStatus}
                    disabled={isRefreshing}
                >
                    <RefreshCw className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`} />
                    Sync Status
                </Button>
            </div>

            {/* Command Center Tabs */}
            <Tabs defaultValue="inbox" className="w-full">
                <TabsList className="flex flex-wrap h-auto justify-start gap-1 bg-muted/60 p-1">
                    <TabsTrigger value="inbox" className="gap-1.5 text-xs">
                        <MessageSquare className="h-3.5 w-3.5" />
                        Live Inbox
                    </TabsTrigger>
                    <TabsTrigger value="simulator" className="gap-1.5 text-xs">
                        <Sparkles className="h-3.5 w-3.5" />
                        Bot Simulator
                    </TabsTrigger>
                    <TabsTrigger value="ai-studio" className="gap-1.5 text-xs">
                        <Cpu className="h-3.5 w-3.5" />
                        AI Studio
                    </TabsTrigger>
                    <TabsTrigger value="automation" className="gap-1.5 text-xs">
                        <Zap className="h-3.5 w-3.5" />
                        Automation & Rules
                    </TabsTrigger>
                    <TabsTrigger value="knowledge" className="gap-1.5 text-xs">
                        <BookOpen className="h-3.5 w-3.5" />
                        Knowledge Base
                    </TabsTrigger>
                    <TabsTrigger value="notifications" className="gap-1.5 text-xs">
                        <BellRing className="h-3.5 w-3.5" />
                        Notif & Broadcast
                    </TabsTrigger>
                    <TabsTrigger value="numbers" className="gap-1.5 text-xs">
                        <Shield className="h-3.5 w-3.5" />
                        Whitelist Nomor
                    </TabsTrigger>
                    <TabsTrigger value="device" className="gap-1.5 text-xs">
                        <Smartphone className="h-3.5 w-3.5" />
                        Device & QR
                    </TabsTrigger>
                    <TabsTrigger value="analytics" className="gap-1.5 text-xs">
                        <BarChart3 className="h-3.5 w-3.5" />
                        Analytics
                    </TabsTrigger>
                    <TabsTrigger value="logs" className="gap-1.5 text-xs">
                        <History className="h-3.5 w-3.5" />
                        Audit Logs
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="inbox" className="mt-4">
                    <LiveInboxTab initialConversations={initialConversations} canEdit={canEdit} />
                </TabsContent>

                <TabsContent value="simulator" className="mt-4">
                    <BotSimulatorTab />
                </TabsContent>

                <TabsContent value="ai-studio" className="mt-4">
                    <AiStudioTab
                        initialSettings={settings}
                        initialRoleConfigs={initialRoleConfigs}
                        canEdit={canEdit}
                        onSettingsUpdated={setSettings}
                    />
                </TabsContent>

                <TabsContent value="automation" className="mt-4">
                    <AutomationTab
                        initialSettings={settings}
                        initialKeywordRules={initialKeywordRules}
                        canEdit={canEdit}
                        canCreate={canCreate}
                        canDelete={canDelete}
                        onSettingsUpdated={setSettings}
                    />
                </TabsContent>

                <TabsContent value="knowledge" className="mt-4">
                    <KnowledgeBaseTab
                        initialEntries={initialKnowledgeBase}
                        canCreate={canCreate}
                        canEdit={canEdit}
                        canDelete={canDelete}
                    />
                </TabsContent>

                <TabsContent value="notifications" className="mt-4">
                    <NotificationsBroadcastTab
                        initialTemplates={initialTemplates}
                        numbers={numbers}
                        canEdit={canEdit}
                        canCreate={canCreate}
                    />
                </TabsContent>

                <TabsContent value="numbers" className="mt-4">
                    <NumbersWhitelistTab
                        numbers={numbers}
                        setNumbers={setNumbers}
                        systemUsers={systemUsers}
                        canCreate={canCreate}
                        canEdit={canEdit}
                        canDelete={canDelete}
                    />
                </TabsContent>

                <TabsContent value="device" className="mt-4">
                    <DeviceGatewayTab status={status} onRefresh={refreshStatus} canEdit={canEdit} />
                </TabsContent>

                <TabsContent value="analytics" className="mt-4">
                    <AnalyticsTab initialAnalytics={initialAnalytics} />
                </TabsContent>

                <TabsContent value="logs" className="mt-4">
                    <LogsTab messages={logs.messages} notifLogs={logs.notifLogs} />
                </TabsContent>
            </Tabs>
        </div>
    );
}

"use client";

import React, { useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { BarChart3, MessageSquare, Bot, UserCheck, Clock, Wrench, RefreshCw } from "lucide-react";
import { getWhatsAppAnalyticsAction } from "@/app/actions/whatsapp";

interface AnalyticsTabProps {
    initialAnalytics: any;
}

export function AnalyticsTab({ initialAnalytics }: AnalyticsTabProps) {
    const [data, setData] = useState<any>(initialAnalytics);
    const [days, setDays] = useState("7");
    const [isPending, startTransition] = useTransition();

    const refresh = (nextDays: string) => {
        setDays(nextDays);
        startTransition(async () => {
            const res = await getWhatsAppAnalyticsAction(Number(nextDays));
            if (res.success && res.data) {
                setData(res.data);
            }
        });
    };

    const maxToolCount = Math.max(
        1,
        ...((data?.toolUsage || []).map((t: any) => t.count) || [1])
    );

    return (
        <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="text-base font-semibold flex items-center gap-2">
                        <BarChart3 className="h-4 w-4 text-primary" />
                        Analitik Trafik & Performa AI Bot
                    </h3>
                    <p className="text-xs text-muted-foreground">
                        Ringkasan interaksi WhatsApp, latensi LLM, dan frekuensi eksekusi MCP tools.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Select value={days} onValueChange={refresh}>
                        <SelectTrigger className="h-8 w-[140px] text-xs">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="7">7 Hari Terakhir</SelectItem>
                            <SelectItem value="14">14 Hari Terakhir</SelectItem>
                            <SelectItem value="30">30 Hari Terakhir</SelectItem>
                        </SelectContent>
                    </Select>
                    <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8"
                        onClick={() => refresh(days)}
                        disabled={isPending}
                    >
                        <RefreshCw className={`h-3.5 w-3.5 ${isPending ? "animate-spin" : ""}`} />
                    </Button>
                </div>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <Card>
                    <CardContent className="p-4 space-y-1">
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <MessageSquare className="h-3.5 w-3.5" /> Pesan Masuk
                        </div>
                        <div className="text-2xl font-bold tabular-nums">{data?.inboundCount ?? 0}</div>
                        <div className="text-[11px] text-muted-foreground">
                            {data?.totalConversations ?? 0} total kontak ({data?.pausedConversations ?? 0} takeover)
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-4 space-y-1">
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Bot className="h-3.5 w-3.5" /> Balasan AI vs Admin
                        </div>
                        <div className="text-2xl font-bold tabular-nums">
                            {data?.outboundAiCount ?? 0}{" "}
                            <span className="text-sm font-normal text-muted-foreground">
                                / {data?.outboundAdminCount ?? 0}
                            </span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                            +{data?.outboundSystemCount ?? 0} balasan sistem/keyword
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-4 space-y-1">
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <Clock className="h-3.5 w-3.5" /> Rata-rata Latensi AI
                        </div>
                        <div className="text-2xl font-bold tabular-nums">
                            {data?.avgLatencyMs ?? 0} <span className="text-sm font-normal">ms</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground">
                            Waktu respons end-to-end LLM + tools
                        </div>
                    </CardContent>
                </Card>

                <Card>
                    <CardContent className="p-4 space-y-1">
                        <div className="text-xs text-muted-foreground flex items-center gap-1.5">
                            <UserCheck className="h-3.5 w-3.5" /> Notifikasi Terkirim
                        </div>
                        <div className="text-2xl font-bold tabular-nums">{data?.notifSent ?? 0}</div>
                        <div className="text-[11px] text-muted-foreground">
                            Gagal: <span className="text-destructive font-medium">{data?.notifFailed ?? 0}</span>
                        </div>
                    </CardContent>
                </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <Card className="lg:col-span-6">
                    <CardHeader className="p-4 border-b">
                        <CardTitle className="text-sm flex items-center gap-2">
                            <Wrench className="h-4 w-4 text-primary" />
                            Frekuensi Penggunaan MCP Tools
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Tools yang paling sering dipanggil oleh AI Agent.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 space-y-3 text-xs">
                        {!data?.toolUsage || data.toolUsage.length === 0 ? (
                            <div className="py-8 text-center text-muted-foreground">
                                Belum ada eksekusi tool pada periode ini.
                            </div>
                        ) : (
                            data.toolUsage.map((t: any) => (
                                <div key={t.name} className="space-y-1">
                                    <div className="flex items-center justify-between">
                                        <span className="font-mono">{t.name}</span>
                                        <Badge variant="secondary" className="text-[10px] tabular-nums">
                                            {t.count}x
                                        </Badge>
                                    </div>
                                    <div className="h-2 rounded-full bg-muted overflow-hidden">
                                        <div
                                            className="h-full bg-primary rounded-full"
                                            style={{ width: `${Math.round((t.count / maxToolCount) * 100)}%` }}
                                        />
                                    </div>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>

                <Card className="lg:col-span-6">
                    <CardHeader className="p-4 border-b">
                        <CardTitle className="text-sm">Trafik Harian ({days} Hari)</CardTitle>
                        <CardDescription className="text-xs">
                            Perbandingan pesan masuk vs pesan keluar per tanggal.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="p-4 space-y-2 text-xs max-h-[320px] overflow-auto">
                        {!data?.dailyTraffic || data.dailyTraffic.length === 0 ? (
                            <div className="py-8 text-center text-muted-foreground">
                                Belum ada trafik pesan pada periode ini.
                            </div>
                        ) : (
                            data.dailyTraffic.map((d: any) => (
                                <div
                                    key={d.date}
                                    className="flex items-center justify-between border-b pb-2 last:border-b-0"
                                >
                                    <span className="font-medium tabular-nums">{d.date}</span>
                                    <div className="flex items-center gap-3 tabular-nums">
                                        <Badge variant="outline" className="text-[10px]">
                                            Masuk: {d.inbound}
                                        </Badge>
                                        <Badge variant="secondary" className="text-[10px]">
                                            Keluar: {d.outbound}
                                        </Badge>
                                    </div>
                                </div>
                            ))
                        )}
                    </CardContent>
                </Card>
            </div>
        </div>
    );
}

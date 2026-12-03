"use client";

import React, { useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Smartphone, QrCode, RefreshCw, LogOut, CheckCircle2, XCircle, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { reconnectGatewayAction, logoutGatewayAction } from "@/app/actions/whatsapp";

interface DeviceGatewayTabProps {
    status: any;
    onRefresh: () => Promise<void>;
    canEdit: boolean;
}

export function DeviceGatewayTab({ status, onRefresh, canEdit }: DeviceGatewayTabProps) {
    const [isPending, startTransition] = useTransition();

    const handleReconnect = () => {
        if (!canEdit) return;
        startTransition(async () => {
            toast.info("Menginisialisasi ulang koneksi WhatsApp...");
            const res = await reconnectGatewayAction();
            if (res.success) {
                toast.success("Koneksi berhasil di-refresh.");
                await onRefresh();
            } else {
                toast.error("Gagal inisialisasi: " + res.error);
            }
        });
    };

    const handleLogout = () => {
        if (!canEdit) return;
        if (!confirm("Apakah Anda yakin ingin memutus koneksi WhatsApp dan menghapus sesi?")) return;
        startTransition(async () => {
            const res = await logoutGatewayAction();
            if (res.success) {
                toast.success("Sesi WhatsApp berhasil diputus.");
                await onRefresh();
            } else {
                toast.error("Gagal logout: " + res.error);
            }
        });
    };

    const isConnected = status?.status === "connected";
    const isQrReady = status?.status === "qr_ready";

    return (
        <Card>
            <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-3 space-y-0">
                <div>
                    <CardTitle className="text-base flex items-center gap-2">
                        <Smartphone className="h-4 w-4 text-primary" />
                        Perangkat & Koneksi WhatsApp Gateway
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Pantau status koneksi Baileys Gateway, scan QR Code, atau reset sesi perangkat.
                    </CardDescription>
                </div>
                <div className="flex items-center gap-2">
                    <Button
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        onClick={onRefresh}
                        disabled={isPending}
                    >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh
                    </Button>
                    {canEdit && (
                        <>
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1.5 text-xs"
                                onClick={handleReconnect}
                                disabled={isPending}
                            >
                                Reconnect
                            </Button>
                            <Button
                                variant="destructive"
                                size="sm"
                                className="h-8 gap-1.5 text-xs"
                                onClick={handleLogout}
                                disabled={isPending}
                            >
                                <LogOut className="h-3.5 w-3.5" />
                                Logout
                            </Button>
                        </>
                    )}
                </div>
            </CardHeader>

            <CardContent className="p-6 flex flex-col items-center justify-center gap-4 text-center">
                {isConnected ? (
                    <div className="space-y-2 max-w-md">
                        <CheckCircle2 className="h-12 w-12 text-emerald-500 mx-auto" />
                        <div className="text-sm font-semibold">WhatsApp Terhubung</div>
                        <p className="text-xs text-muted-foreground">
                            Nomor aktif: <strong>{status?.phoneNumber || status?.me?.id || "Terhubung"}</strong>
                        </p>
                        <Badge className="bg-emerald-500/15 text-emerald-600 border-emerald-500/30">
                            Online & Siap Menerima Pesan
                        </Badge>
                    </div>
                ) : isQrReady && status?.qr ? (
                    <div className="space-y-3">
                        <div className="flex items-center justify-center gap-2 text-sm font-semibold">
                            <QrCode className="h-4 w-4 text-primary" />
                            Scan QR Code dengan WhatsApp Anda
                        </div>
                        <div className="p-3 bg-white rounded-lg border inline-block">
                            <img src={status.qr} alt="WhatsApp QR" className="w-56 h-56" />
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Buka WhatsApp &gt; Perangkat Tertaut &gt; Tautkan Perangkat.
                        </p>
                    </div>
                ) : (
                    <div className="space-y-2 max-w-md">
                        {status?.status === "connecting" ? (
                            <AlertTriangle className="h-10 w-10 text-amber-500 mx-auto" />
                        ) : (
                            <XCircle className="h-10 w-10 text-destructive mx-auto" />
                        )}
                        <div className="text-sm font-semibold capitalize">
                            Status Gateway: {status?.status || "Offline"}
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {status?.error || "Pastikan service WhatsApp Gateway (port 3001) sedang berjalan."}
                        </p>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

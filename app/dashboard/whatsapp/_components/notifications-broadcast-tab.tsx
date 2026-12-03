"use client";

import React, { useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { BellRing, Send, Save, RotateCcw, FileText, X } from "lucide-react";
import { toast } from "sonner";
import {
    updateNotificationTemplateAction,
    resetNotificationTemplateAction,
    sendBroadcastAction,
} from "@/app/actions/whatsapp";
import { uploadFile } from "@/app/actions/upload";
import { resolveUploadDocumentUrl } from "@/lib/upload-url";

interface NotificationsBroadcastTabProps {
    initialTemplates: any[];
    numbers: any[];
    canEdit: boolean;
    canCreate: boolean;
}

export function NotificationsBroadcastTab({
    initialTemplates,
    numbers,
    canEdit,
    canCreate,
}: NotificationsBroadcastTabProps) {
    const [templates, setTemplates] = useState<any[]>(initialTemplates);
    const [selectedEvent, setSelectedEvent] = useState<string>(
        initialTemplates[0]?.eventType || "quotation_approval"
    );
    const [isPending, startTransition] = useTransition();

    // Broadcast state
    const [broadcastRole, setBroadcastRole] = useState("all");
    const [broadcastMessage, setBroadcastMessage] = useState("");
    const [broadcastMediaUrl, setBroadcastMediaUrl] = useState<string | null>(null);
    const [broadcastMediaName, setBroadcastMediaName] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);

    const activeTpl = templates.find((t) => t.eventType === selectedEvent) || templates[0];

    const updateLocalTpl = (patch: Record<string, any>) => {
        if (!activeTpl) return;
        setTemplates((prev) =>
            prev.map((t) => (t.eventType === activeTpl.eventType ? { ...t, ...patch } : t))
        );
    };

    const insertVariable = (varName: string) => {
        if (!activeTpl) return;
        updateLocalTpl({
            templateBody: `${activeTpl.templateBody || ""}{{${varName}}}`,
        });
    };

    const handleSaveTemplate = () => {
        if (!activeTpl || !canEdit) return;
        startTransition(async () => {
            const res = await updateNotificationTemplateAction(activeTpl.id, {
                templateBody: activeTpl.templateBody,
                isActive: Boolean(activeTpl.isActive),
            });
            if (res.success && res.data) {
                updateLocalTpl(res.data);
                toast.success(`Template ${activeTpl.title} disimpan.`);
            } else {
                toast.error(res.error || "Gagal menyimpan template.");
            }
        });
    };

    const handleResetTemplate = () => {
        if (!activeTpl || !canEdit) return;
        startTransition(async () => {
            const res = await resetNotificationTemplateAction(activeTpl.eventType);
            if (res.success && res.data) {
                updateLocalTpl(res.data);
                toast.success("Template dikembalikan ke default.");
            } else {
                toast.error(res.error || "Gagal mereset template.");
            }
        });
    };

    const handleUploadBroadcastMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await uploadFile(fd);
            if (res.success && res.url) {
                setBroadcastMediaUrl(res.url);
                setBroadcastMediaName(file.name);
                toast.success("Lampiran broadcast siap dikirim.");
            } else {
                toast.error(res.error || "Gagal upload lampiran.");
            }
        } finally {
            setIsUploading(false);
        }
    };

    const eligibleNumbers = numbers.filter((n) => {
        if (!n.isActive || !n.canReceiveBroadcast) return false;
        if (broadcastRole === "all") return true;
        return n.role === broadcastRole;
    });

    const handleSendBroadcast = () => {
        if (!canCreate) return;
        if (!broadcastMessage.trim() && !broadcastMediaUrl) {
            toast.error("Isi pesan atau lampiran broadcast terlebih dahulu.");
            return;
        }
        if (eligibleNumbers.length === 0) {
            toast.error("Tidak ada nomor penerima yang memenuhi kriteria.");
            return;
        }
        startTransition(async () => {
            const res = await sendBroadcastAction({
                phoneNumbers: eligibleNumbers.map((n) => n.phoneNumber),
                message: broadcastMessage,
                attachmentUrl: broadcastMediaUrl || undefined,
                attachmentName: broadcastMediaName || undefined,
            });
            if (res.success) {
                toast.success(`Broadcast dikirim ke ${eligibleNumbers.length} penerima.`);
                setBroadcastMessage("");
                setBroadcastMediaUrl(null);
                setBroadcastMediaName(null);
            } else {
                toast.error((res as any).error || "Gagal mengirim broadcast.");
            }
        });
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* ERP Event Templates */}
            <Card className="lg:col-span-7">
                <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-3 space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <BellRing className="h-4 w-4 text-primary" />
                            Template Notifikasi Event ERP
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Kustomisasi format pesan WhatsApp otomatis untuk event Approval, Stok Minimum, dan DO.
                        </CardDescription>
                    </div>
                    {activeTpl && (
                        <div className="flex items-center gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                className="h-8 text-xs gap-1"
                                onClick={handleResetTemplate}
                                disabled={!canEdit || isPending}
                            >
                                <RotateCcw className="h-3.5 w-3.5" />
                                Default
                            </Button>
                            <Button
                                size="sm"
                                className="h-8 text-xs gap-1"
                                onClick={handleSaveTemplate}
                                disabled={!canEdit || isPending}
                            >
                                <Save className="h-3.5 w-3.5" />
                                Simpan
                            </Button>
                        </div>
                    )}
                </CardHeader>

                <CardContent className="p-4 space-y-4">
                    <div className="flex flex-wrap gap-2">
                        {templates.map((t) => (
                            <Button
                                key={t.id}
                                type="button"
                                size="sm"
                                variant={t.eventType === selectedEvent ? "default" : "outline"}
                                className="h-8 text-xs"
                                onClick={() => setSelectedEvent(t.eventType)}
                            >
                                {t.title}
                            </Button>
                        ))}
                    </div>

                    {activeTpl && (
                        <div className="space-y-3">
                            <div className="flex items-center justify-between rounded border p-2.5">
                                <span className="text-xs font-medium">Aktifkan Notifikasi Event Ini</span>
                                <Switch
                                    checked={Boolean(activeTpl.isActive)}
                                    onCheckedChange={(v) => updateLocalTpl({ isActive: v })}
                                    disabled={!canEdit}
                                />
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs">Variabel Dinamis (klik untuk menyisipkan):</Label>
                                <div className="flex flex-wrap gap-1.5">
                                    {(activeTpl.availableVariables || []).map((v: string) => (
                                        <Badge
                                            key={v}
                                            variant="secondary"
                                            className="text-[11px] font-mono cursor-pointer hover:bg-primary hover:text-primary-foreground"
                                            onClick={() => canEdit && insertVariable(v)}
                                        >
                                            {`{{${v}}}`}
                                        </Badge>
                                    ))}
                                </div>
                            </div>

                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold">Isi Template Pesan</Label>
                                <Textarea
                                    rows={9}
                                    value={activeTpl.templateBody || ""}
                                    onChange={(e) => updateLocalTpl({ templateBody: e.target.value })}
                                    className="text-xs font-mono leading-relaxed"
                                    disabled={!canEdit}
                                />
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Advanced Broadcast */}
            <Card className="lg:col-span-5">
                <CardHeader className="p-4 border-b">
                    <CardTitle className="text-base flex items-center gap-2">
                        <Send className="h-4 w-4 text-primary" />
                        Broadcast Lanjutan & Lampiran Media
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Kirim pengumuman teks atau dokumen/gambar (/api/uploads) ke grup role terdaftar.
                    </CardDescription>
                </CardHeader>
                <CardContent className="p-4 space-y-4 text-xs">
                    <div className="space-y-1.5">
                        <Label className="text-xs">Target Penerima (Berdasarkan Role)</Label>
                        <Select value={broadcastRole} onValueChange={setBroadcastRole}>
                            <SelectTrigger className="h-8 text-xs">
                                <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                                <SelectItem value="all">Semua Role Aktif</SelectItem>
                                <SelectItem value="sales">Sales</SelectItem>
                                <SelectItem value="management">Management</SelectItem>
                                <SelectItem value="inventory">Inventory</SelectItem>
                                <SelectItem value="technician">Technician</SelectItem>
                                <SelectItem value="external">External</SelectItem>
                            </SelectContent>
                        </Select>
                        <p className="text-[11px] text-muted-foreground">
                            Penerima memenuhi syarat: <strong>{eligibleNumbers.length} nomor</strong>
                        </p>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Pesan / Caption</Label>
                        <Textarea
                            rows={6}
                            placeholder="Tulis pesan pengumuman WhatsApp..."
                            value={broadcastMessage}
                            onChange={(e) => setBroadcastMessage(e.target.value)}
                            className="text-xs"
                            disabled={!canCreate}
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs">Lampiran Dokumen / Gambar (Opsional)</Label>
                        <Input
                            type="file"
                            onChange={handleUploadBroadcastMedia}
                            disabled={!canCreate || isUploading}
                            className="h-8 text-xs"
                        />
                        {broadcastMediaUrl && (
                            <div className="flex items-center justify-between rounded bg-muted px-2.5 py-1.5">
                                <a
                                    href={resolveUploadDocumentUrl(broadcastMediaUrl) || "#"}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1 underline truncate"
                                >
                                    <FileText className="h-3.5 w-3.5" />
                                    {broadcastMediaName || broadcastMediaUrl}
                                </a>
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-5 w-5"
                                    onClick={() => {
                                        setBroadcastMediaUrl(null);
                                        setBroadcastMediaName(null);
                                    }}
                                >
                                    <X className="h-3 w-3" />
                                </Button>
                            </div>
                        )}
                    </div>

                    <Button
                        className="w-full gap-1.5 text-xs"
                        onClick={handleSendBroadcast}
                        disabled={!canCreate || isPending || isUploading || eligibleNumbers.length === 0}
                    >
                        <Send className="h-3.5 w-3.5" />
                        Kirim Broadcast ({eligibleNumbers.length} Nomor)
                    </Button>
                </CardContent>
            </Card>
        </div>
    );
}

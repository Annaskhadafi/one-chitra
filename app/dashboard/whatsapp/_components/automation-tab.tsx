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
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Save, Plus, Trash2, Edit2, Zap, Clock, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import {
    updateWhatsAppSettingsAction,
    upsertKeywordRuleAction,
    deleteKeywordRuleAction,
} from "@/app/actions/whatsapp";
import { DAY_LABELS } from "@/lib/whatsapp/constants";
import { uploadFile } from "@/app/actions/upload";
import { resolveUploadDocumentUrl } from "@/lib/upload-url";

interface AutomationTabProps {
    initialSettings: any;
    initialKeywordRules: any[];
    canEdit: boolean;
    canCreate: boolean;
    canDelete: boolean;
    onSettingsUpdated: (next: any) => void;
}

export function AutomationTab({
    initialSettings,
    initialKeywordRules,
    canEdit,
    canCreate,
    canDelete,
    onSettingsUpdated,
}: AutomationTabProps) {
    const [settings, setSettings] = useState<any>(initialSettings);
    const [rules, setRules] = useState<any[]>(initialKeywordRules);
    const [isPending, startTransition] = useTransition();

    // Keyword Rule Dialog
    const [ruleDialogOpen, setRuleDialogOpen] = useState(false);
    const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
    const [ruleName, setRuleName] = useState("");
    const [rulePattern, setRulePattern] = useState("");
    const [ruleMatchType, setRuleMatchType] = useState("contains");
    const [rulePriority, setRulePriority] = useState("10");
    const [ruleResponse, setRuleResponse] = useState("");
    const [ruleAttachment, setRuleAttachment] = useState<string | null>(null);
    const [ruleActive, setRuleActive] = useState(true);
    const [isUploading, setIsUploading] = useState(false);

    const handleSaveAutomation = () => {
        if (!canEdit) return;
        startTransition(async () => {
            const res = await updateWhatsAppSettingsAction({
                aiEnabled: settings.aiEnabled,
                unregisteredMode: settings.unregisteredMode,
                unregisteredMessage: settings.unregisteredMessage,
                rateLimitPerMinute: Number(settings.rateLimitPerMinute),
                approvalTimeoutMinutes: Number(settings.approvalTimeoutMinutes),
                workingHoursEnabled: settings.workingHoursEnabled,
                workingHoursConfig: settings.workingHoursConfig,
                awayMessage: settings.awayMessage,
            });
            if (res.success && res.data) {
                setSettings(res.data);
                onSettingsUpdated(res.data);
                toast.success("Pengaturan otomasi & jam operasional disimpan.");
            } else {
                toast.error(res.error || "Gagal menyimpan pengaturan.");
            }
        });
    };

    const updateDayHours = (
        dayKey: string,
        patch: Partial<{ enabled: boolean; start: string; end: string }>
    ) => {
        const currentMap = settings.workingHoursConfig || {};
        const currentDay = currentMap[dayKey] || { enabled: true, start: "08:00", end: "17:00" };
        setSettings({
            ...settings,
            workingHoursConfig: {
                ...currentMap,
                [dayKey]: { ...currentDay, ...patch },
            },
        });
    };

    const openCreateRule = () => {
        setEditingRuleId(null);
        setRuleName("");
        setRulePattern("");
        setRuleMatchType("contains");
        setRulePriority("10");
        setRuleResponse("");
        setRuleAttachment(null);
        setRuleActive(true);
        setRuleDialogOpen(true);
    };

    const openEditRule = (rule: any) => {
        setEditingRuleId(rule.id);
        setRuleName(rule.name);
        setRulePattern(rule.pattern);
        setRuleMatchType(rule.matchType || "contains");
        setRulePriority(String(rule.priority ?? 0));
        setRuleResponse(rule.responseText);
        setRuleAttachment(rule.attachmentUrl || null);
        setRuleActive(Boolean(rule.isActive));
        setRuleDialogOpen(true);
    };

    const handleRuleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await uploadFile(fd);
            if (res.success && res.url) {
                setRuleAttachment(res.url);
                toast.success("Lampiran rule diunggah.");
            } else {
                toast.error(res.error || "Gagal mengunggah file.");
            }
        } finally {
            setIsUploading(false);
        }
    };

    const handleSaveRule = () => {
        if (!ruleName.trim() || !rulePattern.trim() || !ruleResponse.trim()) {
            toast.error("Nama, pola keyword, dan teks balasan wajib diisi.");
            return;
        }
        startTransition(async () => {
            const res = await upsertKeywordRuleAction({
                id: editingRuleId || undefined,
                name: ruleName,
                pattern: rulePattern,
                matchType: ruleMatchType,
                priority: Number(rulePriority) || 0,
                responseText: ruleResponse,
                attachmentUrl: ruleAttachment,
                isActive: ruleActive,
            });
            if (res.success && res.data) {
                setRules((prev) =>
                    editingRuleId
                        ? prev.map((r) => (r.id === editingRuleId ? res.data : r))
                        : [res.data, ...prev]
                );
                setRuleDialogOpen(false);
                toast.success("Aturan keyword disimpan.");
            } else {
                toast.error(res.error || "Gagal menyimpan aturan keyword.");
            }
        });
    };

    const handleDeleteRule = (id: string) => {
        if (!canDelete) return;
        startTransition(async () => {
            const res = await deleteKeywordRuleAction(id);
            if (res.success) {
                setRules((prev) => prev.filter((r) => r.id !== id));
                toast.success("Aturan keyword dihapus.");
            } else {
                toast.error(res.error || "Gagal menghapus aturan.");
            }
        });
    };

    return (
        <div className="space-y-6">
            {/* Master Controls & Working Hours */}
            <Card>
                <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-4 space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <ShieldAlert className="h-4 w-4 text-primary" />
                            Kontrol Operasional Bot & Jam Kerja (WITA / Asia/Makassar)
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Atur Global AI Switch, penanganan nomor tak terdaftar, rate limit, dan jam operasional otomatis.
                        </CardDescription>
                    </div>
                    <Button
                        size="sm"
                        onClick={handleSaveAutomation}
                        disabled={!canEdit || isPending}
                        className="gap-1.5 text-xs"
                    >
                        <Save className="h-3.5 w-3.5" />
                        Simpan Otomasi
                    </Button>
                </CardHeader>

                <CardContent className="p-4 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="rounded-lg border p-3.5 flex items-center justify-between">
                            <div>
                                <div className="text-xs font-semibold">Global AI Master Switch</div>
                                <div className="text-[11px] text-muted-foreground">
                                    Matikan untuk menghentikan balasan AI secara global.
                                </div>
                            </div>
                            <Switch
                                checked={Boolean(settings.aiEnabled)}
                                onCheckedChange={(v) => setSettings({ ...settings, aiEnabled: v })}
                                disabled={!canEdit}
                            />
                        </div>

                        <div className="rounded-lg border p-3.5 space-y-1.5">
                            <Label className="text-xs font-semibold">Rate Limit (Pesan / Menit / Nomor)</Label>
                            <Input
                                type="number"
                                min="1"
                                value={settings.rateLimitPerMinute ?? 15}
                                onChange={(e) => setSettings({ ...settings, rateLimitPerMinute: e.target.value })}
                                className="h-8 text-xs"
                                disabled={!canEdit}
                            />
                        </div>

                        <div className="rounded-lg border p-3.5 space-y-1.5">
                            <Label className="text-xs font-semibold">Timeout Konfirmasi Approval (Menit)</Label>
                            <Input
                                type="number"
                                min="1"
                                value={settings.approvalTimeoutMinutes ?? 10}
                                onChange={(e) => setSettings({ ...settings, approvalTimeoutMinutes: e.target.value })}
                                className="h-8 text-xs"
                                disabled={!canEdit}
                            />
                        </div>
                    </div>

                    {/* Unregistered Mode */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-lg border p-4">
                        <div className="md:col-span-4 space-y-1.5">
                            <Label className="text-xs font-semibold">Penanganan Nomor Belum Terdaftar</Label>
                            <Select
                                value={settings.unregisteredMode || "reject"}
                                onValueChange={(v) => setSettings({ ...settings, unregisteredMode: v })}
                                disabled={!canEdit}
                            >
                                <SelectTrigger className="h-8 text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="reject">Tolak Otomatis (Kirim Pesan Penolakan)</SelectItem>
                                    <SelectItem value="forward_inbox">Teruskan ke Live Inbox Admin</SelectItem>
                                    <SelectItem value="guest_limited">Mode Guest Terbatas (Hanya KB Publik)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div className="md:col-span-8 space-y-1.5">
                            <Label className="text-xs font-semibold">Pesan Sambutan / Penolakan Nomor Tak Terdaftar</Label>
                            <Textarea
                                rows={2}
                                value={settings.unregisteredMessage || ""}
                                onChange={(e) => setSettings({ ...settings, unregisteredMessage: e.target.value })}
                                className="text-xs"
                                disabled={!canEdit}
                            />
                        </div>
                    </div>

                    {/* Working Hours */}
                    <div className="rounded-lg border p-4 space-y-4">
                        <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <Clock className="h-4 w-4 text-primary" />
                                <div>
                                    <div className="text-xs font-semibold">Jam Operasional & Away Message</div>
                                    <div className="text-[11px] text-muted-foreground">
                                        Di luar jam kerja, bot akan membalas dengan Away Message otomatis.
                                    </div>
                                </div>
                            </div>
                            <Switch
                                checked={Boolean(settings.workingHoursEnabled)}
                                onCheckedChange={(v) => setSettings({ ...settings, workingHoursEnabled: v })}
                                disabled={!canEdit}
                            />
                        </div>

                        {settings.workingHoursEnabled && (
                            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2">
                                <div className="lg:col-span-7 space-y-2">
                                    {DAY_LABELS.map((d) => {
                                        const cfg = settings.workingHoursConfig?.[d.key] || {
                                            enabled: true,
                                            start: "08:00",
                                            end: "17:00",
                                        };
                                        return (
                                            <div key={d.key} className="flex items-center gap-3 text-xs">
                                                <Switch
                                                    checked={Boolean(cfg.enabled)}
                                                    onCheckedChange={(v) => updateDayHours(d.key, { enabled: v })}
                                                    disabled={!canEdit}
                                                />
                                                <span className="w-16 font-medium">{d.label}</span>
                                                <Input
                                                    type="time"
                                                    value={cfg.start}
                                                    onChange={(e) => updateDayHours(d.key, { start: e.target.value })}
                                                    className="h-7 w-28 text-xs"
                                                    disabled={!canEdit || !cfg.enabled}
                                                />
                                                <span>s/d</span>
                                                <Input
                                                    type="time"
                                                    value={cfg.end}
                                                    onChange={(e) => updateDayHours(d.key, { end: e.target.value })}
                                                    className="h-7 w-28 text-xs"
                                                    disabled={!canEdit || !cfg.enabled}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                                <div className="lg:col-span-5 space-y-1.5">
                                    <Label className="text-xs font-semibold">Teks Away Message (Di Luar Jam Kerja)</Label>
                                    <Textarea
                                        rows={6}
                                        value={settings.awayMessage || ""}
                                        onChange={(e) => setSettings({ ...settings, awayMessage: e.target.value })}
                                        className="text-xs"
                                        disabled={!canEdit}
                                    />
                                </div>
                            </div>
                        )}
                    </div>
                </CardContent>
            </Card>

            {/* Keyword Auto-Reply Rules */}
            <Card>
                <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-4 space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Zap className="h-4 w-4 text-primary" />
                            Keyword Auto-Reply Instan ({rules.length})
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Balasan cepat berdasarkan kata kunci tanpa memanggil LLM (hemat kuota & instan).
                        </CardDescription>
                    </div>
                    {canCreate && (
                        <Button size="sm" onClick={openCreateRule} className="gap-1.5 text-xs">
                            <Plus className="h-3.5 w-3.5" />
                            Tambah Rule
                        </Button>
                    )}
                </CardHeader>
                <CardContent className="p-4">
                    {rules.length === 0 ? (
                        <div className="py-8 text-center text-xs text-muted-foreground">
                            Belum ada aturan keyword auto-reply.
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {rules.map((rule) => (
                                <div
                                    key={rule.id}
                                    className="flex items-start justify-between gap-3 rounded-md border p-3 text-xs"
                                >
                                    <div className="min-w-0 space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <span className="font-semibold">{rule.name}</span>
                                            <Badge variant="outline" className="text-[10px]">
                                                {rule.matchType}: &quot;{rule.pattern}&quot;
                                            </Badge>
                                            <Badge variant="secondary" className="text-[10px]">
                                                Prioritas {rule.priority} • {rule.hitCount || 0} hits
                                            </Badge>
                                            {!rule.isActive && (
                                                <Badge variant="destructive" className="text-[10px]">
                                                    Nonaktif
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="text-muted-foreground line-clamp-2">{rule.responseText}</p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                        {canEdit && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7"
                                                onClick={() => openEditRule(rule)}
                                            >
                                                <Edit2 className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                        {canDelete && (
                                            <Button
                                                variant="ghost"
                                                size="icon"
                                                className="h-7 w-7 text-destructive"
                                                onClick={() => handleDeleteRule(rule.id)}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <Dialog open={ruleDialogOpen} onOpenChange={setRuleDialogOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="text-base">
                            {editingRuleId ? "Edit Keyword Rule" : "Tambah Keyword Rule"}
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <Label className="text-xs">Nama Aturan</Label>
                                <Input
                                    placeholder="Misal: Menu Bantuan"
                                    value={ruleName}
                                    onChange={(e) => setRuleName(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Prioritas (Angka lebih besar didahulukan)</Label>
                                <Input
                                    type="number"
                                    value={rulePriority}
                                    onChange={(e) => setRulePriority(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <Label className="text-xs">Tipe Pencocokan</Label>
                                <Select value={ruleMatchType} onValueChange={setRuleMatchType}>
                                    <SelectTrigger className="h-8 text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="exact">Exact (Persis)</SelectItem>
                                        <SelectItem value="contains">Contains (Mengandung Kata)</SelectItem>
                                        <SelectItem value="regex">Regex</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Pola Keyword</Label>
                                <Input
                                    placeholder="Misal: /help atau info harga"
                                    value={rulePattern}
                                    onChange={(e) => setRulePattern(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Teks Balasan Instan</Label>
                            <Textarea
                                rows={4}
                                value={ruleResponse}
                                onChange={(e) => setRuleResponse(e.target.value)}
                                className="text-xs"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Lampiran Opsional (via /api/uploads)</Label>
                            <div className="flex items-center gap-2">
                                <Input
                                    type="file"
                                    onChange={handleRuleFileUpload}
                                    disabled={isUploading}
                                    className="h-8 text-xs"
                                />
                                {ruleAttachment && (
                                    <a
                                        href={resolveUploadDocumentUrl(ruleAttachment) || "#"}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-primary underline shrink-0"
                                    >
                                        Lihat
                                    </a>
                                )}
                            </div>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                            <Label className="text-xs">Status Aktif</Label>
                            <Switch checked={ruleActive} onCheckedChange={setRuleActive} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={() => setRuleDialogOpen(false)}>
                            Batal
                        </Button>
                        <Button size="sm" onClick={handleSaveRule} disabled={isPending || isUploading}>
                            Simpan Rule
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

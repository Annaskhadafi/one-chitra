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
import { Cpu, KeyRound, Save, RotateCcw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import {
    updateWhatsAppSettingsAction,
    updateRoleConfigAction,
} from "@/app/actions/whatsapp";
import { ALL_WHATSAPP_MCP_TOOLS } from "@/lib/whatsapp/constants";

interface AiStudioTabProps {
    initialSettings: any;
    initialRoleConfigs: any[];
    canEdit: boolean;
    onSettingsUpdated: (next: any) => void;
}

export function AiStudioTab({
    initialSettings,
    initialRoleConfigs,
    canEdit,
    onSettingsUpdated,
}: AiStudioTabProps) {
    const [settings, setSettings] = useState<any>(initialSettings);
    const [primaryApiKeyInput, setPrimaryApiKeyInput] = useState("");
    const [fallbackApiKeyInput, setFallbackApiKeyInput] = useState("");
    const [roleConfigs, setRoleConfigs] = useState<any[]>(initialRoleConfigs);
    const [selectedRoleId, setSelectedRoleId] = useState<string>(initialRoleConfigs[0]?.id || "");
    const [isPending, startTransition] = useTransition();

    const activeRole = roleConfigs.find((r) => r.id === selectedRoleId) || roleConfigs[0];

    const handleSaveEngine = () => {
        if (!canEdit) return;
        startTransition(async () => {
            const res = await updateWhatsAppSettingsAction({
                primaryProvider: settings.primaryProvider,
                primaryBaseUrl: settings.primaryBaseUrl,
                primaryModel: settings.primaryModel,
                primaryApiKey: primaryApiKeyInput || undefined,
                fallbackProvider: settings.fallbackProvider,
                fallbackBaseUrl: settings.fallbackBaseUrl,
                fallbackModel: settings.fallbackModel,
                fallbackApiKey: fallbackApiKeyInput || undefined,
                temperature: Number(settings.temperature),
                maxHistoryMessages: Number(settings.maxHistoryMessages),
                timeoutMs: Number(settings.timeoutMs),
                systemPrompt: settings.systemPrompt,
            });
            if (res.success && res.data) {
                setSettings(res.data);
                onSettingsUpdated(res.data);
                setPrimaryApiKeyInput("");
                setFallbackApiKeyInput("");
                toast.success("Konfigurasi AI Studio berhasil disimpan.");
            } else {
                toast.error(res.error || "Gagal menyimpan konfigurasi AI.");
            }
        });
    };

    const handleClearKey = (which: "primary" | "fallback") => {
        if (!canEdit) return;
        startTransition(async () => {
            const res = await updateWhatsAppSettingsAction(
                which === "primary" ? { clearPrimaryApiKey: true } : { clearFallbackApiKey: true }
            );
            if (res.success && res.data) {
                setSettings(res.data);
                onSettingsUpdated(res.data);
                toast.success("API Key dikembalikan ke default .env.");
            } else {
                toast.error(res.error || "Gagal mereset API Key.");
            }
        });
    };

    const updateActiveRoleLocal = (patch: Record<string, any>) => {
        if (!activeRole) return;
        setRoleConfigs((prev) =>
            prev.map((r) => (r.id === activeRole.id ? { ...r, ...patch } : r))
        );
    };

    const toggleRoleTool = (toolName: string) => {
        if (!activeRole) return;
        const current = Array.isArray(activeRole.allowedTools) ? activeRole.allowedTools : [];
        const exists = current.includes(toolName);
        const next = exists ? current.filter((t: string) => t !== toolName) : [...current, toolName];
        updateActiveRoleLocal({ allowedTools: next });
    };

    const handleSaveRole = () => {
        if (!activeRole || !canEdit) return;
        startTransition(async () => {
            const res = await updateRoleConfigAction(activeRole.id, {
                personaPrompt: activeRole.personaPrompt || null,
                modelOverride: activeRole.modelOverride || null,
                temperatureOverride:
                    activeRole.temperatureOverride === "" || activeRole.temperatureOverride === null
                        ? null
                        : Number(activeRole.temperatureOverride),
                allowedTools: activeRole.allowedTools || [],
                isActive: activeRole.isActive,
            });
            if (res.success) {
                toast.success(`Konfigurasi role ${activeRole.displayName} disimpan.`);
            } else {
                toast.error(res.error || "Gagal menyimpan konfigurasi role.");
            }
        });
    };

    return (
        <div className="space-y-6">
            {/* Global AI Engine & Prompt */}
            <Card>
                <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-4 space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Cpu className="h-4 w-4 text-primary" />
                            AI Engine, Provider & System Prompt Global
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Atur 9Router/Ollama, parameter model, dan API Key secara Hybrid Aman (default .env + override DB termasking).
                        </CardDescription>
                    </div>
                    <Button
                        size="sm"
                        onClick={handleSaveEngine}
                        disabled={!canEdit || isPending}
                        className="gap-1.5 text-xs"
                    >
                        <Save className="h-3.5 w-3.5" />
                        Simpan AI Engine
                    </Button>
                </CardHeader>

                <CardContent className="p-4 space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Primary Provider */}
                        <div className="rounded-lg border p-3.5 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold">Primary Provider</span>
                                <Badge variant="outline" className="text-[10px]">
                                    Key: {settings.primaryKeySource === "db" ? "DB Override" : settings.primaryKeySource === "env" ? ".env" : "Belum diset"}
                                </Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-xs">Provider</Label>
                                    <Select
                                        value={settings.primaryProvider}
                                        onValueChange={(v) => setSettings({ ...settings, primaryProvider: v })}
                                        disabled={!canEdit}
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="9router">9Router (OpenAI Compat)</SelectItem>
                                            <SelectItem value="ollama">Ollama</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Model</Label>
                                    <Input
                                        value={settings.primaryModel || ""}
                                        onChange={(e) => setSettings({ ...settings, primaryModel: e.target.value })}
                                        className="h-8 text-xs"
                                        disabled={!canEdit}
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Base URL</Label>
                                <Input
                                    value={settings.primaryBaseUrl || ""}
                                    onChange={(e) => setSettings({ ...settings, primaryBaseUrl: e.target.value })}
                                    className="h-8 text-xs"
                                    disabled={!canEdit}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs flex items-center gap-1">
                                        <KeyRound className="h-3 w-3" /> API Key Override
                                    </Label>
                                    {settings.primaryApiKeyMask && (
                                        <span className="text-[11px] font-mono text-muted-foreground">
                                            Aktif: {settings.primaryApiKeyMask}
                                        </span>
                                    )}
                                </div>
                                <div className="flex gap-1.5">
                                    <Input
                                        type="password"
                                        placeholder="Kosongkan jika tetap pakai key aktif"
                                        value={primaryApiKeyInput}
                                        onChange={(e) => setPrimaryApiKeyInput(e.target.value)}
                                        className="h-8 text-xs"
                                        disabled={!canEdit}
                                    />
                                    {settings.primaryKeySource === "db" && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 text-xs shrink-0"
                                            onClick={() => handleClearKey("primary")}
                                            disabled={!canEdit || isPending}
                                            title="Reset ke .env"
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Fallback Provider */}
                        <div className="rounded-lg border p-3.5 space-y-3">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold">Fallback Provider</span>
                                <Badge variant="outline" className="text-[10px]">
                                    Key: {settings.fallbackKeySource === "db" ? "DB Override" : settings.fallbackKeySource === "env" ? ".env" : "Opsional"}
                                </Badge>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="space-y-1">
                                    <Label className="text-xs">Provider</Label>
                                    <Select
                                        value={settings.fallbackProvider}
                                        onValueChange={(v) => setSettings({ ...settings, fallbackProvider: v })}
                                        disabled={!canEdit}
                                    >
                                        <SelectTrigger className="h-8 text-xs">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="ollama">Ollama</SelectItem>
                                            <SelectItem value="9router">9Router</SelectItem>
                                            <SelectItem value="none">Nonaktif</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-1">
                                    <Label className="text-xs">Model Fallback</Label>
                                    <Input
                                        value={settings.fallbackModel || ""}
                                        onChange={(e) => setSettings({ ...settings, fallbackModel: e.target.value })}
                                        className="h-8 text-xs"
                                        disabled={!canEdit || settings.fallbackProvider === "none"}
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Fallback Base URL</Label>
                                <Input
                                    value={settings.fallbackBaseUrl || ""}
                                    onChange={(e) => setSettings({ ...settings, fallbackBaseUrl: e.target.value })}
                                    className="h-8 text-xs"
                                    disabled={!canEdit || settings.fallbackProvider === "none"}
                                />
                            </div>
                            <div className="space-y-1">
                                <div className="flex items-center justify-between">
                                    <Label className="text-xs flex items-center gap-1">
                                        <KeyRound className="h-3 w-3" /> Fallback API Key
                                    </Label>
                                    {settings.fallbackApiKeyMask && (
                                        <span className="text-[11px] font-mono text-muted-foreground">
                                            Aktif: {settings.fallbackApiKeyMask}
                                        </span>
                                    )}
                                </div>
                                <div className="flex gap-1.5">
                                    <Input
                                        type="password"
                                        placeholder="Kosongkan jika tetap pakai key aktif"
                                        value={fallbackApiKeyInput}
                                        onChange={(e) => setFallbackApiKeyInput(e.target.value)}
                                        className="h-8 text-xs"
                                        disabled={!canEdit || settings.fallbackProvider === "none"}
                                    />
                                    {settings.fallbackKeySource === "db" && (
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            className="h-8 text-xs shrink-0"
                                            onClick={() => handleClearKey("fallback")}
                                            disabled={!canEdit || isPending}
                                        >
                                            <RotateCcw className="h-3 w-3" />
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Parameters */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="space-y-1">
                            <Label className="text-xs">Temperature (0.0 - 1.5)</Label>
                            <Input
                                type="number"
                                step="0.1"
                                min="0"
                                max="1.5"
                                value={settings.temperature ?? 0.2}
                                onChange={(e) => setSettings({ ...settings, temperature: e.target.value })}
                                className="h-8 text-xs"
                                disabled={!canEdit}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Max History Messages (1 - 30)</Label>
                            <Input
                                type="number"
                                min="1"
                                max="30"
                                value={settings.maxHistoryMessages ?? 8}
                                onChange={(e) => setSettings({ ...settings, maxHistoryMessages: e.target.value })}
                                className="h-8 text-xs"
                                disabled={!canEdit}
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Timeout Request (ms)</Label>
                            <Input
                                type="number"
                                min="5000"
                                step="1000"
                                value={settings.timeoutMs ?? 30000}
                                onChange={(e) => setSettings({ ...settings, timeoutMs: e.target.value })}
                                className="h-8 text-xs"
                                disabled={!canEdit}
                            />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">System Prompt Global</Label>
                        <Textarea
                            rows={7}
                            value={settings.systemPrompt || ""}
                            onChange={(e) => setSettings({ ...settings, systemPrompt: e.target.value })}
                            className="text-xs font-mono leading-relaxed"
                            disabled={!canEdit}
                        />
                    </div>
                </CardContent>
            </Card>

            {/* Per-Role Persona & Tool Matrix */}
            <Card>
                <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-4 space-y-0">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <ShieldCheck className="h-4 w-4 text-primary" />
                            Persona & Matriks MCP Tools per Role
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Sesuaikan instruksi tambahan, override model, dan MCP tools yang boleh diakses masing-masing role.
                        </CardDescription>
                    </div>
                    {activeRole && (
                        <Button
                            size="sm"
                            onClick={handleSaveRole}
                            disabled={!canEdit || isPending}
                            className="gap-1.5 text-xs"
                        >
                            <Save className="h-3.5 w-3.5" />
                            Simpan Role {activeRole.displayName}
                        </Button>
                    )}
                </CardHeader>
                <CardContent className="p-4 space-y-4">
                    <div className="flex flex-wrap gap-2">
                        {roleConfigs.map((rc) => (
                            <Button
                                key={rc.id}
                                type="button"
                                variant={rc.id === activeRole?.id ? "default" : "outline"}
                                size="sm"
                                className="text-xs h-8"
                                onClick={() => setSelectedRoleId(rc.id)}
                            >
                                {rc.displayName}
                            </Button>
                        ))}
                    </div>

                    {activeRole && (
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2">
                            <div className="lg:col-span-6 space-y-3">
                                <div className="flex items-center justify-between rounded border p-2.5">
                                    <span className="text-xs font-medium">Aktifkan Override Role Ini</span>
                                    <Switch
                                        checked={Boolean(activeRole.isActive)}
                                        onCheckedChange={(v) => updateActiveRoleLocal({ isActive: v })}
                                        disabled={!canEdit}
                                    />
                                </div>

                                <div className="grid grid-cols-2 gap-3">
                                    <div className="space-y-1">
                                        <Label className="text-xs">Model Override (Opsional)</Label>
                                        <Input
                                            placeholder="Ikuti Global"
                                            value={activeRole.modelOverride || ""}
                                            onChange={(e) => updateActiveRoleLocal({ modelOverride: e.target.value })}
                                            className="h-8 text-xs"
                                            disabled={!canEdit}
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Temp Override (Opsional)</Label>
                                        <Input
                                            type="number"
                                            step="0.1"
                                            placeholder="Ikuti Global"
                                            value={activeRole.temperatureOverride ?? ""}
                                            onChange={(e) =>
                                                updateActiveRoleLocal({
                                                    temperatureOverride: e.target.value === "" ? null : e.target.value,
                                                })
                                            }
                                            className="h-8 text-xs"
                                            disabled={!canEdit}
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1">
                                    <Label className="text-xs">Instruksi Persona Role</Label>
                                    <Textarea
                                        rows={5}
                                        value={activeRole.personaPrompt || ""}
                                        onChange={(e) => updateActiveRoleLocal({ personaPrompt: e.target.value })}
                                        className="text-xs"
                                        disabled={!canEdit}
                                    />
                                </div>
                            </div>

                            <div className="lg:col-span-6 space-y-2">
                                <Label className="text-xs font-semibold">
                                    MCP Tools yang Diizinkan ({(activeRole.allowedTools || []).length}/{ALL_WHATSAPP_MCP_TOOLS.length})
                                </Label>
                                <div className="space-y-2 rounded-md border p-3">
                                    {ALL_WHATSAPP_MCP_TOOLS.map((tool) => {
                                        const checked = (activeRole.allowedTools || []).includes(tool.name);
                                        return (
                                            <div
                                                key={tool.name}
                                                className="flex items-center justify-between gap-3 py-1 border-b last:border-b-0"
                                            >
                                                <div className="min-w-0">
                                                    <div className="text-xs font-medium">{tool.label}</div>
                                                    <div className="text-[11px] text-muted-foreground">
                                                        {tool.description}
                                                    </div>
                                                </div>
                                                <Switch
                                                    checked={checked}
                                                    onCheckedChange={() => toggleRoleTool(tool.name)}
                                                    disabled={!canEdit}
                                                />
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

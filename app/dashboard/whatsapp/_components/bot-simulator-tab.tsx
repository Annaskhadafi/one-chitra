"use client";

import React, { useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Bot, Send, RotateCcw, Wrench, Sparkles, Clock, BookOpen } from "lucide-react";
import { toast } from "sonner";
import { runSimulatorChatAction } from "@/app/actions/whatsapp";
import type { AiChatMessage } from "@/lib/ai/9router-client";

interface SimMessage {
    role: "user" | "assistant";
    content: string;
    meta?: {
        routeTaken?: string;
        providerUsed?: string;
        modelUsed?: string;
        latencyMs?: number;
        toolCalls?: any[];
        knowledgeUsed?: Array<{ id: string; title: string; category: string }>;
    };
}

export function BotSimulatorTab() {
    const [simulateRole, setSimulateRole] = useState("sales");
    const [bypassWorkingHours, setBypassWorkingHours] = useState(true);
    const [inputText, setInputText] = useState("");
    const [messages, setMessages] = useState<SimMessage[]>([]);
    const [selectedMeta, setSelectedMeta] = useState<SimMessage["meta"] | null>(null);
    const [isPending, startTransition] = useTransition();

    const handleSend = () => {
        const text = inputText.trim();
        if (!text) return;

        const history: AiChatMessage[] = messages.map((m) => ({
            role: m.role,
            content: m.content,
        }));

        setMessages((prev) => [...prev, { role: "user", content: text }]);
        setInputText("");

        startTransition(async () => {
            const res = await runSimulatorChatAction({
                text,
                simulateRole,
                bypassWorkingHours,
                history,
            });

            if (res.success && res.data) {
                const d = res.data;
                const meta: SimMessage["meta"] = {
                    routeTaken: d.routeTaken,
                    providerUsed: d.providerUsed,
                    modelUsed: d.modelUsed,
                    latencyMs: d.latencyMs,
                    toolCalls: d.toolCalls || [],
                    knowledgeUsed: d.knowledgeUsed || [],
                };
                setMessages((prev) => [
                    ...prev,
                    {
                        role: "assistant",
                        content: d.reply || "(Tidak ada balasan teks)",
                        meta,
                    },
                ]);
                setSelectedMeta(meta);
            } else {
                toast.error(res.error || "Gagal menjalankan simulator.");
            }
        });
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <Card className="lg:col-span-7 flex flex-col">
                <CardHeader className="p-4 border-b">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-base flex items-center gap-2">
                                <Sparkles className="h-4 w-4 text-primary" />
                                AI Bot Playground (Dry-Run)
                            </CardTitle>
                            <CardDescription className="text-xs">
                                Uji coba prompt, model AI, Knowledge Base, dan MCP tools tanpa mengirim pesan ke WhatsApp asli.
                            </CardDescription>
                        </div>
                        <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1.5 text-xs"
                            onClick={() => {
                                setMessages([]);
                                setSelectedMeta(null);
                            }}
                        >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reset Chat
                        </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-3">
                        <div className="flex items-center gap-2">
                            <Label className="text-xs">Simulasi Role:</Label>
                            <Select value={simulateRole} onValueChange={setSimulateRole}>
                                <SelectTrigger className="h-8 w-[160px] text-xs">
                                    <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="admin">Admin</SelectItem>
                                    <SelectItem value="management">Management</SelectItem>
                                    <SelectItem value="sales">Sales</SelectItem>
                                    <SelectItem value="inventory">Inventory</SelectItem>
                                    <SelectItem value="technician">Technician</SelectItem>
                                    <SelectItem value="external">External</SelectItem>
                                    <SelectItem value="guest">Guest (Belum Terdaftar)</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        <div className="flex items-center gap-2">
                            <Switch
                                id="sim-bypass-hours"
                                checked={bypassWorkingHours}
                                onCheckedChange={setBypassWorkingHours}
                            />
                            <Label htmlFor="sim-bypass-hours" className="text-xs cursor-pointer">
                                Abaikan Jam Kerja
                            </Label>
                        </div>
                    </div>
                </CardHeader>

                <CardContent className="p-4 flex-1 flex flex-col gap-3">
                    <div className="h-[420px] overflow-auto rounded-md border bg-muted/20 p-3 space-y-3 scrollbar-thin scrollbar-thumb-accent">
                        {messages.length === 0 ? (
                            <div className="h-full flex flex-col items-center justify-center text-center text-xs text-muted-foreground gap-2">
                                <Bot className="h-8 w-8 opacity-40" />
                                <p>Mulai percakapan uji coba. Contoh: &quot;Cek stok ban 12.00R24 di Balikpapan&quot;</p>
                            </div>
                        ) : (
                            messages.map((m, idx) => (
                                <div
                                    key={idx}
                                    className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                                >
                                    <div
                                        onClick={() => m.meta && setSelectedMeta(m.meta)}
                                        className={`max-w-[85%] rounded-lg px-3 py-2 text-xs border ${
                                            m.role === "user"
                                                ? "bg-primary text-primary-foreground border-primary"
                                                : "bg-card text-card-foreground cursor-pointer hover:border-primary/50"
                                        }`}
                                    >
                                        <div className="whitespace-pre-wrap leading-relaxed">{m.content}</div>
                                        {m.meta && (
                                            <div className="mt-1.5 flex flex-wrap gap-1 pt-1 border-t border-border/50">
                                                {m.meta.routeTaken && (
                                                    <Badge variant="outline" className="text-[9px] px-1 py-0">
                                                        {m.meta.routeTaken}
                                                    </Badge>
                                                )}
                                                {m.meta.latencyMs ? (
                                                    <Badge variant="secondary" className="text-[9px] px-1 py-0">
                                                        {m.meta.latencyMs}ms
                                                    </Badge>
                                                ) : null}
                                                {m.meta.toolCalls && m.meta.toolCalls.length > 0 && (
                                                    <Badge variant="secondary" className="text-[9px] px-1 py-0">
                                                        {m.meta.toolCalls.length} tools
                                                    </Badge>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            ))
                        )}
                        {isPending && (
                            <div className="text-xs text-muted-foreground animate-pulse">
                                AI Bot sedang berpikir & mengeksekusi tools...
                            </div>
                        )}
                    </div>

                    <div className="flex gap-2">
                        <Input
                            placeholder="Ketik pesan simulasi..."
                            value={inputText}
                            onChange={(e) => setInputText(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSend();
                                }
                            }}
                            disabled={isPending}
                            className="text-xs"
                        />
                        <Button
                            onClick={handleSend}
                            disabled={isPending || !inputText.trim()}
                            className="gap-1.5 text-xs shrink-0"
                        >
                            <Send className="h-3.5 w-3.5" />
                            Uji Bot
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {/* Inspector Panel */}
            <Card className="lg:col-span-5">
                <CardHeader className="p-4 border-b">
                    <CardTitle className="text-sm flex items-center gap-2">
                        <Wrench className="h-4 w-4 text-primary" />
                        Inspector Eksekusi AI & Tools
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Klik salah satu balasan bot untuk menginspeksi route, latensi, knowledge, dan tool calls.
                    </CardDescription>
                </CardHeader>
                <CardContent className="p-4 space-y-4 text-xs">
                    {!selectedMeta ? (
                        <div className="py-12 text-center text-muted-foreground">
                            Belum ada data eksekusi untuk diinspeksi.
                        </div>
                    ) : (
                        <>
                            <div className="grid grid-cols-2 gap-2">
                                <div className="rounded border p-2">
                                    <div className="text-[10px] text-muted-foreground">Route</div>
                                    <div className="font-medium truncate">{selectedMeta.routeTaken || "-"}</div>
                                </div>
                                <div className="rounded border p-2">
                                    <div className="text-[10px] text-muted-foreground flex items-center gap-1">
                                        <Clock className="h-3 w-3" /> Latensi
                                    </div>
                                    <div className="font-medium">{selectedMeta.latencyMs ?? 0} ms</div>
                                </div>
                                <div className="rounded border p-2">
                                    <div className="text-[10px] text-muted-foreground">Provider</div>
                                    <div className="font-medium">{selectedMeta.providerUsed || "-"}</div>
                                </div>
                                <div className="rounded border p-2">
                                    <div className="text-[10px] text-muted-foreground">Model</div>
                                    <div className="font-medium truncate">{selectedMeta.modelUsed || "-"}</div>
                                </div>
                            </div>

                            {selectedMeta.knowledgeUsed && selectedMeta.knowledgeUsed.length > 0 && (
                                <div className="space-y-1.5">
                                    <div className="font-medium flex items-center gap-1">
                                        <BookOpen className="h-3.5 w-3.5" /> Knowledge Base Disuntikkan:
                                    </div>
                                    <div className="flex flex-wrap gap-1">
                                        {selectedMeta.knowledgeUsed.map((kb) => (
                                            <Badge key={kb.id} variant="secondary" className="text-[10px]">
                                                [{kb.category}] {kb.title}
                                            </Badge>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div className="space-y-1.5">
                                <div className="font-medium">
                                    Tool Calls ({selectedMeta.toolCalls?.length || 0}):
                                </div>
                                <pre className="max-h-[300px] overflow-auto rounded bg-muted p-2.5 text-[11px] leading-relaxed">
                                    {JSON.stringify(selectedMeta.toolCalls || [], null, 2)}
                                </pre>
                            </div>
                        </>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

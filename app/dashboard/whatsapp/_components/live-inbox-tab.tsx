"use client";

import React, { useEffect, useRef, useState, useTransition } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
    Bot,
    User,
    Send,
    Paperclip,
    RefreshCw,
    Search,
    PauseCircle,
    PlayCircle,
    FileText,
    Wrench,
    X,
} from "lucide-react";
import { toast } from "sonner";
import {
    getConversationsAction,
    getConversationMessagesAction,
    sendManualReplyAction,
    toggleAiPauseAction,
} from "@/app/actions/whatsapp";
import { uploadFile } from "@/app/actions/upload";
import { resolveUploadDocumentUrl, isUploadImageFile } from "@/lib/upload-url";

interface LiveInboxTabProps {
    initialConversations: any[];
    canEdit: boolean;
}

export function LiveInboxTab({ initialConversations, canEdit }: LiveInboxTabProps) {
    const [conversations, setConversations] = useState<any[]>(initialConversations);
    const [selectedConvId, setSelectedConvId] = useState<string | null>(
        initialConversations[0]?.id || null
    );
    const [messages, setMessages] = useState<any[]>([]);
    const [search, setSearch] = useState("");
    const [replyText, setReplyText] = useState("");
    const [mediaUrl, setMediaUrl] = useState<string | null>(null);
    const [mediaName, setMediaName] = useState<string | null>(null);
    const [isUploading, setIsUploading] = useState(false);
    const [isLoadingMsgs, setIsLoadingMsgs] = useState(false);
    const [isPending, startTransition] = useTransition();

    const convParentRef = useRef<HTMLDivElement>(null);
    const msgParentRef = useRef<HTMLDivElement>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const filteredConvs = conversations.filter((c) => {
        const q = search.toLowerCase();
        return (
            (c.contactName || "").toLowerCase().includes(q) ||
            (c.phoneNumber || "").toLowerCase().includes(q)
        );
    });

    const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;

    const convVirtualizer = useVirtualizer({
        count: filteredConvs.length,
        getScrollElement: () => convParentRef.current,
        estimateSize: () => 74,
        overscan: 8,
    });

    const msgVirtualizer = useVirtualizer({
        count: messages.length,
        getScrollElement: () => msgParentRef.current,
        estimateSize: () => 96,
        overscan: 8,
    });

    const loadConversations = async () => {
        const res = await getConversationsAction();
        if (res.success) {
            setConversations(res.data);
        }
    };

    const loadMessages = async (convId: string) => {
        setIsLoadingMsgs(true);
        try {
            const res = await getConversationMessagesAction(convId);
            if (res.success) {
                setMessages(res.data);
                setConversations((prev) =>
                    prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
                );
            }
        } finally {
            setIsLoadingMsgs(false);
        }
    };

    useEffect(() => {
        if (selectedConvId) {
            loadMessages(selectedConvId);
        }
    }, [selectedConvId]);

    useEffect(() => {
        const timer = setInterval(() => {
            loadConversations();
            if (selectedConvId) {
                getConversationMessagesAction(selectedConvId).then((res) => {
                    if (res.success) setMessages(res.data);
                });
            }
        }, 8000);
        return () => clearInterval(timer);
    }, [selectedConvId]);

    const handleTogglePause = (checked: boolean) => {
        if (!selectedConv || !canEdit) return;
        startTransition(async () => {
            const res = await toggleAiPauseAction(selectedConv.id, checked);
            if (res.success) {
                setConversations((prev) =>
                    prev.map((c) => (c.id === selectedConv.id ? { ...c, aiPaused: checked } : c))
                );
                toast.success(
                    checked
                        ? "Human Takeover aktif: AI Bot dijeda untuk kontak ini."
                        : "AI Bot diaktifkan kembali untuk kontak ini."
                );
            } else {
                toast.error("Gagal mengubah status takeover: " + res.error);
            }
        });
    };

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await uploadFile(fd);
            if (res.success && res.url) {
                setMediaUrl(res.url);
                setMediaName(file.name);
                toast.success("Lampiran siap dikirim.");
            } else {
                toast.error(res.error || "Gagal mengunggah lampiran.");
            }
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = "";
        }
    };

    const handleSendReply = () => {
        if (!selectedConv || !canEdit) return;
        if (!replyText.trim() && !mediaUrl) return;

        startTransition(async () => {
            const res = await sendManualReplyAction({
                conversationId: selectedConv.id,
                phoneNumber: selectedConv.phoneNumber,
                content: replyText,
                mediaUrl: mediaUrl || undefined,
                mediaName: mediaName || undefined,
            });
            if (res.data) {
                setMessages((prev) => [...prev, res.data]);
            }
            if (res.success) {
                setReplyText("");
                setMediaUrl(null);
                setMediaName(null);
                toast.success("Pesan manual terkirim.");
            } else {
                toast.error(res.error || "Gagal mengirim pesan.");
            }
        });
    };

    return (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left Pane: Virtualized Conversations */}
            <Card className="lg:col-span-4 flex flex-col overflow-hidden">
                <CardHeader className="p-3 border-b space-y-2">
                    <div className="flex items-center justify-between">
                        <CardTitle className="text-sm font-semibold">
                            Percakapan ({filteredConvs.length})
                        </CardTitle>
                        <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={loadConversations}
                            title="Refresh percakapan"
                        >
                            <RefreshCw className="h-3.5 w-3.5" />
                        </Button>
                    </div>
                    <div className="relative">
                        <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                            placeholder="Cari nama / nomor..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="pl-8 h-8 text-xs"
                        />
                    </div>
                </CardHeader>

                <div
                    ref={convParentRef}
                    className="h-[600px] overflow-auto relative scrollbar-thin scrollbar-thumb-accent"
                >
                    {filteredConvs.length === 0 ? (
                        <div className="p-6 text-center text-xs text-muted-foreground">
                            Belum ada percakapan masuk.
                        </div>
                    ) : (
                        <div
                            style={{
                                height: `${convVirtualizer.getTotalSize()}px`,
                                width: "100%",
                                position: "relative",
                            }}
                        >
                            {convVirtualizer.getVirtualItems().map((vRow) => {
                                const conv = filteredConvs[vRow.index];
                                const isSelected = conv.id === selectedConvId;
                                return (
                                    <div
                                        key={conv.id}
                                        style={{
                                            position: "absolute",
                                            top: 0,
                                            left: 0,
                                            width: "100%",
                                            height: `${vRow.size}px`,
                                            transform: `translateY(${vRow.start}px)`,
                                        }}
                                        onClick={() => setSelectedConvId(conv.id)}
                                        className={`p-3 border-b cursor-pointer transition-colors flex items-start justify-between gap-2 ${
                                            isSelected ? "bg-accent/70" : "hover:bg-muted/50"
                                        }`}
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                <span className="font-medium text-xs truncate">
                                                    {conv.contactName || conv.phoneNumber}
                                                </span>
                                                {!conv.isRegistered && (
                                                    <Badge variant="outline" className="text-[10px] px-1 py-0">
                                                        Guest
                                                    </Badge>
                                                )}
                                            </div>
                                            <div className="text-[11px] text-muted-foreground truncate">
                                                +{conv.phoneNumber}
                                            </div>
                                            <div className="text-[10px] text-muted-foreground mt-0.5">
                                                {conv.lastMessageAt
                                                    ? new Date(conv.lastMessageAt).toLocaleString("id-ID", {
                                                          dateStyle: "short",
                                                          timeStyle: "short",
                                                      })
                                                    : "-"}
                                            </div>
                                        </div>
                                        <div className="flex flex-col items-end gap-1 shrink-0">
                                            {conv.aiPaused ? (
                                                <Badge variant="secondary" className="text-[10px] bg-amber-500/15 text-amber-600 border-amber-500/30">
                                                    Takeover
                                                </Badge>
                                            ) : (
                                                <Badge variant="outline" className="text-[10px] text-emerald-600 border-emerald-500/30">
                                                    AI Aktif
                                                </Badge>
                                            )}
                                            {(conv.unreadCount || 0) > 0 && (
                                                <Badge className="text-[10px] h-4 px-1.5">
                                                    {conv.unreadCount}
                                                </Badge>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </Card>

            {/* Right Pane: Thread & Manual Reply */}
            <Card className="lg:col-span-8 flex flex-col overflow-hidden">
                {!selectedConv ? (
                    <CardContent className="h-[670px] flex items-center justify-center text-sm text-muted-foreground">
                        Pilih percakapan di sebelah kiri untuk melihat riwayat chat.
                    </CardContent>
                ) : (
                    <>
                        <CardHeader className="p-3 border-b flex flex-row items-center justify-between gap-3 space-y-0">
                            <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                    <CardTitle className="text-sm font-semibold truncate">
                                        {selectedConv.contactName || selectedConv.phoneNumber}
                                    </CardTitle>
                                    {!selectedConv.isRegistered && (
                                        <Badge variant="outline" className="text-[10px]">
                                            Nomor Belum Terdaftar
                                        </Badge>
                                    )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    +{selectedConv.phoneNumber}
                                </p>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                                <div className="flex items-center gap-2 rounded-md border px-2.5 py-1.5 bg-muted/30">
                                    {selectedConv.aiPaused ? (
                                        <PauseCircle className="h-4 w-4 text-amber-500" />
                                    ) : (
                                        <PlayCircle className="h-4 w-4 text-emerald-500" />
                                    )}
                                    <span className="text-xs font-medium">Human Takeover</span>
                                    <Switch
                                        checked={Boolean(selectedConv.aiPaused)}
                                        onCheckedChange={handleTogglePause}
                                        disabled={!canEdit || isPending}
                                    />
                                </div>
                                <Button
                                    variant="outline"
                                    size="icon"
                                    className="h-8 w-8"
                                    onClick={() => loadMessages(selectedConv.id)}
                                    disabled={isLoadingMsgs}
                                >
                                    <RefreshCw className={`h-3.5 w-3.5 ${isLoadingMsgs ? "animate-spin" : ""}`} />
                                </Button>
                            </div>
                        </CardHeader>

                        <div
                            ref={msgParentRef}
                            className="h-[480px] overflow-auto relative p-4 bg-muted/20 scrollbar-thin scrollbar-thumb-accent"
                        >
                            {messages.length === 0 ? (
                                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                                    Belum ada pesan dalam percakapan ini.
                                </div>
                            ) : (
                                <div
                                    style={{
                                        height: `${msgVirtualizer.getTotalSize()}px`,
                                        width: "100%",
                                        position: "relative",
                                    }}
                                >
                                    {msgVirtualizer.getVirtualItems().map((vRow) => {
                                        const m = messages[vRow.index];
                                        const isInbound = m.direction === "inbound";
                                        const resolvedMedia = resolveUploadDocumentUrl(m.mediaUrl);
                                        return (
                                            <div
                                                key={m.id}
                                                data-index={vRow.index}
                                                ref={msgVirtualizer.measureElement}
                                                style={{
                                                    position: "absolute",
                                                    top: 0,
                                                    left: 0,
                                                    width: "100%",
                                                    transform: `translateY(${vRow.start}px)`,
                                                }}
                                                className={`pb-3 flex ${isInbound ? "justify-start" : "justify-end"}`}
                                            >
                                                <div
                                                    className={`max-w-[80%] rounded-lg px-3 py-2 text-xs shadow-sm border ${
                                                        isInbound
                                                            ? "bg-card text-card-foreground"
                                                            : m.senderRole === "admin"
                                                              ? "bg-primary text-primary-foreground border-primary"
                                                              : "bg-emerald-500/10 text-foreground border-emerald-500/30"
                                                    }`}
                                                >
                                                    <div className="flex items-center gap-1.5 mb-1 text-[10px] opacity-75">
                                                        {isInbound ? (
                                                            <>
                                                                <User className="h-3 w-3" />
                                                                <span>User</span>
                                                            </>
                                                        ) : (
                                                            <>
                                                                <Bot className="h-3 w-3" />
                                                                <span>
                                                                    {m.senderRole === "admin"
                                                                        ? "Admin Manual"
                                                                        : m.senderRole === "system"
                                                                          ? "Sistem"
                                                                          : "AI Bot"}
                                                                </span>
                                                            </>
                                                        )}
                                                        {m.modelUsed && (
                                                            <Badge variant="outline" className="text-[9px] px-1 py-0">
                                                                {m.modelUsed}
                                                            </Badge>
                                                        )}
                                                        {m.latencyMs ? <span>• {m.latencyMs}ms</span> : null}
                                                    </div>

                                                    <div className="whitespace-pre-wrap break-words leading-relaxed">
                                                        {m.content}
                                                    </div>

                                                    {resolvedMedia && (
                                                        <div className="mt-2">
                                                            {isUploadImageFile(resolvedMedia) ? (
                                                                <a
                                                                    href={resolvedMedia}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="block"
                                                                >
                                                                    <img
                                                                        src={resolvedMedia}
                                                                        alt="Lampiran"
                                                                        className="max-h-40 rounded border"
                                                                    />
                                                                </a>
                                                            ) : (
                                                                <a
                                                                    href={resolvedMedia}
                                                                    target="_blank"
                                                                    rel="noreferrer"
                                                                    className="inline-flex items-center gap-1 underline text-[11px]"
                                                                >
                                                                    <FileText className="h-3 w-3" />
                                                                    Lihat Lampiran
                                                                </a>
                                                            )}
                                                        </div>
                                                    )}

                                                    {Array.isArray(m.toolCalls) && m.toolCalls.length > 0 && (
                                                        <div className="mt-1.5 flex flex-wrap gap-1">
                                                            {m.toolCalls.map((tc: any, i: number) => (
                                                                <Badge
                                                                    key={i}
                                                                    variant="secondary"
                                                                    className="text-[9px] gap-1 px-1.5 py-0"
                                                                >
                                                                    <Wrench className="h-2.5 w-2.5" />
                                                                    {tc.name}
                                                                </Badge>
                                                            ))}
                                                        </div>
                                                    )}

                                                    <div className="mt-1 text-[9px] opacity-60 text-right">
                                                        {new Date(m.createdAt).toLocaleTimeString("id-ID", {
                                                            hour: "2-digit",
                                                            minute: "2-digit",
                                                        })}{" "}
                                                        • {m.status}
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <div className="p-3 border-t space-y-2 bg-card">
                            {mediaUrl && (
                                <div className="flex items-center justify-between rounded bg-muted px-2.5 py-1 text-xs">
                                    <span className="truncate flex items-center gap-1.5">
                                        <FileText className="h-3.5 w-3.5" />
                                        {mediaName || mediaUrl}
                                    </span>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-5 w-5"
                                        onClick={() => {
                                            setMediaUrl(null);
                                            setMediaName(null);
                                        }}
                                    >
                                        <X className="h-3 w-3" />
                                    </Button>
                                </div>
                            )}
                            <div className="flex items-end gap-2">
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    className="hidden"
                                    onChange={handleFileUpload}
                                />
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="icon"
                                    className="h-9 w-9 shrink-0"
                                    disabled={!canEdit || isUploading}
                                    onClick={() => fileInputRef.current?.click()}
                                    title="Lampirkan file/gambar"
                                >
                                    <Paperclip className="h-4 w-4" />
                                </Button>
                                <Textarea
                                    placeholder={
                                        canEdit
                                            ? "Ketik balasan manual ke WhatsApp..."
                                            : "Anda tidak memiliki izin edit untuk membalas."
                                    }
                                    value={replyText}
                                    onChange={(e) => setReplyText(e.target.value)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" && !e.shiftKey) {
                                            e.preventDefault();
                                            handleSendReply();
                                        }
                                    }}
                                    rows={2}
                                    disabled={!canEdit || isPending}
                                    className="text-xs resize-none min-h-[38px]"
                                />
                                <Button
                                    type="button"
                                    size="sm"
                                    className="h-9 shrink-0 gap-1.5"
                                    disabled={!canEdit || isPending || (!replyText.trim() && !mediaUrl)}
                                    onClick={handleSendReply}
                                >
                                    <Send className="h-3.5 w-3.5" />
                                    Kirim
                                </Button>
                            </div>
                        </div>
                    </>
                )}
            </Card>
        </div>
    );
}

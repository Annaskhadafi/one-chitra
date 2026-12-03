"use client";

import React, { useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { History, BellRing } from "lucide-react";

interface LogsTabProps {
    messages: any[];
    notifLogs: any[];
}

export function LogsTab({ messages, notifLogs }: LogsTabProps) {
    const [mode, setMode] = useState<"messages" | "notifs">("messages");
    const parentRef = useRef<HTMLDivElement>(null);

    const rows = mode === "messages" ? messages : notifLogs;

    const rowVirtualizer = useVirtualizer({
        count: rows.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => 78,
        overscan: 8,
    });

    return (
        <Card>
            <CardHeader className="p-4 border-b flex flex-row items-center justify-between gap-3 space-y-0">
                <CardTitle className="text-base flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" />
                    Audit Log Pesan & Notifikasi
                </CardTitle>
                <div className="flex items-center gap-2">
                    <Button
                        size="sm"
                        variant={mode === "messages" ? "default" : "outline"}
                        className="h-8 text-xs gap-1.5"
                        onClick={() => setMode("messages")}
                    >
                        <History className="h-3.5 w-3.5" />
                        Pesan ({messages.length})
                    </Button>
                    <Button
                        size="sm"
                        variant={mode === "notifs" ? "default" : "outline"}
                        className="h-8 text-xs gap-1.5"
                        onClick={() => setMode("notifs")}
                    >
                        <BellRing className="h-3.5 w-3.5" />
                        Notifikasi ({notifLogs.length})
                    </Button>
                </div>
            </CardHeader>
            <CardContent className="p-0">
                <div
                    ref={parentRef}
                    className="h-[540px] overflow-auto relative scrollbar-thin scrollbar-thumb-accent"
                >
                    {rows.length === 0 ? (
                        <div className="py-12 text-center text-xs text-muted-foreground">
                            Belum ada log tercatat.
                        </div>
                    ) : (
                        <div
                            style={{
                                height: `${rowVirtualizer.getTotalSize()}px`,
                                width: "100%",
                                position: "relative",
                            }}
                        >
                            {rowVirtualizer.getVirtualItems().map((vRow) => {
                                const item = rows[vRow.index];
                                return (
                                    <div
                                        key={item.id}
                                        style={{
                                            position: "absolute",
                                            top: 0,
                                            left: 0,
                                            width: "100%",
                                            height: `${vRow.size}px`,
                                            transform: `translateY(${vRow.start}px)`,
                                        }}
                                        className="px-4 py-2.5 border-b text-xs flex items-start justify-between gap-4 hover:bg-muted/30"
                                    >
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex items-center gap-2">
                                                <Badge variant="outline" className="text-[10px]">
                                                    {mode === "messages" ? item.direction : item.eventType}
                                                </Badge>
                                                <span className="font-medium">
                                                    +{mode === "messages" ? item.phoneNumber : item.recipientNumber}
                                                </span>
                                                <Badge
                                                    variant={item.status === "failed" ? "destructive" : "secondary"}
                                                    className="text-[10px]"
                                                >
                                                    {item.status}
                                                </Badge>
                                            </div>
                                            <p className="text-muted-foreground line-clamp-1">
                                                {mode === "messages" ? item.content : item.messageContent}
                                            </p>
                                        </div>
                                        <span className="text-[11px] text-muted-foreground shrink-0">
                                            {new Date(item.createdAt).toLocaleString("id-ID", {
                                                dateStyle: "short",
                                                timeStyle: "short",
                                            })}
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}

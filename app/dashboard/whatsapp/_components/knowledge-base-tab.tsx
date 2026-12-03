"use client";

import React, { useRef, useState, useTransition } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
    Dialog,
    DialogContent,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { BookOpen, Plus, Search, Edit2, Trash2, FileText } from "lucide-react";
import { toast } from "sonner";
import {
    upsertKnowledgeBaseAction,
    deleteKnowledgeBaseAction,
} from "@/app/actions/whatsapp";
import { uploadFile } from "@/app/actions/upload";
import { resolveUploadDocumentUrl } from "@/lib/upload-url";

interface KnowledgeBaseTabProps {
    initialEntries: any[];
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
}

export function KnowledgeBaseTab({
    initialEntries,
    canCreate,
    canEdit,
    canDelete,
}: KnowledgeBaseTabProps) {
    const [entries, setEntries] = useState<any[]>(initialEntries);
    const [search, setSearch] = useState("");
    const [dialogOpen, setDialogOpen] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);
    const [title, setTitle] = useState("");
    const [category, setCategory] = useState("SOP");
    const [keywords, setKeywords] = useState("");
    const [content, setContent] = useState("");
    const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
    const [isPublicGuest, setIsPublicGuest] = useState(false);
    const [isActive, setIsActive] = useState(true);
    const [isUploading, setIsUploading] = useState(false);
    const [isPending, startTransition] = useTransition();

    const parentRef = useRef<HTMLDivElement>(null);

    const filtered = entries.filter((e) => {
        const q = search.toLowerCase();
        return (
            e.title.toLowerCase().includes(q) ||
            e.category.toLowerCase().includes(q) ||
            (e.keywords || "").toLowerCase().includes(q) ||
            e.content.toLowerCase().includes(q)
        );
    });

    const rowVirtualizer = useVirtualizer({
        count: filtered.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => 88,
        overscan: 6,
    });

    const openNew = () => {
        setEditingId(null);
        setTitle("");
        setCategory("SOP");
        setKeywords("");
        setContent("");
        setAttachmentUrl(null);
        setIsPublicGuest(false);
        setIsActive(true);
        setDialogOpen(true);
    };

    const openEdit = (item: any) => {
        setEditingId(item.id);
        setTitle(item.title);
        setCategory(item.category);
        setKeywords(item.keywords || "");
        setContent(item.content);
        setAttachmentUrl(item.attachmentUrl || null);
        setIsPublicGuest(Boolean(item.isPublicGuest));
        setIsActive(Boolean(item.isActive));
        setDialogOpen(true);
    };

    const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        setIsUploading(true);
        try {
            const fd = new FormData();
            fd.append("file", file);
            const res = await uploadFile(fd);
            if (res.success && res.url) {
                setAttachmentUrl(res.url);
                toast.success("Dokumen diunggah ke /api/uploads.");
            } else {
                toast.error(res.error || "Gagal upload dokumen.");
            }
        } finally {
            setIsUploading(false);
        }
    };

    const handleSave = () => {
        if (!title.trim() || !content.trim()) {
            toast.error("Judul dan konten wajib diisi.");
            return;
        }
        startTransition(async () => {
            const res = await upsertKnowledgeBaseAction({
                id: editingId || undefined,
                title,
                category,
                keywords,
                content,
                attachmentUrl,
                isPublicGuest,
                isActive,
            });
            if (res.success && res.data) {
                setEntries((prev) =>
                    editingId
                        ? prev.map((e) => (e.id === editingId ? res.data : e))
                        : [res.data, ...prev]
                );
                setDialogOpen(false);
                toast.success("Entri Knowledge Base disimpan.");
            } else {
                toast.error(res.error || "Gagal menyimpan Knowledge Base.");
            }
        });
    };

    const handleDelete = (id: string) => {
        if (!canDelete) return;
        startTransition(async () => {
            const res = await deleteKnowledgeBaseAction(id);
            if (res.success) {
                setEntries((prev) => prev.filter((e) => e.id !== id));
                toast.success("Entri dihapus.");
            } else {
                toast.error(res.error || "Gagal menghapus entri.");
            }
        });
    };

    return (
        <Card>
            <CardHeader className="p-4 border-b flex flex-wrap flex-row items-center justify-between gap-3 space-y-0">
                <div>
                    <CardTitle className="text-base flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-primary" />
                        Knowledge Base FAQ & SOP ({filtered.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Referensi teks & dokumen yang otomatis disuntikkan ke konteks AI Bot saat relevan.
                    </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                    <div className="relative">
                        <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                            placeholder="Cari topik / keyword..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="pl-8 h-8 w-56 text-xs"
                        />
                    </div>
                    {canCreate && (
                        <Button size="sm" onClick={openNew} className="h-8 gap-1.5 text-xs">
                            <Plus className="h-3.5 w-3.5" />
                            Tambah Knowledge
                        </Button>
                    )}
                </div>
            </CardHeader>

            <CardContent className="p-0">
                <div
                    ref={parentRef}
                    className="h-[520px] overflow-auto relative scrollbar-thin scrollbar-thumb-accent"
                >
                    {filtered.length === 0 ? (
                        <div className="py-12 text-center text-xs text-muted-foreground">
                            Belum ada data Knowledge Base.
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
                                const item = filtered[vRow.index];
                                const resolvedDoc = resolveUploadDocumentUrl(item.attachmentUrl);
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
                                        className="px-4 py-3 border-b flex items-start justify-between gap-4 text-xs hover:bg-muted/30"
                                    >
                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <span className="font-semibold">{item.title}</span>
                                                <Badge variant="outline" className="text-[10px]">
                                                    {item.category}
                                                </Badge>
                                                {item.isPublicGuest && (
                                                    <Badge variant="secondary" className="text-[10px]">
                                                        Publik Guest
                                                    </Badge>
                                                )}
                                                {!item.isActive && (
                                                    <Badge variant="destructive" className="text-[10px]">
                                                        Nonaktif
                                                    </Badge>
                                                )}
                                                {resolvedDoc && (
                                                    <a
                                                        href={resolvedDoc}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="inline-flex items-center gap-1 text-primary underline text-[11px]"
                                                    >
                                                        <FileText className="h-3 w-3" /> Dokumen
                                                    </a>
                                                )}
                                            </div>
                                            <p className="text-muted-foreground line-clamp-2">{item.content}</p>
                                        </div>
                                        <div className="flex items-center gap-1 shrink-0">
                                            {canEdit && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7"
                                                    onClick={() => openEdit(item)}
                                                >
                                                    <Edit2 className="h-3.5 w-3.5" />
                                                </Button>
                                            )}
                                            {canDelete && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 text-destructive"
                                                    onClick={() => handleDelete(item.id)}
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" />
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </CardContent>

            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
                <DialogContent className="sm:max-w-lg">
                    <DialogHeader>
                        <DialogTitle className="text-base">
                            {editingId ? "Edit Knowledge Base" : "Tambah Knowledge Base"}
                        </DialogTitle>
                    </DialogHeader>
                    <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-2 gap-3">
                            <div className="space-y-1">
                                <Label className="text-xs">Judul Topik</Label>
                                <Input
                                    placeholder="Misal: SOP Klaim Garansi Ban"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label className="text-xs">Kategori</Label>
                                <Input
                                    placeholder="SOP / FAQ / Produk"
                                    value={category}
                                    onChange={(e) => setCategory(e.target.value)}
                                    className="h-8 text-xs"
                                />
                            </div>
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Kata Kunci Pencarian (pisahkan koma)</Label>
                            <Input
                                placeholder="garansi, klaim, retur, rusak"
                                value={keywords}
                                onChange={(e) => setKeywords(e.target.value)}
                                className="h-8 text-xs"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Konten / Jawaban Lengkap</Label>
                            <Textarea
                                rows={5}
                                value={content}
                                onChange={(e) => setContent(e.target.value)}
                                className="text-xs"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Dokumen Lampiran Opsional (PDF/Gambar)</Label>
                            <Input
                                type="file"
                                onChange={handleUpload}
                                disabled={isUploading}
                                className="h-8 text-xs"
                            />
                        </div>
                        <div className="flex items-center justify-between pt-1">
                            <Label className="text-xs">Boleh diakses Mode Guest Terbatas</Label>
                            <Switch checked={isPublicGuest} onCheckedChange={setIsPublicGuest} />
                        </div>
                        <div className="flex items-center justify-between">
                            <Label className="text-xs">Status Aktif</Label>
                            <Switch checked={isActive} onCheckedChange={setIsActive} />
                        </div>
                    </div>
                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={() => setDialogOpen(false)}>
                            Batal
                        </Button>
                        <Button size="sm" onClick={handleSave} disabled={isPending || isUploading}>
                            Simpan
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </Card>
    );
}

"use client";

import React, { useRef, useState, useTransition } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/components/ui/dialog";
import { Plus, Search, Trash2, Shield } from "lucide-react";
import { toast } from "sonner";
import {
    createRegisteredNumberAction,
    updateRegisteredNumberAction,
    deleteRegisteredNumberAction,
} from "@/app/actions/whatsapp";

interface NumbersWhitelistTabProps {
    numbers: any[];
    setNumbers: React.Dispatch<React.SetStateAction<any[]>>;
    systemUsers: Array<{ id: string; name: string | null; email: string; role: string | null }>;
    canCreate: boolean;
    canEdit: boolean;
    canDelete: boolean;
}

export function NumbersWhitelistTab({
    numbers,
    setNumbers,
    systemUsers,
    canCreate,
    canEdit,
    canDelete,
}: NumbersWhitelistTabProps) {
    const [searchQuery, setSearchQuery] = useState("");
    const [addDialogOpen, setAddDialogOpen] = useState(false);
    const [newPhone, setNewPhone] = useState("");
    const [newName, setNewName] = useState("");
    const [newUserId, setNewUserId] = useState("");
    const [newRole, setNewRole] = useState("sales");
    const [newCanRevenue, setNewCanRevenue] = useState(false);
    const [newCanStock, setNewCanStock] = useState(true);
    const [newCanQuotation, setNewCanQuotation] = useState(false);
    const [isPending, startTransition] = useTransition();

    const parentRef = useRef<HTMLDivElement>(null);

    const filteredNumbers = numbers.filter((n) => {
        const q = searchQuery.toLowerCase();
        return (
            n.contactName.toLowerCase().includes(q) ||
            n.phoneNumber.includes(q) ||
            n.role.toLowerCase().includes(q)
        );
    });

    const rowVirtualizer = useVirtualizer({
        count: filteredNumbers.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => 68,
        overscan: 8,
    });

    const handleAddNumber = (e: React.FormEvent) => {
        e.preventDefault();
        if (!newPhone || !newName) {
            toast.error("Nomor HP dan Nama Kontak wajib diisi!");
            return;
        }
        startTransition(async () => {
            const res = await createRegisteredNumberAction({
                phoneNumber: newPhone,
                contactName: newName,
                role: newRole,
                userId: newUserId && newUserId !== "none" ? newUserId : undefined,
                canAccessRevenue: newCanRevenue,
                canAccessStock: newCanStock,
                canAccessQuotation: newCanQuotation,
                canReceiveBroadcast: true,
            });
            if (res.success && res.data) {
                setNumbers((prev) => [res.data, ...prev]);
                toast.success("Nomor WhatsApp berhasil didaftarkan.");
                setAddDialogOpen(false);
                setNewPhone("");
                setNewName("");
                setNewUserId("");
            } else {
                toast.error("Gagal mendaftarkan nomor: " + res.error);
            }
        });
    };

    const togglePermission = (id: string, field: string, currentVal: boolean) => {
        if (!canEdit) return;
        startTransition(async () => {
            const res = await updateRegisteredNumberAction(id, { [field]: !currentVal });
            if (res.success && res.data) {
                setNumbers((prev) => prev.map((n) => (n.id === id ? res.data : n)));
                toast.success("Hak akses diperbarui.");
            } else {
                toast.error("Gagal update: " + res.error);
            }
        });
    };

    const handleDeleteNumber = (id: string, name: string) => {
        if (!canDelete) return;
        if (!confirm(`Hapus ${name} dari whitelist WhatsApp Bot?`)) return;
        startTransition(async () => {
            const res = await deleteRegisteredNumberAction(id);
            if (res.success) {
                setNumbers((prev) => prev.filter((n) => n.id !== id));
                toast.success("Nomor dihapus dari whitelist.");
            } else {
                toast.error("Gagal menghapus: " + res.error);
            }
        });
    };

    return (
        <Card>
            <CardHeader className="p-4 border-b flex flex-wrap flex-row items-center justify-between gap-3 space-y-0">
                <div>
                    <CardTitle className="text-base flex items-center gap-2">
                        <Shield className="h-4 w-4 text-primary" />
                        Whitelist Nomor & Hak Akses RBAC ({filteredNumbers.length})
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Hanya nomor aktif di daftar ini yang mendapatkan akses penuh ERP & Two-Way Approval.
                    </CardDescription>
                </div>

                <div className="flex items-center gap-2">
                    <div className="relative">
                        <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                            placeholder="Cari nama / nomor / role..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="pl-8 h-8 w-56 text-xs"
                        />
                    </div>

                    {canCreate && (
                        <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
                            <DialogTrigger asChild>
                                <Button size="sm" className="h-8 gap-1.5 text-xs">
                                    <Plus className="h-3.5 w-3.5" />
                                    Tambah Nomor
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-md">
                                <DialogHeader>
                                    <DialogTitle className="text-base">Daftarkan Nomor WhatsApp</DialogTitle>
                                    <DialogDescription className="text-xs">
                                        Format nomor otomatis dinormalisasi ke 628xxx.
                                    </DialogDescription>
                                </DialogHeader>
                                <form onSubmit={handleAddNumber} className="space-y-3 text-xs">
                                    <div className="space-y-1">
                                        <Label className="text-xs">Nomor WhatsApp</Label>
                                        <Input
                                            placeholder="081234567890"
                                            value={newPhone}
                                            onChange={(e) => setNewPhone(e.target.value)}
                                            className="h-8 text-xs"
                                        />
                                    </div>
                                    <div className="space-y-1">
                                        <Label className="text-xs">Nama Kontak</Label>
                                        <Input
                                            placeholder="Budi Santoso"
                                            value={newName}
                                            onChange={(e) => setNewName(e.target.value)}
                                            className="h-8 text-xs"
                                        />
                                    </div>
                                    <div className="grid grid-cols-2 gap-3">
                                        <div className="space-y-1">
                                            <Label className="text-xs">Role Bot</Label>
                                            <Select value={newRole} onValueChange={setNewRole}>
                                                <SelectTrigger className="h-8 text-xs">
                                                    <SelectValue />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="admin">Admin</SelectItem>
                                                    <SelectItem value="management">Management</SelectItem>
                                                    <SelectItem value="sales">Sales</SelectItem>
                                                    <SelectItem value="inventory">Inventory</SelectItem>
                                                    <SelectItem value="technician">Technician</SelectItem>
                                                    <SelectItem value="external">External</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-1">
                                            <Label className="text-xs">Link Akun ERP</Label>
                                            <Select value={newUserId || "none"} onValueChange={setNewUserId}>
                                                <SelectTrigger className="h-8 text-xs">
                                                    <SelectValue placeholder="Opsional" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="none">Tidak ada</SelectItem>
                                                    {systemUsers.map((u) => (
                                                        <SelectItem key={u.id} value={u.id}>
                                                            {u.name || u.email}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    </div>

                                    <div className="space-y-2 rounded border p-2.5">
                                        <div className="flex items-center justify-between">
                                            <span>Akses Cek Stok</span>
                                            <Switch checked={newCanStock} onCheckedChange={setNewCanStock} />
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span>Akses Revenue / Omset</span>
                                            <Switch checked={newCanRevenue} onCheckedChange={setNewCanRevenue} />
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span>Akses Buat Quotation</span>
                                            <Switch checked={newCanQuotation} onCheckedChange={setNewCanQuotation} />
                                        </div>
                                    </div>

                                    <DialogFooter>
                                        <Button type="button" variant="outline" size="sm" onClick={() => setAddDialogOpen(false)}>
                                            Batal
                                        </Button>
                                        <Button type="submit" size="sm" disabled={isPending}>
                                            Simpan
                                        </Button>
                                    </DialogFooter>
                                </form>
                            </DialogContent>
                        </Dialog>
                    )}
                </div>
            </CardHeader>

            <CardContent className="p-0">
                <div className="grid grid-cols-12 gap-2 px-4 py-2 border-b bg-muted/40 text-[11px] font-semibold text-muted-foreground">
                    <div className="col-span-3">Kontak & Nomor</div>
                    <div className="col-span-2">Role</div>
                    <div className="col-span-1 text-center">Stok</div>
                    <div className="col-span-1 text-center">Revenue</div>
                    <div className="col-span-2 text-center">Quotation</div>
                    <div className="col-span-2 text-center">Aktif</div>
                    <div className="col-span-1 text-right">Aksi</div>
                </div>

                <div
                    ref={parentRef}
                    className="h-[520px] overflow-auto relative scrollbar-thin scrollbar-thumb-accent"
                >
                    {filteredNumbers.length === 0 ? (
                        <div className="py-12 text-center text-xs text-muted-foreground">
                            Tidak ada nomor terdaftar yang cocok.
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
                                const item = filteredNumbers[vRow.index];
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
                                        className="grid grid-cols-12 gap-2 px-4 items-center border-b text-xs hover:bg-muted/30"
                                    >
                                        <div className="col-span-3 min-w-0">
                                            <div className="font-medium truncate">{item.contactName}</div>
                                            <div className="text-[11px] text-muted-foreground">+{item.phoneNumber}</div>
                                        </div>
                                        <div className="col-span-2">
                                            <Badge variant="outline" className="text-[10px] capitalize">
                                                {item.role}
                                            </Badge>
                                        </div>
                                        <div className="col-span-1 flex justify-center">
                                            <Switch
                                                checked={item.canAccessStock}
                                                onCheckedChange={() => togglePermission(item.id, "canAccessStock", item.canAccessStock)}
                                                disabled={!canEdit}
                                            />
                                        </div>
                                        <div className="col-span-1 flex justify-center">
                                            <Switch
                                                checked={item.canAccessRevenue}
                                                onCheckedChange={() => togglePermission(item.id, "canAccessRevenue", item.canAccessRevenue)}
                                                disabled={!canEdit}
                                            />
                                        </div>
                                        <div className="col-span-2 flex justify-center">
                                            <Switch
                                                checked={item.canAccessQuotation}
                                                onCheckedChange={() => togglePermission(item.id, "canAccessQuotation", item.canAccessQuotation)}
                                                disabled={!canEdit}
                                            />
                                        </div>
                                        <div className="col-span-2 flex justify-center">
                                            <Switch
                                                checked={item.isActive}
                                                onCheckedChange={() => togglePermission(item.id, "isActive", item.isActive)}
                                                disabled={!canEdit}
                                            />
                                        </div>
                                        <div className="col-span-1 flex justify-end">
                                            {canDelete && (
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 text-destructive"
                                                    onClick={() => handleDeleteNumber(item.id, item.contactName)}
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
        </Card>
    );
}

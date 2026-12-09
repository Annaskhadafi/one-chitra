"use client"

import { useEffect, useState, useTransition } from "react"
import {
    createWarehouseTenantAction,
    deleteWarehouseTenantAction,
    getWarehouseTenantAdminDataAction,
    removeWarehouseTenantUserAction,
    updateWarehouseTenantStatusAction,
    updateWarehouseTenantWarehousesAction,
    upsertWarehouseTenantUserAction,
} from "@/app/actions/warehouse-tenant"
import type { WarehouseTenantRole, WarehouseTenantSummary } from "@/lib/warehouse-tenant"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Building2, ExternalLink, Loader2, Plus, Trash2, UserPlus, Warehouse } from "lucide-react"
import { toast } from "sonner"

type WarehouseOption = {
    id: number
    sloc: string
    description: string | null
    type: string | null
}

type UserOption = {
    id: string
    name: string
    email: string
    role: string | null
}

export function WarehouseTenantManager() {
    const [tenants, setTenants] = useState<WarehouseTenantSummary[]>([])
    const [allWarehouses, setAllWarehouses] = useState<WarehouseOption[]>([])
    const [allUsers, setAllUsers] = useState<UserOption[]>([])
    const [loading, setLoading] = useState(true)
    const [isPending, startTransition] = useTransition()

    // Create tenant dialog
    const [createOpen, setCreateOpen] = useState(false)
    const [newName, setNewName] = useState("")
    const [newCode, setNewCode] = useState("")
    const [newDesc, setNewDesc] = useState("")
    const [newWarehouseIds, setNewWarehouseIds] = useState<number[]>([])

    // Edit warehouses dialog
    const [editWhTenant, setEditWhTenant] = useState<WarehouseTenantSummary | null>(null)
    const [editWhIds, setEditWhIds] = useState<number[]>([])

    // Assign user state per tenant
    const [selectedUserByTenant, setSelectedUserByTenant] = useState<Record<number, string>>({})
    const [selectedRoleByTenant, setSelectedRoleByTenant] = useState<Record<number, WarehouseTenantRole>>({})

    const loadData = async () => {
        setLoading(true)
        try {
            const res = await getWarehouseTenantAdminDataAction()
            setTenants(res.tenants)
            setAllWarehouses(res.allWarehouses)
            setAllUsers(res.allUsers)
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Gagal memuat data tenant warehouse")
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        void loadData()
    }, [])

    const handleCreateTenant = () => {
        if (!newName.trim() || !newCode.trim()) {
            toast.error("Nama dan Kode Tenant wajib diisi")
            return
        }
        startTransition(async () => {
            try {
                const res = await createWarehouseTenantAction({
                    name: newName,
                    code: newCode,
                    description: newDesc,
                    warehouseIds: newWarehouseIds,
                })
                if (!res.success) {
                    toast.error(res.error || "Gagal membuat tenant")
                    return
                }
                toast.success("Tenant warehouse berhasil dibuat")
                setCreateOpen(false)
                setNewName("")
                setNewCode("")
                setNewDesc("")
                setNewWarehouseIds([])
                await loadData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal membuat tenant")
            }
        })
    }

    const handleToggleActive = (tenantId: number, isActive: boolean) => {
        startTransition(async () => {
            try {
                await updateWarehouseTenantStatusAction(tenantId, isActive)
                toast.success(isActive ? "Tenant diaktifkan" : "Tenant dinonaktifkan")
                await loadData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal mengubah status tenant")
            }
        })
    }

    const handleSaveWarehouses = () => {
        if (!editWhTenant) return
        startTransition(async () => {
            try {
                await updateWarehouseTenantWarehousesAction(editWhTenant.id, editWhIds)
                toast.success("Daftar warehouse tenant diperbarui")
                setEditWhTenant(null)
                await loadData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menyimpan warehouse tenant")
            }
        })
    }

    const handleAssignUser = (tenantId: number) => {
        const userId = selectedUserByTenant[tenantId]
        const role = selectedRoleByTenant[tenantId] || "auditor"
        if (!userId) {
            toast.error("Pilih user terlebih dahulu")
            return
        }
        startTransition(async () => {
            try {
                await upsertWarehouseTenantUserAction({ tenantId, userId, role })
                toast.success("User berhasil ditambahkan ke tenant")
                await loadData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menetapkan user")
            }
        })
    }

    const handleRemoveUser = (tenantId: number, userId: string) => {
        startTransition(async () => {
            try {
                await removeWarehouseTenantUserAction(tenantId, userId)
                toast.success("User dihapus dari tenant")
                await loadData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menghapus user")
            }
        })
    }

    const handleDeleteTenant = (tenantId: number) => {
        startTransition(async () => {
            try {
                await deleteWarehouseTenantAction(tenantId)
                toast.success("Tenant dihapus")
                await loadData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menghapus tenant")
            }
        })
    }

    const toggleIdInList = (list: number[], id: number) =>
        list.includes(id) ? list.filter((item) => item !== id) : [...list, id]

    const portalLoginUrl =
        typeof window !== "undefined" &&
        (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")
            ? "http://warehouse.localhost:3000/login"
            : "https://warehouse.chitraparatama.com/login"

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <CardTitle className="flex items-center gap-2">
                            <Building2 className="h-5 w-5 text-blue-600" />
                            Manajemen Tenant &amp; User Portal Warehouse
                        </CardTitle>
                        <CardDescription>
                            Semua user ONE-CHITRA dapat login di{" "}
                            <span className="font-mono font-medium text-foreground">warehouse.chitraparatama.com</span>.
                            Atur tenant di sini untuk membatasi gudang atau menetapkan peran Admin Tenant.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <Button asChild variant="outline" size="sm" className="gap-1.5">
                            <a href={portalLoginUrl} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="h-4 w-4" />
                                Buka Portal Warehouse
                            </a>
                        </Button>
                        <Button type="button" size="sm" onClick={() => setCreateOpen(true)} className="gap-1.5">
                            <Plus className="h-4 w-4" />
                            Buat Tenant Baru
                        </Button>
                    </div>
                </CardHeader>
                <CardContent>
                    {loading ? (
                        <div className="flex h-40 items-center justify-center">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : tenants.length === 0 ? (
                        <div className="rounded-xl border border-dashed py-12 text-center text-sm text-muted-foreground">
                            Belum ada Tenant Warehouse yang dibuat. Klik &quot;Buat Tenant Baru&quot; untuk memulai.
                        </div>
                    ) : (
                        <div className="grid gap-4">
                            {tenants.map((tenant) => (
                                <Card key={tenant.id} className="border-slate-200">
                                    <CardHeader className="pb-3">
                                        <div className="flex flex-wrap items-start justify-between gap-3">
                                            <div>
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <CardTitle className="text-lg">{tenant.name}</CardTitle>
                                                    <Badge variant="outline" className="font-mono">
                                                        {tenant.code}
                                                    </Badge>
                                                    <Badge variant={tenant.isActive ? "success" : "secondary"}>
                                                        {tenant.isActive ? "Aktif" : "Nonaktif"}
                                                    </Badge>
                                                </div>
                                                {tenant.description && (
                                                    <CardDescription className="mt-1">{tenant.description}</CardDescription>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="flex items-center gap-2">
                                                    <Label className="text-xs">Aktif</Label>
                                                    <Switch
                                                        checked={tenant.isActive}
                                                        onCheckedChange={(checked) => handleToggleActive(tenant.id, checked)}
                                                        disabled={isPending}
                                                    />
                                                </div>
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="text-destructive hover:text-destructive"
                                                    onClick={() => handleDeleteTenant(tenant.id)}
                                                    disabled={isPending}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>
                                        </div>
                                    </CardHeader>
                                    <CardContent className="space-y-4">
                                        <div className="rounded-lg border bg-muted/20 p-3">
                                            <div className="mb-2 flex items-center justify-between">
                                                <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-600">
                                                    <Warehouse className="h-3.5 w-3.5" />
                                                    Warehouse Tercakup ({tenant.warehouses.length})
                                                </span>
                                                <Button
                                                    type="button"
                                                    variant="outline"
                                                    size="sm"
                                                    className="h-7 text-xs"
                                                    onClick={() => {
                                                        setEditWhTenant(tenant)
                                                        setEditWhIds(tenant.warehouses.map((w) => w.warehouseId))
                                                    }}
                                                >
                                                    Ubah Warehouse
                                                </Button>
                                            </div>
                                            <div className="flex flex-wrap gap-1.5">
                                                {tenant.warehouses.length === 0 ? (
                                                    <span className="text-xs text-muted-foreground">
                                                        Belum ada warehouse dipilih.
                                                    </span>
                                                ) : (
                                                    tenant.warehouses.map((wh) => (
                                                        <Badge key={wh.warehouseId} variant="secondary" className="text-xs">
                                                            {wh.sloc}
                                                            {wh.description ? ` - ${wh.description}` : ""}
                                                        </Badge>
                                                    ))
                                                )}
                                            </div>
                                        </div>

                                        <div className="rounded-lg border p-3 space-y-3">
                                            <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                                User Auditor Terdaftar ({tenant.users.length})
                                            </div>

                                            <div className="flex flex-col gap-2 sm:flex-row">
                                                <Select
                                                    value={selectedUserByTenant[tenant.id] || ""}
                                                    onValueChange={(val) =>
                                                        setSelectedUserByTenant((prev) => ({ ...prev, [tenant.id]: val }))
                                                    }
                                                >
                                                    <SelectTrigger className="flex-1">
                                                        <SelectValue placeholder="Pilih User dari ONE-CHITRA..." />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        {allUsers.map((u) => (
                                                            <SelectItem key={u.id} value={u.id}>
                                                                {u.name} ({u.email})
                                                            </SelectItem>
                                                        ))}
                                                    </SelectContent>
                                                </Select>

                                                <Select
                                                    value={selectedRoleByTenant[tenant.id] || "auditor"}
                                                    onValueChange={(val) =>
                                                        setSelectedRoleByTenant((prev) => ({
                                                            ...prev,
                                                            [tenant.id]: val as WarehouseTenantRole,
                                                        }))
                                                    }
                                                >
                                                    <SelectTrigger className="w-full sm:w-[180px]">
                                                        <SelectValue />
                                                    </SelectTrigger>
                                                    <SelectContent>
                                                        <SelectItem value="auditor">Auditor (Input IN/OUT)</SelectItem>
                                                        <SelectItem value="admin">Admin Tenant (Full)</SelectItem>
                                                        <SelectItem value="viewer">Viewer (Read-only)</SelectItem>
                                                    </SelectContent>
                                                </Select>

                                                <Button
                                                    type="button"
                                                    onClick={() => handleAssignUser(tenant.id)}
                                                    disabled={isPending}
                                                    className="gap-1.5"
                                                >
                                                    <UserPlus className="h-4 w-4" />
                                                    Tetapkan
                                                </Button>
                                            </div>

                                            {tenant.users.length > 0 && (
                                                <div className="divide-y rounded-md border">
                                                    {tenant.users.map((u) => (
                                                        <div
                                                            key={u.userId}
                                                            className="flex items-center justify-between px-3 py-2 text-sm"
                                                        >
                                                            <div>
                                                                <span className="font-medium">{u.name}</span>
                                                                <span className="ml-2 text-xs text-muted-foreground">{u.email}</span>
                                                            </div>
                                                            <div className="flex items-center gap-2">
                                                                <Badge variant="outline" className="uppercase text-[11px]">
                                                                    {u.role}
                                                                </Badge>
                                                                <Button
                                                                    type="button"
                                                                    size="icon"
                                                                    variant="ghost"
                                                                    className="h-7 w-7 text-destructive"
                                                                    onClick={() => handleRemoveUser(tenant.id, u.userId)}
                                                                    disabled={isPending}
                                                                >
                                                                    <Trash2 className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </div>
                    )}
                </CardContent>
            </Card>

            <Dialog open={createOpen} onOpenChange={setCreateOpen}>
                <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Buat Tenant Warehouse Baru</DialogTitle>
                        <DialogDescription>
                            Tenant membatasi gudang dan data Stock Card Audit yang bisa diakses oleh auditor di warehouse.chitraparatama.com.
                        </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label>Nama Tenant</Label>
                                <Input
                                    value={newName}
                                    onChange={(e) => setNewName(e.target.value)}
                                    placeholder="Audit Gudang Balikpapan"
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label>Kode Tenant</Label>
                                <Input
                                    value={newCode}
                                    onChange={(e) => setNewCode(e.target.value)}
                                    placeholder="AUDIT-BPN"
                                />
                            </div>
                        </div>
                        <div className="space-y-1.5">
                            <Label>Deskripsi (Opsional)</Label>
                            <Input
                                value={newDesc}
                                onChange={(e) => setNewDesc(e.target.value)}
                                placeholder="Tim audit eksternal Q4"
                            />
                        </div>
                        <div className="space-y-2">
                            <Label>Pilih Warehouse ({newWarehouseIds.length} terpilih)</Label>
                            <div className="max-h-56 overflow-y-auto rounded-md border p-2 space-y-1.5">
                                {allWarehouses.map((wh) => (
                                    <label
                                        key={wh.id}
                                        className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted cursor-pointer"
                                    >
                                        <Checkbox
                                            checked={newWarehouseIds.includes(wh.id)}
                                            onCheckedChange={() =>
                                                setNewWarehouseIds((prev) => toggleIdInList(prev, wh.id))
                                            }
                                        />
                                        <span className="font-mono font-medium">{wh.sloc}</span>
                                        <span className="text-muted-foreground">{wh.description || "-"}</span>
                                    </label>
                                ))}
                            </div>
                        </div>
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                            Batal
                        </Button>
                        <Button type="button" onClick={handleCreateTenant} disabled={isPending}>
                            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Simpan Tenant
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            <Dialog open={Boolean(editWhTenant)} onOpenChange={(open) => !open && setEditWhTenant(null)}>
                <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle>Ubah Warehouse — {editWhTenant?.name}</DialogTitle>
                    </DialogHeader>
                    <div className="max-h-72 overflow-y-auto rounded-md border p-2 space-y-1.5">
                        {allWarehouses.map((wh) => (
                            <label
                                key={wh.id}
                                className="flex items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted cursor-pointer"
                            >
                                <Checkbox
                                    checked={editWhIds.includes(wh.id)}
                                    onCheckedChange={() =>
                                        setEditWhIds((prev) => toggleIdInList(prev, wh.id))
                                    }
                                />
                                <span className="font-mono font-medium">{wh.sloc}</span>
                                <span className="text-muted-foreground">{wh.description || "-"}</span>
                            </label>
                        ))}
                    </div>
                    <DialogFooter>
                        <Button type="button" variant="outline" onClick={() => setEditWhTenant(null)}>
                            Batal
                        </Button>
                        <Button type="button" onClick={handleSaveWarehouses} disabled={isPending}>
                            Simpan Perubahan
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    )
}

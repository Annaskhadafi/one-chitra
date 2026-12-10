"use client"

import { useEffect, useState, useTransition } from "react"
import type { StockCardDetail, StockCardMovementHistoryItem } from "@/lib/stock-card"
import type { StockCardMode } from "@/lib/stock-card-audit"
import { formatStockCardMovementType } from "@/lib/stock-card-format"
import {
    addAuditMovementAction,
    adjustAuditTargetQtyAction,
    deleteAuditMovementAction,
    generateAuditBarcodeAction,
    getStockCardDetailAction,
    updateAuditMovementAction,
    updateAuditOpeningQtyAction,
} from "@/app/actions/stock-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
    Dialog,
    DialogContent,
    DialogDescription,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Edit2, Loader2, Plus, QrCode, Scale, Trash2, AlertTriangle } from "lucide-react"
import { toast } from "sonner"

type StockCardDetailDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    target: { id: number; isAuditId: boolean } | null
    mode: StockCardMode
    canManageAudit: boolean
    onDataChanged: () => void
}

export function StockCardDetailDialog({
    open,
    onOpenChange,
    target,
    mode,
    canManageAudit,
    onDataChanged,
}: StockCardDetailDialogProps) {
    const [detail, setDetail] = useState<StockCardDetail | null>(null)
    const [loading, setLoading] = useState(false)
    const [isPending, startTransition] = useTransition()

    // Audit reconciliation states
    const [openingQtyInput, setOpeningQtyInput] = useState("0")
    const [targetQtyInput, setTargetQtyInput] = useState("0")
    const [adjustNote, setAdjustNote] = useState("")

    // Add / Edit movement states
    const [editingMovementId, setEditingMovementId] = useState<number | null>(null)
    const [mvDirection, setMvDirection] = useState<"IN" | "OUT">("IN")
    const [mvQty, setMvQty] = useState("")
    const [mvType, setMvType] = useState("AUDIT_ADJUSTMENT")
    const [mvRef, setMvRef] = useState("")
    const [mvNotes, setMvNotes] = useState("")

    const loadDetail = async () => {
        if (!target) return
        setLoading(true)
        try {
            const res = await getStockCardDetailAction(target.id, {
                mode,
                isAuditId: target.isAuditId,
            })
            setDetail(res)
            if (res) {
                setOpeningQtyInput(String(res.openingQty ?? 0))
                setTargetQtyInput(String(res.sapQty ?? res.currentQty ?? 0))
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Gagal memuat detail Stock Card")
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        if (open && target) {
            setEditingMovementId(null)
            setMvQty("")
            setMvRef("")
            setMvNotes("")
            void loadDetail()
        } else {
            setDetail(null)
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, target?.id, target?.isAuditId, mode])

    const handleGenerateBarcode = () => {
        if (!detail?.auditStockId) return
        startTransition(async () => {
            try {
                const res = await generateAuditBarcodeAction(detail.auditStockId!)
                if (!res.success || !res.stockId) {
                    toast.error(res.error || "Gagal membuat barcode")
                    return
                }
                toast.success(`Barcode berhasil dibuat (#${res.stockId})`)
                await loadDetail()
                onDataChanged()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal membuat barcode")
            }
        })
    }

    const handleSaveOpeningQty = () => {
        if (!detail?.auditStockId) return
        startTransition(async () => {
            try {
                const res = await updateAuditOpeningQtyAction(detail.auditStockId!, Number(openingQtyInput))
                if (!res.success) {
                    toast.error(res.error || "Gagal memperbarui saldo awal")
                    return
                }
                toast.success("Saldo awal diperbarui & qty disinkronkan")
                await loadDetail()
                onDataChanged()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal memperbarui saldo awal")
            }
        })
    }

    const handleAdjustTargetQty = () => {
        if (!detail?.auditStockId) return
        startTransition(async () => {
            try {
                const res = await adjustAuditTargetQtyAction(
                    detail.auditStockId!,
                    Number(targetQtyInput),
                    adjustNote,
                )
                if (!res.success) {
                    toast.error(res.error || "Gagal menyesuaikan qty akhir")
                    return
                }
                toast.success("Qty akhir disesuaikan & entri adjustment dicatat di movement log")
                setAdjustNote("")
                await loadDetail()
                onDataChanged()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menyesuaikan qty akhir")
            }
        })
    }

    const handleSaveMovement = () => {
        if (!detail?.auditStockId) return
        const qty = Number(mvQty)
        if (!Number.isFinite(qty) || qty <= 0) {
            toast.error("Quantity harus lebih besar dari 0")
            return
        }

        startTransition(async () => {
            try {
                if (editingMovementId) {
                    const res = await updateAuditMovementAction(editingMovementId, {
                        direction: mvDirection,
                        quantity: qty,
                        type: mvType,
                        referenceNumber: mvRef,
                        notes: mvNotes,
                    })
                    if (!res.success) {
                        toast.error(res.error || "Gagal mengubah movement")
                        return
                    }
                    toast.success("History movement diperbarui")
                } else {
                    const res = await addAuditMovementAction({
                        auditStockId: detail.auditStockId!,
                        direction: mvDirection,
                        quantity: qty,
                        type: mvType,
                        referenceNumber: mvRef,
                        notes: mvNotes,
                    })
                    if (!res.success) {
                        toast.error(res.error || "Gagal menambah movement")
                        return
                    }
                    toast.success("History movement ditambahkan")
                }

                setEditingMovementId(null)
                setMvQty("")
                setMvRef("")
                setMvNotes("")
                await loadDetail()
                onDataChanged()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menyimpan movement")
            }
        })
    }

    const handleEditMovement = (item: StockCardMovementHistoryItem) => {
        setEditingMovementId(item.id)
        setMvDirection(item.direction)
        setMvQty(String(item.quantity))
        setMvType(item.type || "AUDIT_ADJUSTMENT")
        setMvRef(item.referenceNumber || "")
        setMvNotes(item.notes || "")
    }

    const handleDeleteMovement = (movementId: number) => {
        startTransition(async () => {
            try {
                const res = await deleteAuditMovementAction(movementId)
                if (!res.success) {
                    toast.error(res.error || "Gagal menghapus movement")
                    return
                }
                toast.success("Baris history dihapus & qty dihitung ulang")
                await loadDetail()
                onDataChanged()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menghapus movement")
            }
        })
    }

    const isAuditEdit = mode === "audit" && canManageAudit && Boolean(detail?.auditStockId)
    const variance = detail?.variance ?? 0

    const renderMovementTable = (rows: StockCardMovementHistoryItem[], emptyText: string) => (
        <div className="rounded-md border overflow-hidden">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Tanggal</TableHead>
                        <TableHead>Tipe</TableHead>
                        <TableHead>Referensi</TableHead>
                        <TableHead>Catatan</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        {isAuditEdit && <TableHead className="w-[100px] text-right">Aksi</TableHead>}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={isAuditEdit ? 6 : 5} className="h-20 text-center text-muted-foreground">
                                {emptyText}
                            </TableCell>
                        </TableRow>
                    ) : (
                        rows.map((item) => (
                            <TableRow key={item.id}>
                                <TableCell className="whitespace-nowrap text-xs">{item.movementDate || "-"}</TableCell>
                                <TableCell>
                                    <Badge variant="outline" className="text-xs">
                                        {formatStockCardMovementType(item.type, item.direction)}
                                    </Badge>
                                </TableCell>
                                <TableCell className="font-mono text-xs">{item.referenceNumber || "-"}</TableCell>
                                <TableCell className="max-w-[240px] truncate text-xs text-muted-foreground">
                                    {item.notes || "-"}
                                </TableCell>
                                <TableCell className="text-right font-semibold tabular-nums">
                                    {item.direction === "IN" ? "+" : "-"}
                                    {item.quantity.toLocaleString("id-ID")}
                                </TableCell>
                                {isAuditEdit && (
                                    <TableCell className="text-right">
                                        <div className="flex justify-end gap-1">
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7"
                                                onClick={() => handleEditMovement(item)}
                                                disabled={isPending}
                                            >
                                                <Edit2 className="h-3.5 w-3.5" />
                                            </Button>
                                            <Button
                                                type="button"
                                                size="icon"
                                                variant="ghost"
                                                className="h-7 w-7 text-destructive hover:text-destructive"
                                                onClick={() => handleDeleteMovement(item.id)}
                                                disabled={isPending}
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </Button>
                                        </div>
                                    </TableCell>
                                )}
                            </TableRow>
                        ))
                    )}
                </TableBody>
            </Table>
        </div>
    )

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={mode === "audit" ? "default" : "secondary"}>
                            {mode === "audit" ? "Mode Audit" : "Mode Original"}
                        </Badge>
                        {detail && (
                            <Badge variant="outline">
                                {detail.stockId > 0 ? `Barcode #${detail.stockId}` : "Belum Ada Barcode"}
                            </Badge>
                        )}
                        {mode === "audit" && canManageAudit && detail && detail.stockId <= 0 && detail.auditStockId && (
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 gap-1.5 border-sky-200 text-sky-700 hover:bg-sky-50"
                                onClick={handleGenerateBarcode}
                                disabled={isPending}
                            >
                                <QrCode className="h-3.5 w-3.5" />
                                Buat Barcode
                            </Button>
                        )}
                        {mode === "audit" && detail && (
                            variance === 0 ? (
                                <Badge variant="success" className="gap-1">
                                    <CheckCircle2 className="h-3 w-3" />
                                    Sinkron dengan SAP
                                </Badge>
                            ) : (
                                <Badge variant="warning" className="gap-1">
                                    <AlertTriangle className="h-3 w-3" />
                                    Selisih SAP: {variance > 0 ? `+${variance}` : variance}
                                </Badge>
                            )
                        )}
                    </div>
                    <DialogTitle className="text-xl">
                        {detail?.materialDescription || "Detail Stock Card"}
                    </DialogTitle>
                    <DialogDescription>
                        {detail
                            ? `Material ${detail.materialNumber}${detail.oldMaterialNo ? ` | Old No ${detail.oldMaterialNo}` : ""} • Warehouse ${detail.warehouseCode}${detail.warehouseName ? ` - ${detail.warehouseName}` : ""}`
                            : "Memuat informasi stok dan riwayat keluar masuk..."}
                    </DialogDescription>
                </DialogHeader>

                {loading ? (
                    <div className="flex h-48 items-center justify-center">
                        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                ) : !detail ? (
                    <div className="py-10 text-center text-sm text-muted-foreground">
                        Data detail Stock Card tidak ditemukan.
                    </div>
                ) : (
                    <div className="space-y-5">
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            <div className="rounded-lg border bg-muted/30 p-3">
                                <div className="text-xs text-muted-foreground">Nama Warehouse</div>
                                <div className="mt-1 font-semibold">
                                    {detail.warehouseCode}
                                    {detail.warehouseName ? ` - ${detail.warehouseName}` : ""}
                                </div>
                            </div>
                            <div className="rounded-lg border bg-emerald-50/60 p-3">
                                <div className="text-xs text-emerald-700">Total Barang Masuk</div>
                                <div className="mt-1 text-xl font-bold text-emerald-900 tabular-nums">
                                    +{detail.totalIn.toLocaleString("id-ID")}
                                </div>
                            </div>
                            <div className="rounded-lg border bg-rose-50/60 p-3">
                                <div className="text-xs text-rose-700">Total Barang Keluar</div>
                                <div className="mt-1 text-xl font-bold text-rose-900 tabular-nums">
                                    -{detail.totalOut.toLocaleString("id-ID")}
                                </div>
                            </div>
                            <div className="rounded-lg border bg-blue-50/60 p-3">
                                <div className="text-xs text-blue-700">Qty Saat Ini</div>
                                <div className="mt-1 text-xl font-bold text-blue-900 tabular-nums">
                                    {detail.currentQty.toLocaleString("id-ID")}
                                </div>
                                {mode === "audit" && (
                                    <div className="mt-0.5 text-[11px] text-blue-700">
                                        Saldo Awal ({detail.openingQty ?? 0}) + Masuk - Keluar | SAP: {detail.sapQty ?? 0}
                                    </div>
                                )}
                            </div>
                        </div>

                        {isAuditEdit && (
                            <div className="grid gap-4 rounded-lg border bg-slate-50/80 p-4 md:grid-cols-2">
                                <div className="space-y-2">
                                    <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                        Edit Saldo Awal Audit
                                    </Label>
                                    <div className="flex gap-2">
                                        <Input
                                            type="number"
                                            value={openingQtyInput}
                                            onChange={(e) => setOpeningQtyInput(e.target.value)}
                                            className="bg-white"
                                        />
                                        <Button
                                            type="button"
                                            variant="outline"
                                            onClick={handleSaveOpeningQty}
                                            disabled={isPending}
                                        >
                                            Simpan Saldo Awal
                                        </Button>
                                    </div>
                                </div>

                                <div className="space-y-2">
                                    <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                        Sesuaikan Qty Akhir (Auto Adjustment Log)
                                    </Label>
                                    <div className="flex flex-wrap gap-2">
                                        <Input
                                            type="number"
                                            value={targetQtyInput}
                                            onChange={(e) => setTargetQtyInput(e.target.value)}
                                            className="w-28 bg-white"
                                            placeholder="Qty Akhir"
                                        />
                                        <Input
                                            value={adjustNote}
                                            onChange={(e) => setAdjustNote(e.target.value)}
                                            className="flex-1 bg-white"
                                            placeholder="Catatan penyesuaian (opsional)"
                                        />
                                        <Button
                                            type="button"
                                            onClick={handleAdjustTargetQty}
                                            disabled={isPending}
                                            className="gap-1.5"
                                        >
                                            <Scale className="h-4 w-4" />
                                            Sesuaikan
                                        </Button>
                                    </div>
                                </div>

                                <div className="md:col-span-2 border-t pt-3 space-y-2">
                                    <Label className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                                        {editingMovementId ? "Edit Baris History Movement" : "Tambah History Masuk / Keluar Audit"}
                                    </Label>
                                    <div className="grid gap-2 sm:grid-cols-6">
                                        <Select
                                            value={mvDirection}
                                            onValueChange={(val) => setMvDirection(val as "IN" | "OUT")}
                                        >
                                            <SelectTrigger className="bg-white">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="IN">Masuk (IN)</SelectItem>
                                                <SelectItem value="OUT">Keluar (OUT)</SelectItem>
                                            </SelectContent>
                                        </Select>

                                        <Input
                                            type="number"
                                            min={1}
                                            value={mvQty}
                                            onChange={(e) => setMvQty(e.target.value)}
                                            placeholder="Qty"
                                            className="bg-white"
                                        />

                                        <Select value={mvType} onValueChange={setMvType}>
                                            <SelectTrigger className="bg-white">
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="AUDIT_ADJUSTMENT">AUDIT_ADJUSTMENT</SelectItem>
                                                <SelectItem value="GR_SAP">GR_SAP</SelectItem>
                                                <SelectItem value="GR_MANUAL">GR_MANUAL</SelectItem>
                                                <SelectItem value="DELIVERY">DELIVERY</SelectItem>
                                                <SelectItem value="TRANSFER_IN">TRANSFER_IN</SelectItem>
                                                <SelectItem value="TRANSFER_OUT">TRANSFER_OUT</SelectItem>
                                            </SelectContent>
                                        </Select>

                                        <Input
                                            value={mvRef}
                                            onChange={(e) => setMvRef(e.target.value)}
                                            placeholder="No Referensi"
                                            className="bg-white"
                                        />

                                        <Input
                                            value={mvNotes}
                                            onChange={(e) => setMvNotes(e.target.value)}
                                            placeholder="Catatan"
                                            className="bg-white"
                                        />

                                        <div className="flex gap-1">
                                            <Button
                                                type="button"
                                                onClick={handleSaveMovement}
                                                disabled={isPending}
                                                className="w-full gap-1"
                                            >
                                                <Plus className="h-4 w-4" />
                                                {editingMovementId ? "Update" : "Tambah"}
                                            </Button>
                                            {editingMovementId && (
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    onClick={() => {
                                                        setEditingMovementId(null)
                                                        setMvQty("")
                                                        setMvRef("")
                                                        setMvNotes("")
                                                    }}
                                                >
                                                    Batal
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )}

                        <Tabs defaultValue="in" className="w-full">
                            <TabsList className="grid w-full grid-cols-2">
                                <TabsTrigger value="in" className="gap-2">
                                    <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
                                    History Masuk ({detail.inHistory.length})
                                </TabsTrigger>
                                <TabsTrigger value="out" className="gap-2">
                                    <ArrowUpRight className="h-4 w-4 text-rose-600" />
                                    History Keluar ({detail.outHistory.length})
                                </TabsTrigger>
                            </TabsList>

                            <TabsContent value="in" className="mt-3">
                                {renderMovementTable(detail.inHistory, "Belum ada history barang masuk.")}
                            </TabsContent>

                            <TabsContent value="out" className="mt-3">
                                {renderMovementTable(detail.outHistory, "Belum ada history barang keluar.")}
                            </TabsContent>
                        </Tabs>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    )
}

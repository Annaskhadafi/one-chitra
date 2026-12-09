"use client"

import { useEffect, useState, useTransition } from "react"
import type { StockCardCatalogItem } from "@/lib/stock-card"
import { submitMobileAuditMovementAction } from "@/app/actions/warehouse-portal"
import { Button } from "@/components/ui/button"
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
import { ArrowDownLeft, ArrowUpRight, Loader2 } from "lucide-react"
import { toast } from "sonner"

type MobileMovementSheetProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    items: StockCardCatalogItem[]
    initialItem: StockCardCatalogItem | null
    initialDirection?: "IN" | "OUT"
    tenantId?: number
    onSuccess: () => void
}

export function MobileMovementSheet({
    open,
    onOpenChange,
    items,
    initialItem,
    initialDirection = "IN",
    tenantId,
    onSuccess,
}: MobileMovementSheetProps) {
    const [selectedAuditId, setSelectedAuditId] = useState<string>("")
    const [direction, setDirection] = useState<"IN" | "OUT">(initialDirection)
    const [quantity, setQuantity] = useState("")
    const [referenceNumber, setReferenceNumber] = useState("")
    const [notes, setNotes] = useState("")
    const [isPending, startTransition] = useTransition()

    useEffect(() => {
        if (open) {
            setSelectedAuditId(initialItem?.auditStockId ? String(initialItem.auditStockId) : "")
            setDirection(initialDirection)
            setQuantity("")
            setReferenceNumber("")
            setNotes("")
        }
    }, [open, initialItem, initialDirection])

    const activeItem = items.find((i) => String(i.auditStockId) === selectedAuditId) || initialItem

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        const auditStockId = Number(selectedAuditId)
        const qty = Number(quantity)

        if (!auditStockId) {
            toast.error("Pilih barang / warehouse terlebih dahulu")
            return
        }
        if (!Number.isFinite(qty) || qty <= 0) {
            toast.error("Quantity harus lebih dari 0")
            return
        }

        startTransition(async () => {
            try {
                const res = await submitMobileAuditMovementAction({
                    auditStockId,
                    direction,
                    quantity: qty,
                    type: direction === "IN" ? "GR_MANUAL" : "DELIVERY",
                    referenceNumber,
                    notes,
                    tenantId,
                })
                if (!res.success) {
                    toast.error(res.error || "Gagal menyimpan transaksi")
                    return
                }
                toast.success(
                    direction === "IN"
                        ? `Barang Masuk (+${qty}) tercatat. Qty saat ini: ${res.currentQty}`
                        : `Barang Keluar (-${qty}) tercatat. Qty saat ini: ${res.currentQty}`,
                )
                onOpenChange(false)
                onSuccess()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menyimpan transaksi")
            }
        })
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-md max-h-[92vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Input Barang Masuk / Keluar</DialogTitle>
                    <DialogDescription>
                        Catat pergerakan barang masuk / keluar versi mobile. Qty Saat Ini akan tersinkron otomatis.
                    </DialogDescription>
                </DialogHeader>

                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                        <Button
                            type="button"
                            variant={direction === "IN" ? "default" : "outline"}
                            className={`h-12 gap-2 text-base ${direction === "IN" ? "bg-emerald-600 hover:bg-emerald-700" : ""}`}
                            onClick={() => setDirection("IN")}
                        >
                            <ArrowDownLeft className="h-5 w-5" />
                            Barang Masuk
                        </Button>
                        <Button
                            type="button"
                            variant={direction === "OUT" ? "default" : "outline"}
                            className={`h-12 gap-2 text-base ${direction === "OUT" ? "bg-rose-600 hover:bg-rose-700" : ""}`}
                            onClick={() => setDirection("OUT")}
                        >
                            <ArrowUpRight className="h-5 w-5" />
                            Barang Keluar
                        </Button>
                    </div>

                    {!initialItem && (
                        <div className="space-y-1.5">
                            <Label>Pilih Material &amp; Warehouse</Label>
                            <Select value={selectedAuditId} onValueChange={setSelectedAuditId}>
                                <SelectTrigger className="h-11">
                                    <SelectValue placeholder="Pilih item..." />
                                </SelectTrigger>
                                <SelectContent>
                                    {items
                                        .filter((item) => item.auditStockId)
                                        .slice(0, 200)
                                        .map((item) => (
                                            <SelectItem key={item.auditStockId} value={String(item.auditStockId)}>
                                                {item.materialNumber} • {item.warehouseCode} ({item.currentQty})
                                            </SelectItem>
                                        ))}
                                </SelectContent>
                            </Select>
                        </div>
                    )}

                    {activeItem && (
                        <div className="rounded-xl border bg-muted/40 p-3 text-sm">
                            <div className="font-semibold">{activeItem.materialDescription || activeItem.materialNumber}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                                {activeItem.materialNumber} &bull; Warehouse {activeItem.warehouseCode}
                                {activeItem.warehouseName ? ` - ${activeItem.warehouseName}` : ""}
                            </div>
                            <div className="mt-2 flex items-center gap-3 text-xs">
                                <span>Qty Saat Ini: <strong className="text-foreground">{activeItem.currentQty}</strong></span>
                                <span className="text-emerald-700">Masuk: +{activeItem.totalIn}</span>
                                <span className="text-rose-700">Keluar: -{activeItem.totalOut}</span>
                            </div>
                        </div>
                    )}

                    <div className="space-y-1.5">
                        <Label htmlFor="mobile-mv-qty">Jumlah (Qty)</Label>
                        <Input
                            id="mobile-mv-qty"
                            type="number"
                            min={1}
                            required
                            inputMode="numeric"
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                            placeholder="Masukkan jumlah..."
                            className="h-12 text-lg font-bold"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="mobile-mv-ref">No Referensi / SJ / PO (Opsional)</Label>
                        <Input
                            id="mobile-mv-ref"
                            value={referenceNumber}
                            onChange={(e) => setReferenceNumber(e.target.value)}
                            placeholder="Contoh: SJ-2026-001"
                            className="h-11"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="mobile-mv-notes">Catatan (Opsional)</Label>
                        <Input
                            id="mobile-mv-notes"
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            placeholder="Keterangan penerimaan / pengeluaran..."
                            className="h-11"
                        />
                    </div>

                    <DialogFooter className="gap-2 sm:gap-0">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-11">
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            disabled={isPending}
                            className={`h-11 ${direction === "IN" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"}`}
                        >
                            {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                            Simpan {direction === "IN" ? "Barang Masuk" : "Barang Keluar"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

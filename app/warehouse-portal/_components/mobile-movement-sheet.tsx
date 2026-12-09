"use client"

import { useEffect, useMemo, useState, useTransition } from "react"
import type { StockCardCatalogItem } from "@/lib/stock-card"
import { submitMobileAuditMovementAction } from "@/app/actions/warehouse-portal"
import { Badge } from "@/components/ui/badge"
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
import { ArrowDownLeft, ArrowUpRight, Check, Loader2, Search, X } from "lucide-react"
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
    const [itemSearch, setItemSearch] = useState("")
    const [pickerOpen, setPickerOpen] = useState(false)
    const [direction, setDirection] = useState<"IN" | "OUT">(initialDirection)
    const [quantity, setQuantity] = useState("")
    const [referenceNumber, setReferenceNumber] = useState("")
    const [notes, setNotes] = useState("")
    const [isPending, startTransition] = useTransition()

    useEffect(() => {
        if (open) {
            setSelectedAuditId(initialItem?.auditStockId ? String(initialItem.auditStockId) : "")
            setItemSearch("")
            setPickerOpen(!initialItem)
            setDirection(initialDirection)
            setQuantity("")
            setReferenceNumber("")
            setNotes("")
        }
    }, [open, initialItem, initialDirection])

    const activeItem = useMemo(
        () => items.find((i) => String(i.auditStockId) === selectedAuditId) || initialItem,
        [items, selectedAuditId, initialItem],
    )

    const filteredItems = useMemo(() => {
        const term = itemSearch.trim().toLowerCase()
        const validItems = items.filter((item) => Boolean(item.auditStockId))

        if (!term) {
            return validItems.slice(0, 50)
        }

        return validItems
            .filter(
                (item) =>
                    item.materialNumber.toLowerCase().includes(term) ||
                    (item.materialDescription || "").toLowerCase().includes(term) ||
                    (item.oldMaterialNo || "").toLowerCase().includes(term) ||
                    item.warehouseCode.toLowerCase().includes(term) ||
                    (item.warehouseName || "").toLowerCase().includes(term),
            )
            .slice(0, 50)
    }, [items, itemSearch])

    const handleSelectItem = (item: StockCardCatalogItem) => {
        if (!item.auditStockId) return
        setSelectedAuditId(String(item.auditStockId))
        setPickerOpen(false)
        setItemSearch("")
    }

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
            <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto">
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
                        <div className="space-y-2">
                            <div className="flex items-center justify-between">
                                <Label>Pilih Material &amp; Warehouse</Label>
                                {activeItem && !pickerOpen && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        className="h-7 px-2 text-xs text-emerald-700"
                                        onClick={() => setPickerOpen(true)}
                                    >
                                        Ganti Item
                                    </Button>
                                )}
                            </div>

                            {pickerOpen && (
                                <div className="space-y-2 rounded-xl border bg-slate-50/70 p-2.5">
                                    <div className="relative">
                                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                        <Input
                                            value={itemSearch}
                                            onChange={(e) => setItemSearch(e.target.value)}
                                            placeholder="Cari material number, deskripsi, atau warehouse..."
                                            className="h-10 bg-white pl-9 pr-8 text-sm"
                                        />
                                        {itemSearch && (
                                            <button
                                                type="button"
                                                onClick={() => setItemSearch("")}
                                                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                                aria-label="Hapus pencarian"
                                            >
                                                <X className="h-4 w-4" />
                                            </button>
                                        )}
                                    </div>

                                    <div className="max-h-52 overflow-y-auto rounded-lg border bg-white divide-y">
                                        {filteredItems.length === 0 ? (
                                            <div className="py-6 text-center text-xs text-muted-foreground">
                                                Material tidak ditemukan untuk &quot;{itemSearch}&quot;
                                            </div>
                                        ) : (
                                            filteredItems.map((item) => {
                                                const isSelected = String(item.auditStockId) === selectedAuditId
                                                return (
                                                    <button
                                                        key={item.auditStockId}
                                                        type="button"
                                                        onClick={() => handleSelectItem(item)}
                                                        className={`flex w-full items-start justify-between gap-2 px-3 py-2.5 text-left transition-colors hover:bg-emerald-50/60 ${
                                                            isSelected ? "bg-emerald-50" : ""
                                                        }`}
                                                    >
                                                        <div className="min-w-0 flex-1">
                                                            <div className="truncate text-sm font-medium text-slate-900">
                                                                {item.materialDescription || "Tanpa deskripsi"}
                                                            </div>
                                                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                                                <span className="font-mono font-semibold text-slate-700">
                                                                    {item.materialNumber}
                                                                </span>
                                                                <span>&bull;</span>
                                                                <span>
                                                                    {item.warehouseCode}
                                                                    {item.warehouseName ? ` - ${item.warehouseName}` : ""}
                                                                </span>
                                                            </div>
                                                        </div>
                                                        <div className="flex shrink-0 items-center gap-1.5">
                                                            <Badge variant="secondary" className="font-mono text-xs">
                                                                Qty: {item.currentQty}
                                                            </Badge>
                                                            {isSelected && <Check className="h-4 w-4 text-emerald-600" />}
                                                        </div>
                                                    </button>
                                                )
                                            })
                                        )}
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    {activeItem && (
                        <div className="rounded-xl border bg-muted/40 p-3 text-sm">
                            <div className="font-semibold">{activeItem.materialDescription || activeItem.materialNumber}</div>
                            <div className="mt-0.5 text-xs text-muted-foreground">
                                <span className="font-mono">{activeItem.materialNumber}</span> &bull; Warehouse{" "}
                                {activeItem.warehouseCode}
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

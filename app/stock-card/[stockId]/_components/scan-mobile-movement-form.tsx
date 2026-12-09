"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { submitMobileAuditMovementAction } from "@/app/actions/warehouse-portal"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ArrowDownLeft, ArrowUpRight, Loader2 } from "lucide-react"
import { toast } from "sonner"

type ScanMobileMovementFormProps = {
    auditStockId: number
}

export function ScanMobileMovementForm({ auditStockId }: ScanMobileMovementFormProps) {
    const router = useRouter()
    const [direction, setDirection] = useState<"IN" | "OUT">("IN")
    const [quantity, setQuantity] = useState("")
    const [referenceNumber, setReferenceNumber] = useState("")
    const [notes, setNotes] = useState("")
    const [isPending, startTransition] = useTransition()

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault()
        const qty = Number(quantity)
        if (!Number.isFinite(qty) || qty <= 0) {
            toast.error("Quantity harus lebih besar dari 0")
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
                })
                if (!res.success) {
                    toast.error(res.error || "Gagal mencatat movement")
                    return
                }
                toast.success(
                    direction === "IN"
                        ? `Barang Masuk (+${qty}) tercatat`
                        : `Barang Keluar (-${qty}) tercatat`,
                )
                setQuantity("")
                setReferenceNumber("")
                setNotes("")
                router.refresh()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal mencatat movement")
            }
        })
    }

    return (
        <Card className="border-emerald-200/80 bg-emerald-50/30">
            <CardHeader className="pb-3">
                <CardTitle className="text-lg">Input Cepat Barang Masuk / Keluar</CardTitle>
                <CardDescription>
                    Catat transaksi barang masuk / keluar langsung dari hasil scan barcode.
                </CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                        <Button
                            type="button"
                            variant={direction === "IN" ? "default" : "outline"}
                            className={`h-11 gap-2 ${direction === "IN" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-white"}`}
                            onClick={() => setDirection("IN")}
                        >
                            <ArrowDownLeft className="h-4 w-4" />
                            Barang Masuk
                        </Button>
                        <Button
                            type="button"
                            variant={direction === "OUT" ? "default" : "outline"}
                            className={`h-11 gap-2 ${direction === "OUT" ? "bg-rose-600 hover:bg-rose-700" : "bg-white"}`}
                            onClick={() => setDirection("OUT")}
                        >
                            <ArrowUpRight className="h-4 w-4" />
                            Barang Keluar
                        </Button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-3">
                        <div className="space-y-1">
                            <Label className="text-xs">Qty</Label>
                            <Input
                                type="number"
                                min={1}
                                required
                                inputMode="numeric"
                                value={quantity}
                                onChange={(e) => setQuantity(e.target.value)}
                                placeholder="Jumlah..."
                                className="h-11 bg-white font-bold"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">No Referensi (Opsional)</Label>
                            <Input
                                value={referenceNumber}
                                onChange={(e) => setReferenceNumber(e.target.value)}
                                placeholder="SJ / PO / Memo"
                                className="h-11 bg-white"
                            />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs">Catatan (Opsional)</Label>
                            <Input
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                                placeholder="Keterangan..."
                                className="h-11 bg-white"
                            />
                        </div>
                    </div>

                    <Button
                        type="submit"
                        disabled={isPending}
                        className={`h-11 w-full sm:w-auto ${direction === "IN" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"}`}
                    >
                        {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Simpan {direction === "IN" ? "Barang Masuk" : "Barang Keluar"}
                    </Button>
                </form>
            </CardContent>
        </Card>
    )
}

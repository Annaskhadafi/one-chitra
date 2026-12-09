import { notFound } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { getStockCardDetail } from "@/lib/stock-card"
import { getAuditStockDetailByStockId, getStockCardActiveMode } from "@/lib/stock-card-audit"
import { ArrowDownLeft, ArrowUpRight, Boxes, CalendarClock, MapPin, Users } from "lucide-react"

export const dynamic = "force-dynamic"

type StockCardDetailPageProps = {
    params: Promise<{ stockId: string }> | { stockId: string }
}

function statusLabel(status: string | null) {
    if (!status) return "-"

    const normalized = status.toLowerCase()
    if (normalized === "history") return "History Order"
    if (normalized === "delivered") return "Delivered"
    if (normalized === "ready") return "Ready"
    if (normalized === "scheduled") return "Scheduled"
    if (normalized === "partial") return "Partial"
    if (normalized === "cancelled") return "Cancelled"

    return status
}

function statusVariant(status: string | null): "outline" | "secondary" | "success" | "warning" | "destructive" {
    if (!status) return "outline"

    const normalized = status.toLowerCase()
    if (normalized === "delivered") return "success"
    if (normalized === "ready" || normalized === "partial") return "warning"
    if (normalized === "cancelled") return "destructive"
    if (normalized === "scheduled") return "secondary"

    return "outline"
}

export default async function StockCardDetailPage({ params }: StockCardDetailPageProps) {
    const resolvedParams = params instanceof Promise ? await params : params
    const stockId = Number.parseInt(resolvedParams.stockId, 10)

    if (!Number.isFinite(stockId)) {
        notFound()
    }

    const activeMode = await getStockCardActiveMode()
    const detail =
        activeMode === "audit"
            ? await getAuditStockDetailByStockId(stockId)
            : await getStockCardDetail(stockId)

    if (!detail) {
        if (activeMode === "audit") {
            return (
                <div className="min-h-screen bg-slate-50 px-4 py-12">
                    <div className="mx-auto max-w-xl rounded-2xl border bg-white p-8 text-center shadow-sm">
                        <Badge variant="warning">Mode Audit Aktif</Badge>
                        <h1 className="mt-4 text-xl font-bold text-slate-900">
                            Data Audit Belum Tersedia untuk Stock ID #{stockId}
                        </h1>
                        <p className="mt-2 text-sm text-slate-600">
                            Barcode ini belum memiliki data pada tabel Stock Card Audit. Silakan hubungi Admin untuk melakukan Tarik Stock SAP atau Import CSV Audit.
                        </p>
                    </div>
                </div>
            )
        }
        notFound()
    }

    return (
        <div className="min-h-screen bg-[linear-gradient(180deg,#f8fafc_0%,#eff6ff_45%,#ffffff_100%)] px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
            <div className="mx-auto flex max-w-6xl flex-col gap-4 sm:gap-6">
                <div className="flex flex-col gap-3 rounded-2xl border border-slate-200/70 bg-white/80 p-4 shadow-sm backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <div>
                        <div className="mb-2 flex flex-wrap items-center gap-2">
                            <Badge variant="outline">Stock Card</Badge>
                            <Badge variant={activeMode === "audit" ? "warning" : "default"}>
                                {activeMode === "audit" ? "Versi Audit" : "Versi Original"}
                            </Badge>
                            <Badge variant="secondary">{detail.warehouseType || "Warehouse"}</Badge>
                        </div>
                        <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                            {detail.materialDescription || "Produk tanpa deskripsi"}
                        </h1>
                        <p className="mt-2 break-words text-sm text-slate-600">
                            Material Number {detail.materialNumber}
                            {detail.oldMaterialNo ? ` | Old Number ${detail.oldMaterialNo}` : ""}
                        </p>
                    </div>

                    <div className="w-fit rounded-full border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm">
                        Stock ID #{detail.stockId}
                    </div>
                </div>

                <div className="grid gap-3 sm:gap-4 md:grid-cols-2 xl:grid-cols-4">
                    <Card className="border-blue-200/60 bg-blue-50/70">
                        <CardHeader className="pb-3">
                            <CardDescription>Nama Warehouse</CardDescription>
                            <CardTitle className="text-lg">
                                {detail.warehouseCode}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="text-sm text-slate-600">
                            {detail.warehouseName || "Gudang tanpa nama"}
                        </CardContent>
                    </Card>

                    <Card className="border-emerald-200/60 bg-emerald-50/70">
                        <CardHeader className="pb-3">
                            <CardDescription>Total Barang Masuk</CardDescription>
                            <CardTitle className="text-lg text-emerald-800">
                                +{detail.totalIn.toLocaleString("id-ID")}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="text-sm text-slate-600">
                            Akumulasi histori barang masuk
                        </CardContent>
                    </Card>

                    <Card className="border-rose-200/60 bg-rose-50/70">
                        <CardHeader className="pb-3">
                            <CardDescription>Total Barang Keluar</CardDescription>
                            <CardTitle className="text-lg text-rose-800">
                                -{detail.totalOut.toLocaleString("id-ID")}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="text-sm text-slate-600">
                            Akumulasi histori barang keluar
                        </CardContent>
                    </Card>

                    <Card className="border-indigo-200/60 bg-indigo-50/70">
                        <CardHeader className="pb-3">
                            <CardDescription>Qty Saat Ini</CardDescription>
                            <CardTitle className="text-lg text-indigo-900">
                                {detail.currentQty.toLocaleString("id-ID")}
                            </CardTitle>
                        </CardHeader>
                        <CardContent className="text-sm text-slate-600">
                            {activeMode === "audit"
                                ? `Saldo Awal ${detail.openingQty ?? 0} + Masuk - Keluar`
                                : `Total Semua Warehouse: ${detail.totalQtyAllWarehouses.toLocaleString("id-ID")}`}
                        </CardContent>
                    </Card>
                </div>

                <Card className="border-slate-200/70">
                    <CardHeader>
                        <CardTitle className="text-lg">History Masuk &amp; History Keluar</CardTitle>
                        <CardDescription>
                            Riwayat pergerakan barang yang sinkron dengan Qty Saat Ini ({detail.currentQty.toLocaleString("id-ID")}).
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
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

                            <TabsContent value="in" className="mt-4">
                                {detail.inHistory.length ? (
                                    <div className="overflow-x-auto">
                                        <table className="min-w-full text-sm">
                                            <thead>
                                                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
                                                    <th className="pb-2 pr-4 font-medium">Tanggal</th>
                                                    <th className="pb-2 pr-4 font-medium">Tipe</th>
                                                    <th className="pb-2 pr-4 font-medium">Referensi</th>
                                                    <th className="pb-2 pr-4 font-medium">Catatan</th>
                                                    <th className="pb-2 text-right font-medium">Qty</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {detail.inHistory.map((mv) => (
                                                    <tr key={mv.id} className="border-b border-slate-100">
                                                        <td className="py-2.5 pr-4 text-slate-700">{mv.movementDate || "-"}</td>
                                                        <td className="py-2.5 pr-4">
                                                            <Badge variant="outline">{mv.type}</Badge>
                                                        </td>
                                                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-700">{mv.referenceNumber || "-"}</td>
                                                        <td className="py-2.5 pr-4 text-slate-600">{mv.notes || "-"}</td>
                                                        <td className="py-2.5 text-right font-semibold text-emerald-700">
                                                            +{mv.quantity.toLocaleString("id-ID")}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-sm text-slate-500">
                                        Belum ada history barang masuk.
                                    </div>
                                )}
                            </TabsContent>

                            <TabsContent value="out" className="mt-4">
                                {detail.outHistory.length ? (
                                    <div className="overflow-x-auto">
                                        <table className="min-w-full text-sm">
                                            <thead>
                                                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wider text-slate-500">
                                                    <th className="pb-2 pr-4 font-medium">Tanggal</th>
                                                    <th className="pb-2 pr-4 font-medium">Tipe</th>
                                                    <th className="pb-2 pr-4 font-medium">Referensi</th>
                                                    <th className="pb-2 pr-4 font-medium">Catatan</th>
                                                    <th className="pb-2 text-right font-medium">Qty</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {detail.outHistory.map((mv) => (
                                                    <tr key={mv.id} className="border-b border-slate-100">
                                                        <td className="py-2.5 pr-4 text-slate-700">{mv.movementDate || "-"}</td>
                                                        <td className="py-2.5 pr-4">
                                                            <Badge variant="outline">{mv.type}</Badge>
                                                        </td>
                                                        <td className="py-2.5 pr-4 font-mono text-xs text-slate-700">{mv.referenceNumber || "-"}</td>
                                                        <td className="py-2.5 pr-4 text-slate-600">{mv.notes || "-"}</td>
                                                        <td className="py-2.5 text-right font-semibold text-rose-700">
                                                            -{mv.quantity.toLocaleString("id-ID")}
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                ) : (
                                    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 py-8 text-center text-sm text-slate-500">
                                        Belum ada history barang keluar.
                                    </div>
                                )}
                            </TabsContent>
                        </Tabs>
                    </CardContent>
                </Card>

                <div className="grid gap-4 sm:gap-6 lg:grid-cols-[1.1fr_1.9fr]">
                    <Card className="border-slate-200/70">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <MapPin className="h-5 w-5 text-sky-600" />
                                Sebaran Stok per Warehouse
                            </CardTitle>
                            <CardDescription>
                                Menampilkan posisi stok material ini di setiap warehouse.
                            </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                            {detail.warehouseStocks.map((warehouse) => (
                                <div
                                    key={warehouse.warehouseId}
                                    className="rounded-xl border border-slate-200 bg-white px-4 py-3"
                                >
                                    <div className="flex items-start justify-between gap-3">
                                        <div>
                                            <div className="font-semibold text-slate-900">
                                                {warehouse.warehouseCode}
                                                {warehouse.warehouseName ? ` - ${warehouse.warehouseName}` : ""}
                                            </div>
                                            <div className="mt-1 text-xs text-slate-500">
                                                {warehouse.warehouseType || "Warehouse"}
                                            </div>
                                        </div>
                                        <div className="text-right">
                                            <div className="text-lg font-bold text-slate-900">
                                                {warehouse.qty.toLocaleString("id-ID")}
                                            </div>
                                            <div className="text-xs text-slate-500">Qty</div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </CardContent>
                    </Card>

                    <Card className="border-slate-200/70">
                        <CardHeader>
                            <CardTitle className="flex items-center gap-2 text-lg">
                                <CalendarClock className="h-5 w-5 text-emerald-600" />
                                History Order & Delivery
                            </CardTitle>
                            <CardDescription>
                                Tanpa price. Sumber data diambil dari delivery internal dan histori order SAP.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            {detail.history.length ? (
                                <>
                                    <div className="space-y-3 md:hidden">
                                        {detail.history.map((item, index) => (
                                            <div
                                                key={`${item.source}-${item.referenceNumber}-${index}`}
                                                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
                                            >
                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                    <div>
                                                        <div className="font-semibold text-slate-900">{item.customerName}</div>
                                                        <div className="mt-1 text-xs text-slate-500">
                                                            {item.deliveryDate || "-"} | {statusLabel(item.status)}
                                                        </div>
                                                    </div>
                                                    <Badge variant={statusVariant(item.status)}>
                                                        {item.source === "delivery" ? "Delivery" : "History Order"}
                                                    </Badge>
                                                </div>

                                                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                                                    <div>
                                                        <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">Qty</div>
                                                        <div className="mt-1 font-mono font-semibold text-slate-900">
                                                            {item.qty.toLocaleString("id-ID")}
                                                        </div>
                                                    </div>
                                                    <div>
                                                        <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">Ref</div>
                                                        <div className="mt-1 break-words text-slate-900">
                                                            {item.referenceNumber || "-"}
                                                        </div>
                                                    </div>
                                                    <div className="col-span-2">
                                                        <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">No PO Customer</div>
                                                        <div className="mt-1 break-words text-slate-900">
                                                            {item.orderNumber || "-"}
                                                        </div>
                                                    </div>
                                                    <div className="col-span-2">
                                                        <div className="text-[11px] uppercase tracking-[0.16em] text-slate-500">Warehouse</div>
                                                        <div className="mt-1 break-words text-slate-900">
                                                            {item.warehouseLabel || "-"}
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>
                                        ))}
                                    </div>

                                    <div className="hidden overflow-x-auto md:block">
                                        <table className="min-w-full text-sm">
                                            <thead>
                                                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-[0.18em] text-slate-500">
                                                    <th className="pb-3 pr-4 font-medium">Tanggal</th>
                                                    <th className="pb-3 pr-4 font-medium">Customer</th>
                                                    <th className="pb-3 pr-4 font-medium">Qty</th>
                                                    <th className="pb-3 pr-4 font-medium">Ref</th>
                                                    <th className="pb-3 pr-4 font-medium">No PO Customer</th>
                                                    <th className="pb-3 pr-4 font-medium">Warehouse</th>
                                                    <th className="pb-3 font-medium">Sumber</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {detail.history.map((item, index) => (
                                                    <tr key={`${item.source}-${item.referenceNumber}-${index}`} className="border-b border-slate-100 align-top">
                                                        <td className="py-3 pr-4 text-slate-700">
                                                            {item.deliveryDate || "-"}
                                                        </td>
                                                        <td className="py-3 pr-4">
                                                            <div className="font-medium text-slate-900">{item.customerName}</div>
                                                            <div className="mt-1 text-xs text-slate-500">
                                                                {statusLabel(item.status)}
                                                            </div>
                                                        </td>
                                                        <td className="py-3 pr-4 font-mono text-slate-900">
                                                            {item.qty.toLocaleString("id-ID")}
                                                        </td>
                                                        <td className="py-3 pr-4 text-slate-700">
                                                            {item.referenceNumber || "-"}
                                                        </td>
                                                        <td className="py-3 pr-4 text-slate-700">
                                                            {item.orderNumber || "-"}
                                                        </td>
                                                        <td className="py-3 pr-4 text-slate-700">
                                                            {item.warehouseLabel || "-"}
                                                        </td>
                                                        <td className="py-3">
                                                            <Badge variant={statusVariant(item.status)}>
                                                                {item.source === "delivery" ? "Delivery" : "History Order"}
                                                            </Badge>
                                                        </td>
                                                    </tr>
                                                ))}
                                            </tbody>
                                        </table>
                                    </div>
                                </>
                            ) : (
                                <div className="flex min-h-56 flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 text-center">
                                    <Users className="h-8 w-8 text-slate-300" />
                                    <p className="mt-3 font-medium text-slate-700">Belum ada history yang tercatat</p>
                                    <p className="mt-1 max-w-md text-sm text-slate-500">
                                        Saat ini stock card belum menemukan data order atau delivery untuk material ini.
                                    </p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                <Card className="border-slate-200/70">
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2 text-lg">
                            <Boxes className="h-5 w-5 text-indigo-600" />
                            Identitas Material
                        </CardTitle>
                    </CardHeader>
                    <CardContent className="grid gap-4 md:grid-cols-3">
                        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                            <div className="text-xs uppercase tracking-[0.18em] text-slate-500">Material Number</div>
                            <div className="mt-2 break-all text-base font-semibold text-slate-900">
                                {detail.materialNumber}
                            </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                            <div className="text-xs uppercase tracking-[0.18em] text-slate-500">Material Old Number</div>
                            <div className="mt-2 text-base font-semibold text-slate-900">
                                {detail.oldMaterialNo || "-"}
                            </div>
                        </div>
                        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                            <div className="text-xs uppercase tracking-[0.18em] text-slate-500">Warehouse Sticker</div>
                            <div className="mt-2 text-base font-semibold text-slate-900">
                                {detail.warehouseCode}
                                {detail.warehouseName ? ` - ${detail.warehouseName}` : ""}
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}

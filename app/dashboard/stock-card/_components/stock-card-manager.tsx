"use client"

import Link from "next/link"
import { useMemo, useRef, useState, useTransition } from "react"
import { useVirtualizer } from "@tanstack/react-virtual"
import type { StockCardCatalogItem } from "@/lib/stock-card"
import type { StockCardMode } from "@/lib/stock-card-audit"
import {
    generateAuditBarcodeAction,
    generateMissingAuditBarcodesAction,
    getStockCardDashboardDataAction,
    setStockCardModeAction,
    syncAuditFromSapAction,
} from "@/app/actions/stock-card"
import {
    DEFAULT_STOCK_CARD_PRINT_LAYOUT,
    getStockCardPrintLayoutConfig,
    isStockCardPrintLayout,
    STOCK_CARD_PRINT_LAYOUTS,
} from "@/lib/stock-card-print"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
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
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import { ScoreCard } from "@/components/score-card"
import {
    AlertTriangle,
    CheckCircle2,
    DatabaseBackup,
    Download,
    Eye,
    FileSpreadsheet,
    Loader2,
    Printer,
    QrCode,
    Search,
    ShieldCheck,
    Warehouse,
} from "lucide-react"
import { toast } from "sonner"
import { StockCardDetailDialog } from "./stock-card-detail-dialog"
import { StockCardAuditImportDialog } from "./stock-card-audit-import-dialog"
import { WarehouseTenantManager } from "./warehouse-tenant-manager"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

type StockCardManagerProps = {
    initialItems: StockCardCatalogItem[]
    initialMode: StockCardMode
    canManageAudit: boolean
}

export function StockCardManager({
    initialItems,
    initialMode,
    canManageAudit,
}: StockCardManagerProps) {
    const [items, setItems] = useState<StockCardCatalogItem[]>(initialItems)
    const [activeMode, setActiveMode] = useState<StockCardMode>(initialMode)
    const [search, setSearch] = useState("")
    const [warehouseFilter, setWarehouseFilter] = useState("all")
    const [categoryFilter, setCategoryFilter] = useState("all")
    const [warehouseType, setWarehouseType] = useState("all")
    const [stockState, setStockState] = useState("all")
    const [varianceFilter, setVarianceFilter] = useState("all")
    const [barcodeFilter, setBarcodeFilter] = useState("all")
    const [selectedIds, setSelectedIds] = useState<number[]>([])
    const [printLayout, setPrintLayout] = useState(DEFAULT_STOCK_CARD_PRINT_LAYOUT)

    const [detailOpen, setDetailOpen] = useState(false)
    const [detailTarget, setDetailTarget] = useState<{ id: number; isAuditId: boolean } | null>(null)
    const [importOpen, setImportOpen] = useState(false)
    const [isPending, startTransition] = useTransition()

    const parentRef = useRef<HTMLDivElement>(null)

    const refreshDashboardData = async () => {
        try {
            const data = await getStockCardDashboardDataAction()
            setItems(data.items)
            setActiveMode(data.activeMode)
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Gagal memuat ulang data Stock Card")
        }
    }

    const handleModeSwitch = (checked: boolean) => {
        const nextMode: StockCardMode = checked ? "audit" : "original"
        startTransition(async () => {
            try {
                const res = await setStockCardModeAction(nextMode)
                setActiveMode(res.activeMode)
                const data = await getStockCardDashboardDataAction()
                setItems(data.items)
                setSelectedIds([])
                toast.success(
                    nextMode === "audit"
                        ? "Mode Audit diaktifkan (berlaku global termasuk scan barcode)"
                        : "Mode Original diaktifkan",
                )
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal mengubah mode")
            }
        })
    }

    const handleSyncSap = () => {
        startTransition(async () => {
            try {
                const res = await syncAuditFromSapAction()
                toast.success(
                    `Sinkronisasi Stock SAP selesai (${res.syncedCount} item, ${res.newlySeededMovements} log awal disalin)`,
                )
                await refreshDashboardData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menarik data dari Stock SAP")
            }
        })
    }

    const warehouses = useMemo(() => {
        return Array.from(
            new Map(
                items.map((item) => [
                    item.warehouseCode,
                    {
                        warehouseCode: item.warehouseCode,
                        label: `${item.warehouseCode}${item.warehouseName ? ` - ${item.warehouseName}` : ""}`,
                    },
                ]),
            ).values(),
        ).sort((left, right) => left.label.localeCompare(right.label))
    }, [items])

    const categories = useMemo(() => {
        return Array.from(new Set(items.map((item) => item.category).filter(Boolean))).sort()
    }, [items])

    const warehouseTypes = useMemo(() => {
        return Array.from(new Set(items.map((item) => item.warehouseType).filter(Boolean))) as string[]
    }, [items])

    const filteredData = useMemo(() => {
        const term = search.trim().toLowerCase()

        return items.filter((item) => {
            const matchesSearch =
                !term ||
                item.category.toLowerCase().includes(term) ||
                item.materialNumber.toLowerCase().includes(term) ||
                item.materialDescription?.toLowerCase().includes(term) ||
                item.oldMaterialNo?.toLowerCase().includes(term) ||
                item.warehouseCode.toLowerCase().includes(term) ||
                item.warehouseName?.toLowerCase().includes(term)

            const matchesWarehouse = warehouseFilter === "all" || item.warehouseCode === warehouseFilter
            const matchesCategory = categoryFilter === "all" || item.category === categoryFilter
            const matchesWarehouseType = warehouseType === "all" || item.warehouseType === warehouseType
            const matchesStockState =
                stockState === "all" ||
                (stockState === "in-stock" && item.currentQty > 0) ||
                (stockState === "empty" && item.currentQty <= 0)

            const variance = item.variance ?? 0
            const matchesVariance =
                activeMode !== "audit" ||
                varianceFilter === "all" ||
                (varianceFilter === "variance" && variance !== 0) ||
                (varianceFilter === "synced" && variance === 0)

            const matchesBarcode =
                activeMode !== "audit" ||
                barcodeFilter === "all" ||
                (barcodeFilter === "with-barcode" && item.stockId > 0) ||
                (barcodeFilter === "no-barcode" && item.stockId <= 0)

            return (
                matchesSearch &&
                matchesWarehouse &&
                matchesCategory &&
                matchesWarehouseType &&
                matchesStockState &&
                matchesVariance &&
                matchesBarcode
            )
        })
    }, [activeMode, barcodeFilter, categoryFilter, items, search, stockState, varianceFilter, warehouseFilter, warehouseType])

    const rowVirtualizer = useVirtualizer({
        count: filteredData.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => 58,
        overscan: 10,
    })

    const virtualItems = rowVirtualizer.getVirtualItems()
    const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0
    const paddingBottom =
        virtualItems.length > 0
            ? rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
            : 0

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
    const printableVisibleIds = useMemo(
        () => filteredData.filter((item) => item.stockId > 0).map((item) => item.stockId),
        [filteredData],
    )
    const allVisibleSelected =
        printableVisibleIds.length > 0 && printableVisibleIds.every((id) => selectedSet.has(id))

    const activePrintLayout = useMemo(() => getStockCardPrintLayoutConfig(printLayout), [printLayout])

    const varianceCount = useMemo(
        () => items.filter((item) => (item.variance ?? 0) !== 0).length,
        [items],
    )
    const missingBarcodeCount = useMemo(
        () => filteredData.filter((item) => item.stockId <= 0 && Boolean(item.auditStockId)).length,
        [filteredData],
    )

    const handleGenerateSingleBarcode = (auditStockId: number) => {
        startTransition(async () => {
            try {
                const res = await generateAuditBarcodeAction(auditStockId)
                if (!res.success || !res.stockId) {
                    toast.error(res.error || "Gagal membuat barcode")
                    return
                }
                toast.success(`Barcode berhasil dibuat (#${res.stockId})`)
                await refreshDashboardData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal membuat barcode")
            }
        })
    }

    const handleGenerateMissingBarcodes = () => {
        startTransition(async () => {
            try {
                const res = await generateMissingAuditBarcodesAction(
                    warehouseFilter !== "all" ? warehouseFilter : undefined,
                )
                if (!res.success) {
                    toast.error("Gagal membuat barcode massal")
                    return
                }
                if (res.processedCount === 0) {
                    toast.warning("Tidak ada barcode yang dibuat (pastikan warehouse terdaftar di master)")
                } else {
                    toast.success(`Berhasil membuat ${res.processedCount} barcode baru`)
                }
                await refreshDashboardData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal membuat barcode massal")
            }
        })
    }

    const handleToggleSelection = (stockId: number, checked: boolean) => {
        if (stockId <= 0) return
        setSelectedIds((current) => {
            if (checked) {
                return current.includes(stockId) ? current : [...current, stockId]
            }
            return current.filter((id) => id !== stockId)
        })
    }

    const handleToggleVisible = (checked: boolean) => {
        setSelectedIds((current) => {
            if (checked) {
                return Array.from(new Set([...current, ...printableVisibleIds]))
            }
            const visibleSet = new Set(printableVisibleIds)
            return current.filter((id) => !visibleSet.has(id))
        })
    }

    const handlePrint = () => {
        if (!selectedIds.length) return
        const params = new URLSearchParams({
            ids: selectedIds.join(","),
            layout: printLayout,
        })
        window.open(`/print/stock-card?${params.toString()}`, "_blank", "noopener,noreferrer")
    }

    const handleExportCsv = () => {
        const headers = [
            "mode",
            "stock_id",
            "category",
            "material_number",
            "old_material_no",
            "material_description",
            "warehouse_code",
            "warehouse_name",
            "opening_qty",
            "total_in",
            "total_out",
            "current_qty",
            "sap_qty",
            "variance",
        ]

        const escapeCsv = (val: unknown) => {
            const str = String(val ?? "")
            if (str.includes(",") || str.includes('"') || str.includes("\n")) {
                return `"${str.replace(/"/g, '""')}"`
            }
            return str
        }

        const lines = [
            headers.join(","),
            ...filteredData.map((item) =>
                [
                    activeMode,
                    item.stockId || "",
                    item.category,
                    item.materialNumber,
                    item.oldMaterialNo || "",
                    item.materialDescription || "",
                    item.warehouseCode,
                    item.warehouseName || "",
                    item.openingQty ?? 0,
                    item.totalIn,
                    item.totalOut,
                    item.currentQty,
                    item.sapQty ?? item.currentQty,
                    item.variance ?? 0,
                ]
                    .map(escapeCsv)
                    .join(","),
            ),
        ]

        const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `stock-card-${activeMode}-${new Date().toISOString().slice(0, 10)}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    const openDetail = (item: StockCardCatalogItem) => {
        if (activeMode === "audit" && item.auditStockId) {
            setDetailTarget({ id: item.auditStockId, isAuditId: true })
        } else {
            setDetailTarget({ id: item.stockId, isAuditId: false })
        }
        setDetailOpen(true)
    }

    const stockCardContent = (
        <div className="space-y-6">
            <Card className={activeMode === "audit" ? "border-amber-300 bg-amber-50/40" : "border-slate-200"}>
                <CardContent className="flex flex-col gap-4 py-4 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-start gap-3">
                        <div className={`rounded-lg p-2.5 ${activeMode === "audit" ? "bg-amber-100 text-amber-800" : "bg-blue-100 text-blue-700"}`}>
                            <ShieldCheck className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-slate-900">
                                    Mode Aktif Sistem:
                                </span>
                                <Badge variant={activeMode === "audit" ? "warning" : "default"}>
                                    {activeMode === "audit" ? "VERSI AUDIT (SAP + Movement Log)" : "VERSI ORIGINAL"}
                                </Badge>
                            </div>
                            <p className="mt-1 text-xs text-muted-foreground">
                                {activeMode === "audit"
                                    ? "Semua hasil scan QR barcode (/stock-card/[stockId]) saat ini menampilkan data versi Audit yang dikontrol oleh Admin."
                                    : "Semua hasil scan QR barcode (/stock-card/[stockId]) saat ini menampilkan stok operasional Original."}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        {canManageAudit && (
                            <div className="flex items-center gap-2 rounded-lg border bg-white px-3 py-2 shadow-sm">
                                <Label htmlFor="stock-card-mode-switch" className="text-xs font-medium cursor-pointer">
                                    Original
                                </Label>
                                <Switch
                                    id="stock-card-mode-switch"
                                    checked={activeMode === "audit"}
                                    onCheckedChange={handleModeSwitch}
                                    disabled={isPending}
                                />
                                <Label htmlFor="stock-card-mode-switch" className="text-xs font-semibold text-amber-800 cursor-pointer">
                                    Audit
                                </Label>
                            </div>
                        )}

                        {canManageAudit && activeMode === "audit" && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleSyncSap}
                                    disabled={isPending}
                                    className="gap-1.5 bg-white"
                                >
                                    {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <DatabaseBackup className="h-4 w-4" />}
                                    Tarik Stock SAP
                                </Button>
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={() => setImportOpen(true)}
                                    disabled={isPending}
                                    className="gap-1.5 bg-white"
                                >
                                    <FileSpreadsheet className="h-4 w-4" />
                                    Import CSV Audit
                                </Button>
                            </>
                        )}

                        <Button type="button" variant="outline" onClick={handleExportCsv} className="gap-1.5 bg-white">
                            <Download className="h-4 w-4" />
                            Export CSV
                        </Button>
                    </div>
                </CardContent>
            </Card>

            <div className={`grid gap-4 ${activeMode === "audit" ? "md:grid-cols-4" : "md:grid-cols-3"}`}>
                <ScoreCard
                    title="Total Item"
                    value={items.length}
                    icon={QrCode}
                    description={`Kombinasi produk + warehouse (${activeMode})`}
                    gradient="from-blue-500/10 via-blue-400/5 to-cyan-500/10 border-blue-200/50 hover:shadow-lg"
                    iconColor="text-blue-600"
                    textColor="text-blue-900"
                />
                <ScoreCard
                    title="Terpilih Cetak"
                    value={selectedIds.length}
                    icon={Printer}
                    description={`Siap dicetak ke ${activePrintLayout.label}`}
                    gradient="from-emerald-500/10 via-emerald-400/5 to-teal-500/10 border-emerald-200/50 hover:shadow-lg"
                    iconColor="text-emerald-600"
                    textColor="text-emerald-900"
                />
                <ScoreCard
                    title="Warehouse"
                    value={new Set(items.map((item) => item.warehouseCode)).size}
                    icon={Warehouse}
                    description="Lokasi gudang tercatat"
                    gradient="from-amber-500/10 via-amber-400/5 to-orange-500/10 border-amber-200/50 hover:shadow-lg"
                    iconColor="text-amber-600"
                    textColor="text-amber-900"
                />
                {activeMode === "audit" && (
                    <ScoreCard
                        title="Perlu Rekonsiliasi"
                        value={varianceCount}
                        icon={AlertTriangle}
                        description="Item dengan selisih SAP vs Log"
                        gradient="from-rose-500/10 via-rose-400/5 to-orange-500/10 border-rose-200/50 hover:shadow-lg"
                        iconColor="text-rose-600"
                        textColor="text-rose-900"
                    />
                )}
            </div>

            <Card>
                <CardHeader className="gap-2">
                    <CardTitle>
                        {activeMode === "audit" ? "Manajemen Stock Card Audit & Barcode" : "Katalog Stock Card & Generator Barcode"}
                    </CardTitle>
                    <CardDescription>
                        Klik baris atau tombol Detail untuk melihat ringkasan Total Masuk, Total Keluar, Qty Saat Ini, serta History Masuk &amp; Keluar.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        <div className="flex flex-1 flex-wrap gap-3">
                            <div className="relative min-w-[240px] flex-1">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                <Input
                                    value={search}
                                    onChange={(event) => setSearch(event.target.value)}
                                    placeholder="Cari material number, produk, old number, atau warehouse..."
                                    className="pl-9"
                                />
                            </div>

                            <Select value={warehouseType} onValueChange={setWarehouseType}>
                                <SelectTrigger className="w-full sm:w-[190px]">
                                    <SelectValue placeholder="Tipe warehouse" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Semua Tipe Warehouse</SelectItem>
                                    {warehouseTypes.map((type) => (
                                        <SelectItem key={type} value={type}>
                                            {type}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
                                <SelectTrigger className="w-full sm:w-[230px]">
                                    <SelectValue placeholder="Warehouse" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Semua Warehouse</SelectItem>
                                    {warehouses.map((wh) => (
                                        <SelectItem key={wh.warehouseCode} value={wh.warehouseCode}>
                                            {wh.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                                <SelectTrigger className="w-full sm:w-[190px]">
                                    <SelectValue placeholder="Category Product" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Semua Category</SelectItem>
                                    {categories.map((category) => (
                                        <SelectItem key={category} value={category}>
                                            {category}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>

                            <Select value={stockState} onValueChange={setStockState}>
                                <SelectTrigger className="w-full sm:w-[150px]">
                                    <SelectValue placeholder="Status stok" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">Semua Stok</SelectItem>
                                    <SelectItem value="in-stock">Ada Stok</SelectItem>
                                    <SelectItem value="empty">Kosong / 0</SelectItem>
                                </SelectContent>
                            </Select>

                            {activeMode === "audit" && (
                                <>
                                    <Select value={varianceFilter} onValueChange={setVarianceFilter}>
                                        <SelectTrigger className="w-full sm:w-[170px]">
                                            <SelectValue placeholder="Status Selisih" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Semua Rekonsiliasi</SelectItem>
                                            <SelectItem value="variance">Ada Selisih</SelectItem>
                                            <SelectItem value="synced">Sudah Sinkron</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <Select value={barcodeFilter} onValueChange={setBarcodeFilter}>
                                        <SelectTrigger className="w-full sm:w-[180px]">
                                            <SelectValue placeholder="Status Barcode" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">Semua Barcode</SelectItem>
                                            <SelectItem value="with-barcode">Sudah Ada Barcode</SelectItem>
                                            <SelectItem value="no-barcode">Belum Ada Barcode</SelectItem>
                                        </SelectContent>
                                    </Select>
                                </>
                            )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Select
                                value={printLayout}
                                onValueChange={(value) => {
                                    if (isStockCardPrintLayout(value)) {
                                        setPrintLayout(value)
                                    }
                                }}
                            >
                                <SelectTrigger className="w-full sm:w-[230px]">
                                    <SelectValue placeholder="Pilih ukuran cetak" />
                                </SelectTrigger>
                                <SelectContent>
                                    {STOCK_CARD_PRINT_LAYOUTS.map((layout) => (
                                        <SelectItem key={layout.value} value={layout.value}>
                                            {layout.label}
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <Button variant="outline" onClick={() => setSelectedIds([])} disabled={!selectedIds.length}>
                                Reset
                            </Button>
                            {activeMode === "audit" && canManageAudit && missingBarcodeCount > 0 && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    onClick={handleGenerateMissingBarcodes}
                                    disabled={isPending}
                                    className="border-sky-200 text-sky-700 hover:bg-sky-50"
                                >
                                    <QrCode className="mr-2 h-4 w-4" />
                                    Buat Barcode ({missingBarcodeCount})
                                </Button>
                            )}
                            <Button onClick={handlePrint} disabled={!selectedIds.length}>
                                <Printer className="mr-2 h-4 w-4" />
                                Cetak {selectedIds.length ? `(${selectedIds.length})` : ""}
                            </Button>
                        </div>
                    </div>

                    <div className="rounded-md border bg-card overflow-hidden">
                        <div
                            ref={parentRef}
                            className="h-[600px] overflow-auto relative scrollbar-thin scrollbar-thumb-accent"
                        >
                            <Table>
                                <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                                    <TableRow>
                                        <TableHead className="w-12">
                                            <Checkbox
                                                checked={allVisibleSelected}
                                                onCheckedChange={(checked) => handleToggleVisible(Boolean(checked))}
                                                aria-label="Pilih semua hasil filter"
                                            />
                                        </TableHead>
                                        <TableHead>Material &amp; Produk</TableHead>
                                        <TableHead>Nama Warehouse</TableHead>
                                        <TableHead className="text-right">Total Masuk</TableHead>
                                        <TableHead className="text-right">Total Keluar</TableHead>
                                        <TableHead className="text-right">Qty Saat Ini</TableHead>
                                        {activeMode === "audit" && (
                                            <>
                                                <TableHead className="text-right">Qty SAP</TableHead>
                                                <TableHead>Status</TableHead>
                                            </>
                                        )}
                                        <TableHead className="w-[180px] text-right">Aksi</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {filteredData.length === 0 ? (
                                        <TableRow>
                                            <TableCell
                                                colSpan={activeMode === "audit" ? 9 : 7}
                                                className="h-32 text-center text-muted-foreground"
                                            >
                                                {activeMode === "audit" && items.length === 0
                                                    ? "Belum ada data Audit. Klik 'Tarik Stock SAP' atau 'Import CSV Audit' untuk memulai."
                                                    : "Tidak ada data Stock Card yang sesuai dengan filter."}
                                            </TableCell>
                                        </TableRow>
                                    ) : (
                                        <>
                                            {paddingTop > 0 && (
                                                <TableRow>
                                                    <TableCell
                                                        colSpan={activeMode === "audit" ? 9 : 7}
                                                        style={{ height: `${paddingTop}px`, padding: 0, border: 0 }}
                                                    />
                                                </TableRow>
                                            )}

                                            {virtualItems.map((virtualRow) => {
                                                const item = filteredData[virtualRow.index]
                                                const variance = item.variance ?? 0
                                                const rowKey = item.auditStockId
                                                    ? `audit-${item.auditStockId}`
                                                    : `orig-${item.stockId}`

                                                return (
                                                    <TableRow
                                                        key={rowKey}
                                                        className="cursor-pointer hover:bg-muted/50"
                                                        onClick={() => openDetail(item)}
                                                    >
                                                        <TableCell onClick={(e) => e.stopPropagation()}>
                                                            <Checkbox
                                                                checked={item.stockId > 0 && selectedSet.has(item.stockId)}
                                                                disabled={item.stockId <= 0}
                                                                onCheckedChange={(checked) =>
                                                                    handleToggleSelection(item.stockId, Boolean(checked))
                                                                }
                                                                aria-label={`Pilih ${item.materialNumber}`}
                                                            />
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="font-medium text-sm">
                                                                {item.materialDescription || "Tanpa deskripsi"}
                                                            </div>
                                                            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground mt-0.5">
                                                                <span className="font-mono">{item.materialNumber}</span>
                                                                {item.oldMaterialNo && <span>| {item.oldMaterialNo}</span>}
                                                                <Badge variant="outline" className="text-[10px] py-0">
                                                                    {item.category}
                                                                </Badge>
                                                                {activeMode === "audit" && item.stockId <= 0 && (
                                                                    <Badge variant="outline" className="text-[10px] py-0 border-amber-300 bg-amber-50 text-amber-800">
                                                                        Belum Ada Barcode
                                                                    </Badge>
                                                                )}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="font-medium text-sm">{item.warehouseCode}</div>
                                                            <div className="text-xs text-muted-foreground">
                                                                {item.warehouseName || "-"}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="text-right font-medium text-emerald-700 tabular-nums">
                                                            +{item.totalIn.toLocaleString("id-ID")}
                                                        </TableCell>
                                                        <TableCell className="text-right font-medium text-rose-700 tabular-nums">
                                                            -{item.totalOut.toLocaleString("id-ID")}
                                                        </TableCell>
                                                        <TableCell className="text-right font-bold tabular-nums">
                                                            {item.currentQty.toLocaleString("id-ID")}
                                                        </TableCell>
                                                        {activeMode === "audit" && (
                                                            <>
                                                                <TableCell className="text-right font-medium text-slate-600 tabular-nums">
                                                                    {(item.sapQty ?? 0).toLocaleString("id-ID")}
                                                                </TableCell>
                                                                <TableCell>
                                                                    {variance === 0 ? (
                                                                        <Badge variant="success" className="gap-1 text-[11px]">
                                                                            <CheckCircle2 className="h-3 w-3" />
                                                                            Sinkron
                                                                        </Badge>
                                                                    ) : (
                                                                        <Badge variant="warning" className="gap-1 text-[11px]">
                                                                            <AlertTriangle className="h-3 w-3" />
                                                                            {variance > 0 ? `+${variance}` : variance}
                                                                        </Badge>
                                                                    )}
                                                                </TableCell>
                                                            </>
                                                        )}
                                                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                                                            <div className="flex justify-end gap-1.5">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="outline"
                                                                    onClick={() => openDetail(item)}
                                                                    className="gap-1 h-8"
                                                                >
                                                                    <Eye className="h-3.5 w-3.5" />
                                                                    Detail
                                                                </Button>
                                                                {item.stockId > 0 ? (
                                                                    <Button asChild size="sm" variant="ghost" className="h-8">
                                                                        <Link
                                                                            href={`/stock-card/${item.stockId}`}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                        >
                                                                            Scan
                                                                        </Link>
                                                                    </Button>
                                                                ) : activeMode === "audit" && canManageAudit && item.auditStockId ? (
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        className="h-8 px-2 text-xs border-sky-200 text-sky-700 hover:bg-sky-50"
                                                                        onClick={() => handleGenerateSingleBarcode(item.auditStockId!)}
                                                                        disabled={isPending}
                                                                    >
                                                                        Buat Barcode
                                                                    </Button>
                                                                ) : null}
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                )
                                            })}

                                            {paddingBottom > 0 && (
                                                <TableRow>
                                                    <TableCell
                                                        colSpan={activeMode === "audit" ? 9 : 7}
                                                        style={{ height: `${paddingBottom}px`, padding: 0, border: 0 }}
                                                    />
                                                </TableRow>
                                            )}
                                        </>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </div>
                </CardContent>
            </Card>

            <StockCardDetailDialog
                open={detailOpen}
                onOpenChange={setDetailOpen}
                target={detailTarget}
                mode={activeMode}
                canManageAudit={canManageAudit}
                onDataChanged={() => void refreshDashboardData()}
            />

            <StockCardAuditImportDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                onImported={() => void refreshDashboardData()}
            />
        </div>
    )

    if (!canManageAudit) {
        return stockCardContent
    }

    return (
        <Tabs defaultValue="stock-card" className="space-y-6">
            <TabsList>
                <TabsTrigger value="stock-card">Stock Card &amp; Audit</TabsTrigger>
                <TabsTrigger value="tenants">Tenant &amp; User Portal (warehouse.chitraparatama.com)</TabsTrigger>
            </TabsList>
            <TabsContent value="stock-card" className="mt-0">
                {stockCardContent}
            </TabsContent>
            <TabsContent value="tenants" className="mt-0">
                <WarehouseTenantManager />
            </TabsContent>
        </Tabs>
    )
}

"use client"

import Link from "next/link"
import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { useVirtualizer } from "@tanstack/react-virtual"
import { authClient } from "@/lib/auth-client"
import { isWarehousePortalHost } from "@/lib/warehouse-host"
import type { StockCardCatalogItem, StockCardDetail, StockCardMovementHistoryItem } from "@/lib/stock-card"
import type { WarehousePortalContext } from "@/lib/warehouse-tenant"
import { formatStockCardMovementType } from "@/lib/stock-card-format"
import {
    getWarehousePortalDataAction,
    getWarehousePortalDetailAction,
    portalAdjustAuditTargetQtyAction,
    portalDeleteAuditMovementAction,
    portalGenerateAuditBarcodeAction,
    portalGenerateMissingBarcodesAction,
    portalImportAuditCsvAction,
    portalSyncAuditFromSapAction,
    portalUpdateAuditOpeningQtyAction,
} from "@/app/actions/warehouse-portal"
import {
    DEFAULT_STOCK_CARD_PRINT_LAYOUT,
    isStockCardPrintLayout,
    STOCK_CARD_PRINT_LAYOUTS,
} from "@/lib/stock-card-print"
import { StockCardAuditImportDialog } from "@/app/dashboard/stock-card/_components/stock-card-audit-import-dialog"
import { MobileMovementSheet } from "./mobile-movement-sheet"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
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
import {
    AlertTriangle,
    ArrowDownLeft,
    ArrowUpRight,
    CheckCircle2,
    DatabaseBackup,
    Download,
    Eye,
    FileSpreadsheet,
    Loader2,
    LogOut,
    Plus,
    Printer,
    QrCode,
    Scale,
    Search,
    Trash2,
    Warehouse,
} from "lucide-react"
import { toast } from "sonner"

type WarehousePortalClientProps = {
    initialContext: WarehousePortalContext
    initialItems: StockCardCatalogItem[]
}

export function WarehousePortalClient({
    initialContext,
    initialItems,
}: WarehousePortalClientProps) {
    const router = useRouter()
    const [ctx, setCtx] = useState<WarehousePortalContext>(initialContext)
    const [items, setItems] = useState<StockCardCatalogItem[]>(initialItems)
    const [search, setSearch] = useState("")
    const [warehouseFilter, setWarehouseFilter] = useState("all")
    const [categoryFilter, setCategoryFilter] = useState("all")
    const [stockState, setStockState] = useState("all")
    const [varianceFilter, setVarianceFilter] = useState("all")
    const [barcodeFilter, setBarcodeFilter] = useState("all")
    const [selectedIds, setSelectedIds] = useState<number[]>([])
    const [printLayout, setPrintLayout] = useState(DEFAULT_STOCK_CARD_PRINT_LAYOUT)

    const [movementOpen, setMovementOpen] = useState(false)
    const [movementItem, setMovementItem] = useState<StockCardCatalogItem | null>(null)
    const [movementDir, setMovementDir] = useState<"IN" | "OUT">("IN")

    const [detailOpen, setDetailOpen] = useState(false)
    const [detail, setDetail] = useState<StockCardDetail | null>(null)
    const [detailLoading, setDetailLoading] = useState(false)
    const [openingQtyInput, setOpeningQtyInput] = useState("0")
    const [targetQtyInput, setTargetQtyInput] = useState("0")
    const [adjustNote, setAdjustNote] = useState("")

    const [importOpen, setImportOpen] = useState(false)
    const [isPending, startTransition] = useTransition()

    const parentRef = useRef<HTMLDivElement>(null)

    const activeTenant = ctx.activeTenant
    const tenantRole = activeTenant?.role || "viewer"
    const canInputMovement = ctx.isGlobalAdmin || tenantRole === "auditor" || tenantRole === "admin"
    const canAdminTenant = ctx.isGlobalAdmin || tenantRole === "admin"

    const refreshData = async (tenantId?: number) => {
        try {
            const res = await getWarehousePortalDataAction(tenantId ?? activeTenant?.id)
            setCtx(res.ctx)
            setItems(res.items)
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Gagal memuat data portal")
        }
    }

    const handleTenantSwitch = (tenantIdStr: string) => {
        const nextId = Number(tenantIdStr)
        startTransition(async () => {
            setSelectedIds([])
            setWarehouseFilter("all")
            await refreshData(nextId)
        })
    }

    const handleLogout = async () => {
        await authClient.signOut()
        const isWarehouseHost =
            typeof window !== "undefined" &&
            isWarehousePortalHost(window.location.hostname)
        router.push(isWarehouseHost ? "/login" : "/warehouse-portal/login")
        router.refresh()
    }

    const handleSyncSap = () => {
        startTransition(async () => {
            try {
                const res = await portalSyncAuditFromSapAction(activeTenant?.id)
                toast.success(`Sinkronisasi Stock SAP selesai (${res.syncedCount} item)`)
                await refreshData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menarik data SAP")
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
        ).sort((a, b) => a.label.localeCompare(b.label))
    }, [items])

    const categories = useMemo(() => {
        return Array.from(new Set(items.map((item) => item.category).filter(Boolean))).sort()
    }, [items])

    const filteredData = useMemo(() => {
        const term = search.trim().toLowerCase()
        return items.filter((item) => {
            const matchesSearch =
                !term ||
                item.materialNumber.toLowerCase().includes(term) ||
                item.materialDescription?.toLowerCase().includes(term) ||
                item.oldMaterialNo?.toLowerCase().includes(term) ||
                item.warehouseCode.toLowerCase().includes(term) ||
                item.warehouseName?.toLowerCase().includes(term)

            const matchesWh = warehouseFilter === "all" || item.warehouseCode === warehouseFilter
            const matchesCat = categoryFilter === "all" || item.category === categoryFilter
            const matchesStock =
                stockState === "all" ||
                (stockState === "in-stock" && item.currentQty > 0) ||
                (stockState === "empty" && item.currentQty <= 0)

            const variance = item.variance ?? 0
            const matchesVar =
                varianceFilter === "all" ||
                (varianceFilter === "variance" && variance !== 0) ||
                (varianceFilter === "synced" && variance === 0)

            const matchesBarcode =
                barcodeFilter === "all" ||
                (barcodeFilter === "with-barcode" && item.stockId > 0) ||
                (barcodeFilter === "no-barcode" && item.stockId <= 0)

            return matchesSearch && matchesWh && matchesCat && matchesStock && matchesVar && matchesBarcode
        })
    }, [barcodeFilter, categoryFilter, items, search, stockState, varianceFilter, warehouseFilter])

    const rowVirtualizer = useVirtualizer({
        count: filteredData.length,
        getScrollElement: () => parentRef.current,
        estimateSize: () => 60,
        overscan: 8,
    })

    const virtualItems = rowVirtualizer.getVirtualItems()
    const paddingTop = virtualItems.length > 0 ? virtualItems[0].start : 0
    const paddingBottom =
        virtualItems.length > 0
            ? rowVirtualizer.getTotalSize() - virtualItems[virtualItems.length - 1].end
            : 0

    const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])
    const printableVisibleIds = useMemo(
        () => filteredData.filter((i) => i.stockId > 0).map((i) => i.stockId),
        [filteredData],
    )
    const missingBarcodeItems = useMemo(
        () => filteredData.filter((i) => i.stockId <= 0 && Boolean(i.auditStockId)),
        [filteredData],
    )
    const allVisibleSelected =
        printableVisibleIds.length > 0 && printableVisibleIds.every((id) => selectedSet.has(id))

    const handleGenerateSingleBarcode = (auditStockId: number) => {
        startTransition(async () => {
            try {
                const res = await portalGenerateAuditBarcodeAction(auditStockId, activeTenant?.id)
                if (!res.success || !res.stockId) {
                    toast.error(res.error || "Gagal membuat barcode")
                    return
                }
                toast.success(`Barcode berhasil dibuat (#${res.stockId})`)
                if (detailOpen && detail?.auditStockId === auditStockId) {
                    const updated = await getWarehousePortalDetailAction(auditStockId, activeTenant?.id)
                    setDetail(updated)
                }
                await refreshData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal membuat barcode")
            }
        })
    }

    const handleGenerateMissingBarcodes = () => {
        const auditStockIds = missingBarcodeItems
            .map((item) => item.auditStockId)
            .filter((id): id is number => Boolean(id && id > 0))
        if (auditStockIds.length === 0) return

        startTransition(async () => {
            try {
                const res = await portalGenerateMissingBarcodesAction({
                    warehouseCode: warehouseFilter !== "all" ? warehouseFilter : undefined,
                    auditStockIds,
                    tenantId: activeTenant?.id,
                })
                if (!res.success) {
                    toast.error("Gagal membuat barcode massal")
                    return
                }
                if (res.processedCount === 0) {
                    toast.warning("Tidak ada barcode yang dibuat (pastikan warehouse terdaftar di master)")
                } else {
                    toast.success(`Berhasil membuat ${res.processedCount} barcode baru`)
                }
                await refreshData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal membuat barcode massal")
            }
        })
    }

    const openMovementModal = (item: StockCardCatalogItem | null, dir: "IN" | "OUT") => {
        setMovementItem(item)
        setMovementDir(dir)
        setMovementOpen(true)
    }

    const openDetailModal = async (item: StockCardCatalogItem) => {
        if (!item.auditStockId) return
        setDetailOpen(true)
        setDetailLoading(true)
        try {
            const res = await getWarehousePortalDetailAction(item.auditStockId, activeTenant?.id)
            setDetail(res)
            if (res) {
                setOpeningQtyInput(String(res.openingQty ?? 0))
                setTargetQtyInput(String(res.sapQty ?? res.currentQty ?? 0))
            }
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Gagal memuat detail")
        } finally {
            setDetailLoading(false)
        }
    }

    const handleSaveOpeningQty = () => {
        if (!detail?.auditStockId) return
        startTransition(async () => {
            try {
                const res = await portalUpdateAuditOpeningQtyAction(
                    detail.auditStockId!,
                    Number(openingQtyInput),
                    activeTenant?.id,
                )
                if (!res.success) {
                    toast.error(res.error || "Gagal menyimpan")
                    return
                }
                toast.success("Saldo awal diperbarui")
                const updated = await getWarehousePortalDetailAction(detail.auditStockId!, activeTenant?.id)
                setDetail(updated)
                await refreshData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menyimpan")
            }
        })
    }

    const handleAdjustQty = () => {
        if (!detail?.auditStockId) return
        startTransition(async () => {
            try {
                const res = await portalAdjustAuditTargetQtyAction(
                    detail.auditStockId!,
                    Number(targetQtyInput),
                    adjustNote,
                    activeTenant?.id,
                )
                if (!res.success) {
                    toast.error(res.error || "Gagal menyesuaikan qty")
                    return
                }
                toast.success("Qty akhir disesuaikan & tercatat di log")
                setAdjustNote("")
                const updated = await getWarehousePortalDetailAction(detail.auditStockId!, activeTenant?.id)
                setDetail(updated)
                await refreshData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menyesuaikan qty")
            }
        })
    }

    const handleDeleteMovement = (movementId: number) => {
        if (!detail?.auditStockId) return
        startTransition(async () => {
            try {
                await portalDeleteAuditMovementAction(movementId, activeTenant?.id)
                toast.success("Baris history dihapus")
                const updated = await getWarehousePortalDetailAction(detail.auditStockId!, activeTenant?.id)
                setDetail(updated)
                await refreshData()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal menghapus baris")
            }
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
            "tenant_code",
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
            const s = String(val ?? "")
            return s.includes(",") || s.includes('"') || s.includes("\n") ? `"${s.replace(/"/g, '""')}"` : s
        }
        const lines = [
            headers.join(","),
            ...filteredData.map((i) =>
                [
                    activeTenant?.code || "",
                    i.stockId || "",
                    i.category,
                    i.materialNumber,
                    i.oldMaterialNo || "",
                    i.materialDescription || "",
                    i.warehouseCode,
                    i.warehouseName || "",
                    i.openingQty ?? 0,
                    i.totalIn,
                    i.totalOut,
                    i.currentQty,
                    i.sapQty ?? 0,
                    i.variance ?? 0,
                ]
                    .map(escapeCsv)
                    .join(","),
            ),
        ]
        const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = `warehouse-stock-card-${activeTenant?.code || "portal"}-${new Date().toISOString().slice(0, 10)}.csv`
        a.click()
        URL.revokeObjectURL(url)
    }

    const renderHistoryTable = (rows: StockCardMovementHistoryItem[], emptyText: string) => (
        <div className="rounded-md border overflow-x-auto">
            <Table>
                <TableHeader>
                    <TableRow>
                        <TableHead>Tanggal</TableHead>
                        <TableHead>Tipe</TableHead>
                        <TableHead>Referensi</TableHead>
                        <TableHead>Catatan</TableHead>
                        <TableHead className="text-right">Qty</TableHead>
                        {canAdminTenant && <TableHead className="w-12 text-right">Hapus</TableHead>}
                    </TableRow>
                </TableHeader>
                <TableBody>
                    {rows.length === 0 ? (
                        <TableRow>
                            <TableCell colSpan={canAdminTenant ? 6 : 5} className="h-20 text-center text-muted-foreground">
                                {emptyText}
                            </TableCell>
                        </TableRow>
                    ) : (
                        rows.map((mv) => (
                            <TableRow key={mv.id}>
                                <TableCell className="whitespace-nowrap text-xs">{mv.movementDate || "-"}</TableCell>
                                <TableCell>
                                    <Badge variant="outline" className="text-xs">
                                        {formatStockCardMovementType(mv.type, mv.direction)}
                                    </Badge>
                                </TableCell>
                                <TableCell className="font-mono text-xs">{mv.referenceNumber || "-"}</TableCell>
                                <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground">
                                    {mv.notes || "-"}
                                </TableCell>
                                <TableCell className="text-right font-semibold tabular-nums">
                                    {mv.direction === "IN" ? "+" : "-"}
                                    {mv.quantity.toLocaleString("id-ID")}
                                </TableCell>
                                {canAdminTenant && (
                                    <TableCell className="text-right">
                                        <Button
                                            type="button"
                                            size="icon"
                                            variant="ghost"
                                            className="h-7 w-7 text-destructive"
                                            onClick={() => handleDeleteMovement(mv.id)}
                                            disabled={isPending}
                                        >
                                            <Trash2 className="h-3.5 w-3.5" />
                                        </Button>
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
        <div className="min-h-screen bg-slate-50">
            <header className="sticky top-0 z-30 border-b bg-slate-900 text-white shadow-sm">
                <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between lg:px-8">
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-400">
                            <Warehouse className="h-5 w-5" />
                        </div>
                        <div>
                            <div className="flex flex-wrap items-center gap-2">
                                <h1 className="text-base font-bold sm:text-lg">Warehouse Stock Card</h1>
                                <Badge className="bg-emerald-500/20 text-emerald-300 border-emerald-500/30 uppercase text-[10px]">
                                    {tenantRole}
                                </Badge>
                            </div>
                            <p className="text-xs text-slate-400">
                                {ctx.userName} ({ctx.userEmail})
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {ctx.tenants.length > 1 ? (
                            <Select
                                value={String(activeTenant?.id || "")}
                                onValueChange={handleTenantSwitch}
                            >
                                <SelectTrigger className="h-9 w-[220px] border-slate-700 bg-slate-800 text-white text-xs">
                                    <SelectValue placeholder="Pilih Tenant" />
                                </SelectTrigger>
                                <SelectContent>
                                    {ctx.tenants.map((t) => (
                                        <SelectItem key={t.id} value={String(t.id)}>
                                            {t.name} ({t.code})
                                        </SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                        ) : activeTenant ? (
                            <Badge variant="outline" className="border-slate-700 text-slate-200">
                                Tenant: {activeTenant.name}
                            </Badge>
                        ) : null}

                        <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={handleLogout}
                            className="text-slate-300 hover:bg-slate-800 hover:text-white gap-1.5"
                        >
                            <LogOut className="h-4 w-4" />
                            Keluar
                        </Button>
                    </div>
                </div>
            </header>

            <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 lg:px-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap gap-2">
                        {canInputMovement && (
                            <>
                                <Button
                                    type="button"
                                    onClick={() => openMovementModal(null, "IN")}
                                    className="bg-emerald-600 hover:bg-emerald-700 gap-1.5"
                                >
                                    <Plus className="h-4 w-4" />
                                    Input Barang Masuk
                                </Button>
                                <Button
                                    type="button"
                                    onClick={() => openMovementModal(null, "OUT")}
                                    className="bg-rose-600 hover:bg-rose-700 gap-1.5"
                                >
                                    <ArrowUpRight className="h-4 w-4" />
                                    Input Barang Keluar
                                </Button>
                            </>
                        )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {canInputMovement && missingBarcodeItems.length > 0 && (
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={handleGenerateMissingBarcodes}
                                disabled={isPending}
                                className="gap-1.5 bg-white border-sky-200 text-sky-700 hover:bg-sky-50"
                            >
                                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <QrCode className="h-4 w-4" />}
                                Buat Barcode ({missingBarcodeItems.length})
                            </Button>
                        )}
                        {canAdminTenant && (
                            <>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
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
                                    size="sm"
                                    onClick={() => setImportOpen(true)}
                                    className="gap-1.5 bg-white"
                                >
                                    <FileSpreadsheet className="h-4 w-4" />
                                    Import CSV
                                </Button>
                            </>
                        )}
                        <Button type="button" variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5 bg-white">
                            <Download className="h-4 w-4" />
                            Export CSV
                        </Button>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Total Item</div>
                            <div className="mt-1 text-2xl font-bold">{items.length.toLocaleString("id-ID")}</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Warehouse</div>
                            <div className="mt-1 text-2xl font-bold">{warehouses.length}</div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Selisih SAP</div>
                            <div className="mt-1 text-2xl font-bold text-amber-700">
                                {items.filter((i) => (i.variance ?? 0) !== 0).length}
                            </div>
                        </CardContent>
                    </Card>
                    <Card>
                        <CardContent className="p-4">
                            <div className="text-xs text-muted-foreground">Siap Cetak</div>
                            <div className="mt-1 text-2xl font-bold text-emerald-700">{selectedIds.length}</div>
                        </CardContent>
                    </Card>
                </div>

                <Card>
                    <CardContent className="space-y-4 p-4">
                        <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
                            <div className="flex flex-1 flex-wrap gap-2">
                                <div className="relative min-w-[220px] flex-1">
                                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                                    <Input
                                        value={search}
                                        onChange={(e) => setSearch(e.target.value)}
                                        placeholder="Cari material, produk, atau warehouse..."
                                        className="pl-9"
                                    />
                                </div>
                                <Select value={warehouseFilter} onValueChange={setWarehouseFilter}>
                                    <SelectTrigger className="w-full sm:w-[200px]">
                                        <SelectValue placeholder="Warehouse" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Semua Warehouse</SelectItem>
                                        {warehouses.map((w) => (
                                            <SelectItem key={w.warehouseCode} value={w.warehouseCode}>
                                                {w.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                                    <SelectTrigger className="w-full sm:w-[160px]">
                                        <SelectValue placeholder="Category" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Semua Category</SelectItem>
                                        {categories.map((c) => (
                                            <SelectItem key={c} value={c}>
                                                {c}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Select value={stockState} onValueChange={setStockState}>
                                    <SelectTrigger className="w-full sm:w-[140px]">
                                        <SelectValue placeholder="Stok" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Semua Stok</SelectItem>
                                        <SelectItem value="in-stock">Ada Stok</SelectItem>
                                        <SelectItem value="empty">Kosong / 0</SelectItem>
                                    </SelectContent>
                                </Select>
                                <Select value={varianceFilter} onValueChange={setVarianceFilter}>
                                    <SelectTrigger className="w-full sm:w-[150px]">
                                        <SelectValue placeholder="Status" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Semua Status</SelectItem>
                                        <SelectItem value="variance">Ada Selisih</SelectItem>
                                        <SelectItem value="synced">Sinkron</SelectItem>
                                    </SelectContent>
                                </Select>
                                <Select value={barcodeFilter} onValueChange={setBarcodeFilter}>
                                    <SelectTrigger className="w-full sm:w-[175px]">
                                        <SelectValue placeholder="Status Barcode" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">Semua Barcode</SelectItem>
                                        <SelectItem value="with-barcode">Sudah Ada Barcode</SelectItem>
                                        <SelectItem value="no-barcode">Belum Ada Barcode</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                                <Select
                                    value={printLayout}
                                    onValueChange={(v) => isStockCardPrintLayout(v) && setPrintLayout(v)}
                                >
                                    <SelectTrigger className="w-[190px]">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {STOCK_CARD_PRINT_LAYOUTS.map((l) => (
                                            <SelectItem key={l.value} value={l.value}>
                                                {l.label}
                                            </SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button type="button" size="sm" onClick={handlePrint} disabled={!selectedIds.length}>
                                    <Printer className="mr-1.5 h-4 w-4" />
                                    Cetak ({selectedIds.length})
                                </Button>
                            </div>
                        </div>

                        {/* Mobile Card List */}
                        <div className="space-y-3 md:hidden">
                            {filteredData.length === 0 ? (
                                <div className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                                    Tidak ada data Stock Card untuk tenant ini.
                                </div>
                            ) : (
                                filteredData.slice(0, 100).map((item) => (
                                    <div
                                        key={`m-${item.auditStockId || item.stockId}`}
                                        className="rounded-2xl border bg-white p-4 shadow-sm space-y-3"
                                    >
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <div className="font-semibold text-sm">
                                                    {item.materialDescription || item.materialNumber}
                                                </div>
                                                <div className="text-xs text-muted-foreground mt-0.5">
                                                    {item.materialNumber} &bull; {item.warehouseCode}
                                                    {item.warehouseName ? ` (${item.warehouseName})` : ""}
                                                </div>
                                                <div className="mt-1">
                                                    {item.stockId > 0 ? (
                                                        <Badge variant="outline" className="text-[10px] py-0 font-mono">
                                                            Barcode #{item.stockId}
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="outline" className="text-[10px] py-0 border-amber-300 bg-amber-50 text-amber-800">
                                                            Belum Ada Barcode
                                                        </Badge>
                                                    )}
                                                </div>
                                            </div>
                                            {(item.variance ?? 0) === 0 ? (
                                                <Badge variant="success" className="text-[10px]">Sinkron</Badge>
                                            ) : (
                                                <Badge variant="warning" className="text-[10px]">
                                                    Selisih {(item.variance ?? 0) > 0 ? `+${item.variance}` : item.variance}
                                                </Badge>
                                            )}
                                        </div>

                                        <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-center">
                                            <div>
                                                <div className="text-[10px] text-emerald-700 uppercase">Masuk</div>
                                                <div className="font-bold text-emerald-800">+{item.totalIn}</div>
                                            </div>
                                            <div>
                                                <div className="text-[10px] text-rose-700 uppercase">Keluar</div>
                                                <div className="font-bold text-rose-800">-{item.totalOut}</div>
                                            </div>
                                            <div>
                                                <div className="text-[10px] text-blue-700 uppercase">Qty Saat Ini</div>
                                                <div className="font-bold text-blue-900">{item.currentQty}</div>
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap gap-2">
                                            {canInputMovement && (
                                                <>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="flex-1 bg-emerald-600 hover:bg-emerald-700 h-10"
                                                        onClick={() => openMovementModal(item, "IN")}
                                                    >
                                                        + Masuk
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        size="sm"
                                                        className="flex-1 bg-rose-600 hover:bg-rose-700 h-10"
                                                        onClick={() => openMovementModal(item, "OUT")}
                                                    >
                                                        - Keluar
                                                    </Button>
                                                </>
                                            )}
                                            <Button
                                                type="button"
                                                size="sm"
                                                variant="outline"
                                                className="h-10"
                                                onClick={() => void openDetailModal(item)}
                                            >
                                                <Eye className="h-4 w-4" />
                                            </Button>
                                            {item.stockId > 0 ? (
                                                <Button asChild size="sm" variant="outline" className="h-10">
                                                    <Link href={`/stock-card/${item.stockId}`} target="_blank">
                                                        <QrCode className="h-4 w-4" />
                                                    </Link>
                                                </Button>
                                            ) : canInputMovement && item.auditStockId ? (
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="outline"
                                                    className="h-10 gap-1 border-sky-200 text-sky-700 hover:bg-sky-50"
                                                    onClick={() => handleGenerateSingleBarcode(item.auditStockId!)}
                                                    disabled={isPending}
                                                >
                                                    <QrCode className="h-4 w-4" />
                                                    Buat Barcode
                                                </Button>
                                            ) : null}
                                        </div>
                                    </div>
                                ))
                            )}
                        </div>

                        {/* Desktop Virtualized Table */}
                        <div className="hidden md:block rounded-md border bg-card overflow-hidden">
                            <div
                                ref={parentRef}
                                className="h-[600px] overflow-auto relative scrollbar-thin scrollbar-thumb-accent"
                            >
                                <Table>
                                    <TableHeader className="sticky top-0 z-10 bg-card shadow-sm">
                                        <TableRow>
                                            <TableHead className="w-10">
                                                <Checkbox
                                                    checked={allVisibleSelected}
                                                    onCheckedChange={(checked) => {
                                                        if (checked) {
                                                            setSelectedIds((prev) =>
                                                                Array.from(new Set([...prev, ...printableVisibleIds])),
                                                            )
                                                        } else {
                                                            const vSet = new Set(printableVisibleIds)
                                                            setSelectedIds((prev) => prev.filter((id) => !vSet.has(id)))
                                                        }
                                                    }}
                                                />
                                            </TableHead>
                                            <TableHead>Material &amp; Produk</TableHead>
                                            <TableHead>Nama Warehouse</TableHead>
                                            <TableHead className="text-right">Total Masuk</TableHead>
                                            <TableHead className="text-right">Total Keluar</TableHead>
                                            <TableHead className="text-right">Qty Saat Ini</TableHead>
                                            <TableHead className="text-right">Qty SAP</TableHead>
                                            <TableHead>Status</TableHead>
                                            <TableHead className="text-right w-[230px]">Aksi</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {filteredData.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={9} className="h-32 text-center text-muted-foreground">
                                                    Tidak ada data Stock Card untuk tenant ini.
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            <>
                                                {paddingTop > 0 && (
                                                    <TableRow>
                                                        <TableCell colSpan={9} style={{ height: `${paddingTop}px`, padding: 0, border: 0 }} />
                                                    </TableRow>
                                                )}
                                                {virtualItems.map((vRow) => {
                                                    const item = filteredData[vRow.index]
                                                    const variance = item.variance ?? 0
                                                    return (
                                                        <TableRow key={`d-${item.auditStockId || item.stockId}`}>
                                                            <TableCell>
                                                                <Checkbox
                                                                    checked={item.stockId > 0 && selectedSet.has(item.stockId)}
                                                                    disabled={item.stockId <= 0}
                                                                    onCheckedChange={(checked) => {
                                                                        if (item.stockId <= 0) return
                                                                        setSelectedIds((prev) =>
                                                                            checked
                                                                                ? prev.includes(item.stockId)
                                                                                    ? prev
                                                                                    : [...prev, item.stockId]
                                                                                : prev.filter((id) => id !== item.stockId),
                                                                        )
                                                                    }}
                                                                />
                                                            </TableCell>
                                                            <TableCell>
                                                                <div className="font-medium text-sm">
                                                                    {item.materialDescription || "Tanpa deskripsi"}
                                                                </div>
                                                                <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground font-mono">
                                                                    <span>{item.materialNumber}</span>
                                                                    {item.stockId > 0 ? (
                                                                        <span className="text-[10px] text-emerald-700">
                                                                            &bull; QR #{item.stockId}
                                                                        </span>
                                                                    ) : (
                                                                        <span className="font-sans text-[10px] font-medium text-amber-700">
                                                                            &bull; Belum Ada Barcode
                                                                        </span>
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
                                                            <TableCell className="text-right text-slate-600 tabular-nums">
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
                                                            <TableCell className="text-right">
                                                                <div className="flex justify-end gap-1">
                                                                    {canInputMovement && (
                                                                        <>
                                                                            <Button
                                                                                type="button"
                                                                                size="sm"
                                                                                variant="outline"
                                                                                className="h-7 px-2 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                                                                                onClick={() => openMovementModal(item, "IN")}
                                                                            >
                                                                                +In
                                                                            </Button>
                                                                            <Button
                                                                                type="button"
                                                                                size="sm"
                                                                                variant="outline"
                                                                                className="h-7 px-2 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                                                                                onClick={() => openMovementModal(item, "OUT")}
                                                                            >
                                                                                -Out
                                                                            </Button>
                                                                        </>
                                                                    )}
                                                                    <Button
                                                                        type="button"
                                                                        size="sm"
                                                                        variant="outline"
                                                                        className="h-7 px-2 text-xs"
                                                                        onClick={() => void openDetailModal(item)}
                                                                    >
                                                                        Detail
                                                                    </Button>
                                                                    {item.stockId > 0 ? (
                                                                        <Button asChild size="sm" variant="ghost" className="h-7 px-2 text-xs">
                                                                            <Link href={`/stock-card/${item.stockId}`} target="_blank">
                                                                                Scan
                                                                            </Link>
                                                                        </Button>
                                                                    ) : canInputMovement && item.auditStockId ? (
                                                                        <Button
                                                                            type="button"
                                                                            size="sm"
                                                                            variant="outline"
                                                                            className="h-7 px-2 text-xs border-sky-200 text-sky-700 hover:bg-sky-50"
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
                                                        <TableCell colSpan={9} style={{ height: `${paddingBottom}px`, padding: 0, border: 0 }} />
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
            </main>

            <MobileMovementSheet
                open={movementOpen}
                onOpenChange={setMovementOpen}
                items={items}
                initialItem={movementItem}
                initialDirection={movementDir}
                tenantId={activeTenant?.id}
                onSuccess={() => void refreshData()}
            />

            <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
                <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                        {detail && (
                            <div className="flex flex-wrap items-center gap-2">
                                <Badge>Mode Audit</Badge>
                                <Badge variant="outline">
                                    {detail.stockId > 0 ? `Barcode #${detail.stockId}` : "Belum Ada Barcode"}
                                </Badge>
                                {detail.stockId <= 0 && canInputMovement && detail.auditStockId && (
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-7 gap-1.5 border-sky-200 text-sky-700 hover:bg-sky-50"
                                        onClick={() => handleGenerateSingleBarcode(detail.auditStockId!)}
                                        disabled={isPending}
                                    >
                                        <QrCode className="h-3.5 w-3.5" />
                                        Buat Barcode
                                    </Button>
                                )}
                            </div>
                        )}
                        <DialogTitle>{detail?.materialDescription || "Detail Stock Card"}</DialogTitle>
                        <DialogDescription>
                            {detail
                                ? `${detail.materialNumber} • Warehouse ${detail.warehouseCode}${detail.warehouseName ? ` - ${detail.warehouseName}` : ""}`
                                : "Memuat detail..."}
                        </DialogDescription>
                    </DialogHeader>

                    {detailLoading ? (
                        <div className="flex h-40 items-center justify-center">
                            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                        </div>
                    ) : detail ? (
                        <div className="space-y-4">
                            <div className="grid gap-3 sm:grid-cols-4">
                                <div className="rounded-lg border bg-muted/30 p-3">
                                    <div className="text-xs text-muted-foreground">Nama Warehouse</div>
                                    <div className="mt-1 font-semibold">
                                        {detail.warehouseCode}
                                        {detail.warehouseName ? ` - ${detail.warehouseName}` : ""}
                                    </div>
                                </div>
                                <div className="rounded-lg border bg-emerald-50/60 p-3">
                                    <div className="text-xs text-emerald-700">Total Barang Masuk</div>
                                    <div className="mt-1 text-xl font-bold text-emerald-900">+{detail.totalIn}</div>
                                </div>
                                <div className="rounded-lg border bg-rose-50/60 p-3">
                                    <div className="text-xs text-rose-700">Total Barang Keluar</div>
                                    <div className="mt-1 text-xl font-bold text-rose-900">-{detail.totalOut}</div>
                                </div>
                                <div className="rounded-lg border bg-blue-50/60 p-3">
                                    <div className="text-xs text-blue-700">Qty Saat Ini</div>
                                    <div className="mt-1 text-xl font-bold text-blue-900">{detail.currentQty}</div>
                                </div>
                            </div>

                            {canAdminTenant && (
                                <div className="grid gap-3 rounded-lg border bg-slate-50 p-4 md:grid-cols-2">
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Edit Saldo Awal</Label>
                                        <div className="flex gap-2">
                                            <Input
                                                type="number"
                                                value={openingQtyInput}
                                                onChange={(e) => setOpeningQtyInput(e.target.value)}
                                                className="bg-white"
                                            />
                                            <Button type="button" variant="outline" onClick={handleSaveOpeningQty} disabled={isPending}>
                                                Simpan
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="space-y-1.5">
                                        <Label className="text-xs">Sesuaikan Qty Akhir</Label>
                                        <div className="flex gap-2">
                                            <Input
                                                type="number"
                                                value={targetQtyInput}
                                                onChange={(e) => setTargetQtyInput(e.target.value)}
                                                className="w-24 bg-white"
                                            />
                                            <Input
                                                value={adjustNote}
                                                onChange={(e) => setAdjustNote(e.target.value)}
                                                placeholder="Catatan..."
                                                className="flex-1 bg-white"
                                            />
                                            <Button type="button" onClick={handleAdjustQty} disabled={isPending} className="gap-1">
                                                <Scale className="h-4 w-4" />
                                                Sesuaikan
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            <Tabs defaultValue="in">
                                <TabsList className="grid w-full grid-cols-2">
                                    <TabsTrigger value="in" className="gap-1.5">
                                        <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
                                        History Masuk ({detail.inHistory.length})
                                    </TabsTrigger>
                                    <TabsTrigger value="out" className="gap-1.5">
                                        <ArrowUpRight className="h-4 w-4 text-rose-600" />
                                        History Keluar ({detail.outHistory.length})
                                    </TabsTrigger>
                                </TabsList>
                                <TabsContent value="in" className="mt-3">
                                    {renderHistoryTable(detail.inHistory, "Belum ada history barang masuk.")}
                                </TabsContent>
                                <TabsContent value="out" className="mt-3">
                                    {renderHistoryTable(detail.outHistory, "Belum ada history barang keluar.")}
                                </TabsContent>
                            </Tabs>
                        </div>
                    ) : null}
                </DialogContent>
            </Dialog>

            <StockCardAuditImportDialog
                open={importOpen}
                onOpenChange={setImportOpen}
                onImported={() => void refreshData()}
                onImportRows={(rows) => portalImportAuditCsvAction(rows, activeTenant?.id)}
            />
        </div>
    )
}

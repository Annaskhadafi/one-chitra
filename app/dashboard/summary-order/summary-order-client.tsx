"use client"

import { Fragment, useMemo, useState, useTransition } from "react"
import * as XLSX from "xlsx"
import type { DateRange } from "react-day-picker"
import type { SummaryOrderRow } from "@/lib/types"
import { resolveUploadDocumentUrl } from "@/lib/upload-url"
import { ScoreCard } from "@/components/score-card"
import { getDelivery } from "@/app/actions/delivery"
import { getSalesOrder } from "@/app/actions/sales-order"
import { DataTableFacetedFilter } from "@/app/dashboard/billing/_components/data-table-faceted-filter"
import { SalesOrderDetail } from "@/app/dashboard/sales-orders/_components/sales-order-detail"
import { DeliveryPreview } from "@/app/dashboard/deliveries/_components/delivery-preview"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import {
    DropdownMenu,
    DropdownMenuCheckboxItem,
    DropdownMenuContent,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import {
    Calendar as CalendarIcon,
    ChevronLeft,
    ChevronRight,
    ChevronsDownUp,
    ChevronsLeft,
    ChevronsRight,
    Columns3,
    DollarSign,
    Download,
    ExternalLink,
    FileCheck2,
    FileSearch,
    FileText,
    Filter,
    Search,
    ShoppingCart,
    Truck,
    X,
} from "lucide-react"

type SortField =
    | "latestActivityDate"
    | "datePo"
    | "customerName"
    | "grandTotal"
    | "dateDelivery"
    | "statusDelivery"

type SortDirection = "asc" | "desc"

type ColumnKey =
    | "soPo"
    | "dateSales"
    | "customer"
    | "grandTotal"
    | "delivery"
    | "statusDelivery"
    | "invoice"
    | "documents"

const COLUMN_LABELS: Record<ColumnKey, string> = {
    soPo: "SO / PO",
    dateSales: "Tanggal & Sales",
    customer: "Customer",
    grandTotal: "Grand Total",
    delivery: "Delivery & DO SAP",
    statusDelivery: "Status Delivery",
    invoice: "Invoice",
    documents: "Dokumen",
}

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const

function formatDate(value: Date | string | null) {
    if (!value) return "-"
    const date = value instanceof Date ? value : new Date(value)
    if (Number.isNaN(date.getTime())) return "-"
    return date.toLocaleDateString("id-ID")
}

function formatCurrency(value: number) {
    return new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
    }).format(value)
}

function getInvoiceStatus(row: SummaryOrderRow) {
    return row.invoiceNo && row.invoiceNo.trim() !== "" ? "Sudah Invoice" : "Belum Invoice"
}

function statusVariant(status: string | null) {
    const normalized = (status ?? "").toLowerCase()
    if (normalized === "delivered" || normalized === "completed") return "default"
    if (normalized === "cancelled") return "destructive"
    return "secondary"
}

function dedupeOptions(values: Array<string | null | undefined>) {
    return Array.from(new Set(values.filter((value): value is string => Boolean(value && value.trim())))).sort((a, b) => a.localeCompare(b))
}

function getRowDate(row: SummaryOrderRow) {
    return row.latestActivityDate ?? row.dateDelivery ?? row.datePo ?? null
}

function toTimestamp(value: Date | string | null | undefined) {
    if (!value) return 0
    const time = new Date(value).getTime()
    return Number.isNaN(time) ? 0 : time
}

function buildExportRows(rows: SummaryOrderRow[]) {
    return rows.map((row, index) => ({
        No: index + 1,
        "No SO": row.soNumber ?? "",
        "No. PO": row.poNo ?? "",
        "Date PO": formatDate(row.datePo),
        "PIC Sales": row.picSales ?? "",
        "Cat. PO": row.categoryPo ?? "",
        "Grand Total": row.grandTotal,
        Remark: row.remark ?? "",
        "Customer Name": row.customerName ?? "",
        "Delivery Count": row.deliveryCount,
        "Delivery No.": row.deliveryNoSummary ?? "",
        "DO SAP": row.doSapSummary ?? "",
        "Date Delivery": formatDate(row.dateDelivery),
        "Status Delivery": row.statusDelivery ?? "",
        "Status Invoice": getInvoiceStatus(row),
        "Invoice No": row.invoiceNo ?? "",
        "Qty Order": row.totalOrderedQty,
        "Qty Delivery": row.totalDeliveredQty,
        "Detail Product": row.details.map((detail) => detail.materialDescription || detail.materialNumber || "Product").join(" | "),
        "Material No": row.details.map((detail) => detail.materialNumber || "-").join(" | "),
        "Qty Order Detail": row.details.map((detail) => detail.orderedQty ?? "-").join(" | "),
        "Qty Delivery Detail": row.details.map((detail) => detail.deliveredQty ?? "-").join(" | "),
    }))
}

function InfoBox({
    label,
    value,
    mono = false,
}: {
    label: string
    value: string
    mono?: boolean
}) {
    return (
        <div className="rounded-lg bg-background p-2">
            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
            <p className={mono ? "truncate font-mono text-sm" : "truncate text-sm"} title={value}>
                {value}
            </p>
        </div>
    )
}

function SummaryDetailsSection({
    row,
    onPreviewDelivery,
}: {
    row: SummaryOrderRow
    onPreviewDelivery?: (deliveryId: number) => void
}) {
    const [detailSearch, setDetailSearch] = useState("")

    const filteredDetails = useMemo(() => {
        const term = detailSearch.trim().toLowerCase()
        if (!term) return row.details
        return row.details.filter(
            (detail) =>
                detail.materialDescription?.toLowerCase().includes(term) ||
                detail.materialNumber?.toLowerCase().includes(term),
        )
    }, [detailSearch, row.details])

    return (
        <div className="space-y-3 rounded-2xl border bg-background/90 p-3 sm:p-4">
            {row.deliveries.length > 1 && onPreviewDelivery ? (
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border bg-muted/30 px-3 py-2">
                    <span className="mr-1 text-xs font-medium text-muted-foreground">
                        Riwayat Delivery ({row.deliveries.length}):
                    </span>
                    {row.deliveries.map((del) => (
                        <button
                            key={del.deliveryId}
                            type="button"
                            onClick={() => onPreviewDelivery(del.deliveryId)}
                            className="inline-flex items-center gap-1 rounded-md border bg-background px-2 py-0.5 font-mono text-xs text-blue-600 transition-colors hover:bg-blue-50"
                        >
                            {del.deliveryNo || `#${del.deliveryId}`}
                            {del.doSap ? <span className="text-muted-foreground">({del.doSap})</span> : null}
                        </button>
                    ))}
                </div>
            ) : null}

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold">Detail Product</p>
                    <Badge variant="outline" className="tabular-nums">
                        {filteredDetails.length === row.details.length
                            ? `${row.details.length} item`
                            : `${filteredDetails.length} / ${row.details.length} item`}
                    </Badge>
                </div>
                {row.details.length > 6 ? (
                    <div className="relative w-full sm:w-64">
                        <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={detailSearch}
                            onChange={(e) => setDetailSearch(e.target.value)}
                            placeholder="Filter item produk..."
                            className="h-8 rounded-lg pl-8 text-xs"
                        />
                    </div>
                ) : null}
            </div>

            <div className="max-h-[280px] overflow-auto rounded-xl border">
                <Table>
                    <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur">
                        <TableRow>
                            <TableHead className="w-[52px]">No</TableHead>
                            <TableHead>Product</TableHead>
                            <TableHead className="w-[150px]">Material No</TableHead>
                            <TableHead className="w-[100px] text-right">Qty Order</TableHead>
                            <TableHead className="w-[110px] text-right">Qty Delivery</TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {filteredDetails.length > 0 ? (
                            filteredDetails.map((detail, detailIndex) => (
                                <TableRow key={`${row.rowId}-detail-${detail.salesOrderItemId ?? detailIndex}`}>
                                    <TableCell className="tabular-nums text-muted-foreground">{detailIndex + 1}</TableCell>
                                    <TableCell className="max-w-[340px] truncate" title={detail.materialDescription || "Produk"}>
                                        {detail.materialDescription || "Produk"}
                                    </TableCell>
                                    <TableCell className="font-mono text-xs">{detail.materialNumber || "-"}</TableCell>
                                    <TableCell className="text-right tabular-nums">{detail.orderedQty ?? "-"}</TableCell>
                                    <TableCell className="text-right tabular-nums">{detail.deliveredQty ?? "-"}</TableCell>
                                </TableRow>
                            ))
                        ) : (
                            <TableRow>
                                <TableCell colSpan={5} className="h-20 text-center text-sm text-muted-foreground">
                                    {row.details.length > 0 ? "Tidak ada item produk yang cocok." : "Tidak ada detail product."}
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    )
}

function PaginationBar({
    pageIndex,
    pageSize,
    totalItems,
    totalPages,
    onPageChange,
    onPageSizeChange,
}: {
    pageIndex: number
    pageSize: number
    totalItems: number
    totalPages: number
    onPageChange: (nextPage: number) => void
    onPageSizeChange: (nextSize: number) => void
}) {
    const startItem = totalItems === 0 ? 0 : pageIndex * pageSize + 1
    const endItem = Math.min(totalItems, (pageIndex + 1) * pageSize)

    return (
        <div className="flex flex-col gap-3 border-t bg-muted/20 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground tabular-nums">
                Menampilkan <span className="font-medium text-foreground">{startItem}</span>–
                <span className="font-medium text-foreground">{endItem}</span> dari{" "}
                <span className="font-medium text-foreground">{totalItems}</span> PO
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Baris:</span>
                    <Select
                        value={String(pageSize)}
                        onValueChange={(value) => onPageSizeChange(Number(value))}
                    >
                        <SelectTrigger className="h-8 w-[74px] rounded-lg bg-background text-xs">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent align="end">
                            {PAGE_SIZE_OPTIONS.map((size) => (
                                <SelectItem key={size} value={String(size)}>
                                    {size}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                <div className="flex items-center gap-1">
                    <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        onClick={() => onPageChange(0)}
                        disabled={pageIndex === 0}
                        aria-label="Halaman pertama"
                    >
                        <ChevronsLeft className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        onClick={() => onPageChange(Math.max(0, pageIndex - 1))}
                        disabled={pageIndex === 0}
                        aria-label="Halaman sebelumnya"
                    >
                        <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <span className="min-w-[84px] text-center text-xs font-medium tabular-nums">
                        Hal {totalItems === 0 ? 0 : pageIndex + 1} / {totalPages}
                    </span>
                    <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        onClick={() => onPageChange(Math.min(totalPages - 1, pageIndex + 1))}
                        disabled={pageIndex >= totalPages - 1}
                        aria-label="Halaman berikutnya"
                    >
                        <ChevronRight className="h-4 w-4" />
                    </Button>
                    <Button
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-lg"
                        onClick={() => onPageChange(Math.max(0, totalPages - 1))}
                        disabled={pageIndex >= totalPages - 1}
                        aria-label="Halaman terakhir"
                    >
                        <ChevronsRight className="h-4 w-4" />
                    </Button>
                </div>
            </div>
        </div>
    )
}

export function SummaryOrderClient({ data }: { data: SummaryOrderRow[] }) {
    const [searchInput, setSearchInput] = useState("")
    const [search, setSearch] = useState("")
    const [, startTransition] = useTransition()

    const [salesFilter, setSalesFilter] = useState<string[]>([])
    const [productFilter, setProductFilter] = useState<string[]>([])
    const [customerFilter, setCustomerFilter] = useState<string[]>([])
    const [categoryFilter, setCategoryFilter] = useState<string[]>([])
    const [deliveryStatusFilter, setDeliveryStatusFilter] = useState<string[]>([])
    const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string[]>([])
    const [dateRange, setDateRange] = useState<DateRange | undefined>()

    const [sortField, setSortField] = useState<SortField>("latestActivityDate")
    const [sortDirection, setSortDirection] = useState<SortDirection>("desc")

    const [pageIndex, setPageIndex] = useState(0)
    const [pageSize, setPageSize] = useState<number>(25)

    const [expandedAll, setExpandedAll] = useState(false)
    const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({})

    const [visibleColumns, setVisibleColumns] = useState<Record<ColumnKey, boolean>>({
        soPo: true,
        dateSales: true,
        customer: true,
        grandTotal: true,
        delivery: true,
        statusDelivery: true,
        invoice: true,
        documents: true,
    })

    const [previewSalesOrder, setPreviewSalesOrder] = useState<Parameters<typeof SalesOrderDetail>[0]["order"]>(null)
    const [isSalesOrderPreviewOpen, setIsSalesOrderPreviewOpen] = useState(false)
    const [previewDelivery, setPreviewDelivery] = useState<Parameters<typeof DeliveryPreview>[0]["delivery"]>(null)
    const [isDeliveryPreviewOpen, setIsDeliveryPreviewOpen] = useState(false)

    const salesOptions = useMemo(() => dedupeOptions(data.map((row) => row.picSales)), [data])
    const productOptions = useMemo(
        () =>
            dedupeOptions(
                data.flatMap((row) =>
                    row.details.flatMap((detail) => [detail.materialDescription, detail.materialNumber]),
                ),
            ),
        [data],
    )
    const customerOptions = useMemo(() => dedupeOptions(data.map((row) => row.customerName)), [data])
    const categoryOptions = useMemo(() => dedupeOptions(data.map((row) => row.categoryPo)), [data])
    const deliveryStatusOptions = useMemo(() => dedupeOptions(data.map((row) => row.statusDelivery)), [data])
    const invoiceStatusOptions = ["Sudah Invoice", "Belum Invoice"]

    const handleSearchChange = (value: string) => {
        setSearchInput(value)
        startTransition(() => {
            setSearch(value)
            setPageIndex(0)
        })
    }

    const withPageReset = <T,>(setter: (val: T) => void) => (val: T) => {
        setter(val)
        setPageIndex(0)
    }

    const filteredData = useMemo(() => {
        const term = search.trim().toLowerCase()

        return data.filter((row) => {
            const invoiceStatus = getInvoiceStatus(row)
            const rowDate = getRowDate(row)

            const matchesSearch = !term || [
                row.soNumber,
                row.poNo,
                row.picSales,
                row.customerName,
                row.latestDeliveryNo,
                row.deliveryNoSummary,
                row.doSapSummary,
                row.invoiceNo,
                row.categoryPo,
                row.remark,
                ...row.details.flatMap((detail) => [detail.materialNumber, detail.materialDescription]),
            ].some((value) => value?.toLowerCase().includes(term))

            const matchesSales = salesFilter.length === 0 || salesFilter.includes(row.picSales ?? "")
            const matchesProduct = productFilter.length === 0 || row.details.some((detail) =>
                productFilter.includes(detail.materialDescription ?? "") || productFilter.includes(detail.materialNumber ?? ""),
            )
            const matchesCustomer = customerFilter.length === 0 || customerFilter.includes(row.customerName ?? "")
            const matchesCategory = categoryFilter.length === 0 || categoryFilter.includes(row.categoryPo ?? "")
            const matchesDeliveryStatus = deliveryStatusFilter.length === 0 || deliveryStatusFilter.includes(row.statusDelivery ?? "")
            const matchesInvoiceStatus = invoiceStatusFilter.length === 0 || invoiceStatusFilter.includes(invoiceStatus)

            let matchesDateRange = true
            if (dateRange?.from || dateRange?.to) {
                if (!rowDate) {
                    matchesDateRange = false
                } else {
                    const current = new Date(rowDate)
                    current.setHours(12, 0, 0, 0)

                    if (dateRange.from) {
                        const from = new Date(dateRange.from)
                        from.setHours(0, 0, 0, 0)
                        if (current < from) matchesDateRange = false
                    }

                    if (dateRange.to) {
                        const to = new Date(dateRange.to)
                        to.setHours(23, 59, 59, 999)
                        if (current > to) matchesDateRange = false
                    }
                }
            }

            return matchesSearch && matchesSales && matchesProduct && matchesCustomer && matchesCategory && matchesDeliveryStatus && matchesInvoiceStatus && matchesDateRange
        })
    }, [categoryFilter, customerFilter, data, dateRange, deliveryStatusFilter, invoiceStatusFilter, productFilter, salesFilter, search])

    const sortedData = useMemo(() => {
        const items = [...filteredData]
        const factor = sortDirection === "asc" ? 1 : -1

        items.sort((left, right) => {
            switch (sortField) {
                case "grandTotal":
                    return (left.grandTotal - right.grandTotal) * factor
                case "customerName":
                    return (left.customerName ?? "").localeCompare(right.customerName ?? "") * factor
                case "statusDelivery":
                    return (left.statusDelivery ?? "").localeCompare(right.statusDelivery ?? "") * factor
                case "datePo":
                    return (toTimestamp(left.datePo) - toTimestamp(right.datePo)) * factor
                case "dateDelivery":
                    return (toTimestamp(left.dateDelivery) - toTimestamp(right.dateDelivery)) * factor
                case "latestActivityDate":
                default:
                    return (toTimestamp(left.latestActivityDate) - toTimestamp(right.latestActivityDate)) * factor
            }
        })

        return items
    }, [filteredData, sortDirection, sortField])

    const totalPages = Math.max(1, Math.ceil(sortedData.length / pageSize))
    const safePageIndex = Math.min(pageIndex, totalPages - 1)

    const paginatedData = useMemo(() => {
        const start = safePageIndex * pageSize
        return sortedData.slice(start, start + pageSize)
    }, [pageSize, safePageIndex, sortedData])

    const scoreCards = useMemo(() => {
        return {
            totalPo: filteredData.length,
            totalDelivery: filteredData.reduce((sum, row) => sum + row.deliveryCount, 0),
            grandTotal: filteredData.reduce((sum, row) => sum + row.grandTotal, 0),
            invoicedGrand: filteredData.filter((row) => getInvoiceStatus(row) === "Sudah Invoice").reduce((sum, row) => sum + row.grandTotal, 0),
            uninvoicedGrand: filteredData.filter((row) => getInvoiceStatus(row) === "Belum Invoice").reduce((sum, row) => sum + row.grandTotal, 0),
        }
    }, [filteredData])

    const activeFilterCount = [
        salesFilter.length,
        productFilter.length,
        customerFilter.length,
        categoryFilter.length,
        deliveryStatusFilter.length,
        invoiceStatusFilter.length,
        dateRange?.from || dateRange?.to ? 1 : 0,
    ].reduce((sum, count) => sum + (count > 0 ? 1 : 0), 0)

    const visibleColumnCount =
        2 + Object.values(visibleColumns).filter(Boolean).length

    const handleSort = (field: SortField) => {
        if (sortField === field) {
            setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"))
        } else {
            setSortField(field)
            setSortDirection(field === "customerName" || field === "statusDelivery" ? "asc" : "desc")
        }
        setPageIndex(0)
    }

    const toggleRow = (rowId: string) => {
        setExpandedRows((current) => ({
            ...current,
            [rowId]: !(current[rowId] ?? false),
        }))
    }

    const toggleColumn = (key: ColumnKey) => {
        setVisibleColumns((prev) => ({
            ...prev,
            [key]: !prev[key],
        }))
    }

    const resetFilters = () => {
        setSearchInput("")
        setSearch("")
        setSalesFilter([])
        setProductFilter([])
        setCustomerFilter([])
        setCategoryFilter([])
        setDeliveryStatusFilter([])
        setInvoiceStatusFilter([])
        setDateRange(undefined)
        setPageIndex(0)
    }

    const handleExportExcel = () => {
        const worksheet = XLSX.utils.json_to_sheet(buildExportRows(sortedData))
        const workbook = XLSX.utils.book_new()
        XLSX.utils.book_append_sheet(workbook, worksheet, "Sales Order Summary")
        XLSX.writeFile(workbook, `sales-order-summary-${new Date().toISOString().slice(0, 10)}.xlsx`)
    }

    const handlePreviewSalesOrder = async (salesOrderId: number) => {
        const order = await getSalesOrder(salesOrderId)
        if (!order) return
        setPreviewSalesOrder(order as Parameters<typeof SalesOrderDetail>[0]["order"])
        setIsSalesOrderPreviewOpen(true)
    }

    const handlePreviewDelivery = async (deliveryId: number) => {
        const delivery = await getDelivery(deliveryId)
        if (!delivery) return
        setPreviewDelivery(delivery as Parameters<typeof DeliveryPreview>[0]["delivery"])
        setIsDeliveryPreviewOpen(true)
    }

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                <ScoreCard title="Total PO / SO" value={scoreCards.totalPo} description="Grouping by PO" icon={ShoppingCart} gradient="from-blue-500/10 via-blue-400/5 to-indigo-500/10 border-blue-200/50" iconColor="text-blue-600" textColor="text-blue-900" />
                <ScoreCard title="Delivery" value={scoreCards.totalDelivery} description="Semua delivery terkait" icon={Truck} gradient="from-cyan-500/10 via-cyan-400/5 to-sky-500/10 border-cyan-200/50" iconColor="text-cyan-600" textColor="text-cyan-900" />
                <ScoreCard title="Grand Total" value={formatCurrency(scoreCards.grandTotal)} description="Nilai order aktif" icon={DollarSign} gradient="from-emerald-500/10 via-emerald-400/5 to-teal-500/10 border-emerald-200/50" iconColor="text-emerald-600" textColor="text-emerald-900" />
                <ScoreCard title="Sudah Invoice" value={formatCurrency(scoreCards.invoicedGrand)} description="Invoice no terisi" icon={FileCheck2} gradient="from-green-500/10 via-green-400/5 to-lime-500/10 border-green-200/50" iconColor="text-green-600" textColor="text-green-900" />
                <ScoreCard title="Belum Invoice" value={formatCurrency(scoreCards.uninvoicedGrand)} description="Masih perlu follow up" icon={FileSearch} gradient="from-amber-500/10 via-amber-400/5 to-orange-500/10 border-amber-200/50" iconColor="text-amber-600" textColor="text-amber-900" />
            </div>

            <Card className="overflow-hidden border-0 bg-gradient-to-br from-slate-50 via-white to-slate-100 shadow-sm ring-1 ring-slate-200/70">
                <CardHeader className="space-y-3 p-4">
                    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                        <div className="relative flex-1">
                            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                                value={searchInput}
                                onChange={(event) => handleSearchChange(event.target.value)}
                                placeholder="Cari SO, PO, customer, delivery, invoice, produk..."
                                className="h-10 rounded-xl border-slate-200 bg-white pl-10 pr-8"
                            />
                            {searchInput ? (
                                <button
                                    type="button"
                                    onClick={() => handleSearchChange("")}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground"
                                    aria-label="Hapus pencarian"
                                >
                                    <X className="h-3.5 w-3.5" />
                                </button>
                            ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                            <Badge variant="outline" className="h-10 rounded-xl bg-white px-3 tabular-nums">
                                <Filter className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                                {activeFilterCount} filter · {sortedData.length} PO
                            </Badge>

                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <Button variant="outline" className="hidden h-10 rounded-xl bg-white lg:inline-flex">
                                        <Columns3 className="mr-2 h-4 w-4" />
                                        Kolom
                                    </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48">
                                    <DropdownMenuLabel>Tampilkan Kolom</DropdownMenuLabel>
                                    <DropdownMenuSeparator />
                                    {(Object.keys(COLUMN_LABELS) as ColumnKey[]).map((key) => (
                                        <DropdownMenuCheckboxItem
                                            key={key}
                                            checked={visibleColumns[key]}
                                            onCheckedChange={() => toggleColumn(key)}
                                        >
                                            {COLUMN_LABELS[key]}
                                        </DropdownMenuCheckboxItem>
                                    ))}
                                </DropdownMenuContent>
                            </DropdownMenu>

                            <Button variant="outline" className="h-10 rounded-xl bg-white" onClick={() => setExpandedAll((value) => !value)}>
                                <ChevronsDownUp className="mr-2 h-4 w-4" />
                                {expandedAll ? "Collapse All" : "Expand All"}
                            </Button>

                            <Button variant="outline" className="h-10 rounded-xl bg-white" onClick={handleExportExcel}>
                                <Download className="mr-2 h-4 w-4" />
                                Export Excel
                            </Button>

                            {(activeFilterCount > 0 || searchInput) ? (
                                <Button variant="ghost" className="h-10 rounded-xl" onClick={resetFilters}>
                                    <X className="mr-1.5 h-4 w-4" />
                                    Reset
                                </Button>
                            ) : null}
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                    <div className="flex flex-wrap gap-2">
                        <DataTableFacetedFilter title="Sales" options={salesOptions} selectedValues={salesFilter} onFilterChange={withPageReset(setSalesFilter)} />
                        <DataTableFacetedFilter title="Product" options={productOptions} selectedValues={productFilter} onFilterChange={withPageReset(setProductFilter)} />
                        <DataTableFacetedFilter title="Customer" options={customerOptions} selectedValues={customerFilter} onFilterChange={withPageReset(setCustomerFilter)} />
                        <DataTableFacetedFilter title="Cat. PO" options={categoryOptions} selectedValues={categoryFilter} onFilterChange={withPageReset(setCategoryFilter)} />
                        <DataTableFacetedFilter title="Status Delivery" options={deliveryStatusOptions} selectedValues={deliveryStatusFilter} onFilterChange={withPageReset(setDeliveryStatusFilter)} />
                        <DataTableFacetedFilter title="Status Invoice" options={invoiceStatusOptions} selectedValues={invoiceStatusFilter} onFilterChange={withPageReset(setInvoiceStatusFilter)} />
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant="outline" className="h-8 rounded-md border-dashed bg-white px-3 text-xs font-medium">
                                    <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                                    {dateRange?.from
                                        ? dateRange.to
                                            ? `${dateRange.from.toLocaleDateString("id-ID")} - ${dateRange.to.toLocaleDateString("id-ID")}`
                                            : dateRange.from.toLocaleDateString("id-ID")
                                        : "Date Range"}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar
                                    mode="range"
                                    selected={dateRange}
                                    onSelect={(range) => {
                                        setDateRange(range)
                                        setPageIndex(0)
                                    }}
                                    numberOfMonths={2}
                                />
                            </PopoverContent>
                        </Popover>
                    </div>
                </CardContent>
            </Card>

            {/* Mobile Card List (Paginated) */}
            <div className="space-y-3 lg:hidden">
                {paginatedData.length > 0 ? (
                    <>
                        {paginatedData.map((row, index) => {
                            const docPoUrl = resolveUploadDocumentUrl(row.docPo)
                            const scanDoUrl = resolveUploadDocumentUrl(row.scanDo)
                            const invoiceStatus = getInvoiceStatus(row)
                            const isExpanded = expandedAll || Boolean(expandedRows[row.rowId])
                            const rowNumber = safePageIndex * pageSize + index + 1

                            return (
                                <Card key={row.rowId} className="overflow-hidden rounded-2xl border-0 bg-white shadow-sm ring-1 ring-slate-200">
                                    <CardContent className="space-y-3 p-4">
                                        <div className="flex items-start gap-3">
                                            <Button variant="ghost" size="icon" className="mt-0.5 h-8 w-8 shrink-0 rounded-xl border" onClick={() => toggleRow(row.rowId)}>
                                                <ChevronRight className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                                            </Button>
                                            <div className="min-w-0 flex-1 space-y-2.5">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div className="min-w-0">
                                                        <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">No. {rowNumber}</p>
                                                        <p className="truncate text-sm font-semibold" title={row.customerName || undefined}>{row.customerName || "Tanpa customer"}</p>
                                                        <p className="truncate font-mono text-xs text-muted-foreground">{row.poNo || "-"} / {row.soNumber || "-"}</p>
                                                    </div>
                                                    <Badge variant={invoiceStatus === "Sudah Invoice" ? "default" : "secondary"} className="shrink-0">{invoiceStatus}</Badge>
                                                </div>

                                                <div className="rounded-xl bg-slate-50 px-3 py-2">
                                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Grand Total</p>
                                                    <p className="text-sm font-semibold tabular-nums">{formatCurrency(row.grandTotal)}</p>
                                                </div>

                                                <div className="grid grid-cols-2 gap-2 text-sm">
                                                    <InfoBox label="PIC Sales" value={row.picSales || "-"} />
                                                    <InfoBox label="Date PO" value={formatDate(row.datePo)} />
                                                    <InfoBox label="Delivery Terbaru" value={row.latestDeliveryNo || row.deliveryNoSummary || "-"} mono />
                                                    <InfoBox label="Invoice No" value={row.invoiceNo || "-"} mono />
                                                </div>

                                                <div className="flex flex-wrap gap-1.5">
                                                    <Badge variant={statusVariant(row.statusDelivery)}>{row.statusDelivery || "-"}</Badge>
                                                    <Badge variant="outline">{row.deliveryCount} delivery</Badge>
                                                    <Badge variant="outline">{row.totalDeliveredQty}/{row.totalOrderedQty} qty</Badge>
                                                </div>

                                                <div className="flex flex-wrap gap-3 text-xs">
                                                    {row.soNumber ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => void handlePreviewSalesOrder(row.salesOrderId)}
                                                            className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                                                        >
                                                            Detail SO
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </button>
                                                    ) : null}
                                                    {row.latestDeliveryId && row.latestDeliveryNo ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => void handlePreviewDelivery(row.latestDeliveryId!)}
                                                            className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                                                        >
                                                            Detail Delivery
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </button>
                                                    ) : null}
                                                    {docPoUrl ? (
                                                        <a href={docPoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                                                            Doc PO
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </a>
                                                    ) : null}
                                                    {scanDoUrl ? (
                                                        <a href={scanDoUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-blue-600 hover:underline">
                                                            Scan DO
                                                            <ExternalLink className="h-3.5 w-3.5" />
                                                        </a>
                                                    ) : null}
                                                </div>
                                            </div>
                                        </div>

                                        {isExpanded ? (
                                            <SummaryDetailsSection
                                                row={row}
                                                onPreviewDelivery={(id) => void handlePreviewDelivery(id)}
                                            />
                                        ) : null}
                                    </CardContent>
                                </Card>
                            )
                        })}
                        <Card className="overflow-hidden rounded-2xl border-0 bg-white shadow-sm ring-1 ring-slate-200">
                            <PaginationBar
                                pageIndex={safePageIndex}
                                pageSize={pageSize}
                                totalItems={sortedData.length}
                                totalPages={totalPages}
                                onPageChange={setPageIndex}
                                onPageSizeChange={(nextSize) => {
                                    setPageSize(nextSize)
                                    setPageIndex(0)
                                }}
                            />
                        </Card>
                    </>
                ) : (
                    <Card className="rounded-2xl border-dashed">
                        <CardContent className="flex min-h-40 items-center justify-center p-6 text-center text-sm text-muted-foreground">
                            Tidak ada data yang cocok dengan filter saat ini.
                        </CardContent>
                    </Card>
                )}
            </div>

            {/* Desktop Table (Consolidated Columns + Paginated + Controlled Height) */}
            <div className="hidden overflow-hidden rounded-2xl border bg-background shadow-sm lg:block">
                <div className="max-h-[62vh] min-h-[360px] overflow-auto">
                    <Table>
                        <TableHeader className="sticky top-0 z-10 bg-muted/95 backdrop-blur supports-[backdrop-filter]:bg-muted/80">
                            <TableRow className="hover:bg-transparent">
                                <TableHead className="w-[40px] px-2"></TableHead>
                                <TableHead className="w-[48px] text-center">No</TableHead>
                                {visibleColumns.soPo ? <TableHead>SO / PO</TableHead> : null}
                                {visibleColumns.dateSales ? (
                                    <TableHead
                                        sortable
                                        sorted={sortField === "datePo" ? sortDirection : false}
                                        onSort={() => handleSort("datePo")}
                                    >
                                        Tanggal & Sales
                                    </TableHead>
                                ) : null}
                                {visibleColumns.customer ? (
                                    <TableHead
                                        sortable
                                        sorted={sortField === "customerName" ? sortDirection : false}
                                        onSort={() => handleSort("customerName")}
                                    >
                                        Customer
                                    </TableHead>
                                ) : null}
                                {visibleColumns.grandTotal ? (
                                    <TableHead
                                        className="text-right"
                                        sortable
                                        sorted={sortField === "grandTotal" ? sortDirection : false}
                                        onSort={() => handleSort("grandTotal")}
                                    >
                                        Grand Total
                                    </TableHead>
                                ) : null}
                                {visibleColumns.delivery ? (
                                    <TableHead
                                        sortable
                                        sorted={sortField === "dateDelivery" ? sortDirection : false}
                                        onSort={() => handleSort("dateDelivery")}
                                    >
                                        Delivery & DO SAP
                                    </TableHead>
                                ) : null}
                                {visibleColumns.statusDelivery ? (
                                    <TableHead
                                        sortable
                                        sorted={sortField === "statusDelivery" ? sortDirection : false}
                                        onSort={() => handleSort("statusDelivery")}
                                    >
                                        Status Delivery
                                    </TableHead>
                                ) : null}
                                {visibleColumns.invoice ? <TableHead>Invoice</TableHead> : null}
                                {visibleColumns.documents ? <TableHead className="w-[100px] text-center">Dokumen</TableHead> : null}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {paginatedData.length > 0 ? paginatedData.map((row, index) => {
                                const docPoUrl = resolveUploadDocumentUrl(row.docPo)
                                const scanDoUrl = resolveUploadDocumentUrl(row.scanDo)
                                const invoiceStatus = getInvoiceStatus(row)
                                const isExpanded = expandedAll || Boolean(expandedRows[row.rowId])
                                const rowNumber = safePageIndex * pageSize + index + 1

                                return (
                                    <Fragment key={row.rowId}>
                                        <TableRow className="group">
                                            <TableCell className="px-2 align-middle">
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-7 w-7 rounded-lg"
                                                    onClick={() => toggleRow(row.rowId)}
                                                    aria-label={isExpanded ? "Tutup detail" : "Lihat detail"}
                                                >
                                                    <ChevronRight className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                                                </Button>
                                            </TableCell>
                                            <TableCell className="text-center text-xs text-muted-foreground tabular-nums">
                                                {rowNumber}
                                            </TableCell>
                                            {visibleColumns.soPo ? (
                                                <TableCell className="max-w-[180px]">
                                                    <div className="space-y-0.5">
                                                        <div className="flex items-center gap-1.5">
                                                            {row.soNumber ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void handlePreviewSalesOrder(row.salesOrderId)}
                                                                    className="truncate font-mono text-xs font-semibold text-blue-600 hover:underline"
                                                                    title={`SO: ${row.soNumber}`}
                                                                >
                                                                    {row.soNumber}
                                                                </button>
                                                            ) : (
                                                                <span className="text-xs text-muted-foreground">-</span>
                                                            )}
                                                            {row.categoryPo ? (
                                                                <Badge variant="outline" className="h-4 px-1.5 text-[10px] font-normal">
                                                                    {row.categoryPo}
                                                                </Badge>
                                                            ) : null}
                                                        </div>
                                                        <p className="truncate font-mono text-[11px] text-muted-foreground" title={row.poNo || undefined}>
                                                            PO: {row.poNo || "-"}
                                                        </p>
                                                    </div>
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.dateSales ? (
                                                <TableCell className="max-w-[150px]">
                                                    <div className="space-y-0.5">
                                                        <p className="text-xs font-medium tabular-nums">{formatDate(row.datePo)}</p>
                                                        <p className="truncate text-[11px] text-muted-foreground" title={row.picSales || undefined}>
                                                            {row.picSales || "-"}
                                                        </p>
                                                    </div>
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.customer ? (
                                                <TableCell className="max-w-[200px]">
                                                    <p className="truncate text-sm font-medium" title={row.customerName || undefined}>
                                                        {row.customerName || "-"}
                                                    </p>
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.grandTotal ? (
                                                <TableCell className="whitespace-nowrap text-right text-sm font-semibold tabular-nums">
                                                    {formatCurrency(row.grandTotal)}
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.delivery ? (
                                                <TableCell className="max-w-[190px]">
                                                    <div className="space-y-0.5">
                                                        <div className="flex items-center gap-1">
                                                            {row.latestDeliveryId && row.latestDeliveryNo ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void handlePreviewDelivery(row.latestDeliveryId!)}
                                                                    className="truncate font-mono text-xs font-medium text-blue-600 hover:underline"
                                                                    title={row.deliveryNoSummary || row.latestDeliveryNo}
                                                                >
                                                                    {row.latestDeliveryNo}
                                                                </button>
                                                            ) : (
                                                                <span className="truncate font-mono text-xs text-muted-foreground" title={row.deliveryNoSummary || undefined}>
                                                                    {row.deliveryNoSummary || "-"}
                                                                </span>
                                                            )}
                                                            {row.deliveryCount > 1 ? (
                                                                <Badge variant="secondary" className="h-4 shrink-0 px-1 text-[10px] tabular-nums" title={row.deliveryNoSummary || undefined}>
                                                                    +{row.deliveryCount - 1}
                                                                </Badge>
                                                            ) : null}
                                                        </div>
                                                        <p className="truncate text-[11px] text-muted-foreground" title={row.doSapSummary || undefined}>
                                                            {formatDate(row.dateDelivery)}
                                                            {row.doSapSummary ? ` · SAP: ${row.doSapSummary}` : ""}
                                                        </p>
                                                    </div>
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.statusDelivery ? (
                                                <TableCell>
                                                    <Badge variant={statusVariant(row.statusDelivery)} className="whitespace-nowrap">
                                                        {row.statusDelivery || "-"}
                                                    </Badge>
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.invoice ? (
                                                <TableCell className="max-w-[160px]">
                                                    <div className="space-y-0.5">
                                                        <Badge variant={invoiceStatus === "Sudah Invoice" ? "default" : "secondary"} className="h-5 text-[11px]">
                                                            {invoiceStatus}
                                                        </Badge>
                                                        {row.invoiceNo ? (
                                                            <p className="truncate font-mono text-[11px] text-muted-foreground" title={row.invoiceNo}>
                                                                {row.invoiceNo}
                                                            </p>
                                                        ) : null}
                                                    </div>
                                                </TableCell>
                                            ) : null}
                                            {visibleColumns.documents ? (
                                                <TableCell className="text-center">
                                                    <div className="inline-flex items-center justify-center gap-1">
                                                        {docPoUrl ? (
                                                            <a
                                                                href={docPoUrl}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="inline-flex items-center gap-0.5 rounded-md border bg-muted/40 px-1.5 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50"
                                                                title="Buka Doc PO"
                                                            >
                                                                <FileText className="h-3 w-3" />
                                                                PO
                                                            </a>
                                                        ) : null}
                                                        {scanDoUrl ? (
                                                            <a
                                                                href={scanDoUrl}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="inline-flex items-center gap-0.5 rounded-md border bg-muted/40 px-1.5 py-0.5 text-[11px] font-medium text-blue-600 hover:bg-blue-50"
                                                                title="Buka Scan DO"
                                                            >
                                                                <FileText className="h-3 w-3" />
                                                                DO
                                                            </a>
                                                        ) : null}
                                                        {!docPoUrl && !scanDoUrl ? (
                                                            <span className="text-xs text-muted-foreground">-</span>
                                                        ) : null}
                                                    </div>
                                                </TableCell>
                                            ) : null}
                                        </TableRow>
                                        {isExpanded ? (
                                            <TableRow className="hover:bg-transparent">
                                                <TableCell colSpan={visibleColumnCount} className="bg-muted/30 px-4 py-4">
                                                    <div className="mb-3 grid grid-cols-1 gap-3 xl:grid-cols-3">
                                                        <div className="rounded-xl border bg-background p-3">
                                                            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Qty Progress</p>
                                                            <p className="mt-1 text-sm font-semibold tabular-nums">{row.totalDeliveredQty} / {row.totalOrderedQty}</p>
                                                        </div>
                                                        <div className="rounded-xl border bg-background p-3">
                                                            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Delivery Count</p>
                                                            <p className="mt-1 text-sm font-semibold tabular-nums">{row.deliveryCount}</p>
                                                        </div>
                                                        <div className="rounded-xl border bg-background p-3">
                                                            <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Remark</p>
                                                            <p className="mt-1 text-sm">{row.remark || "-"}</p>
                                                        </div>
                                                    </div>
                                                    <SummaryDetailsSection
                                                        row={row}
                                                        onPreviewDelivery={(id) => void handlePreviewDelivery(id)}
                                                    />
                                                </TableCell>
                                            </TableRow>
                                        ) : null}
                                    </Fragment>
                                )
                            }) : (
                                <TableRow>
                                    <TableCell colSpan={visibleColumnCount} className="h-24 text-center text-muted-foreground">
                                        Tidak ada data yang cocok.
                                    </TableCell>
                                </TableRow>
                            )}
                        </TableBody>
                    </Table>
                </div>
                <PaginationBar
                    pageIndex={safePageIndex}
                    pageSize={pageSize}
                    totalItems={sortedData.length}
                    totalPages={totalPages}
                    onPageChange={setPageIndex}
                    onPageSizeChange={(nextSize) => {
                        setPageSize(nextSize)
                        setPageIndex(0)
                    }}
                />
            </div>

            <SalesOrderDetail
                open={isSalesOrderPreviewOpen}
                onOpenChange={setIsSalesOrderPreviewOpen}
                order={previewSalesOrder}
                showEditButton={false}
            />

            <DeliveryPreview
                delivery={previewDelivery}
                open={isDeliveryPreviewOpen}
                onOpenChange={setIsDeliveryPreviewOpen}
                showEditButton={false}
            />
        </div>
    )
}

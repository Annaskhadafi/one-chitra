"use client"

import { useMemo, useState, useTransition } from "react"
import { importAuditCsvAction } from "@/app/actions/stock-card"
import type { AuditCsvImportRow } from "@/lib/stock-card-audit"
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
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react"
import { toast } from "sonner"

type StockCardAuditImportDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    onImported: () => void
    onImportRows?: (rows: AuditCsvImportRow[]) => Promise<{ success: boolean; importedCount: number; error?: string }>
}

const TARGET_FIELDS = [
    { key: "materialNumber", label: "Material Number (Wajib)", required: true },
    { key: "warehouseCode", label: "Warehouse Code / Sloc (Wajib)", required: true },
    { key: "materialDescription", label: "Material Description", required: false },
    { key: "oldMaterialNo", label: "Old Material No", required: false },
    { key: "category", label: "Category", required: false },
    { key: "warehouseName", label: "Nama Warehouse", required: false },
    { key: "openingQty", label: "Saldo Awal (Opening Qty)", required: false },
    { key: "sapQty", label: "Qty SAP", required: false },
    { key: "targetQty", label: "Qty Akhir Target (Auto Adjust)", required: false },
] as const

type TargetFieldKey = (typeof TARGET_FIELDS)[number]["key"]

function parseCsvLine(line: string, delimiter: string): string[] {
    const result: string[] = []
    let current = ""
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
        const ch = line[i]
        if (ch === '"') {
            if (inQuotes && line[i + 1] === '"') {
                current += '"'
                i++
            } else {
                inQuotes = !inQuotes
            }
        } else if (ch === delimiter && !inQuotes) {
            result.push(current.trim())
            current = ""
        } else {
            current += ch
        }
    }

    result.push(current.trim())
    return result
}

function parseCsvContent(text: string): { headers: string[]; rows: string[][] } {
    const lines = text
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .filter((line) => line.trim().length > 0)

    if (lines.length === 0) return { headers: [], rows: [] }

    const firstLine = lines[0]
    const delimiter = firstLine.includes(";") && !firstLine.includes(",") ? ";" : ","
    const headers = parseCsvLine(firstLine, delimiter)
    const rows = lines.slice(1).map((line) => parseCsvLine(line, delimiter))

    return { headers, rows }
}

function autoMapHeader(headers: string[], field: TargetFieldKey): string {
    const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "")
    const aliases: Record<TargetFieldKey, string[]> = {
        materialNumber: ["materialnumber", "materialno", "material", "sku", "kodematerial"],
        warehouseCode: ["warehousecode", "sloc", "storloc", "gudang", "kodegudang"],
        materialDescription: ["materialdescription", "materialdesc", "description", "namaproduk"],
        oldMaterialNo: ["oldmaterialno", "oldmaterial", "oldno"],
        category: ["category", "kategori"],
        warehouseName: ["warehousename", "storlocdesc", "namawarehouse", "namagudang"],
        openingQty: ["openingqty", "saldoawal", "opening"],
        sapQty: ["sapqty", "totalstock", "qtysap", "sap"],
        targetQty: ["targetqty", "currentqty", "qtyakhir", "qtyaudit"],
    }

    const targets = aliases[field]
    const found = headers.find((h) => targets.includes(normalize(h)))
    return found || "__none__"
}

export function StockCardAuditImportDialog({
    open,
    onOpenChange,
    onImported,
    onImportRows,
}: StockCardAuditImportDialogProps) {
    const [headers, setHeaders] = useState<string[]>([])
    const [rawRows, setRawRows] = useState<string[][]>([])
    const [mapping, setMapping] = useState<Record<TargetFieldKey, string>>({
        materialNumber: "__none__",
        warehouseCode: "__none__",
        materialDescription: "__none__",
        oldMaterialNo: "__none__",
        category: "__none__",
        warehouseName: "__none__",
        openingQty: "__none__",
        sapQty: "__none__",
        targetQty: "__none__",
    })
    const [fileName, setFileName] = useState("")
    const [isPending, startTransition] = useTransition()

    const handleDownloadTemplate = () => {
        const header = [
            "material_number",
            "warehouse_code",
            "material_description",
            "old_material_no",
            "category",
            "warehouse_name",
            "opening_qty",
            "sap_qty",
            "target_qty",
        ].join(",")

        const example = [
            "MAT-001",
            "WH01",
            "Ban Radial 11.00R20",
            "OLD-001",
            "TIRES",
            "Gudang Utama",
            "10",
            "25",
            "25",
        ].join(",")

        const blob = new Blob([`${header}\n${example}\n`], { type: "text/csv;charset=utf-8;" })
        const url = URL.createObjectURL(blob)
        const a = document.createElement("a")
        a.href = url
        a.download = "template-stock-card-audit.csv"
        a.click()
        URL.revokeObjectURL(url)
    }

    const handleFileChange = async (file: File | null) => {
        if (!file) return
        setFileName(file.name)
        const text = await file.text()
        const parsed = parseCsvContent(text)
        if (parsed.headers.length === 0 || parsed.rows.length === 0) {
            toast.error("File CSV kosong atau tidak memiliki baris data")
            return
        }

        setHeaders(parsed.headers)
        setRawRows(parsed.rows)
        setMapping({
            materialNumber: autoMapHeader(parsed.headers, "materialNumber"),
            warehouseCode: autoMapHeader(parsed.headers, "warehouseCode"),
            materialDescription: autoMapHeader(parsed.headers, "materialDescription"),
            oldMaterialNo: autoMapHeader(parsed.headers, "oldMaterialNo"),
            category: autoMapHeader(parsed.headers, "category"),
            warehouseName: autoMapHeader(parsed.headers, "warehouseName"),
            openingQty: autoMapHeader(parsed.headers, "openingQty"),
            sapQty: autoMapHeader(parsed.headers, "sapQty"),
            targetQty: autoMapHeader(parsed.headers, "targetQty"),
        })
    }

    const mappedRows = useMemo<AuditCsvImportRow[]>(() => {
        if (!headers.length || !rawRows.length) return []
        const idx = (field: TargetFieldKey) => {
            const col = mapping[field]
            return col && col !== "__none__" ? headers.indexOf(col) : -1
        }

        const matIdx = idx("materialNumber")
        const whIdx = idx("warehouseCode")
        if (matIdx < 0 || whIdx < 0) return []

        const descIdx = idx("materialDescription")
        const oldIdx = idx("oldMaterialNo")
        const catIdx = idx("category")
        const whNameIdx = idx("warehouseName")
        const openIdx = idx("openingQty")
        const sapIdx = idx("sapQty")
        const targetIdx = idx("targetQty")

        const parseNum = (val: string | undefined) => {
            if (!val) return null
            const n = Number(val.replace(/,/g, ""))
            return Number.isFinite(n) ? n : null
        }

        return rawRows
            .map((row): AuditCsvImportRow | null => {
                const materialNumber = (row[matIdx] || "").trim()
                const warehouseCode = (row[whIdx] || "").trim()
                if (!materialNumber || !warehouseCode) return null

                return {
                    materialNumber,
                    warehouseCode,
                    materialDescription: descIdx >= 0 ? row[descIdx] || null : null,
                    oldMaterialNo: oldIdx >= 0 ? row[oldIdx] || null : null,
                    category: catIdx >= 0 ? row[catIdx] || null : null,
                    warehouseName: whNameIdx >= 0 ? row[whNameIdx] || null : null,
                    openingQty: openIdx >= 0 ? parseNum(row[openIdx]) : null,
                    sapQty: sapIdx >= 0 ? parseNum(row[sapIdx]) : null,
                    targetQty: targetIdx >= 0 ? parseNum(row[targetIdx]) : null,
                }
            })
            .filter((item): item is AuditCsvImportRow => item !== null)
    }, [headers, mapping, rawRows])

    const handleSubmitImport = () => {
        if (mappedRows.length === 0) {
            toast.error("Pastikan kolom Material Number dan Warehouse Code sudah dipetakan dengan benar")
            return
        }

        startTransition(async () => {
            try {
                const res = onImportRows
                    ? await onImportRows(mappedRows)
                    : await importAuditCsvAction(mappedRows)
                if (!res.success) {
                    toast.error(res.error || "Import gagal")
                    return
                }
                toast.success(`Berhasil mengimpor ${res.importedCount} item ke Stock Card Audit`)
                onOpenChange(false)
                onImported()
            } catch (err) {
                toast.error(err instanceof Error ? err.message : "Gagal mengimpor CSV Audit")
            }
        })
    }

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                        <FileSpreadsheet className="h-5 w-5 text-blue-600" />
                        Import CSV Stock Card Audit
                    </DialogTitle>
                    <DialogDescription>
                        Unggah file CSV lalu petakan kolom ke field Stock Card Audit. Jika Qty Akhir Target dipetakan dan berbeda dengan movement log, sistem otomatis membuat entri adjustment.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/30 p-3">
                        <div className="text-sm">
                            <div className="font-medium">Template CSV Standar</div>
                            <div className="text-xs text-muted-foreground">
                                Unduh contoh file CSV dengan header yang didukung sistem.
                            </div>
                        </div>
                        <Button type="button" variant="outline" size="sm" onClick={handleDownloadTemplate} className="gap-1.5">
                            <Download className="h-4 w-4" />
                            Download Template CSV
                        </Button>
                    </div>

                    <div className="space-y-2">
                        <Label>Pilih File CSV</Label>
                        <Input
                            type="file"
                            accept=".csv,text/csv"
                            onChange={(e) => void handleFileChange(e.target.files?.[0] || null)}
                        />
                        {fileName && (
                            <p className="text-xs text-muted-foreground">
                                File terpilih: <span className="font-medium">{fileName}</span> ({rawRows.length} baris data)
                            </p>
                        )}
                    </div>

                    {headers.length > 0 && (
                        <div className="space-y-3 rounded-lg border p-4">
                            <div className="text-sm font-semibold">Pemetaan Kolom (Field Mapping)</div>
                            <div className="grid gap-3 sm:grid-cols-2">
                                {TARGET_FIELDS.map((field) => (
                                    <div key={field.key} className="space-y-1">
                                        <Label className="text-xs">
                                            {field.label}
                                        </Label>
                                        <Select
                                            value={mapping[field.key]}
                                            onValueChange={(val) =>
                                                setMapping((prev) => ({ ...prev, [field.key]: val }))
                                            }
                                        >
                                            <SelectTrigger>
                                                <SelectValue placeholder="Pilih kolom CSV" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="__none__">-- Tidak Dipetakan --</SelectItem>
                                                {headers.map((header) => (
                                                    <SelectItem key={header} value={header}>
                                                        {header}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                ))}
                            </div>

                            <div className="text-xs text-muted-foreground pt-2">
                                Siap diimpor: <span className="font-semibold text-foreground">{mappedRows.length}</span> baris valid.
                            </div>
                        </div>
                    )}
                </div>

                <DialogFooter>
                    <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                        Batal
                    </Button>
                    <Button
                        type="button"
                        onClick={handleSubmitImport}
                        disabled={isPending || mappedRows.length === 0}
                        className="gap-1.5"
                    >
                        {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        Import ke Audit
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    )
}

"use client"

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createPurchaseRequisition, searchSapMaterials } from "@/app/actions/procurement";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from "@/components/ui/dialog";
import {
    Plus,
    Trash2,
    Search,
    ArrowLeft,
    CheckCircle2,
    AlertCircle,
    Building2,
    DollarSign,
    Layers,
    Save,
    Send
} from "lucide-react";

interface PrLineItem {
    id: string;
    itemNo: number;
    itemCategory: string;
    materialNo: string;
    shortText: string;
    itemText: string;
    quantity: number;
    uom: string;
    estPrice: number;
    deliveryDate: string;
    costCenter: string;
    glAccount: string;
    coArea: string;
}

export default function CreateProcurementPrPage() {
    const router = useRouter();
    const [isSubmitting, setIsSubmitting] = React.useState(false);
    const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

    // Header State
    const [headerNote, setHeaderNote] = React.useState("");
    const [docType] = React.useState("ZMU");
    const [companyCode] = React.useState("6000");
    const [plant] = React.useState("6000");
    const [purchasingOrg] = React.useState("6000");
    const [purchasingGroup] = React.useState("M01");

    // Line Items State
    const [items, setItems] = React.useState<PrLineItem[]>([
        {
            id: "item-1",
            itemNo: 10,
            itemCategory: "K",
            materialNo: "G-001-GNRL-004-01",
            shortText: "Uniform/Outfit Operasional",
            itemText: "Pengadaan seragam kerja operasional site Chitra Paratama",
            quantity: 2,
            uom: "UNT",
            estPrice: 100000,
            deliveryDate: new Date().toISOString().split("T")[0],
            costCenter: "60A81",
            glAccount: "6200012800",
            coArea: "1000",
        },
    ]);

    // Material Search Modal State
    const [isSearchOpen, setIsSearchOpen] = React.useState(false);
    const [activeItemIndex, setActiveItemIndex] = React.useState<number | null>(null);
    const [searchQuery, setSearchQuery] = React.useState("");
    const [searchResults, setSearchResults] = React.useState<any[]>([]);
    const [isSearching, setIsSearching] = React.useState(false);

    // Hitung Total Nilai PR
    const totalEstimatedValue = React.useMemo(() => {
        return items.reduce((sum, item) => sum + (Number(item.quantity) * Number(item.estPrice) || 0), 0);
    }, [items]);

    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
        }).format(val);
    };

    // Tambah Baris Item
    const handleAddItem = () => {
        const nextItemNo = (items.length + 1) * 10;
        setItems([
            ...items,
            {
                id: `item-${Date.now()}`,
                itemNo: nextItemNo,
                itemCategory: "K",
                materialNo: "",
                shortText: "",
                itemText: "",
                quantity: 1,
                uom: "UNT",
                estPrice: 0,
                deliveryDate: new Date().toISOString().split("T")[0],
                costCenter: "60A81",
                glAccount: "6200012800",
                coArea: "1000",
            },
        ]);
    };

    // Hapus Baris Item
    const handleRemoveItem = (index: number) => {
        if (items.length <= 1) return;
        const newItems = items.filter((_, idx) => idx !== index);
        setItems(newItems);
    };

    // Update Field Item
    const handleItemChange = (index: number, field: keyof PrLineItem, value: any) => {
        const newItems = [...items];
        newItems[index] = { ...newItems[index], [field]: value };
        setItems(newItems);
    };

    // Buka Modal Pencarian Material
    const handleOpenMaterialSearch = async (index: number) => {
        setActiveItemIndex(index);
        setIsSearchOpen(true);
        setIsSearching(true);
        const res = await searchSapMaterials("");
        if (res.success) {
            setSearchResults(res.data);
        }
        setIsSearching(false);
    };

    // Eksekusi Pencarian di Modal
    const handleSearchSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsSearching(true);
        const res = await searchSapMaterials(searchQuery);
        if (res.success) {
            setSearchResults(res.data);
        }
        setIsSearching(false);
    };

    // Pilih Material dari Modal
    const handleSelectMaterial = (mat: any) => {
        if (activeItemIndex !== null && items[activeItemIndex]) {
            handleItemChange(activeItemIndex, "materialNo", mat.materialNo);
            handleItemChange(activeItemIndex, "shortText", mat.materialName);
            handleItemChange(activeItemIndex, "uom", mat.uom);
        }
        setIsSearchOpen(false);
    };

    // Submit PR
    const handleSubmitPr = async () => {
        setErrorMessage(null);
        if (items.some((it) => !it.shortText.trim())) {
            setErrorMessage("Semua item harus memiliki nama/deskripsi singkat!");
            return;
        }
        if (items.some((it) => it.quantity <= 0)) {
            setErrorMessage("Kuantitas barang harus lebih besar dari 0!");
            return;
        }

        setIsSubmitting(true);
        try {
            const res = await createPurchaseRequisition({
                requestorName: "Abdul Rajab (Procurement Admin)",
                requestorDept: "Supply Chain & Operations",
                docType,
                companyCode,
                plant,
                purchasingOrg,
                purchasingGroup,
                headerNote,
                budgetStatus: "BUDGETED",
                items: items.map((it) => ({
                    itemNo: it.itemNo,
                    itemCategory: it.itemCategory,
                    materialNo: it.materialNo,
                    shortText: it.shortText,
                    itemText: it.itemText,
                    quantity: it.quantity,
                    uom: it.uom,
                    estPrice: it.estPrice,
                    deliveryDate: it.deliveryDate,
                    costCenter: it.costCenter,
                    glAccount: it.glAccount,
                    coArea: it.coArea,
                })),
            });

            if (res.success) {
                router.push(`/dashboard/procurement/${res.prId}`);
            } else {
                setErrorMessage(res.error || "Gagal membuat PR");
            }
        } catch (err: any) {
            setErrorMessage(err.message || "Terjadi kesalahan sistem");
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <div className="flex flex-col gap-6 p-6 max-w-6xl mx-auto">
            {/* Top Navigation */}
            <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <Link href="/dashboard/procurement">
                        <Button variant="outline" size="icon" className="h-9 w-9">
                            <ArrowLeft className="w-4 h-4" />
                        </Button>
                    </Link>
                    <div>
                        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                            Pengajuan Purchase Requisition (PR / SPR)
                        </h1>
                        <p className="text-xs text-muted-foreground">
                            PROline Chitra - Formulir pengadaan barang & jasa terintegrasi
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 gap-1.5 py-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Status Anggaran: BUDGETED
                    </Badge>
                </div>
            </div>

            {errorMessage && (
                <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-lg text-sm text-red-600 flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    {errorMessage}
                </div>
            )}

            {/* Header Section Card */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-primary" />
                        Informasi Header Pengadaan
                    </CardTitle>
                    <CardDescription className="text-xs">
                        Parameter organisasi, jenis dokumen, dan catatan pengajuan.
                    </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
                        <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Document Type</Label>
                            <Input value="ZMU - MDU/Chitra Purchase Req." disabled className="bg-muted/40 font-mono text-xs" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Company Code</Label>
                            <Input value="6000 - PT Mahadana Dasha Utama / Chitra" disabled className="bg-muted/40 font-mono text-xs" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Plant & POrg</Label>
                            <Input value="Plant 6000 | POrg 6000" disabled className="bg-muted/40 font-mono text-xs" />
                        </div>
                        <div className="space-y-1">
                            <Label className="text-xs text-muted-foreground">Purchasing Group</Label>
                            <Input value="M01 - MDU Procurement" disabled className="bg-muted/40 font-mono text-xs" />
                        </div>
                    </div>

                    <div className="space-y-1.5">
                        <Label className="text-xs font-medium">Header Note (Catatan Pengajuan PR)</Label>
                        <Textarea
                            placeholder="Contoh: Pengadaan seragam kerja lapangan divisi supply chain semester genap 2026..."
                            value={headerNote}
                            onChange={(e) => setHeaderNote(e.target.value)}
                            rows={2}
                            className="text-xs"
                        />
                    </div>
                </CardContent>
            </Card>

            {/* Line Items Card */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                    <div>
                        <CardTitle className="text-base flex items-center gap-2">
                            <Layers className="w-4 h-4 text-primary" />
                            Daftar Item Barang / Jasa (Line Items)
                        </CardTitle>
                        <CardDescription className="text-xs">
                            Rincian material, jumlah, harga estimasi, dan pembebanan Cost Center.
                        </CardDescription>
                    </div>
                    <Button variant="outline" size="sm" onClick={handleAddItem} className="gap-1.5 text-xs h-8">
                        <Plus className="w-3.5 h-3.5" />
                        Tambah Item
                    </Button>
                </CardHeader>
                <CardContent className="space-y-6">
                    {items.map((item, index) => {
                        const lineTotal = Number(item.quantity) * Number(item.estPrice) || 0;
                        return (
                            <div key={item.id} className="p-4 border rounded-lg bg-card/60 space-y-4">
                                <div className="flex items-center justify-between border-b pb-2">
                                    <div className="flex items-center gap-2">
                                        <Badge variant="secondary" className="font-mono text-xs">
                                            Item #{item.itemNo}
                                        </Badge>
                                        <Badge variant="outline" className="text-xs">
                                            Kategori: {item.itemCategory} (Cost Center)
                                        </Badge>
                                    </div>
                                    {items.length > 1 && (
                                        <Button
                                            variant="ghost"
                                            size="sm"
                                            onClick={() => handleRemoveItem(index)}
                                            className="text-red-500 hover:text-red-700 h-7 px-2 text-xs"
                                        >
                                            <Trash2 className="w-3.5 h-3.5 mr-1" />
                                            Hapus
                                        </Button>
                                    )}
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
                                    {/* Material No & Search */}
                                    <div className="md:col-span-4 space-y-1">
                                        <Label className="text-xs">Kode Material (SAP)</Label>
                                        <div className="flex gap-1.5">
                                            <Input
                                                placeholder="Pilih Material SAP..."
                                                value={item.materialNo}
                                                onChange={(e) => handleItemChange(index, "materialNo", e.target.value)}
                                                className="text-xs font-mono"
                                            />
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="icon"
                                                className="shrink-0 h-9 w-9"
                                                onClick={() => handleOpenMaterialSearch(index)}
                                                title="Cari Master Material SAP"
                                            >
                                                <Search className="w-3.5 h-3.5" />
                                            </Button>
                                        </div>
                                    </div>

                                    {/* Short Text */}
                                    <div className="md:col-span-5 space-y-1">
                                        <Label className="text-xs">Nama / Deskripsi Singkat</Label>
                                        <Input
                                            placeholder="Contoh: Uniform/Outfit Operasional..."
                                            value={item.shortText}
                                            onChange={(e) => handleItemChange(index, "shortText", e.target.value)}
                                            className="text-xs"
                                        />
                                    </div>

                                    {/* Delivery Date */}
                                    <div className="md:col-span-3 space-y-1">
                                        <Label className="text-xs">Tgl Dibutuhkan</Label>
                                        <Input
                                            type="date"
                                            value={item.deliveryDate}
                                            onChange={(e) => handleItemChange(index, "deliveryDate", e.target.value)}
                                            className="text-xs"
                                        />
                                    </div>

                                    {/* Quantity */}
                                    <div className="md:col-span-2 space-y-1">
                                        <Label className="text-xs">Quantity</Label>
                                        <Input
                                            type="number"
                                            min="1"
                                            value={item.quantity}
                                            onChange={(e) => handleItemChange(index, "quantity", Number(e.target.value))}
                                            className="text-xs"
                                        />
                                    </div>

                                    {/* UoM */}
                                    <div className="md:col-span-2 space-y-1">
                                        <Label className="text-xs">Satuan (UoM)</Label>
                                        <Input
                                            value={item.uom}
                                            onChange={(e) => handleItemChange(index, "uom", e.target.value)}
                                            className="text-xs uppercase"
                                        />
                                    </div>

                                    {/* Est Price */}
                                    <div className="md:col-span-4 space-y-1">
                                        <Label className="text-xs">Harga Estimasi / Satuan (IDR)</Label>
                                        <Input
                                            type="number"
                                            min="0"
                                            step="1000"
                                            value={item.estPrice}
                                            onChange={(e) => handleItemChange(index, "estPrice", Number(e.target.value))}
                                            className="text-xs font-medium"
                                        />
                                    </div>

                                    {/* Subtotal Item */}
                                    <div className="md:col-span-4 space-y-1">
                                        <Label className="text-xs text-muted-foreground">Total Nilai Item</Label>
                                        <div className="h-9 px-3 rounded-md bg-muted/30 border flex items-center font-semibold text-slate-800 dark:text-slate-200">
                                            {formatCurrency(lineTotal)}
                                        </div>
                                    </div>

                                    {/* Account Assignment Fields (Cost Center & GL) */}
                                    <div className="md:col-span-12 pt-2 border-t mt-2">
                                        <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                                            Account Assignment (Pembebanan Anggaran SAP)
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <div className="space-y-1">
                                                <Label className="text-[11px] text-muted-foreground">Cost Center</Label>
                                                <Input
                                                    value={item.costCenter}
                                                    onChange={(e) => handleItemChange(index, "costCenter", e.target.value)}
                                                    placeholder="60A81"
                                                    className="text-xs font-mono"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-[11px] text-muted-foreground">G/L Account</Label>
                                                <Input
                                                    value={item.glAccount}
                                                    onChange={(e) => handleItemChange(index, "glAccount", e.target.value)}
                                                    placeholder="6200012800"
                                                    className="text-xs font-mono"
                                                />
                                            </div>
                                            <div className="space-y-1">
                                                <Label className="text-[11px] text-muted-foreground">CO Area</Label>
                                                <Input value={item.coArea} disabled className="text-xs font-mono bg-muted/40" />
                                            </div>
                                        </div>
                                    </div>

                                    {/* Item Text / Specifications */}
                                    <div className="md:col-span-12 space-y-1">
                                        <Label className="text-xs">Spesifikasi Detail (Item Text)</Label>
                                        <Textarea
                                            placeholder="Tuliskan spesifikasi lengkap, merk, ukuran, atau rincian layanan..."
                                            value={item.itemText}
                                            onChange={(e) => handleItemChange(index, "itemText", e.target.value)}
                                            rows={2}
                                            className="text-xs"
                                        />
                                    </div>
                                </div>
                            </div>
                        );
                    })}

                    {/* Summary Total Bar */}
                    <div className="flex flex-col sm:flex-row items-center justify-between p-4 bg-muted/20 border rounded-lg gap-3">
                        <div>
                            <div className="text-xs text-muted-foreground">Total Estimasi Keseluruhan PR:</div>
                            <div className="text-2xl font-bold text-slate-900 dark:text-slate-100">
                                {formatCurrency(totalEstimatedValue)}
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Link href="/dashboard/procurement">
                                <Button variant="outline" size="sm" className="text-xs">
                                    Batal
                                </Button>
                            </Link>
                            <Button
                                onClick={handleSubmitPr}
                                disabled={isSubmitting}
                                className="gap-2 text-xs shadow-sm bg-primary"
                            >
                                <Send className="w-3.5 h-3.5" />
                                {isSubmitting ? "Mengajukan..." : "Submit PR untuk Approval"}
                            </Button>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Modal Dialog Pencarian Material SAP (Mirip Pop-up Proline Video) */}
            <Dialog open={isSearchOpen} onOpenChange={setIsSearchOpen}>
                <DialogContent className="max-w-2xl">
                    <DialogHeader>
                        <DialogTitle className="text-base flex items-center gap-2">
                            <Search className="w-4 h-4 text-primary" />
                            Pencarian Master Material SAP
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Cari dan pilih material terdaftar di master data SAP (ZMC9 / Master Products).
                        </DialogDescription>
                    </DialogHeader>

                    <form onSubmit={handleSearchSubmit} className="flex gap-2 my-2">
                        <Input
                            placeholder="Ketik kode material atau deskripsi barang..."
                            value={searchQuery}
                            onChange={(e) => setSearchQuery(e.target.value)}
                            className="text-xs"
                        />
                        <Button type="submit" size="sm" disabled={isSearching} className="text-xs shrink-0">
                            {isSearching ? "Mencari..." : "Cari"}
                        </Button>
                    </form>

                    <div className="border rounded-md max-h-[300px] overflow-y-auto">
                        <table className="w-full text-xs text-left">
                            <thead className="bg-muted text-muted-foreground border-b sticky top-0 font-medium">
                                <tr>
                                    <th className="p-2.5">No Material</th>
                                    <th className="p-2.5">Deskripsi Material</th>
                                    <th className="p-2.5">UoM</th>
                                    <th className="p-2.5">Grup</th>
                                    <th className="p-2.5 text-right">Pilih</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {searchResults.length === 0 ? (
                                    <tr>
                                        <td colSpan={5} className="p-4 text-center text-muted-foreground">
                                            {isSearching ? "Memuat data material..." : "Tidak ada material ditemukan."}
                                        </td>
                                    </tr>
                                ) : (
                                    searchResults.map((mat, idx) => (
                                        <tr key={idx} className="hover:bg-muted/40 transition-colors">
                                            <td className="p-2.5 font-mono font-medium">{mat.materialNo}</td>
                                            <td className="p-2.5">{mat.materialName}</td>
                                            <td className="p-2.5 uppercase">{mat.uom}</td>
                                            <td className="p-2.5 text-muted-foreground">{mat.materialGroup || "GENERAL"}</td>
                                            <td className="p-2.5 text-right">
                                                <Button
                                                    type="button"
                                                    size="sm"
                                                    variant="secondary"
                                                    className="h-7 text-xs"
                                                    onClick={() => handleSelectMaterial(mat)}
                                                >
                                                    Pilih
                                                </Button>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>

                    <DialogFooter>
                        <Button type="button" variant="outline" size="sm" onClick={() => setIsSearchOpen(false)} className="text-xs">
                            Tutup
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

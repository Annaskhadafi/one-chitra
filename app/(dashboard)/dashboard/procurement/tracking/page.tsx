"use client"

import * as React from "react";
import Link from "next/link";
import { getPurchaseRequisitions, updateSapPrNumber } from "@/app/actions/procurement";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
    FileSpreadsheet,
    Search,
    ArrowLeft,
    Bot,
    ExternalLink,
    RefreshCw,
    Edit3,
    CheckCircle2,
    Layers
} from "lucide-react";

export default function ProcurementTrackingReportPage() {
    const [prs, setPrs] = React.useState<any[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [searchQuery, setSearchQuery] = React.useState("");

    // Modal Input Nomor SAP PR (Manual Bridge / RPA Tester)
    const [selectedPrForSap, setSelectedPrForSap] = React.useState<any | null>(null);
    const [sapPrInput, setSapPrInput] = React.useState("");
    const [isSavingSap, setIsSavingSap] = React.useState(false);

    const loadData = React.useCallback(async () => {
        setLoading(true);
        const res = await getPurchaseRequisitions({
            search: searchQuery,
            pageSize: 100,
        });
        if (res.success) {
            setPrs(res.data);
        }
        setLoading(false);
    }, [searchQuery]);

    React.useEffect(() => {
        loadData();
    }, [loadData]);

    const handleOpenSapModal = (pr: any) => {
        setSelectedPrForSap(pr);
        setSapPrInput(pr.sapPrNumber || "");
    };

    const handleSaveSapNumber = async () => {
        if (!selectedPrForSap || !sapPrInput.trim()) return;
        setIsSavingSap(true);
        try {
            await updateSapPrNumber(selectedPrForSap.id, sapPrInput.trim());
            setSelectedPrForSap(null);
            loadData();
        } catch (error) {
            console.error(error);
        } finally {
            setIsSavingSap(false);
        }
    };

    return (
        <div className="flex flex-col gap-6 p-6 max-w-7xl mx-auto">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Link href="/dashboard/procurement">
                        <Button variant="outline" size="icon" className="h-9 w-9">
                            <ArrowLeft className="w-4 h-4" />
                        </Button>
                    </Link>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                                PR Tracking Report (End-to-End Audit Trail)
                            </h1>
                            <Badge variant="outline" className="text-xs bg-purple-500/10 text-purple-600 border-purple-300">
                                PROline Matriks
                            </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Pelacakan siklus penuh dokumen pengadaan: PR Web &rarr; SAP PR &rarr; Tender &rarr; SAP PO &rarr; SAP GR.
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={loadData} className="gap-1.5 text-xs h-9">
                        <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                        Segarkan Data
                    </Button>
                </div>
            </div>

            {/* Filter Search */}
            <div className="flex items-center justify-between gap-4">
                <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                    <Input
                        placeholder="Cari PR Web, Nomor SAP, atau Pemohon..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9 text-xs h-9"
                    />
                </div>
                <div className="text-xs text-muted-foreground hidden sm:block">
                    Total: <span className="font-semibold text-slate-800 dark:text-slate-200">{prs.length}</span> Pengajuan
                </div>
            </div>

            {/* Tracking Table Card */}
            <Card className="border-border/60 shadow-sm overflow-hidden">
                <CardHeader className="py-3 px-4 border-b bg-muted/20">
                    <div className="flex items-center justify-between">
                        <CardTitle className="text-sm font-semibold flex items-center gap-2">
                            <FileSpreadsheet className="w-4 h-4 text-primary" />
                            Matriks Pelacakan Dokumen Pengadaan (Chitra Procurement)
                        </CardTitle>
                        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                            <span className="inline-block w-2 h-2 rounded-full bg-emerald-500"></span>
                            Terintegrasi SAP
                            <span className="inline-block w-2 h-2 rounded-full bg-blue-500 ml-2"></span>
                            Antrean RPA
                        </div>
                    </div>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                            <thead>
                                <tr className="bg-muted/50 text-muted-foreground border-b text-[11px] uppercase tracking-wider font-semibold">
                                    {/* Kolom 1: PR Web */}
                                    <th className="px-3 py-3 border-r bg-muted/60">PR Web No</th>
                                    <th className="px-3 py-3 border-r">Tgl PR Web</th>
                                    <th className="px-3 py-3 border-r">Pemohon</th>
                                    <th className="px-3 py-3 border-r">Document Type</th>
                                    
                                    {/* Kolom 2: SAP PR */}
                                    <th className="px-3 py-3 border-r bg-blue-50/50 dark:bg-blue-950/20 text-blue-800 dark:text-blue-300">
                                        SAP PR Number
                                    </th>
                                    
                                    {/* Kolom 3: Status Siklus & Sinkronisasi */}
                                    <th className="px-3 py-3 border-r">Status Dokumen</th>
                                    <th className="px-3 py-3 border-r">Status Sync SAP</th>
                                    
                                    {/* Kolom 4: Aksi */}
                                    <th className="px-3 py-3 text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y text-slate-800 dark:text-slate-200">
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-muted-foreground">
                                            Memuat matriks pelacakan...
                                        </td>
                                    </tr>
                                ) : prs.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-muted-foreground">
                                            Belum ada data pengadaan untuk ditampilkan.
                                        </td>
                                    </tr>
                                ) : (
                                    prs.map((pr) => (
                                        <tr key={pr.id} className="hover:bg-muted/30 transition-colors">
                                            {/* PR Web */}
                                            <td className="px-3 py-3 font-semibold text-primary font-mono border-r">
                                                <Link href={`/dashboard/procurement/${pr.id}`} className="hover:underline flex items-center gap-1">
                                                    {pr.prNumber}
                                                    <ExternalLink className="w-3 h-3 text-muted-foreground" />
                                                </Link>
                                            </td>
                                            <td className="px-3 py-3 border-r text-muted-foreground whitespace-nowrap">
                                                {new Date(pr.createdAt).toLocaleDateString("id-ID", {
                                                    day: "2-digit",
                                                    month: "short",
                                                    year: "numeric",
                                                })}
                                            </td>
                                            <td className="px-3 py-3 border-r">
                                                <div className="font-medium">{pr.requestorName}</div>
                                                <div className="text-[10px] text-muted-foreground">{pr.requestorDept}</div>
                                            </td>
                                            <td className="px-3 py-3 border-r font-mono text-[11px] text-muted-foreground">
                                                {pr.docType} - MDU/Chitra
                                            </td>

                                            {/* SAP PR */}
                                            <td className="px-3 py-3 border-r bg-blue-50/20 dark:bg-blue-950/10 font-mono font-bold">
                                                {pr.sapPrNumber ? (
                                                    <span className="text-emerald-700 dark:text-emerald-400 bg-emerald-100/70 dark:bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-300">
                                                        {pr.sapPrNumber}
                                                    </span>
                                                ) : (
                                                    <span className="text-[11px] text-muted-foreground italic font-normal">
                                                        Belum Sinkron
                                                    </span>
                                                )}
                                            </td>

                                            {/* Status Dokumen */}
                                            <td className="px-3 py-3 border-r whitespace-nowrap">
                                                {pr.status === "APPROVED" && (
                                                    <Badge className="bg-emerald-600 text-white text-[10px]">Approved</Badge>
                                                )}
                                                {pr.status === "WAITING_APPROVAL" && (
                                                    <Badge className="bg-amber-500 text-white text-[10px]">Waiting Approval</Badge>
                                                )}
                                                {pr.status === "REJECTED" && (
                                                    <Badge variant="destructive" className="text-[10px]">Rejected</Badge>
                                                )}
                                                {pr.status === "DRAFT" && (
                                                    <Badge variant="secondary" className="text-[10px]">Draft</Badge>
                                                )}
                                            </td>

                                            {/* Status Sync SAP */}
                                            <td className="px-3 py-3 border-r whitespace-nowrap">
                                                {pr.syncStatus === "SYNCED_TO_SAP" && (
                                                    <Badge variant="outline" className="text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 text-[10px] gap-1">
                                                        <CheckCircle2 className="w-3 h-3" />
                                                        Synced to SAP
                                                    </Badge>
                                                )}
                                                {pr.syncStatus === "READY_FOR_SAP" && (
                                                    <Badge variant="outline" className="text-blue-700 bg-blue-50 dark:bg-blue-950/40 border-blue-300 text-[10px] gap-1">
                                                        <Bot className="w-3 h-3" />
                                                        Ready for RPA
                                                    </Badge>
                                                )}
                                                {pr.syncStatus === "PENDING" && (
                                                    <Badge variant="outline" className="text-muted-foreground text-[10px]">
                                                        Pending
                                                    </Badge>
                                                )}
                                            </td>

                                            {/* Aksi */}
                                            <td className="px-3 py-3 text-right">
                                                <div className="flex items-center justify-end gap-1">
                                                    <Button
                                                        variant="ghost"
                                                        size="sm"
                                                        onClick={() => handleOpenSapModal(pr)}
                                                        className="h-7 px-2 text-[11px] gap-1 text-slate-700 dark:text-slate-300"
                                                        title="Catat / Update Nomor PR SAP"
                                                    >
                                                        <Edit3 className="w-3 h-3" />
                                                        Update SAP No
                                                    </Button>
                                                </div>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

            {/* Modal Input Nomor SAP PR */}
            <Dialog open={selectedPrForSap !== null} onOpenChange={(open) => !open && setSelectedPrForSap(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-base flex items-center gap-2">
                            <Bot className="w-5 h-5 text-blue-600" />
                            Pencatatan Nomor Dokumen SAP PR
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            Hubungkan dokumen PR Web <strong>{selectedPrForSap?.prNumber}</strong> dengan nomor dokumen resmi Purchase Requisition dari SAP (contoh: <code>3810004382</code>).
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-2 text-xs">
                        <div className="space-y-1">
                            <label className="font-medium text-slate-800 dark:text-slate-200">
                                Nomor SAP Purchase Requisition (ME53N)
                            </label>
                            <Input
                                placeholder="Contoh: 3810004382"
                                value={sapPrInput}
                                onChange={(e) => setSapPrInput(e.target.value)}
                                className="font-mono text-sm"
                            />
                            <p className="text-[11px] text-muted-foreground">
                                Di tahap berikutnya, kolom ini akan terisi otomatis oleh bot RPA setelah transaksi ME51N selesai diproses.
                            </p>
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={() => setSelectedPrForSap(null)} disabled={isSavingSap} className="text-xs">
                            Batal
                        </Button>
                        <Button
                            size="sm"
                            disabled={isSavingSap || !sapPrInput.trim()}
                            onClick={handleSaveSapNumber}
                            className="text-xs bg-blue-600 hover:bg-blue-700 text-white"
                        >
                            {isSavingSap ? "Menyimpan..." : "Simpan Nomor SAP"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

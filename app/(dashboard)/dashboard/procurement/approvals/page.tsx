"use client"

import * as React from "react";
import Link from "next/link";
import { getPurchaseRequisitions, approvePurchaseRequisition, rejectPurchaseRequisition } from "@/app/actions/procurement";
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
import { Textarea } from "@/components/ui/textarea";
import {
    CheckCircle2,
    XCircle,
    Clock,
    Search,
    ArrowLeft,
    Check,
    X,
    Eye,
    ShieldCheck,
    Layers
} from "lucide-react";

export default function ProcurementApprovalsPage() {
    const [activeTab, setActiveTab] = React.useState<"WAITING" | "HISTORY">("WAITING");
    const [prs, setPrs] = React.useState<any[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [searchQuery, setSearchQuery] = React.useState("");

    // Modal Action State
    const [selectedPr, setSelectedPr] = React.useState<any | null>(null);
    const [actionType, setActionType] = React.useState<"APPROVE" | "REJECT" | null>(null);
    const [actionNotes, setActionNotes] = React.useState("");
    const [isProcessing, setIsProcessing] = React.useState(false);

    const loadData = React.useCallback(async () => {
        setLoading(true);
        const status = activeTab === "WAITING" ? "WAITING_APPROVAL" : "ALL";
        const res = await getPurchaseRequisitions({
            status,
            search: searchQuery,
            pageSize: 50,
        });
        if (res.success) {
            setPrs(res.data);
        }
        setLoading(false);
    }, [activeTab, searchQuery]);

    React.useEffect(() => {
        loadData();
    }, [loadData]);

    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
        }).format(val);
    };

    const handleOpenAction = (pr: any, type: "APPROVE" | "REJECT") => {
        setSelectedPr(pr);
        setActionType(type);
        setActionNotes(type === "APPROVE" ? "Approved, sesuai spesifikasi dan anggaran" : "");
    };

    const handleExecuteAction = async () => {
        if (!selectedPr || !actionType) return;
        setIsProcessing(true);

        try {
            if (actionType === "APPROVE") {
                await approvePurchaseRequisition({
                    prId: selectedPr.id,
                    approverName: "Andreas Purnawan (GM Approver)",
                    notes: actionNotes,
                });
            } else {
                await rejectPurchaseRequisition({
                    prId: selectedPr.id,
                    approverName: "Andreas Purnawan (GM Approver)",
                    reason: actionNotes || "Ditolak karena tidak sesuai kebutuhan",
                });
            }
            setSelectedPr(null);
            setActionType(null);
            loadData();
        } catch (error) {
            console.error(error);
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <div className="flex flex-col gap-6 p-6 max-w-6xl mx-auto">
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
                                PR Approval & Validation Request
                            </h1>
                            <Badge variant="outline" className="text-xs bg-amber-500/10 text-amber-600 border-amber-300">
                                PROline Workflow
                            </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                            Persetujuan berjenjang pengadaan barang/jasa sesuai matriks otoritas (Superior &rarr; General Manager).
                        </p>
                    </div>
                </div>

                {/* Tabs */}
                <div className="flex p-1 bg-muted rounded-lg border gap-1">
                    <Button
                        variant={activeTab === "WAITING" ? "default" : "ghost"}
                        size="sm"
                        onClick={() => setActiveTab("WAITING")}
                        className="text-xs h-8 gap-1.5"
                    >
                        <Clock className="w-3.5 h-3.5" />
                        Menunggu Persetujuan
                    </Button>
                    <Button
                        variant={activeTab === "HISTORY" ? "default" : "ghost"}
                        size="sm"
                        onClick={() => setActiveTab("HISTORY")}
                        className="text-xs h-8 gap-1.5"
                    >
                        <Layers className="w-3.5 h-3.5" />
                        Semua / Riwayat
                    </Button>
                </div>
            </div>

            {/* Filter Search */}
            <div className="flex items-center gap-2">
                <div className="relative flex-1 max-w-sm">
                    <Search className="w-4 h-4 absolute left-3 top-2.5 text-muted-foreground" />
                    <Input
                        placeholder="Cari nomor PR atau nama pemohon..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-9 text-xs h-9"
                    />
                </div>
            </div>

            {/* PR Table Card */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-primary" />
                        Daftar Permohonan ({prs.length} Dokumen)
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                            <thead className="bg-muted/40 text-muted-foreground border-b font-medium uppercase">
                                <tr>
                                    <th className="px-4 py-3">Nomor PR Web</th>
                                    <th className="px-4 py-3">Tgl Pengajuan</th>
                                    <th className="px-4 py-3">Pemohon & Departemen</th>
                                    <th className="px-4 py-3">Catatan / Kebutuhan</th>
                                    <th className="px-4 py-3">Estimasi Nilai</th>
                                    <th className="px-4 py-3">Tahap Persetujuan</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3 text-right">Tindakan</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {loading ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-muted-foreground">
                                            Memuat data persetujuan...
                                        </td>
                                    </tr>
                                ) : prs.length === 0 ? (
                                    <tr>
                                        <td colSpan={8} className="p-8 text-center text-muted-foreground">
                                            Tidak ada dokumen PR dalam daftar ini.
                                        </td>
                                    </tr>
                                ) : (
                                    prs.map((pr) => (
                                        <tr key={pr.id} className="hover:bg-muted/20 transition-colors">
                                            <td className="px-4 py-3 font-semibold text-primary font-mono">
                                                {pr.prNumber}
                                            </td>
                                            <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                                                {new Date(pr.createdAt).toLocaleDateString("id-ID", {
                                                    day: "2-digit",
                                                    month: "short",
                                                    year: "numeric",
                                                })}
                                            </td>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-slate-800 dark:text-slate-200">
                                                    {pr.requestorName}
                                                </div>
                                                <div className="text-[11px] text-muted-foreground">
                                                    {pr.requestorDept || "Operations"}
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 max-w-[200px] truncate text-muted-foreground">
                                                {pr.headerNote || "-"}
                                            </td>
                                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                                {formatCurrency(Number(pr.totalEstimatedValue))}
                                            </td>
                                            <td className="px-4 py-3 whitespace-nowrap">
                                                <Badge variant="outline" className="text-[11px]">
                                                    Stage {pr.currentApprovalStage}: {pr.currentApprovalStage === 1 ? "Superior Review" : "GM Review"}
                                                </Badge>
                                            </td>
                                            <td className="px-4 py-3">
                                                {pr.status === "APPROVED" && (
                                                    <Badge className="bg-emerald-600 text-white text-[11px]">Disetujui</Badge>
                                                )}
                                                {pr.status === "WAITING_APPROVAL" && (
                                                    <Badge className="bg-amber-500 text-white text-[11px]">Menunggu Approval</Badge>
                                                )}
                                                {pr.status === "REJECTED" && (
                                                    <Badge variant="destructive" className="text-[11px]">Ditolak</Badge>
                                                )}
                                                {pr.status === "DRAFT" && (
                                                    <Badge variant="secondary" className="text-[11px]">Draft</Badge>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    <Link href={`/dashboard/procurement/${pr.id}`}>
                                                        <Button variant="ghost" size="icon" className="h-7 w-7" title="Lihat Detail PR">
                                                            <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                                                        </Button>
                                                    </Link>

                                                    {pr.status === "WAITING_APPROVAL" && (
                                                        <>
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => handleOpenAction(pr, "APPROVE")}
                                                                className="h-7 px-2.5 text-xs text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 dark:text-emerald-400 border-emerald-300"
                                                            >
                                                                <Check className="w-3 h-3 mr-1" />
                                                                Setujui
                                                            </Button>
                                                            <Button
                                                                size="sm"
                                                                variant="outline"
                                                                onClick={() => handleOpenAction(pr, "REJECT")}
                                                                className="h-7 px-2.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 border-red-300"
                                                            >
                                                                <X className="w-3 h-3 mr-1" />
                                                                Tolak
                                                            </Button>
                                                        </>
                                                    )}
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

            {/* Modal Dialog Approve / Reject */}
            <Dialog open={selectedPr !== null} onOpenChange={(open) => !open && setSelectedPr(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle className="text-base flex items-center gap-2">
                            {actionType === "APPROVE" ? (
                                <>
                                    <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                    Konfirmasi Persetujuan PR
                                </>
                            ) : (
                                <>
                                    <XCircle className="w-5 h-5 text-red-600" />
                                    Konfirmasi Penolakan PR
                                </>
                            )}
                        </DialogTitle>
                        <DialogDescription className="text-xs">
                            {actionType === "APPROVE"
                                ? `Anda akan menyetujui dokumen PR ${selectedPr?.prNumber} senilai ${formatCurrency(Number(selectedPr?.totalEstimatedValue || 0))}.`
                                : `Anda akan menolak pengajuan PR ${selectedPr?.prNumber}. Mohon cantumkan alasan penolakan.`}
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3 py-2">
                        <div className="space-y-1">
                            <label className="text-xs font-medium">
                                {actionType === "APPROVE" ? "Catatan Persetujuan (Opsional)" : "Alasan Penolakan (Wajib)"}
                            </label>
                            <Textarea
                                placeholder={actionType === "APPROVE" ? "Tuliskan catatan persetujuan..." : "Tuliskan alasan mengapa PR ini ditolak..."}
                                value={actionNotes}
                                onChange={(e) => setActionNotes(e.target.value)}
                                rows={3}
                                className="text-xs"
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" size="sm" onClick={() => setSelectedPr(null)} disabled={isProcessing} className="text-xs">
                            Batal
                        </Button>
                        <Button
                            size="sm"
                            disabled={isProcessing || (actionType === "REJECT" && !actionNotes.trim())}
                            onClick={handleExecuteAction}
                            className={`text-xs text-white ${
                                actionType === "APPROVE" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-red-600 hover:bg-red-700"
                            }`}
                        >
                            {isProcessing ? "Memproses..." : actionType === "APPROVE" ? "Ya, Setujui PR" : "Tolak Pengajuan"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        </div>
    );
}

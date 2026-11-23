import Link from "next/link";
import { notFound } from "next/navigation";
import { getPurchaseRequisitionById } from "@/app/actions/procurement";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    ArrowLeft,
    CheckCircle2,
    Clock,
    XCircle,
    Building2,
    Layers,
    FileSpreadsheet,
    Printer,
    Bot,
    User,
    Calendar,
    DollarSign
} from "lucide-react";

export const dynamic = "force-dynamic";

interface PrDetailPageProps {
    params: Promise<{ id: string }>;
}

export default async function ProcurementDetailPage({ params }: PrDetailPageProps) {
    const { id } = await params;
    const prId = parseInt(id, 10);
    if (isNaN(prId)) {
        notFound();
    }

    const res = await getPurchaseRequisitionById(prId);
    if (!res.success || !res.data) {
        notFound();
    }

    const pr = res.data;

    const formatCurrency = (val: number) => {
        return new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
        }).format(val);
    };

    return (
        <div className="flex flex-col gap-6 p-6 max-w-5xl mx-auto">
            {/* Header Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div className="flex items-center gap-3">
                    <Link href="/dashboard/procurement">
                        <Button variant="outline" size="icon" className="h-9 w-9">
                            <ArrowLeft className="w-4 h-4" />
                        </Button>
                    </Link>
                    <div>
                        <div className="flex items-center gap-2">
                            <h1 className="text-xl font-bold font-mono text-primary">
                                {pr.prNumber}
                            </h1>
                            {pr.status === "APPROVED" && (
                                <Badge className="bg-emerald-600 text-white text-xs">Approved</Badge>
                            )}
                            {pr.status === "WAITING_APPROVAL" && (
                                <Badge className="bg-amber-500 text-white text-xs">Waiting Approval</Badge>
                            )}
                            {pr.status === "REJECTED" && (
                                <Badge variant="destructive" className="text-xs">Rejected</Badge>
                            )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                            Purchase Requisition Detail - PROline Chitra System
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-2">
                    <Link href="/dashboard/procurement/approvals">
                        <Button variant="outline" size="sm" className="text-xs h-9">
                            Buka Antrean Approval
                        </Button>
                    </Link>
                </div>
            </div>

            {/* Status Summary Banner */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card className="border-border/60">
                    <CardHeader className="py-3 px-4 pb-1">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Total Nilai Estimasi</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-3">
                        <div className="text-xl font-bold text-slate-900 dark:text-slate-100">
                            {formatCurrency(Number(pr.totalEstimatedValue))}
                        </div>
                        <div className="text-[11px] text-emerald-600 font-medium flex items-center gap-1 mt-0.5">
                            <CheckCircle2 className="w-3 h-3" />
                            Status Anggaran: {pr.budgetStatus}
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-border/60">
                    <CardHeader className="py-3 px-4 pb-1">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Nomor Dokumen SAP PR</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-3">
                        {pr.sapPrNumber ? (
                            <div className="text-xl font-bold font-mono text-emerald-600">
                                {pr.sapPrNumber}
                            </div>
                        ) : (
                            <div className="text-sm font-medium text-muted-foreground italic">
                                Belum Tersinkronisasi
                            </div>
                        )}
                        <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1">
                            <Bot className="w-3 h-3 text-blue-500" />
                            Status Sync: {pr.syncStatus}
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-border/60">
                    <CardHeader className="py-3 px-4 pb-1">
                        <CardTitle className="text-xs font-medium text-muted-foreground">Tanggal Pengajuan</CardTitle>
                    </CardHeader>
                    <CardContent className="px-4 pb-3">
                        <div className="text-base font-bold text-slate-900 dark:text-slate-100">
                            {new Date(pr.createdAt).toLocaleDateString("id-ID", {
                                day: "numeric",
                                month: "long",
                                year: "numeric",
                            })}
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5">
                            Oleh: {pr.requestorName} ({pr.requestorDept || "Operations"})
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Header Data Card */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-primary" />
                        Parameter Organisasi & Catatan Header
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-4 text-xs">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        <div>
                            <span className="text-muted-foreground block text-[11px]">Document Type</span>
                            <span className="font-semibold font-mono">{pr.docType} (Purchase Req.)</span>
                        </div>
                        <div>
                            <span className="text-muted-foreground block text-[11px]">Company Code</span>
                            <span className="font-semibold font-mono">{pr.companyCode} (PT Mahadana Dasha Utama / Chitra)</span>
                        </div>
                        <div>
                            <span className="text-muted-foreground block text-[11px]">Plant / POrg</span>
                            <span className="font-semibold font-mono">Plant {pr.plant} / POrg {pr.purchasingOrg}</span>
                        </div>
                        <div>
                            <span className="text-muted-foreground block text-[11px]">Purchasing Group</span>
                            <span className="font-semibold font-mono">{pr.purchasingGroup}</span>
                        </div>
                    </div>

                    <div className="pt-2 border-t">
                        <span className="text-muted-foreground block text-[11px]">Header Note:</span>
                        <p className="mt-1 p-2.5 rounded bg-muted/30 border text-slate-800 dark:text-slate-200">
                            {pr.headerNote || "Tidak ada catatan khusus."}
                        </p>
                    </div>
                </CardContent>
            </Card>

            {/* Line Items Card */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <Layers className="w-4 h-4 text-primary" />
                        Rincian Barang / Jasa ({pr.items?.length || 0} Item)
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                            <thead className="bg-muted/40 text-muted-foreground border-b uppercase font-semibold text-[11px]">
                                <tr>
                                    <th className="px-3 py-2.5">Item</th>
                                    <th className="px-3 py-2.5">Material No</th>
                                    <th className="px-3 py-2.5">Deskripsi & Spesifikasi</th>
                                    <th className="px-3 py-2.5">Qty</th>
                                    <th className="px-3 py-2.5">UoM</th>
                                    <th className="px-3 py-2.5">Harga Satuan</th>
                                    <th className="px-3 py-2.5">Total Nilai</th>
                                    <th className="px-3 py-2.5">Cost Center</th>
                                    <th className="px-3 py-2.5">GL Account</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {pr.items?.map((item: any) => (
                                    <tr key={item.id} className="hover:bg-muted/20">
                                        <td className="px-3 py-2.5 font-mono text-muted-foreground">
                                            #{item.itemNo}
                                        </td>
                                        <td className="px-3 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                                            {item.materialNo || "-"}
                                        </td>
                                        <td className="px-3 py-2.5">
                                            <div className="font-semibold text-slate-800 dark:text-slate-200">{item.shortText}</div>
                                            {item.itemText && (
                                                <div className="text-[11px] text-muted-foreground mt-0.5">{item.itemText}</div>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 font-semibold">{Number(item.quantity)}</td>
                                        <td className="px-3 py-2.5 uppercase text-muted-foreground">{item.uom}</td>
                                        <td className="px-3 py-2.5">{formatCurrency(Number(item.estPrice))}</td>
                                        <td className="px-3 py-2.5 font-semibold text-slate-900 dark:text-slate-100">
                                            {formatCurrency(Number(item.totalValue))}
                                        </td>
                                        <td className="px-3 py-2.5 font-mono text-[11px]">{item.costCenter || "-"}</td>
                                        <td className="px-3 py-2.5 font-mono text-[11px]">{item.glAccount || "-"}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>

            {/* Approval Workflow Stages */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="py-3 px-4 border-b">
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                        <Clock className="w-4 h-4 text-primary" />
                        Alur Persetujuan Dokumen (Approval Matrix)
                    </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {pr.approvals?.map((app: any) => (
                            <div key={app.id} className="p-3 border rounded-lg bg-card/60 flex items-start justify-between gap-3 text-xs">
                                <div className="space-y-1">
                                    <div className="flex items-center gap-2">
                                        <Badge variant="outline" className="text-[10px]">
                                            Stage {app.stage}
                                        </Badge>
                                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                                            {app.stageName}
                                        </span>
                                    </div>
                                    <div className="text-muted-foreground text-[11px]">
                                        Role Approver: <span className="font-medium">{app.approverRole}</span>
                                    </div>
                                    {app.approverName && (
                                        <div className="text-muted-foreground text-[11px]">
                                            Oleh: <span className="font-medium text-slate-800 dark:text-slate-200">{app.approverName}</span>
                                        </div>
                                    )}
                                    {app.notes && (
                                        <div className="text-[11px] italic bg-muted/40 p-1.5 rounded mt-1 border">
                                            "{app.notes}"
                                        </div>
                                    )}
                                </div>

                                <div className="text-right shrink-0">
                                    {app.status === "APPROVED" && (
                                        <Badge className="bg-emerald-600 text-white text-[10px]">Approved</Badge>
                                    )}
                                    {app.status === "WAITING" && (
                                        <Badge className="bg-amber-500 text-white text-[10px]">Menunggu</Badge>
                                    )}
                                    {app.status === "REJECTED" && (
                                        <Badge variant="destructive" className="text-[10px]">Ditolak</Badge>
                                    )}
                                    {app.actionAt && (
                                        <div className="text-[10px] text-muted-foreground mt-1">
                                            {new Date(app.actionAt).toLocaleDateString("id-ID", {
                                                day: "2-digit",
                                                month: "short",
                                            })}
                                        </div>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

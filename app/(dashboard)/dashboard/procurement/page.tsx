import Link from "next/link";
import { getProcurementMetrics, getPurchaseRequisitions } from "@/app/actions/procurement";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
    FilePlus2,
    CheckCircle2,
    Clock,
    FileSpreadsheet,
    ArrowRight,
    TrendingUp,
    Building2,
    Layers,
    Bot
} from "lucide-react";

export const dynamic = "force-dynamic";

export default async function ProcurementDashboardPage() {
    const metrics = await getProcurementMetrics();
    const prsResult = await getPurchaseRequisitions({ pageSize: 5 });
    const recentPrs = prsResult.success ? prsResult.data : [];

    const formatCurrency = (amount: number) => {
        return new Intl.NumberFormat("id-ID", {
            style: "currency",
            currency: "IDR",
            maximumFractionDigits: 0,
        }).format(amount);
    };

    return (
        <div className="flex flex-col gap-6 p-6">
            {/* Header Title */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                    <div className="flex items-center gap-2">
                        <Badge variant="outline" className="border-primary/40 text-primary bg-primary/5">
                            PROline - Chitra Edition
                        </Badge>
                        <Badge variant="secondary" className="text-xs">
                            Group TMT & Chitra Paratama
                        </Badge>
                    </div>
                    <h1 className="text-2xl font-bold tracking-tight mt-1 text-slate-900 dark:text-slate-100">
                        Purchase Requisition & Procurement Portal
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Sistem manajemen pengadaan barang & jasa (PR/SPR) terintegrasi dengan persetujuan bertingkat dan kesiapan sinkronisasi SAP.
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <Link href="/dashboard/procurement/create">
                        <Button className="gap-2 shadow-sm">
                            <FilePlus2 className="w-4 h-4" />
                            Buat PR Baru
                        </Button>
                    </Link>
                </div>
            </div>

            {/* Metrics Overview Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="border-border/60 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Total Pengajuan PR</CardTitle>
                        <Layers className="w-4 h-4 text-blue-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{metrics.totalPrs}</div>
                        <p className="text-xs text-muted-foreground mt-1">Dokumen terdaftar di sistem</p>
                    </CardContent>
                </Card>

                <Card className="border-border/60 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Menunggu Persetujuan</CardTitle>
                        <Clock className="w-4 h-4 text-amber-500" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-amber-600">{metrics.waitingApproval}</div>
                        <p className="text-xs text-muted-foreground mt-1">Perlu tindakan review atasan</p>
                    </CardContent>
                </Card>

                <Card className="border-border/60 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Telah Disetujui</CardTitle>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold text-emerald-600">{metrics.approved}</div>
                        <p className="text-xs text-muted-foreground mt-1">Persetujuan final selesai</p>
                    </CardContent>
                </Card>

                <Card className="border-border/60 shadow-sm">
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                        <CardTitle className="text-sm font-medium text-muted-foreground">Total Nilai Anggaran</CardTitle>
                        <TrendingUp className="w-4 h-4 text-indigo-600" />
                    </CardHeader>
                    <CardContent>
                        <div className="text-xl font-bold truncate">{formatCurrency(metrics.totalValue)}</div>
                        <p className="text-xs text-muted-foreground mt-1">Total estimasi belanja diajukan</p>
                    </CardContent>
                </Card>
            </div>

            {/* Ready for SAP / RPA Banner */}
            <div className="bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-transparent border border-blue-200 dark:border-blue-900 rounded-xl p-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-lg bg-blue-600 text-white shadow-sm mt-0.5">
                        <Bot className="w-5 h-5" />
                    </div>
                    <div>
                        <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                                Kesiapan Sinkronisasi SAP ERP (Antrean RPA)
                            </h3>
                            <Badge className="bg-blue-600 text-white text-xs">
                                {metrics.readyForSap} Dokumen Siap
                            </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground mt-1">
                            PR yang telah disetujui otomatis masuk ke antrean sinkronisasi SAP (ME51N) untuk dieksekusi oleh robot otomatisasi di fase next development.
                        </p>
                    </div>
                </div>
                <Link href="/dashboard/procurement/tracking">
                    <Button variant="outline" size="sm" className="gap-2 shrink-0 bg-white dark:bg-slate-900">
                        Buka Status Pelacakan
                        <ArrowRight className="w-3.5 h-3.5" />
                    </Button>
                </Link>
            </div>

            {/* 4 Quick Action Modules (Mirip Modul Video PROline) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                <Link href="/dashboard/procurement/create" className="group">
                    <Card className="h-full border-border/70 hover:border-blue-500 hover:shadow-md transition-all">
                        <CardHeader>
                            <div className="w-10 h-10 rounded-lg bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                <FilePlus2 className="w-5 h-5" />
                            </div>
                            <CardTitle className="text-base">1. Buat PR / SPR</CardTitle>
                            <CardDescription className="text-xs">
                                Form pengajuan pengadaan barang/jasa dengan pencarian master material SAP & alokasi cost center.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </Link>

                <Link href="/dashboard/procurement/tracking" className="group">
                    <Card className="h-full border-border/70 hover:border-emerald-500 hover:shadow-md transition-all">
                        <CardHeader>
                            <div className="w-10 h-10 rounded-lg bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                <Layers className="w-5 h-5" />
                            </div>
                            <CardTitle className="text-base">2. Daftar & Riwayat PR</CardTitle>
                            <CardDescription className="text-xs">
                                Monitoring semua dokumen PR yang pernah diajukan beserta status persetujuannya.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </Link>

                <Link href="/dashboard/procurement/approvals" className="group">
                    <Card className="h-full border-border/70 hover:border-amber-500 hover:shadow-md transition-all">
                        <CardHeader>
                            <div className="w-10 h-10 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                <CheckCircle2 className="w-5 h-5" />
                            </div>
                            <CardTitle className="text-base">3. Validasi & Approval</CardTitle>
                            <CardDescription className="text-xs">
                                Antrean persetujuan PR bagi atasan (Supervisor, Dept Head, GM) dengan verifikasi budget.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </Link>

                <Link href="/dashboard/procurement/tracking" className="group">
                    <Card className="h-full border-border/70 hover:border-purple-500 hover:shadow-md transition-all">
                        <CardHeader>
                            <div className="w-10 h-10 rounded-lg bg-purple-100 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-2 group-hover:scale-105 transition-transform">
                                <FileSpreadsheet className="w-5 h-5" />
                            </div>
                            <CardTitle className="text-base">4. PR Tracking Report</CardTitle>
                            <CardDescription className="text-xs">
                                Matriks pelacakan alur penuh: PR Web &rarr; SAP PR &rarr; Tender &rarr; SAP PO &rarr; SAP GR.
                            </CardDescription>
                        </CardHeader>
                    </Card>
                </Link>
            </div>

            {/* Recent PR Submissions Table */}
            <Card className="border-border/60 shadow-sm">
                <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                        <CardTitle className="text-lg">Pengajuan PR Terbaru</CardTitle>
                        <CardDescription className="text-xs">Daftar dokumen PR yang baru saja didaftarkan.</CardDescription>
                    </div>
                    <Link href="/dashboard/procurement/tracking">
                        <Button variant="ghost" size="sm" className="gap-1 text-xs">
                            Lihat Semua
                            <ArrowRight className="w-3.5 h-3.5" />
                        </Button>
                    </Link>
                </CardHeader>
                <CardContent className="p-0">
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-muted/40 text-muted-foreground border-y text-xs uppercase font-medium">
                                <tr>
                                    <th className="px-4 py-3">Nomor PR</th>
                                    <th className="px-4 py-3">Pemohon</th>
                                    <th className="px-4 py-3">Deskripsi / Note</th>
                                    <th className="px-4 py-3">Estimasi Nilai</th>
                                    <th className="px-4 py-3">Status</th>
                                    <th className="px-4 py-3">Nomor SAP PR</th>
                                    <th className="px-4 py-3 text-right">Aksi</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-border/60">
                                {recentPrs.length === 0 ? (
                                    <tr>
                                        <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                                            Belum ada pengajuan PR. Klik tombol "Buat PR Baru" untuk memulai.
                                        </td>
                                    </tr>
                                ) : (
                                    recentPrs.map((pr) => (
                                        <tr key={pr.id} className="hover:bg-muted/20 transition-colors">
                                            <td className="px-4 py-3 font-semibold text-primary">{pr.prNumber}</td>
                                            <td className="px-4 py-3">
                                                <div className="font-medium text-slate-900 dark:text-slate-100">{pr.requestorName}</div>
                                                <div className="text-xs text-muted-foreground">{pr.requestorDept}</div>
                                            </td>
                                            <td className="px-4 py-3 max-w-[240px] truncate text-muted-foreground">
                                                {pr.headerNote || "-"}
                                            </td>
                                            <td className="px-4 py-3 font-medium">
                                                {formatCurrency(Number(pr.totalEstimatedValue))}
                                            </td>
                                            <td className="px-4 py-3">
                                                {pr.status === "APPROVED" && (
                                                    <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs">Disetujui</Badge>
                                                )}
                                                {pr.status === "WAITING_APPROVAL" && (
                                                    <Badge className="bg-amber-500 hover:bg-amber-600 text-white text-xs">Menunggu Approval</Badge>
                                                )}
                                                {pr.status === "REJECTED" && (
                                                    <Badge variant="destructive" className="text-xs">Ditolak</Badge>
                                                )}
                                                {pr.status === "DRAFT" && (
                                                    <Badge variant="secondary" className="text-xs">Draft</Badge>
                                                )}
                                            </td>
                                            <td className="px-4 py-3">
                                                {pr.sapPrNumber ? (
                                                    <span className="font-mono text-xs bg-muted px-2 py-1 rounded border font-semibold text-emerald-700 dark:text-emerald-400">
                                                        {pr.sapPrNumber}
                                                    </span>
                                                ) : (
                                                    <span className="text-xs text-muted-foreground italic">Menunggu Sinkronisasi</span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-right">
                                                <Link href={`/dashboard/procurement/${pr.id}`}>
                                                    <Button variant="outline" size="sm" className="text-xs h-8">
                                                        Detail
                                                    </Button>
                                                </Link>
                                            </td>
                                        </tr>
                                    ))
                                )}
                            </tbody>
                        </table>
                    </div>
                </CardContent>
            </Card>
        </div>
    );
}

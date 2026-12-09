import type { Metadata } from "next"
import Link from "next/link"
import { headers } from "next/headers"
import { notFound } from "next/navigation"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { auth } from "@/lib/auth"
import { getUserRoleCached } from "@/lib/rbac"
import { getStockCardDetail } from "@/lib/stock-card"
import { getAuditStockDetailByStockId, getStockCardActiveMode } from "@/lib/stock-card-audit"
import { formatStockCardMovementType } from "@/lib/stock-card-format"
import { isWarehousePortalHost } from "@/lib/warehouse-host"
import { canUserInputForWarehouseInPortal } from "@/lib/warehouse-tenant"
import { ArrowDownLeft, ArrowUpRight, Boxes, LogIn } from "lucide-react"
import { ScanMobileMovementForm } from "./_components/scan-mobile-movement-form"

export const dynamic = "force-dynamic"

export const metadata: Metadata = {
    title: "Stock Card | Chitra Paratama",
    description: "Detail Stock Card & History Pergerakan Barang",
}

type StockCardDetailPageProps = {
    params: Promise<{ stockId: string }> | { stockId: string }
}

async function getViewerAuthInfo(warehouseId?: number | null) {
    try {
        const reqHeaders = await headers()
        const rawHost = reqHeaders.get("x-forwarded-host") ?? reqHeaders.get("host")
        const loginBase = isWarehousePortalHost(rawHost) ? "/login" : "/warehouse-portal/login"

        const session = await auth.api.getSession({
            headers: reqHeaders,
        })
        if (!session?.user?.id) {
            return { isLoggedIn: false, isAdmin: false, canInputAudit: false, loginBase }
        }
        const [role, portalAccess] = await Promise.all([
            getUserRoleCached(session.user.id),
            canUserInputForWarehouseInPortal(session.user.id, warehouseId),
        ])
        return {
            isLoggedIn: true,
            isAdmin: Boolean(role && role.toLowerCase().includes("admin")),
            canInputAudit: portalAccess.allowed,
            loginBase,
        }
    } catch {
        return { isLoggedIn: false, isAdmin: false, canInputAudit: false, loginBase: "/warehouse-portal/login" }
    }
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

    const viewer = await getViewerAuthInfo(detail?.warehouseId)
    const isAdmin = viewer.isAdmin

    const auditDetailForInput =
        activeMode === "audit" ? detail : await getAuditStockDetailByStockId(stockId)

    if (!detail) {
        if (activeMode === "audit") {
            return (
                <div className="min-h-screen bg-slate-50 px-4 py-12">
                    <div className="mx-auto max-w-xl rounded-2xl border bg-white p-8 text-center shadow-sm">
                        <h1 className="text-xl font-bold text-slate-900">
                            Data Stock Card Belum Tersedia untuk Stock ID #{stockId}
                        </h1>
                        <p className="mt-2 text-sm text-slate-600">
                            Barcode ini belum memiliki data stok yang tersedia. Silakan hubungi Admin untuk sinkronisasi data.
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
                        {isAdmin && (
                            <div className="mb-2 flex flex-wrap items-center gap-2">
                                <Badge variant="outline">Stock Card</Badge>
                                <Badge variant="secondary">{detail.warehouseType || "Warehouse"}</Badge>
                            </div>
                        )}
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

                {viewer.isLoggedIn && viewer.canInputAudit && auditDetailForInput?.auditStockId ? (
                    <ScanMobileMovementForm auditStockId={auditDetailForInput.auditStockId} />
                ) : !viewer.isLoggedIn ? (
                    <Card className="border-slate-200/70 bg-white/80">
                        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                            <div className="text-sm text-slate-600">
                                Apakah Anda auditor gudang? Login untuk mencatat Barang Masuk / Keluar langsung dari scan ini.
                            </div>
                            <Button asChild size="sm" className="w-fit gap-1.5 bg-emerald-600 hover:bg-emerald-700">
                                <Link href={`${viewer.loginBase}?callbackUrl=/stock-card/${stockId}`}>
                                    <LogIn className="h-4 w-4" />
                                    Login Auditor
                                </Link>
                            </Button>
                        </CardContent>
                    </Card>
                ) : null}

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
                                                            <Badge variant="outline">
                                                                {formatStockCardMovementType(mv.type, mv.direction)}
                                                            </Badge>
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
                                                            <Badge variant="outline">
                                                                {formatStockCardMovementType(mv.type, mv.direction)}
                                                            </Badge>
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

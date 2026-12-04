"use client"

import { useState, useTransition } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import {
    MonitorSmartphone,
    RefreshCw,
    X,
    LogOut,
    Activity,
    Users,
    CalendarDays,
    BarChart3,
    Clock,
    Globe,
    Eye,
} from "lucide-react"
import { revokeSession, revokeAllOtherSessions } from "@/app/actions/security"
import { useRouter } from "next/navigation"
import { format, formatDistanceToNow } from "date-fns"
import { id as idLocale } from "date-fns/locale"
import {
    Bar,
    BarChart,
    CartesianGrid,
    Legend,
    ResponsiveContainer,
    Tooltip,
    XAxis,
    YAxis,
} from "recharts"

type PageVisitItem = {
    path: string
    pageTitle: string | null
    visitedAt: Date | string
}

type Session = {
    id: string
    userId: string
    tokenPreview: string
    expiresAt: Date | string
    createdAt: Date | string
    updatedAt: Date | string
    ipAddress: string | null
    userAgent: string | null
    impersonatedBy: string | null
    userName: string | null
    userEmail: string | null
    isCurrent: boolean
    lastAccessedAt: Date | string
    lastPath: string | null
    lastPageTitle: string | null
    isOnline: boolean
    recentPages: PageVisitItem[]
}

type TrafficAnalytics = {
    summary: {
        onlineNowCount: number
        todayVisits: number
        todayUniqueUsers: number
        monthVisits: number
        monthUniqueUsers: number
    }
    liveUsers: {
        userId: string
        userName: string | null
        userEmail: string | null
        userRole: string | null
        lastPath: string
        lastPageTitle: string | null
        lastAccessedAt: Date | string
        ipAddress: string | null
        userAgent: string | null
        recentPages: PageVisitItem[]
    }[]
    dailyTraffic: {
        date: string
        visits: number
        uniqueUsers: number
    }[]
    monthlyTraffic: {
        month: string
        visits: number
        uniqueUsers: number
    }[]
    topPages: {
        path: string
        pageTitle: string | null
        visits: number
        uniqueUsers: number
        lastVisitedAt: Date | string
    }[]
    recentLogs: {
        id: number
        userId: string
        userName: string | null
        userEmail: string | null
        path: string
        pageTitle: string | null
        ipAddress: string | null
        userAgent: string | null
        visitedAt: Date | string
    }[]
}

function parseDevice(userAgent: string | null) {
    if (!userAgent) return "Unknown Device"
    if (/mobile/i.test(userAgent)) return "Mobile Browser"
    if (/tablet|ipad/i.test(userAgent)) return "Tablet Browser"
    if (/edg/i.test(userAgent)) return "Edge Browser"
    if (/chrome/i.test(userAgent)) return "Chrome Browser"
    if (/firefox/i.test(userAgent)) return "Firefox Browser"
    if (/safari/i.test(userAgent)) return "Safari Browser"
    return "Desktop Browser"
}

function formatDayLabel(dateStr: string) {
    const [y, m, d] = dateStr.split("-")
    if (!y || !m || !d) return dateStr
    return `${d}/${m}`
}

function formatMonthLabel(monthStr: string) {
    const [y, m] = monthStr.split("-")
    const names = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
    const idx = Number(m) - 1
    return `${names[idx] ?? m} ${y}`
}

interface SessionsTableProps {
    sessions: Session[]
    analytics: TrafficAnalytics
}

export function SessionsTable({ sessions: initialSessions, analytics }: SessionsTableProps) {
    const router = useRouter()
    const [isPending, startTransition] = useTransition()
    const [revokeAllOpen, setRevokeAllOpen] = useState(false)
    const [revokeTarget, setRevokeTarget] = useState<Session | null>(null)
    const [historyTarget, setHistoryTarget] = useState<{
        title: string
        subtitle?: string | null
        pages: PageVisitItem[]
    } | null>(null)

    function refresh() {
        startTransition(() => {
            router.refresh()
        })
    }

    async function handleRevoke(session: Session) {
        const result = await revokeSession(session.id)
        if (result.success) {
            toast.success("Session revoked")
            setRevokeTarget(null)
            refresh()
        } else {
            toast.error((result as { success: false; error: string }).error ?? "Failed to revoke session")
        }
    }

    async function handleRevokeAll() {
        const result = await revokeAllOtherSessions()
        if (result.success) {
            toast.success("All other sessions revoked")
            setRevokeAllOpen(false)
            refresh()
        } else {
            toast.error((result as { success: false; error: string }).error ?? "Failed to revoke sessions")
        }
    }

    const currentSession = initialSessions.find((s) => s.isCurrent)
    const otherSessions = initialSessions.filter((s) => !s.isCurrent)

    const groupedByUser = initialSessions.reduce((acc, s) => {
        const key = s.userId
        if (!acc[key]) acc[key] = { name: s.userName, email: s.userEmail, sessions: [] }
        acc[key].sessions.push(s)
        return acc
    }, {} as Record<string, { name: string | null; email: string | null; sessions: Session[] }>)

    const multipleUsers = Object.keys(groupedByUser).length > 1

    const dailyChartData = analytics.dailyTraffic.map((d) => ({
        ...d,
        label: formatDayLabel(d.date),
    }))

    const monthlyChartData = analytics.monthlyTraffic.map((m) => ({
        ...m,
        label: formatMonthLabel(m.month),
    }))

    return (
        <div className="space-y-6">
            {/* Top Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                        <strong className="text-foreground">{analytics.summary.onlineNowCount}</strong> sedang akses
                    </span>
                    <span className="flex items-center gap-1.5">
                        <MonitorSmartphone className="h-4 w-4" />
                        {initialSessions.length} active session{initialSessions.length !== 1 ? "s" : ""}
                    </span>
                    {multipleUsers && <span>{Object.keys(groupedByUser).length} users</span>}
                </div>
                <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={refresh} disabled={isPending}>
                        <RefreshCw className={`h-4 w-4 mr-1 ${isPending ? "animate-spin" : ""}`} />
                        Refresh
                    </Button>
                    {otherSessions.length > 0 && (
                        <Button variant="destructive" size="sm" onClick={() => setRevokeAllOpen(true)}>
                            <LogOut className="h-4 w-4 mr-1" />
                            Revoke All Other Sessions
                        </Button>
                    )}
                </div>
            </div>

            <Tabs defaultValue="dashboard" className="space-y-4">
                <TabsList className="flex flex-wrap h-auto gap-1">
                    <TabsTrigger value="dashboard" className="gap-1.5">
                        <Activity className="h-4 w-4" />
                        Dashboard
                    </TabsTrigger>
                    <TabsTrigger value="live" className="gap-1.5">
                        <Users className="h-4 w-4" />
                        Sedang Akses ({analytics.summary.onlineNowCount})
                    </TabsTrigger>
                    <TabsTrigger value="daily" className="gap-1.5">
                        <CalendarDays className="h-4 w-4" />
                        Trafik Harian
                    </TabsTrigger>
                    <TabsTrigger value="monthly" className="gap-1.5">
                        <BarChart3 className="h-4 w-4" />
                        Trafik Bulanan
                    </TabsTrigger>
                    <TabsTrigger value="sessions" className="gap-1.5">
                        <MonitorSmartphone className="h-4 w-4" />
                        Active Sessions ({initialSessions.length})
                    </TabsTrigger>
                </TabsList>

                {/* 1. TAB DASHBOARD */}
                <TabsContent value="dashboard" className="space-y-6">
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Sedang Akses (5 Menit Terakhir)</CardDescription>
                                <CardTitle className="text-3xl text-emerald-600">
                                    {analytics.summary.onlineNowCount}
                                </CardTitle>
                            </CardHeader>
                            <CardContent className="text-xs text-muted-foreground">
                                User aktif membuka aplikasi saat ini
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Active Sessions</CardDescription>
                                <CardTitle className="text-3xl">{initialSessions.length}</CardTitle>
                            </CardHeader>
                            <CardContent className="text-xs text-muted-foreground">
                                Session login yang belum expired
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Kunjungan Hari Ini</CardDescription>
                                <CardTitle className="text-3xl">{analytics.summary.todayVisits}</CardTitle>
                            </CardHeader>
                            <CardContent className="text-xs text-muted-foreground">
                                {analytics.summary.todayUniqueUsers} user unik hari ini
                            </CardContent>
                        </Card>
                        <Card>
                            <CardHeader className="pb-2">
                                <CardDescription>Kunjungan Bulan Ini</CardDescription>
                                <CardTitle className="text-3xl">{analytics.summary.monthVisits}</CardTitle>
                            </CardHeader>
                            <CardContent className="text-xs text-muted-foreground">
                                {analytics.summary.monthUniqueUsers} user unik bulan ini
                            </CardContent>
                        </Card>
                    </div>

                    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                        {/* Top Halaman */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">Halaman Paling Sering Dikunjungi (30 Hari)</CardTitle>
                                <CardDescription>Berdasarkan jumlah kunjungan halaman</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="rounded-md border overflow-auto max-h-[360px]">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Halaman</TableHead>
                                                <TableHead className="text-right">Kunjungan</TableHead>
                                                <TableHead className="text-right">User</TableHead>
                                                <TableHead className="text-right">Terakhir</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {analytics.topPages.length === 0 ? (
                                                <TableRow>
                                                    <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                                                        Belum ada data kunjungan halaman.
                                                    </TableCell>
                                                </TableRow>
                                            ) : (
                                                analytics.topPages.map((p) => (
                                                    <TableRow key={p.path}>
                                                        <TableCell>
                                                            <div className="font-mono text-xs font-medium">{p.path}</div>
                                                            {p.pageTitle && (
                                                                <div className="text-xs text-muted-foreground truncate max-w-[260px]">
                                                                    {p.pageTitle}
                                                                </div>
                                                            )}
                                                        </TableCell>
                                                        <TableCell className="text-right font-semibold tabular-nums">{p.visits}</TableCell>
                                                        <TableCell className="text-right tabular-nums">{p.uniqueUsers}</TableCell>
                                                        <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">
                                                            {format(new Date(p.lastVisitedAt), "dd MMM HH:mm")}
                                                        </TableCell>
                                                    </TableRow>
                                                ))
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>

                        {/* Log Aktivitas Terbaru */}
                        <Card>
                            <CardHeader>
                                <CardTitle className="text-base">Log Akses Halaman Terbaru</CardTitle>
                                <CardDescription>Menampilkan jam akses dan halaman yang dibuka user</CardDescription>
                            </CardHeader>
                            <CardContent>
                                <div className="rounded-md border overflow-auto max-h-[360px]">
                                    <Table>
                                        <TableHeader>
                                            <TableRow>
                                                <TableHead>Jam Akses</TableHead>
                                                <TableHead>User</TableHead>
                                                <TableHead>Halaman</TableHead>
                                            </TableRow>
                                        </TableHeader>
                                        <TableBody>
                                            {analytics.recentLogs.length === 0 ? (
                                                <TableRow>
                                                    <TableCell colSpan={3} className="text-center text-muted-foreground py-8">
                                                        Belum ada log akses halaman.
                                                    </TableCell>
                                                </TableRow>
                                            ) : (
                                                analytics.recentLogs.map((log) => (
                                                    <TableRow key={log.id}>
                                                        <TableCell className="text-xs whitespace-nowrap tabular-nums">
                                                            <div className="font-medium">
                                                                {format(new Date(log.visitedAt), "HH:mm:ss")}
                                                            </div>
                                                            <div className="text-muted-foreground">
                                                                {format(new Date(log.visitedAt), "dd MMM yyyy")}
                                                            </div>
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="text-xs font-medium">{log.userName ?? "—"}</div>
                                                            <div className="text-[11px] text-muted-foreground">{log.userEmail}</div>
                                                        </TableCell>
                                                        <TableCell>
                                                            <div className="font-mono text-xs">{log.path}</div>
                                                            <div className="text-[11px] text-muted-foreground">
                                                                {parseDevice(log.userAgent)} · {log.ipAddress ?? "—"}
                                                            </div>
                                                        </TableCell>
                                                    </TableRow>
                                                ))
                                            )}
                                        </TableBody>
                                    </Table>
                                </div>
                            </CardContent>
                        </Card>
                    </div>
                </TabsContent>

                {/* 2. TAB SEDANG AKSES */}
                <TabsContent value="live" className="space-y-4">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base flex items-center gap-2">
                                <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                Siapa Saja yang Lagi Akses (Aktif ≤ 5 Menit)
                            </CardTitle>
                            <CardDescription>
                                Daftar user yang sedang aktif beserta jam akses terakhir dan halaman yang sedang dibuka.
                            </CardDescription>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-lg border overflow-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>User</TableHead>
                                            <TableHead>Jam Akses Terakhir</TableHead>
                                            <TableHead>Halaman yang Dikunjungi</TableHead>
                                            <TableHead>Device &amp; IP</TableHead>
                                            <TableHead className="text-right">Riwayat</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {analytics.liveUsers.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={5} className="text-center text-muted-foreground py-10">
                                                    Belum ada user yang terdeteksi aktif dalam 5 menit terakhir.
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            analytics.liveUsers.map((u) => (
                                                <TableRow key={u.userId}>
                                                    <TableCell>
                                                        <div className="flex items-center gap-2">
                                                            <Badge variant="outline" className="border-emerald-500/40 bg-emerald-50 text-emerald-700 text-[10px]">
                                                                Online
                                                            </Badge>
                                                            <div>
                                                                <p className="text-sm font-medium">{u.userName ?? "—"}</p>
                                                                <p className="text-xs text-muted-foreground">{u.userEmail}</p>
                                                            </div>
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-xs whitespace-nowrap">
                                                        <div className="font-medium flex items-center gap-1">
                                                            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                                                            {format(new Date(u.lastAccessedAt), "HH:mm:ss")}
                                                        </div>
                                                        <div className="text-muted-foreground">
                                                            {formatDistanceToNow(new Date(u.lastAccessedAt), {
                                                                addSuffix: true,
                                                                locale: idLocale,
                                                            })}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell>
                                                        <div className="font-mono text-xs font-medium flex items-center gap-1">
                                                            <Globe className="h-3.5 w-3.5 text-primary shrink-0" />
                                                            {u.lastPath}
                                                        </div>
                                                        {u.lastPageTitle && (
                                                            <div className="text-xs text-muted-foreground truncate max-w-[260px]">
                                                                {u.lastPageTitle}
                                                            </div>
                                                        )}
                                                    </TableCell>
                                                    <TableCell className="text-xs text-muted-foreground">
                                                        <div>{parseDevice(u.userAgent)}</div>
                                                        <div>{u.ipAddress ?? "—"}</div>
                                                    </TableCell>
                                                    <TableCell className="text-right">
                                                        <Button
                                                            variant="outline"
                                                            size="sm"
                                                            onClick={() =>
                                                                setHistoryTarget({
                                                                    title: u.userName ?? u.userEmail ?? "User",
                                                                    subtitle: u.userEmail,
                                                                    pages: u.recentPages,
                                                                })
                                                            }
                                                        >
                                                            <Eye className="h-3.5 w-3.5 mr-1" />
                                                            Lihat Halaman ({u.recentPages.length})
                                                        </Button>
                                                    </TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 3. TAB TRAFIK HARIAN */}
                <TabsContent value="daily" className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Trafik Harian (30 Hari Terakhir)</CardTitle>
                            <CardDescription>Total kunjungan halaman dan jumlah user unik per hari</CardDescription>
                        </CardHeader>
                        <CardContent className="h-[320px]">
                            {dailyChartData.length === 0 ? (
                                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                                    Belum ada data trafik harian.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={dailyChartData}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.25} />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                                        <Tooltip />
                                        <Legend />
                                        <Bar dataKey="visits" name="Kunjungan" fill="#2563eb" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="uniqueUsers" name="User Unik" fill="#10b981" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Rincian Trafik Harian</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-md border overflow-auto max-h-[360px]">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Tanggal</TableHead>
                                            <TableHead className="text-right">Total Kunjungan</TableHead>
                                            <TableHead className="text-right">User Unik</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {dailyChartData.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={3} className="text-center text-muted-foreground py-8">
                                                    Belum ada data trafik harian.
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            [...dailyChartData].reverse().map((row) => (
                                                <TableRow key={row.date}>
                                                    <TableCell className="font-medium">{row.date}</TableCell>
                                                    <TableCell className="text-right tabular-nums">{row.visits}</TableCell>
                                                    <TableCell className="text-right tabular-nums">{row.uniqueUsers}</TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 4. TAB TRAFIK BULANAN */}
                <TabsContent value="monthly" className="space-y-6">
                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Trafik Bulanan (12 Bulan Terakhir)</CardTitle>
                            <CardDescription>Total kunjungan halaman dan jumlah user unik per bulan</CardDescription>
                        </CardHeader>
                        <CardContent className="h-[320px]">
                            {monthlyChartData.length === 0 ? (
                                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                                    Belum ada data trafik bulanan.
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <BarChart data={monthlyChartData}>
                                        <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.25} />
                                        <XAxis dataKey="label" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                                        <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                                        <Tooltip />
                                        <Legend />
                                        <Bar dataKey="visits" name="Kunjungan" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                                        <Bar dataKey="uniqueUsers" name="User Unik" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                                    </BarChart>
                                </ResponsiveContainer>
                            )}
                        </CardContent>
                    </Card>

                    <Card>
                        <CardHeader>
                            <CardTitle className="text-base">Rincian Trafik Bulanan</CardTitle>
                        </CardHeader>
                        <CardContent>
                            <div className="rounded-md border overflow-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow>
                                            <TableHead>Bulan</TableHead>
                                            <TableHead className="text-right">Total Kunjungan</TableHead>
                                            <TableHead className="text-right">User Unik</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {monthlyChartData.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={3} className="text-center text-muted-foreground py-8">
                                                    Belum ada data trafik bulanan.
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            [...monthlyChartData].reverse().map((row) => (
                                                <TableRow key={row.month}>
                                                    <TableCell className="font-medium">{row.label}</TableCell>
                                                    <TableCell className="text-right tabular-nums">{row.visits}</TableCell>
                                                    <TableCell className="text-right tabular-nums">{row.uniqueUsers}</TableCell>
                                                </TableRow>
                                            ))
                                        )}
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>
                </TabsContent>

                {/* 5. TAB ACTIVE SESSIONS */}
                <TabsContent value="sessions" className="space-y-6">
                    {/* Current Session Card */}
                    {currentSession && (
                        <Card className="border-primary/50">
                            <CardHeader className="pb-2">
                                <CardTitle className="text-sm font-medium flex items-center gap-2">
                                    <Badge variant="default" className="text-xs">Current Session</Badge>
                                    {parseDevice(currentSession.userAgent)}
                                </CardTitle>
                                <CardDescription className="text-xs">
                                    This is your current active session. Revoking it will log you out.
                                </CardDescription>
                            </CardHeader>
                            <CardContent className="text-sm text-muted-foreground grid grid-cols-2 sm:grid-cols-5 gap-2">
                                <div><span className="font-medium block">IP Address</span>{currentSession.ipAddress ?? "Unknown"}</div>
                                <div><span className="font-medium block">Login</span>{format(new Date(currentSession.createdAt), "dd MMM yyyy HH:mm")}</div>
                                <div><span className="font-medium block">Jam Akses Terakhir</span>{format(new Date(currentSession.lastAccessedAt), "dd MMM HH:mm:ss")}</div>
                                <div><span className="font-medium block">Halaman Terakhir</span><span className="font-mono text-xs">{currentSession.lastPath ?? "—"}</span></div>
                                <div><span className="font-medium block">Expires</span>{formatDistanceToNow(new Date(currentSession.expiresAt), { addSuffix: true })}</div>
                            </CardContent>
                        </Card>
                    )}

                    {/* Sessions Table */}
                    <div className="rounded-lg border overflow-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    {multipleUsers && <TableHead>User</TableHead>}
                                    <TableHead>Device</TableHead>
                                    <TableHead>IP Address</TableHead>
                                    <TableHead>Jam Akses Terakhir</TableHead>
                                    <TableHead>Halaman Dikunjungi</TableHead>
                                    <TableHead>Created</TableHead>
                                    <TableHead>Expires</TableHead>
                                    <TableHead>Token</TableHead>
                                    <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {initialSessions.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={multipleUsers ? 9 : 8} className="text-center text-muted-foreground py-10">
                                            No active sessions found.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    initialSessions.map((s) => (
                                        <TableRow key={s.id} className={s.isCurrent ? "bg-primary/5" : ""}>
                                            {multipleUsers && (
                                                <TableCell>
                                                    <div>
                                                        <p className="text-sm font-medium">{s.userName ?? "—"}</p>
                                                        <p className="text-xs text-muted-foreground">{s.userEmail}</p>
                                                    </div>
                                                </TableCell>
                                            )}
                                            <TableCell className="text-sm">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <span>{parseDevice(s.userAgent)}</span>
                                                    {s.isOnline && (
                                                        <Badge variant="outline" className="border-emerald-500/40 bg-emerald-50 text-emerald-700 text-[10px]">
                                                            Online
                                                        </Badge>
                                                    )}
                                                    {s.isCurrent && (
                                                        <Badge variant="outline" className="text-xs text-primary">You</Badge>
                                                    )}
                                                    {s.impersonatedBy && (
                                                        <Badge variant="secondary" className="text-xs">Impersonated</Badge>
                                                    )}
                                                </div>
                                            </TableCell>
                                            <TableCell className="text-sm text-muted-foreground">{s.ipAddress ?? "—"}</TableCell>
                                            <TableCell className="text-xs whitespace-nowrap">
                                                <div className="font-medium">
                                                    {format(new Date(s.lastAccessedAt), "dd MMM HH:mm:ss")}
                                                </div>
                                                <div className="text-muted-foreground">
                                                    {formatDistanceToNow(new Date(s.lastAccessedAt), { addSuffix: true, locale: idLocale })}
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                {s.lastPath ? (
                                                    <div className="flex items-center gap-2">
                                                        <span className="font-mono text-xs truncate max-w-[180px]" title={s.lastPath}>
                                                            {s.lastPath}
                                                        </span>
                                                        {s.recentPages.length > 0 && (
                                                            <Button
                                                                variant="ghost"
                                                                size="sm"
                                                                className="h-6 px-2 text-xs"
                                                                onClick={() =>
                                                                    setHistoryTarget({
                                                                        title: s.userName ?? s.userEmail ?? "Session",
                                                                        subtitle: `${parseDevice(s.userAgent)} · ${s.ipAddress ?? "Unknown IP"}`,
                                                                        pages: s.recentPages,
                                                                    })
                                                                }
                                                            >
                                                                Riwayat ({s.recentPages.length})
                                                            </Button>
                                                        )}
                                                    </div>
                                                ) : (
                                                    <span className="text-xs text-muted-foreground">—</span>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                                {format(new Date(s.createdAt), "dd MMM yyyy HH:mm")}
                                            </TableCell>
                                            <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                                {formatDistanceToNow(new Date(s.expiresAt), { addSuffix: true })}
                                            </TableCell>
                                            <TableCell className="font-mono text-xs text-muted-foreground">
                                                …{s.tokenPreview}
                                            </TableCell>
                                            <TableCell className="text-right">
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => setRevokeTarget(s)}
                                                    title={s.isCurrent ? "Revoke current session (logs you out)" : "Revoke session"}
                                                >
                                                    <X className="h-4 w-4 text-destructive" />
                                                </Button>
                                            </TableCell>
                                        </TableRow>
                                    ))
                                )}
                            </TableBody>
                        </Table>
                    </div>
                </TabsContent>
            </Tabs>

            {/* Page Visit History Dialog */}
            <Dialog open={!!historyTarget} onOpenChange={(o) => !o && setHistoryTarget(null)}>
                <DialogContent className="sm:max-w-2xl">
                    <DialogHeader>
                        <DialogTitle>Riwayat Halaman Dikunjungi — {historyTarget?.title}</DialogTitle>
                        {historyTarget?.subtitle && (
                            <DialogDescription>{historyTarget.subtitle}</DialogDescription>
                        )}
                    </DialogHeader>
                    <div className="rounded-md border overflow-auto max-h-[400px]">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Jam Akses</TableHead>
                                    <TableHead>Halaman (Path)</TableHead>
                                    <TableHead>Judul</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {historyTarget?.pages.map((p, idx) => (
                                    <TableRow key={`${p.path}-${idx}`}>
                                        <TableCell className="text-xs whitespace-nowrap tabular-nums">
                                            {format(new Date(p.visitedAt), "dd MMM yyyy HH:mm:ss")}
                                        </TableCell>
                                        <TableCell className="font-mono text-xs">{p.path}</TableCell>
                                        <TableCell className="text-xs text-muted-foreground">{p.pageTitle ?? "—"}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                </DialogContent>
            </Dialog>

            {/* Revoke session confirm */}
            <AlertDialog open={!!revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Revoke Session</AlertDialogTitle>
                        <AlertDialogDescription>
                            {revokeTarget?.isCurrent
                                ? "This will revoke your current session and log you out immediately."
                                : `Revoke session on ${parseDevice(revokeTarget?.userAgent ?? null)} (${revokeTarget?.ipAddress ?? "unknown IP"})?`}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive hover:bg-destructive/90"
                            onClick={() => revokeTarget && handleRevoke(revokeTarget)}
                        >
                            Revoke
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>

            {/* Revoke All Others confirm */}
            <AlertDialog open={revokeAllOpen} onOpenChange={setRevokeAllOpen}>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Revoke All Other Sessions</AlertDialogTitle>
                        <AlertDialogDescription>
                            This will revoke all your sessions except the current one. You will remain logged in on this device only.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                            className="bg-destructive hover:bg-destructive/90"
                            onClick={handleRevokeAll}
                        >
                            Revoke All
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

"use client"

import { Suspense, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { authClient } from "@/lib/auth-client"
import { isWarehousePortalHost } from "@/lib/warehouse-host"
import { checkWarehouseLoginMembershipAction } from "@/app/actions/warehouse-portal"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
    ArrowLeftRight,
    CheckCircle2,
    Eye,
    EyeOff,
    Loader2,
    Lock,
    Mail,
    QrCode,
    ShieldCheck,
    Warehouse,
} from "lucide-react"
import { toast } from "sonner"

function WarehouseLoginForm() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [showPassword, setShowPassword] = useState(false)
    const [loading, setLoading] = useState(false)
    const [errorMsg, setErrorMsg] = useState<string | null>(null)

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setErrorMsg(null)
        setLoading(true)

        try {
            const signInRes = await authClient.signIn.email({
                email: email.trim(),
                password,
            })

            if (signInRes.error) {
                setErrorMsg(signInRes.error.message || "Email atau password salah")
                setLoading(false)
                return
            }

            const membership = await checkWarehouseLoginMembershipAction()
            if (!membership.allowed) {
                await authClient.signOut()
                setErrorMsg(membership.error || "Akun tidak memiliki akses ke Portal Warehouse")
                setLoading(false)
                return
            }

            toast.success(`Berhasil masuk (${membership.tenantName})`)

            const callbackUrl = searchParams.get("callbackUrl")
            const isWarehouseHost =
                typeof window !== "undefined" &&
                isWarehousePortalHost(window.location.hostname)

            const defaultTarget = isWarehouseHost ? "/" : "/warehouse-portal"
            const safeTarget =
                callbackUrl && callbackUrl.startsWith("/") && !callbackUrl.startsWith("/dashboard")
                    ? callbackUrl
                    : defaultTarget

            router.push(safeTarget)
            router.refresh()
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : "Gagal melakukan login")
        } finally {
            setLoading(false)
        }
    }

    return (
        <div
            className="min-h-screen w-full flex flex-col justify-between px-4 py-8 sm:px-6 lg:px-8 text-slate-100"
            style={{
                background:
                    "radial-gradient(circle at 15% 15%, rgba(16, 185, 129, 0.24), transparent 45%), radial-gradient(circle at 85% 80%, rgba(14, 165, 233, 0.20), transparent 45%), #020617",
            }}
        >
            <div className="mx-auto my-auto grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12">
                {/* Left Branding & Feature Highlights */}
                <div className="space-y-6 text-center lg:text-left">
                    <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-1.5 text-xs font-semibold tracking-wide text-emerald-300">
                        <Warehouse className="h-4 w-4 text-emerald-400" />
                        warehouse.chitraparatama.com
                    </div>

                    <div className="space-y-3">
                        <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
                            Warehouse Audit{" "}
                            <span className="text-emerald-400">&amp; Stock Card</span>
                        </h1>
                        <p className="mx-auto max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base lg:mx-0">
                            Portal khusus pemantauan Stock Card, pencatatan barang masuk &amp; keluar versi mobile, serta verifikasi QR barcode gudang secara real-time.
                        </p>
                    </div>

                    <div className="hidden gap-3 sm:grid sm:grid-cols-3 lg:grid-cols-1 lg:max-w-md">
                        <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-3.5 backdrop-blur">
                            <div className="rounded-xl bg-emerald-500/15 p-2 text-emerald-400">
                                <ArrowLeftRight className="h-5 w-5" />
                            </div>
                            <div className="text-left">
                                <div className="text-sm font-semibold text-white">Input Masuk &amp; Keluar Mobile</div>
                                <div className="text-xs text-slate-400">Sinkron otomatis dengan Qty Saat Ini</div>
                            </div>
                        </div>

                        <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-3.5 backdrop-blur">
                            <div className="rounded-xl bg-sky-500/15 p-2 text-sky-400">
                                <QrCode className="h-5 w-5" />
                            </div>
                            <div className="text-left">
                                <div className="text-sm font-semibold text-white">Integrasi QR Barcode</div>
                                <div className="text-xs text-slate-400">Scan stiker gudang &amp; catat langsung</div>
                            </div>
                        </div>

                        <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-900/60 p-3.5 backdrop-blur">
                            <div className="rounded-xl bg-amber-500/15 p-2 text-amber-400">
                                <CheckCircle2 className="h-5 w-5" />
                            </div>
                            <div className="text-left">
                                <div className="text-sm font-semibold text-white">Akun Terintegrasi ONE-CHITRA</div>
                                <div className="text-xs text-slate-400">Login langsung dengan akun ONE-CHITRA Anda</div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Right Login Card */}
                <div className="mx-auto w-full max-w-md rounded-3xl border border-slate-200/10 bg-white p-6 text-slate-900 shadow-2xl sm:p-8">
                    <div className="mb-6 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-700">
                            <ShieldCheck className="h-4 w-4" />
                            Portal Login
                        </div>
                        <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                            Masuk ke Portal Audit
                        </h2>
                        <p className="text-sm text-slate-500">
                            Gunakan email dan password akun ONE-CHITRA Anda.
                        </p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {errorMsg && (
                            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                                {errorMsg}
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="warehouse-email" className="text-sm font-medium text-slate-700">
                                Email
                            </Label>
                            <div className="relative">
                                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    id="warehouse-email"
                                    type="email"
                                    required
                                    autoComplete="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="nama@chitraparatama.co.id"
                                    className="h-12 rounded-xl border-slate-300 bg-slate-50 pl-10 text-slate-900 placeholder:text-slate-400 focus-visible:border-emerald-500 focus-visible:ring-emerald-500"
                                />
                            </div>
                        </div>

                        <div className="space-y-1.5">
                            <Label htmlFor="warehouse-password" className="text-sm font-medium text-slate-700">
                                Password
                            </Label>
                            <div className="relative">
                                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    id="warehouse-password"
                                    type={showPassword ? "text" : "password"}
                                    required
                                    autoComplete="current-password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="Masukkan password Anda"
                                    className="h-12 rounded-xl border-slate-300 bg-slate-50 pl-10 pr-11 text-slate-900 placeholder:text-slate-400 focus-visible:border-emerald-500 focus-visible:ring-emerald-500"
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowPassword((prev) => !prev)}
                                    className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700"
                                    aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                                >
                                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        <Button
                            type="submit"
                            disabled={loading}
                            className="mt-2 h-12 w-full rounded-xl bg-emerald-600 text-base font-semibold text-white shadow-lg shadow-emerald-600/25 hover:bg-emerald-700"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                    Memverifikasi Akun...
                                </>
                            ) : (
                                "Masuk ke Portal Audit"
                            )}
                        </Button>
                    </form>

                    <div className="mt-6 border-t border-slate-100 pt-4 text-center text-xs text-slate-500">
                        Terhubung dengan User Management ONE-CHITRA
                    </div>
                </div>
            </div>

            <div className="mt-8 text-center text-xs text-slate-500">
                &copy; {new Date().getFullYear()} Chitra Paratama &bull; Warehouse Audit Portal
            </div>
        </div>
    )
}

export default function WarehousePortalLoginPage() {
    return (
        <Suspense fallback={<div className="min-h-screen bg-slate-950" />}>
            <WarehouseLoginForm />
        </Suspense>
    )
}

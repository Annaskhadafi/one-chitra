"use client"

import { Suspense, useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { authClient } from "@/lib/auth-client"
import { isWarehousePortalHost } from "@/lib/warehouse-host"
import { checkWarehouseLoginMembershipAction } from "@/app/actions/warehouse-portal"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, Lock, Mail, QrCode, ShieldCheck, Warehouse } from "lucide-react"
import { toast } from "sonner"

function WarehouseLoginForm() {
    const router = useRouter()
    const searchParams = useSearchParams()
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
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
                setErrorMsg(membership.error || "Akun tidak memiliki akses Tenant Warehouse")
                setLoading(false)
                return
            }

            toast.success(`Selamat datang di Portal Audit (${membership.tenantName})`)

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
        <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-emerald-900 via-slate-900 to-slate-950 flex flex-col justify-between px-4 py-8 text-slate-100">
            <div className="mx-auto w-full max-w-md pt-4 sm:pt-10">
                <div className="mb-8 flex flex-col items-center text-center">
                    <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-500/20 ring-1 ring-emerald-400/40 shadow-lg shadow-emerald-950/50">
                        <Warehouse className="h-8 w-8 text-emerald-400" />
                    </div>
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300">
                        <QrCode className="h-3.5 w-3.5" />
                        Warehouse Audit Portal
                    </div>
                    <h1 className="mt-3 text-2xl font-bold tracking-tight text-white sm:text-3xl">
                        Stock Card Mobile &amp; Audit
                    </h1>
                    <p className="mt-1.5 text-sm text-slate-400">
                        Masuk menggunakan akun auditor yang telah didaftarkan untuk mencatat barang masuk &amp; keluar.
                    </p>
                </div>

                <div className="rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl backdrop-blur sm:p-8">
                    <form onSubmit={handleSubmit} className="space-y-5">
                        {errorMsg && (
                            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
                                {errorMsg}
                            </div>
                        )}

                        <div className="space-y-2">
                            <Label htmlFor="warehouse-email" className="text-slate-200">
                                Email Auditor
                            </Label>
                            <div className="relative">
                                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    id="warehouse-email"
                                    type="email"
                                    required
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    placeholder="auditor@chitraparatama.co.id"
                                    className="h-12 border-slate-700 bg-slate-950/70 pl-10 text-white placeholder:text-slate-500 focus-visible:ring-emerald-500"
                                />
                            </div>
                        </div>

                        <div className="space-y-2">
                            <Label htmlFor="warehouse-password" className="text-slate-200">
                                Password
                            </Label>
                            <div className="relative">
                                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                                <Input
                                    id="warehouse-password"
                                    type="password"
                                    required
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    placeholder="••••••••"
                                    className="h-12 border-slate-700 bg-slate-950/70 pl-10 text-white placeholder:text-slate-500 focus-visible:ring-emerald-500"
                                />
                            </div>
                        </div>

                        <Button
                            type="submit"
                            disabled={loading}
                            className="h-12 w-full rounded-xl bg-emerald-500 text-base font-semibold text-slate-950 hover:bg-emerald-400"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                                    Memverifikasi Akses...
                                </>
                            ) : (
                                "Masuk ke Portal Audit"
                            )}
                        </Button>
                    </form>

                    <div className="mt-6 flex items-center justify-center gap-2 border-t border-slate-800 pt-4 text-xs text-slate-400">
                        <ShieldCheck className="h-4 w-4 text-emerald-400" />
                        Akses Multi-Tenant Warehouse Terisolasi
                    </div>
                </div>
            </div>

            <div className="mt-8 text-center text-xs text-slate-500">
                warehouse.chitraparatama.com &bull; Chitra Paratama Inventory Audit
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

"use client"

import { Suspense, useState } from "react"
import { useSearchParams } from "next/navigation"
import { authClient } from "@/lib/auth-client"
import { isWarehousePortalHost } from "@/lib/warehouse-host"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Info, Loader2 } from "lucide-react"
import { toast } from "sonner"

function WarehouseLoginForm() {
    const searchParams = useSearchParams()
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [showPassword, setShowPassword] = useState(false)
    const [rememberMe, setRememberMe] = useState(true)
    const [showForgotInfo, setShowForgotInfo] = useState(false)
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
                rememberMe,
            })

            if (signInRes.error) {
                setErrorMsg(signInRes.error.message || "Email atau password salah")
                setLoading(false)
                return
            }

            toast.success("Berhasil masuk ke Portal Gudang")

            const callbackUrl = searchParams.get("callbackUrl")
            const isWarehouseHost =
                typeof window !== "undefined" &&
                isWarehousePortalHost(window.location.hostname)

            const defaultTarget = isWarehouseHost ? "/" : "/warehouse-portal"
            const safeTarget =
                callbackUrl && callbackUrl.startsWith("/") && !callbackUrl.startsWith("/dashboard")
                    ? callbackUrl
                    : defaultTarget

            window.location.assign(safeTarget)
        } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : "Gagal melakukan login")
        } finally {
            setLoading(false)
        }
    }

    return (
        <div
            className="relative flex min-h-screen w-full flex-col justify-center overflow-hidden px-5 py-10 sm:px-8 lg:px-12"
            style={{
                background:
                    "linear-gradient(135deg, #257ef0 0%, #1562d1 50%, #0b46a0 100%)",
            }}
        >
            {/* Decorative curved abstract layers & 3D sphere matching reference design */}
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -left-36 -top-32 h-[640px] w-[640px] rounded-full opacity-35 sm:h-[780px] sm:w-[780px]"
                style={{
                    background:
                        "radial-gradient(circle at 35% 35%, #60a5fa 0%, #1d6fe2 58%, transparent 74%)",
                }}
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-28 -top-24 h-[460px] w-[460px] rounded-full opacity-25"
                style={{
                    background:
                        "radial-gradient(circle at 60% 35%, #60a5fa 0%, #1458bd 65%, transparent 78%)",
                }}
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 left-[6%] h-56 w-56 rounded-full sm:left-[12%] sm:h-72 sm:w-72"
                style={{
                    background:
                        "radial-gradient(circle at 32% 28%, #5ca8ff 0%, #1d6ee0 48%, #0a3c91 94%)",
                    boxShadow: "0 24px 60px rgba(4, 24, 68, 0.45)",
                }}
            />
            <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-28 -right-20 h-72 w-72 rounded-full opacity-40"
                style={{
                    background:
                        "radial-gradient(circle at 35% 35%, #3b8ef7 0%, #0c48a3 72%, transparent 85%)",
                }}
            />

            <div className="relative z-10 mx-auto grid w-full max-w-5xl items-center gap-8 lg:grid-cols-[1.1fr_430px] lg:gap-14">
                {/* Left Welcome & Headline Copy */}
                <div className="space-y-3 text-center lg:text-left">
                    <h1 className="text-4xl font-extrabold tracking-tight text-white uppercase sm:text-5xl lg:text-[3.5rem] lg:leading-none">
                        WELCOME
                    </h1>
                    <p className="text-sm font-bold tracking-[0.14em] text-blue-50 uppercase sm:text-base">
                        WAREHOUSE STOCK CARD PORTAL
                    </p>
                    <p className="mx-auto max-w-md pt-1 text-sm leading-relaxed text-blue-100/90 sm:text-[15px] lg:mx-0">
                        Portal khusus pemantauan Stock Card, pencatatan barang masuk &amp; keluar versi mobile, serta verifikasi QR barcode gudang secara real-time.
                    </p>
                </div>

                {/* Right White Sign In Card */}
                <div className="mx-auto w-full max-w-[430px] rounded-[28px] bg-white p-7 text-slate-900 shadow-[0_24px_60px_-15px_rgba(5,28,77,0.45)] sm:p-10">
                    <div className="mb-7 space-y-1.5">
                        <h2 className="text-3xl font-extrabold tracking-tight text-[#0c3c8c]">
                            Sign in
                        </h2>
                        <p className="text-xs text-slate-500 sm:text-sm">
                            Masuk menggunakan akun petugas gudang Anda.
                        </p>
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-4">
                        {errorMsg && (
                            <div
                                role="alert"
                                className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700"
                            >
                                {errorMsg}
                            </div>
                        )}

                        {showForgotInfo && (
                            <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs leading-relaxed text-blue-900">
                                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#0e4ca4]" />
                                <span>
                                    Untuk reset password atau pemulihan akun, silakan hubungi Admin Warehouse atau Tim IT Chitra Paratama.
                                </span>
                            </div>
                        )}

                        <div>
                            <Label htmlFor="warehouse-email" className="sr-only">
                                Email
                            </Label>
                            <Input
                                id="warehouse-email"
                                type="email"
                                required
                                autoComplete="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Email"
                                className="h-12 rounded-xl border-slate-200 bg-slate-50/75 px-4 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-[#1a6be0] focus-visible:bg-white focus-visible:ring-[#1a6be0]/20"
                            />
                        </div>

                        <div className="relative">
                            <Label htmlFor="warehouse-password" className="sr-only">
                                Password
                            </Label>
                            <Input
                                id="warehouse-password"
                                type={showPassword ? "text" : "password"}
                                required
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Password"
                                className="h-12 rounded-xl border-slate-200 bg-slate-50/75 pl-4 pr-16 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:border-[#1a6be0] focus-visible:bg-white focus-visible:ring-[#1a6be0]/20"
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword((prev) => !prev)}
                                className="absolute right-3.5 top-1/2 -translate-y-1/2 cursor-pointer px-1 py-1 text-xs font-bold tracking-wider text-[#0e4ca4] uppercase transition-colors hover:text-[#1c72e8]"
                                aria-label={showPassword ? "Sembunyikan password" : "Lihat password"}
                            >
                                {showPassword ? "HIDE" : "SHOW"}
                            </button>
                        </div>

                        <div className="flex items-center justify-between pt-0.5">
                            <div className="flex items-center gap-2">
                                <Checkbox
                                    id="warehouse-remember"
                                    checked={rememberMe}
                                    onCheckedChange={(checked) => setRememberMe(checked === true)}
                                    className="border-slate-300 data-[state=checked]:border-[#0e4ca4] data-[state=checked]:bg-[#0e4ca4]"
                                />
                                <label
                                    htmlFor="warehouse-remember"
                                    className="cursor-pointer select-none text-xs font-medium text-slate-600"
                                >
                                    Remember me
                                </label>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowForgotInfo((prev) => !prev)}
                                className="cursor-pointer text-xs font-medium text-slate-500 transition-colors hover:text-[#0e4ca4]"
                            >
                                Forgot Password?
                            </button>
                        </div>

                        <Button
                            type="submit"
                            disabled={loading}
                            className="mt-2 h-12 w-full cursor-pointer rounded-xl border-0 bg-gradient-to-r from-[#1c72e8] to-[#0b4ba8] text-sm font-bold text-white shadow-lg shadow-blue-700/30 transition-all hover:from-[#1665d4] hover:to-[#083f91]"
                        >
                            {loading ? (
                                <>
                                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                    Memverifikasi...
                                </>
                            ) : (
                                "Sign in"
                            )}
                        </Button>
                    </form>

                    <div className="mt-7 border-t border-slate-100 pt-5 text-center text-xs text-slate-500">
                        Belum punya akses?{" "}
                        <span className="font-semibold text-[#0e4ca4]">
                            Akun dikelola Admin Warehouse
                        </span>
                    </div>
                </div>
            </div>
        </div>
    )
}

export default function WarehousePortalLoginPage() {
    return (
        <Suspense
            fallback={
                <div
                    className="min-h-screen w-full"
                    style={{
                        background:
                            "linear-gradient(135deg, #257ef0 0%, #1562d1 50%, #0b46a0 100%)",
                    }}
                />
            }
        >
            <WarehouseLoginForm />
        </Suspense>
    )
}

import { Suspense } from "react"
import { getActiveSessions, getSessionTrafficAnalytics } from "@/app/actions/security"
import { SessionsTable } from "./_components/sessions-table"

export default async function SessionsPage() {
    const [sessions, analytics] = await Promise.all([
        getActiveSessions(),
        getSessionTrafficAnalytics(),
    ])

    return (
        <div className="p-6 space-y-6">
            <div>
                <h1 className="text-2xl font-bold tracking-tight">Sessions &amp; Traffic Monitor</h1>
                <p className="text-muted-foreground">
                    Pantau siapa yang sedang mengakses aplikasi, jam akses, halaman yang dikunjungi, trafik harian/bulanan, dan kelola active sessions.
                </p>
            </div>
            <Suspense fallback={<div className="text-muted-foreground text-sm">Loading sessions &amp; analytics…</div>}>
                <SessionsTable sessions={sessions} analytics={analytics} />
            </Suspense>
        </div>
    )
}

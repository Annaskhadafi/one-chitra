"use client"

import { useEffect, useRef } from "react"
import { usePathname } from "next/navigation"

export function PageVisitTracker() {
    const pathname = usePathname()
    const lastSentRef = useRef<{ path: string; at: number } | null>(null)

    useEffect(() => {
        if (!pathname) return

        const sendVisit = (force = false) => {
            if (document.visibilityState !== "visible") return
            const now = Date.now()
            const last = lastSentRef.current
            if (!force && last && last.path === pathname && now - last.at < 25_000) {
                return
            }

            lastSentRef.current = { path: pathname, at: now }
            fetch("/api/analytics/page-visit", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    path: pathname,
                    pageTitle: typeof document !== "undefined" ? document.title : null,
                }),
                keepalive: true,
            }).catch(() => {})
        }

        // Small delay so document.title updates on client navigation
        const timeoutId = window.setTimeout(() => sendVisit(false), 350)
        // Heartbeat every 2 minutes while user stays on page
        const intervalId = window.setInterval(() => sendVisit(true), 120_000)

        return () => {
            window.clearTimeout(timeoutId)
            window.clearInterval(intervalId)
        }
    }, [pathname])

    return null
}

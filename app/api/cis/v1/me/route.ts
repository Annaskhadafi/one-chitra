import { cisRoute } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

export const GET = cisRoute(async ({ email, name, role }) => ({ email, name, role }))

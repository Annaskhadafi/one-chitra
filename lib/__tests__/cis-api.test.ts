import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/cis/identity", () => ({ findCisUser: vi.fn() }))
vi.mock("@/lib/cis/queries", () => ({ searchStock: vi.fn(), findOrders: vi.fn() }))
vi.mock("@/lib/rbac", () => ({ checkPermission: vi.fn() }))

import { findCisUser } from "@/lib/cis/identity"
import { findOrders, searchStock } from "@/lib/cis/queries"
import { checkPermission } from "@/lib/rbac"
import { GET as getMe } from "@/app/api/cis/v1/me/route"
import { GET as getOrders } from "@/app/api/cis/v1/orders/route"
import { GET as getStock } from "@/app/api/cis/v1/stock/route"

const SECRET = "rahasia-uji-cis-yang-panjangnya-lebih-dari-32"
const user = { id: "u1", email: "sales@chitra.test", name: "Sales Uji", role: "staff" }

function token(claims: Record<string, unknown> = {}, secret = SECRET, alg = "HS256") {
    const now = Math.floor(Date.now() / 1000)
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url")
    const body = `${encode({ alg, typ: "JWT" })}.${encode({
        iss: "cis-gateway", aud: "one-chitra", email: user.email, iat: now, exp: now + 60, ...claims,
    })}`
    return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`
}

function request(path: string, bearer: string | null = token()) {
    return new Request(`http://localhost/api/cis/v1/${path}`, {
        headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
    })
}

beforeEach(() => {
    vi.stubEnv("CIS_SERVICE_SECRET", SECRET)
    vi.mocked(findCisUser).mockResolvedValue(user)
    vi.mocked(checkPermission).mockResolvedValue(true)
    vi.mocked(searchStock).mockResolvedValue([])
    vi.mocked(findOrders).mockResolvedValue([])
    vi.spyOn(console, "info").mockImplementation(() => undefined)
    vi.spyOn(console, "error").mockImplementation(() => undefined)
})
afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
    vi.resetAllMocks()
})

describe("token layanan CIS", () => {
    it("mati selama rahasia tidak diisi atau terlalu pendek", async () => {
        for (const secret of ["", "pendek"]) {
            vi.stubEnv("CIS_SERVICE_SECRET", secret)
            expect((await getMe(request("me"))).status).toBe(503)
        }
        expect(findCisUser).not.toHaveBeenCalled()
    })

    it("menolak permintaan tanpa token dan token yang tidak sah", async () => {
        const now = Math.floor(Date.now() / 1000)
        const bad = [
            null,
            "bukan.token",
            token({}, "rahasia-lain-yang-juga-panjang-sekali-123"),
            token({ aud: "hero" }),
            token({ iss: "lain" }),
            token({ exp: now - 1 }),
            token({ exp: now + 3600 }),
            token({ iat: now + 600, exp: now + 660 }),
            token({ email: undefined }),
            token({}, SECRET, "none"),
        ]
        for (const bearer of bad) {
            expect((await getMe(request("me", bearer))).status).toBe(401)
        }
        expect(findCisUser).not.toHaveBeenCalled()
    })

    it("mengembalikan akun pemilik email di dalam token", async () => {
        const response = await getMe(request("me", token({ email: "Sales@Chitra.test" })))
        expect(response.status).toBe(200)
        expect(response.headers.get("cache-control")).toBe("no-store")
        expect(await response.json()).toEqual({ email: user.email, name: user.name, role: user.role })
        expect(findCisUser).toHaveBeenCalledWith("sales@chitra.test")
    })

    it("menolak email yang tidak punya akun aktif", async () => {
        vi.mocked(findCisUser).mockResolvedValue(null)
        expect((await getMe(request("me"))).status).toBe(403)
    })
})

describe("stok", () => {
    it("meminta hak stocks:view milik pengguna itu", async () => {
        vi.mocked(checkPermission).mockRejectedValue(new Error("Permission denied: Missing stocks:view"))
        expect((await getStock(request("stock?q=ban"))).status).toBe(403)
        expect(checkPermission).toHaveBeenCalledWith("stocks", "view", { user: { id: "u1" } })
        expect(searchStock).not.toHaveBeenCalled()
    })

    it("menolak kata kunci yang terlalu pendek", async () => {
        expect((await getStock(request("stock?q=b"))).status).toBe(400)
        expect((await getStock(request("stock"))).status).toBe(400)
        expect(searchStock).not.toHaveBeenCalled()
    })

    it("mencari atas nama pengguna itu", async () => {
        const item = { materialNumber: "M1", description: "Ban", brand: "X", sloc: "S1", warehouse: "Gudang", total: 5, booked: 1, available: 4, updatedAt: new Date("2026-12-30T00:00:00.000Z") }
        vi.mocked(searchStock).mockResolvedValue([item])
        const response = await getStock(request("stock?q=%20ban%20"))
        expect(await response.json()).toEqual({ items: [{ ...item, updatedAt: "2026-12-30T00:00:00.000Z" }] })
        expect(searchStock).toHaveBeenCalledWith("u1", "ban")
    })

    it("tidak membocorkan rincian galat database", async () => {
        vi.mocked(searchStock).mockRejectedValue(new Error("password authentication failed for user x"))
        const response = await getStock(request("stock?q=ban"))
        expect(response.status).toBe(500)
        expect(await response.text()).not.toContain("password")
    })
})

describe("sales order", () => {
    it("meminta hak sales-orders:view", async () => {
        vi.mocked(checkPermission).mockRejectedValue(new Error("User has no assigned role"))
        expect((await getOrders(request("orders?no=SO-1"))).status).toBe(403)
        expect(checkPermission).toHaveBeenCalledWith("sales-orders", "view", { user: { id: "u1" } })
    })

    it("mewajibkan nomor dan menjawab 404 bila tidak ada", async () => {
        expect((await getOrders(request("orders"))).status).toBe(400)
        expect((await getOrders(request("orders?no=SO-20261230-001"))).status).toBe(404)
        expect(findOrders).toHaveBeenCalledWith("SO-20261230-001")
    })
})

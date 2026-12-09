import "server-only"

import { db } from "@/db"
import {
    user,
    warehouses,
    warehouseTenants,
    warehouseTenantUsers,
    warehouseTenantWarehouses,
} from "@/db/schema"
import { getUserRoleCached } from "@/lib/rbac"
import { and, asc, eq, inArray } from "drizzle-orm"

export type WarehouseTenantRole = "viewer" | "auditor" | "admin"

export interface WarehouseTenantSummary {
    id: number
    name: string
    code: string
    description: string | null
    isActive: boolean
    warehouses: {
        warehouseId: number
        sloc: string
        description: string | null
        type: string | null
    }[]
    users: {
        id: number
        userId: string
        name: string
        email: string
        role: WarehouseTenantRole
    }[]
}

export interface ActivePortalTenant {
    id: number
    name: string
    code: string
    role: WarehouseTenantRole
    warehouseIds: number[]
}

export interface WarehousePortalContext {
    userId: string
    userName: string
    userEmail: string
    isGlobalAdmin: boolean
    tenants: ActivePortalTenant[]
    activeTenant: ActivePortalTenant | null
}

export function normalizeTenantRole(role: string | null | undefined): WarehouseTenantRole {
    const r = (role || "").toLowerCase()
    if (r === "admin") return "admin"
    if (r === "viewer") return "viewer"
    return "auditor"
}

export async function listWarehouseTenantsAdmin(): Promise<WarehouseTenantSummary[]> {
    const [tenants, tenantWhs, tenantUsers] = await Promise.all([
        db.select().from(warehouseTenants).orderBy(asc(warehouseTenants.name)),
        db
            .select({
                tenantId: warehouseTenantWarehouses.tenantId,
                warehouseId: warehouses.id,
                sloc: warehouses.sloc,
                description: warehouses.description,
                type: warehouses.type,
            })
            .from(warehouseTenantWarehouses)
            .innerJoin(warehouses, eq(warehouseTenantWarehouses.warehouseId, warehouses.id)),
        db
            .select({
                id: warehouseTenantUsers.id,
                tenantId: warehouseTenantUsers.tenantId,
                userId: warehouseTenantUsers.userId,
                role: warehouseTenantUsers.role,
                name: user.name,
                email: user.email,
            })
            .from(warehouseTenantUsers)
            .innerJoin(user, eq(warehouseTenantUsers.userId, user.id)),
    ])

    return tenants.map((t) => ({
        id: t.id,
        name: t.name,
        code: t.code,
        description: t.description,
        isActive: t.isActive,
        warehouses: tenantWhs.filter((w) => w.tenantId === t.id),
        users: tenantUsers
            .filter((u) => u.tenantId === t.id)
            .map((u) => ({
                id: u.id,
                userId: u.userId,
                name: u.name,
                email: u.email,
                role: normalizeTenantRole(u.role),
            })),
    }))
}

export async function getWarehousePortalContext(
    userId: string,
    preferredTenantId?: number,
): Promise<WarehousePortalContext | null> {
    const [dbUser, roleStr] = await Promise.all([
        db.query.user.findFirst({
            where: eq(user.id, userId),
            columns: { id: true, name: true, email: true },
        }),
        getUserRoleCached(userId),
    ])

    if (!dbUser) return null

    const isGlobalAdmin = Boolean(roleStr && roleStr.toLowerCase().includes("admin"))

    const memberships = await db
        .select({
            tenantId: warehouseTenants.id,
            name: warehouseTenants.name,
            code: warehouseTenants.code,
            isActive: warehouseTenants.isActive,
            role: warehouseTenantUsers.role,
        })
        .from(warehouseTenantUsers)
        .innerJoin(warehouseTenants, eq(warehouseTenantUsers.tenantId, warehouseTenants.id))
        .where(and(eq(warehouseTenantUsers.userId, userId), eq(warehouseTenants.isActive, true)))
        .orderBy(asc(warehouseTenants.name))

    let tenantRoles: { id: number; name: string; code: string; role: WarehouseTenantRole }[] =
        memberships.map((m) => ({
            id: m.tenantId,
            name: m.name,
            code: m.code,
            role: normalizeTenantRole(m.role),
        }))

    if (tenantRoles.length === 0 && isGlobalAdmin) {
        const activeTenants = await db
            .select({
                id: warehouseTenants.id,
                name: warehouseTenants.name,
                code: warehouseTenants.code,
            })
            .from(warehouseTenants)
            .where(eq(warehouseTenants.isActive, true))
            .orderBy(asc(warehouseTenants.name))

        tenantRoles = activeTenants.map((t) => ({
            ...t,
            role: "admin" as const,
        }))
    }

    if (tenantRoles.length === 0) {
        const defaultTenant: ActivePortalTenant = {
            id: 0,
            name: "Semua Gudang (Akses Standar)",
            code: "ALL-WH",
            role: isGlobalAdmin ? "admin" : "auditor",
            warehouseIds: [],
        }

        return {
            userId: dbUser.id,
            userName: dbUser.name,
            userEmail: dbUser.email,
            isGlobalAdmin,
            tenants: [defaultTenant],
            activeTenant: defaultTenant,
        }
    }

    const tenantIds = tenantRoles.map((t) => t.id)
    const whRows = await db
        .select({
            tenantId: warehouseTenantWarehouses.tenantId,
            warehouseId: warehouseTenantWarehouses.warehouseId,
        })
        .from(warehouseTenantWarehouses)
        .where(inArray(warehouseTenantWarehouses.tenantId, tenantIds))

    const tenants: ActivePortalTenant[] = tenantRoles.map((t) => ({
        ...t,
        warehouseIds: whRows.filter((w) => w.tenantId === t.id).map((w) => w.warehouseId),
    }))

    const activeTenant =
        (preferredTenantId ? tenants.find((t) => t.id === preferredTenantId) : undefined) ||
        tenants[0] ||
        null

    return {
        userId: dbUser.id,
        userName: dbUser.name,
        userEmail: dbUser.email,
        isGlobalAdmin,
        tenants,
        activeTenant,
    }
}

export async function canUserInputForWarehouseInPortal(
    userId: string,
    warehouseId: number | null | undefined,
): Promise<{ allowed: boolean; role: WarehouseTenantRole | null }> {
    const ctx = await getWarehousePortalContext(userId)
    if (!ctx) return { allowed: false, role: null }

    if (ctx.isGlobalAdmin) {
        return { allowed: true, role: "admin" }
    }

    if (!warehouseId) {
        const hasAdminOrAuditor = ctx.tenants.some((t) => t.role === "admin" || t.role === "auditor")
        return { allowed: hasAdminOrAuditor, role: hasAdminOrAuditor ? "auditor" : null }
    }

    // Default fallback access (id === 0, warehouseIds === []) allows any ONE-CHITRA user
    const hasDefaultAccess = ctx.tenants.some(
        (t) => t.id === 0 && (t.role === "auditor" || t.role === "admin"),
    )
    if (hasDefaultAccess) {
        return { allowed: true, role: "auditor" }
    }

    const matched = ctx.tenants.find(
        (t) => t.warehouseIds.includes(warehouseId) && (t.role === "auditor" || t.role === "admin"),
    )

    if (!matched) return { allowed: false, role: null }
    return { allowed: true, role: matched.role }
}

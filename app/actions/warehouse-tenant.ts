"use server"

import { db } from "@/db"
import {
    user,
    warehouses,
    warehouseTenants,
    warehouseTenantUsers,
    warehouseTenantWarehouses,
} from "@/db/schema"
import { getAuthenticatedSession, getUserRoleCached } from "@/lib/rbac"
import { listWarehouseTenantsAdmin, type WarehouseTenantRole } from "@/lib/warehouse-tenant"
import { and, asc, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"

async function requireTenantAdmin() {
    const session = await getAuthenticatedSession("stock-card", "edit")
    const role = await getUserRoleCached(session.user.id)
    if (!role) {
        throw new Error("Permission denied")
    }
    return session
}

export async function getWarehouseTenantAdminDataAction() {
    await getAuthenticatedSession("stock-card", "view")

    const [tenants, allWarehouses, allUsers] = await Promise.all([
        listWarehouseTenantsAdmin(),
        db
            .select({
                id: warehouses.id,
                sloc: warehouses.sloc,
                description: warehouses.description,
                type: warehouses.type,
            })
            .from(warehouses)
            .orderBy(asc(warehouses.sloc)),
        db
            .select({
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role,
            })
            .from(user)
            .orderBy(asc(user.name)),
    ])

    return { tenants, allWarehouses, allUsers }
}

export async function createWarehouseTenantAction(input: {
    name: string
    code: string
    description?: string
    warehouseIds: number[]
}) {
    await requireTenantAdmin()

    const name = input.name.trim()
    const code = input.code.trim().toUpperCase().replace(/\s+/g, "-")
    if (!name || !code) {
        return { success: false, error: "Nama dan kode tenant wajib diisi" }
    }

    const [created] = await db
        .insert(warehouseTenants)
        .values({
            name,
            code,
            description: input.description?.trim() || null,
            isActive: true,
        })
        .returning()

    if (input.warehouseIds.length > 0) {
        await db.insert(warehouseTenantWarehouses).values(
            input.warehouseIds.map((warehouseId) => ({
                tenantId: created.id,
                warehouseId,
            })),
        )
    }

    revalidatePath("/dashboard/stock-card")
    revalidatePath("/warehouse-portal")
    return { success: true, tenant: created }
}

export async function updateWarehouseTenantStatusAction(tenantId: number, isActive: boolean) {
    await requireTenantAdmin()

    await db
        .update(warehouseTenants)
        .set({ isActive, updatedAt: new Date() })
        .where(eq(warehouseTenants.id, tenantId))

    revalidatePath("/dashboard/stock-card")
    revalidatePath("/warehouse-portal")
    return { success: true }
}

export async function updateWarehouseTenantWarehousesAction(tenantId: number, warehouseIds: number[]) {
    await requireTenantAdmin()

    await db.transaction(async (tx) => {
        await tx.delete(warehouseTenantWarehouses).where(eq(warehouseTenantWarehouses.tenantId, tenantId))
        if (warehouseIds.length > 0) {
            await tx.insert(warehouseTenantWarehouses).values(
                warehouseIds.map((warehouseId) => ({
                    tenantId,
                    warehouseId,
                })),
            )
        }
    })

    revalidatePath("/dashboard/stock-card")
    revalidatePath("/warehouse-portal")
    return { success: true }
}

export async function upsertWarehouseTenantUserAction(input: {
    tenantId: number
    userId: string
    role: WarehouseTenantRole
}) {
    await requireTenantAdmin()

    await db
        .insert(warehouseTenantUsers)
        .values({
            tenantId: input.tenantId,
            userId: input.userId,
            role: input.role,
        })
        .onConflictDoUpdate({
            target: [warehouseTenantUsers.tenantId, warehouseTenantUsers.userId],
            set: { role: input.role },
        })

    revalidatePath("/dashboard/stock-card")
    revalidatePath("/warehouse-portal")
    return { success: true }
}

export async function removeWarehouseTenantUserAction(tenantId: number, userId: string) {
    await requireTenantAdmin()

    await db
        .delete(warehouseTenantUsers)
        .where(
            and(
                eq(warehouseTenantUsers.tenantId, tenantId),
                eq(warehouseTenantUsers.userId, userId),
            ),
        )

    revalidatePath("/dashboard/stock-card")
    revalidatePath("/warehouse-portal")
    return { success: true }
}

export async function deleteWarehouseTenantAction(tenantId: number) {
    await requireTenantAdmin()

    await db.delete(warehouseTenants).where(eq(warehouseTenants.id, tenantId))

    revalidatePath("/dashboard/stock-card")
    revalidatePath("/warehouse-portal")
    return { success: true }
}

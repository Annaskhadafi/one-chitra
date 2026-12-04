"use server"

import { db } from "@/db"
import { user, session as sessionTable } from "@/db/schema/auth"
import { roles, permissions, rolePermissions } from "@/db/schema"
import { auditLogs } from "@/db/schema/audit-logs"
import { userPageVisits } from "@/db/schema/user-page-visits"
import { userWarehouseAccess } from "@/db/schema/user-warehouse-access"
import { eq, desc, and, gte, lte, ilike, sql, count, or } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { auth } from "@/lib/auth"
import { getAuthenticatedSession } from "@/lib/rbac"
import { syncPermissions } from "@/app/actions/permissions"

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function writeAuditLog(
    userId: string,
    action: string,
    description: string
) {
    try {
        await db.insert(auditLogs).values({ userId, action, description })
    } catch {
        // Non-blocking — audit log failure should not break the main flow
    }
}

// ─── Overview Stats ───────────────────────────────────────────────────────────

export async function getSecurityStats() {
    await getAuthenticatedSession("security", "view")

    const [userCount] = await db.select({ count: count() }).from(user)
    const [roleCount] = await db.select({ count: count() }).from(roles)
    const [permCount] = await db.select({ count: count() }).from(permissions)
    const [bannedCount] = await db
        .select({ count: count() })
        .from(user)
        .where(eq(user.banned, true))
    const [activeSessionCount] = await db
        .select({ count: count() })
        .from(sessionTable)
        .where(gte(sessionTable.expiresAt, new Date()))

    const recentLogs = await db
        .select({
            id: auditLogs.id,
            userId: auditLogs.userId,
            action: auditLogs.action,
            description: auditLogs.description,
            createdAt: auditLogs.createdAt,
            userName: user.name,
            userEmail: user.email,
        })
        .from(auditLogs)
        .leftJoin(user, eq(auditLogs.userId, user.id))
        .orderBy(desc(auditLogs.createdAt))
        .limit(10)

    return {
        userCount: userCount.count,
        roleCount: roleCount.count,
        permissionCount: permCount.count,
        bannedCount: bannedCount.count,
        activeSessionCount: activeSessionCount.count,
        recentLogs,
    }
}

// ─── Users ────────────────────────────────────────────────────────────────────

export async function getSecurityUsers() {
    await getAuthenticatedSession("security", "view")
    return await db.select().from(user).orderBy(desc(user.createdAt))
}

export async function createSecurityUser(data: {
    name: string
    email: string
    password: string
    role: string
    department?: string
    jobTitle?: string
}) {
    const session = await getAuthenticatedSession("security", "create")

    try {
        const result = await auth.api.signUpEmail({
            body: { name: data.name, email: data.email, password: data.password },
        })

        if (result.user) {
            await db.update(user).set({
                role: data.role,
                department: data.department?.trim() ? data.department.trim() : null,
                jobTitle: data.jobTitle?.trim() ? data.jobTitle.trim() : null,
                updatedAt: new Date(),
            }).where(eq(user.id, result.user.id))
        }

        await writeAuditLog(
            session.user.id,
            "user.create",
            `Created user ${data.email} with role ${data.role}`
        )

        revalidatePath("/dashboard/security/users")
        return { success: true, userId: result.user.id }
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : "Failed to create user",
        }
    }
}

export async function updateSecurityUserRole(targetUserId: string, newRole: string) {
    const session = await getAuthenticatedSession("security", "edit")

    const [targetUser] = await db.select().from(user).where(eq(user.id, targetUserId))
    if (!targetUser) return { success: false, error: "User not found" }

    await db.update(user).set({ role: newRole, updatedAt: new Date() }).where(eq(user.id, targetUserId))

    await writeAuditLog(
        session.user.id,
        "user.role_change",
        `Changed role of ${targetUser.email} from ${targetUser.role} to ${newRole}`
    )

    revalidatePath("/dashboard/security/users")
    return { success: true }
}

export async function updateSecurityUserAccessSettings(
    targetUserId: string,
    data: { role: string; warehouseAccesses: Array<{ warehouseId: number; accessLevel: "view" | "edit" }> }
) {
    const session = await getAuthenticatedSession("security", "edit")

    try {
        await db.transaction(async (tx) => {
            // 1. Update role
            await tx
                .update(user)
                .set({ role: data.role, updatedAt: new Date() })
                .where(eq(user.id, targetUserId))

            // 2. Clear existing warehouse access
            await tx
                .delete(userWarehouseAccess)
                .where(eq(userWarehouseAccess.userId, targetUserId))

            // 3. Insert new warehouse access if any
            if (data.warehouseAccesses.length > 0) {
                await tx.insert(userWarehouseAccess).values(
                    data.warehouseAccesses.map((wa) => ({
                        userId: targetUserId,
                        warehouseId: wa.warehouseId,
                        accessLevel: wa.accessLevel,
                    }))
                )
            }
        })

        await writeAuditLog(
            session.user.id,
            "user.access_update",
            `Updated role and warehouse access for user ${targetUserId}`
        )

        revalidatePath("/dashboard/security/users")
        return { success: true }
    } catch (error) {
        console.error("Failed to update user access settings:", error)
        return {
            success: false,
            error: error instanceof Error ? error.message : "Failed to update access settings",
        }
    }
}


export async function updateSecurityUserProfile(targetUserId: string, data: {
    name?: string
    department?: string
    jobTitle?: string
}) {
    const session = await getAuthenticatedSession("security", "edit")

    const [targetUser] = await db.select().from(user).where(eq(user.id, targetUserId))
    if (!targetUser) return { success: false, error: "User not found" }

    const name = data.name?.trim() ?? ""
    if (!name) {
        return { success: false, error: "Name is required" }
    }

    await db.update(user).set({
        name,
        department: data.department?.trim() ? data.department.trim() : null,
        jobTitle: data.jobTitle?.trim() ? data.jobTitle.trim() : null,
        updatedAt: new Date(),
    }).where(eq(user.id, targetUserId))

    await writeAuditLog(
        session.user.id,
        "user.profile_update",
        `Updated profile fields for ${targetUser.email}`
    )

    revalidatePath("/dashboard/security/users")
    return { success: true }
}

export async function banSecurityUser(targetUserId: string, reason: string) {
    const session = await getAuthenticatedSession("security", "edit")

    const [targetUser] = await db.select().from(user).where(eq(user.id, targetUserId))
    if (!targetUser) return { success: false, error: "User not found" }

    await db
        .update(user)
        .set({ banned: true, banReason: reason, updatedAt: new Date() })
        .where(eq(user.id, targetUserId))

    await writeAuditLog(
        session.user.id,
        "user.ban",
        `Banned user ${targetUser.email}. Reason: ${reason}`
    )

    revalidatePath("/dashboard/security/users")
    return { success: true }
}

export async function unbanSecurityUser(targetUserId: string) {
    const session = await getAuthenticatedSession("security", "edit")

    const [targetUser] = await db.select().from(user).where(eq(user.id, targetUserId))
    if (!targetUser) return { success: false, error: "User not found" }

    await db
        .update(user)
        .set({ banned: false, banReason: null, banExpires: null, updatedAt: new Date() })
        .where(eq(user.id, targetUserId))

    await writeAuditLog(
        session.user.id,
        "user.unban",
        `Unbanned user ${targetUser.email}`
    )

    revalidatePath("/dashboard/security/users")
    return { success: true }
}

export async function deleteSecurityUser(targetUserId: string) {
    const session = await getAuthenticatedSession("security", "delete")

    const [targetUser] = await db.select().from(user).where(eq(user.id, targetUserId))
    if (!targetUser) return { success: false, error: "User not found" }

    // Prevent deleting yourself
    if (targetUserId === session.user.id) {
        return { success: false, error: "Cannot delete your own account" }
    }

    try {
        await db.delete(user).where(eq(user.id, targetUserId))

        await writeAuditLog(
            session.user.id,
            "user.delete",
            `Deleted user ${targetUser.email}`
        )

        revalidatePath("/dashboard/security/users")
        return { success: true }
    } catch (error: unknown) {
        const errorCode = typeof error === "object" && error !== null && "code" in error
            ? String((error as { code: unknown }).code)
            : undefined
        const errorMessage = error instanceof Error
            ? error.message
            : typeof error === "string"
                ? error
                : ""

        // Cek jika error adalah constraint violation dari database
        if (errorCode === "23503" || errorMessage.includes("foreign key constraint") || errorMessage.includes("violates foreign key")) {
            return {
                success: false,
                error: "Tidak bisa menghapus user yang masih memiliki kaitan riwayat transaksi di sistem. Rekomendasi: Gunakan fitur 'Ban User' untuk menonaktifkan pengguna ini."
            }
        }
        return {
            success: false,
            error: "Gagal menghapus user. Terjadi kesalahan pada database."
        }
    }
}

export async function bulkCreateSecurityUsers(
    users: Array<{ name: string; email: string; password: string; role: string; department?: string; jobTitle?: string }>
) {
    const session = await getAuthenticatedSession("security", "create")

    const results: Array<{ email: string; success: boolean; error?: string }> = []

    for (const data of users) {
        try {
            const result = await auth.api.signUpEmail({
                body: { name: data.name, email: data.email, password: data.password },
            })

            if (result.user) {
                await db.update(user).set({
                    role: data.role,
                    department: data.department?.trim() ? data.department.trim() : null,
                    jobTitle: data.jobTitle?.trim() ? data.jobTitle.trim() : null,
                    updatedAt: new Date(),
                }).where(eq(user.id, result.user.id))
            }

            await writeAuditLog(
                session.user.id,
                "user.create",
                `Bulk imported user ${data.email} with role ${data.role}`
            )

            results.push({ email: data.email, success: true })
        } catch (error) {
            results.push({
                email: data.email,
                success: false,
                error: error instanceof Error ? error.message : "Failed to create user",
            })
        }
    }

    revalidatePath("/dashboard/security/users")
    return { success: true, results }
}

// ─── Roles ────────────────────────────────────────────────────────────────────

const PROTECTED_ROLES = ["admin", "manager", "staff", "superuser"]

export async function getSecurityRoles() {
    await getAuthenticatedSession("security", "view")

    const allRoles = await db.select().from(roles).orderBy(roles.id)

    const rolesWithPermissions = await Promise.all(
        allRoles.map(async (role) => {
            const perms = await db
                .select({
                    permissionId: rolePermissions.permissionId,
                    resource: permissions.resource,
                    action: permissions.action,
                })
                .from(rolePermissions)
                .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
                .where(eq(rolePermissions.roleId, role.id))

            // Count users with this role
            const [userCount] = await db
                .select({ count: count() })
                .from(user)
                .where(ilike(user.role, role.name))

            return {
                ...role,
                permissions: perms,
                userCount: userCount.count,
                isProtected: PROTECTED_ROLES.includes(role.name.toLowerCase()),
            }
        })
    )

    return rolesWithPermissions
}

export async function getAllSecurityPermissions() {
    await getAuthenticatedSession("security", "view")
    await syncPermissions()
    return await db.select().from(permissions).orderBy(permissions.resource, permissions.action)
}

export async function createSecurityRole(data: {
    name: string
    description: string
    permissionIds: number[]
}) {
    const session = await getAuthenticatedSession("security", "create")

    try {
        const [newRole] = await db
            .insert(roles)
            .values({ name: data.name, description: data.description })
            .returning()

        if (data.permissionIds.length > 0) {
            await db.insert(rolePermissions).values(
                data.permissionIds.map((permId) => ({
                    roleId: newRole.id,
                    permissionId: permId,
                }))
            )
        }

        await writeAuditLog(
            session.user.id,
            "role.create",
            `Created role "${data.name}" with ${data.permissionIds.length} permissions`
        )

        revalidatePath("/dashboard/security/roles")
        return { success: true, roleId: newRole.id }
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : "Failed to create role",
        }
    }
}

export async function updateSecurityRole(
    roleId: number,
    data: { name?: string; description?: string; permissionIds?: number[] }
) {
    const session = await getAuthenticatedSession("security", "edit")

    const [existingRole] = await db.select().from(roles).where(eq(roles.id, roleId))
    if (!existingRole) return { success: false, error: "Role not found" }

    if (
        existingRole.name &&
        PROTECTED_ROLES.includes(existingRole.name.toLowerCase()) &&
        data.name &&
        data.name.toLowerCase() !== existingRole.name.toLowerCase()
    ) {
        return { success: false, error: "Cannot rename a protected role" }
    }

    if (data.name || data.description) {
        await db
            .update(roles)
            .set({ name: data.name ?? existingRole.name, description: data.description ?? existingRole.description })
            .where(eq(roles.id, roleId))
    }

    if (data.permissionIds !== undefined) {
        // Replace all permissions for this role
        await db.delete(rolePermissions).where(eq(rolePermissions.roleId, roleId))
        if (data.permissionIds.length > 0) {
            await db.insert(rolePermissions).values(
                data.permissionIds.map((permId) => ({
                    roleId,
                    permissionId: permId,
                }))
            )
        }
    }

    await writeAuditLog(
        session.user.id,
        "role.update",
        `Updated role "${existingRole.name}"`
    )

    revalidatePath("/dashboard/security/roles")
    return { success: true }
}

export async function deleteSecurityRole(roleId: number) {
    const session = await getAuthenticatedSession("security", "delete")

    const [existingRole] = await db.select().from(roles).where(eq(roles.id, roleId))
    if (!existingRole) return { success: false, error: "Role not found" }
    if (PROTECTED_ROLES.includes(existingRole.name.toLowerCase())) {
        return { success: false, error: "Cannot delete a protected role" }
    }

    await db.delete(roles).where(eq(roles.id, roleId))

    await writeAuditLog(
        session.user.id,
        "role.delete",
        `Deleted role "${existingRole.name}"`
    )

    revalidatePath("/dashboard/security/roles")
    return { success: true }
}

// ─── Audit Logs ───────────────────────────────────────────────────────────────

export async function getAuditLogs(params: {
    page?: number
    pageSize?: number
    userId?: string
    action?: string
    description?: string
    from?: Date
    to?: Date
}) {
    await getAuthenticatedSession("admin", "view")

    const { page = 1, pageSize = 50, userId, action, description, from, to } = params

    const conditions = []
    if (userId) conditions.push(eq(auditLogs.userId, userId))
    if (action) conditions.push(ilike(auditLogs.action, `%${action}%`))
    if (description) conditions.push(ilike(auditLogs.description, `%${description}%`))
    if (from) conditions.push(gte(auditLogs.createdAt, from))
    if (to) conditions.push(lte(auditLogs.createdAt, to))

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined

    const [total] = await db
        .select({ count: count() })
        .from(auditLogs)
        .where(whereClause)

    const logs = await db
        .select({
            id: auditLogs.id,
            userId: auditLogs.userId,
            action: auditLogs.action,
            description: auditLogs.description,
            createdAt: auditLogs.createdAt,
            userName: user.name,
            userEmail: user.email,
        })
        .from(auditLogs)
        .leftJoin(user, eq(auditLogs.userId, user.id))
        .where(whereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize)

    return {
        logs,
        total: total.count,
        page,
        pageSize,
        totalPages: Math.ceil(total.count / pageSize),
    }
}

export async function getOperationalActivityLogs(params: {
    page?: number
    pageSize?: number
    userId?: string
    action?: string
}) {
    await getAuthenticatedSession("admin", "view")

    const { page = 1, pageSize = 50, userId, action } = params
    const commonConditions = []
    if (userId) commonConditions.push(eq(auditLogs.userId, userId))
    if (action) commonConditions.push(ilike(auditLogs.action, `%${action}%`))

    const selectShape = {
        id: auditLogs.id,
        userId: auditLogs.userId,
        action: auditLogs.action,
        tableName: auditLogs.tableName,
        recordId: auditLogs.recordId,
        description: auditLogs.description,
        createdAt: auditLogs.createdAt,
        userName: user.name,
        userEmail: user.email,
    }

    const operationalWhereClause = and(
        or(
            eq(auditLogs.tableName, "sales_orders"),
            eq(auditLogs.tableName, "deliveries"),
            eq(auditLogs.tableName, "quotations"),
            ilike(auditLogs.description, "%sales order%"),
            ilike(auditLogs.description, "%delivery%"),
            ilike(auditLogs.description, "%do monitoring%"),
            ilike(auditLogs.description, "%quotation%"),
            ilike(auditLogs.description, "%penawaran%"),
            ilike(auditLogs.description, "% do %")
        )!,
        ...commonConditions
    )

    const [total] = await db
        .select({ count: count() })
        .from(auditLogs)
        .where(operationalWhereClause)

    const logs = await db
        .select(selectShape)
        .from(auditLogs)
        .leftJoin(user, eq(auditLogs.userId, user.id))
        .where(operationalWhereClause)
        .orderBy(desc(auditLogs.createdAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize)

    return {
        logs: logs.map((log) => ({
            ...log,
            tableName:
                log.tableName ??
                (/sales order/i.test(log.description ?? "")
                    ? "sales_orders"
                    : /quotation|penawaran/i.test(log.description ?? "")
                        ? "quotations"
                        : "deliveries"),
        })),
        total: total.count,
        page,
        pageSize,
        totalPages: Math.ceil(total.count / pageSize),
    }
}

// ─── Sessions ─────────────────────────────────────────────────────────────────

export async function getActiveSessions() {
    const session = await getAuthenticatedSession("security", "view")
    const currentSession = session
    const currentSessionId = (currentSession as { session?: { id?: string } }).session?.id ?? null

    // Admins see all sessions; others see only their own
    const dbUser = await db.query.user.findFirst({
        where: eq(user.id, session.user.id),
    })
    const isAdmin =
        dbUser?.role?.toLowerCase() === "admin" ||
        dbUser?.role?.toLowerCase() === "superuser"

    const now = new Date()
    const sessions = await db
        .select({
            id: sessionTable.id,
            userId: sessionTable.userId,
            token: sessionTable.token,
            expiresAt: sessionTable.expiresAt,
            createdAt: sessionTable.createdAt,
            updatedAt: sessionTable.updatedAt,
            ipAddress: sessionTable.ipAddress,
            userAgent: sessionTable.userAgent,
            impersonatedBy: sessionTable.impersonatedBy,
            userName: user.name,
            userEmail: user.email,
        })
        .from(sessionTable)
        .leftJoin(user, eq(sessionTable.userId, user.id))
        .where(
            isAdmin
                ? gte(sessionTable.expiresAt, now)
                : and(eq(sessionTable.userId, session.user.id), gte(sessionTable.expiresAt, now))
        )
        .orderBy(desc(sessionTable.createdAt))

    const onlineThreshold = new Date(now.getTime() - 5 * 60 * 1000)
    const userIds = Array.from(new Set(sessions.map((s) => s.userId)))

    const recentVisitRows =
        userIds.length > 0
            ? await db
                .select({
                    userId: userPageVisits.userId,
                    sessionId: userPageVisits.sessionId,
                    path: userPageVisits.path,
                    pageTitle: userPageVisits.pageTitle,
                    visitedAt: userPageVisits.visitedAt,
                })
                .from(userPageVisits)
                .where(
                    and(
                        sql`${userPageVisits.userId} IN ${userIds}`,
                        gte(userPageVisits.visitedAt, new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000))
                    )
                )
                .orderBy(desc(userPageVisits.visitedAt))
                .limit(500)
            : []

    const visitsBySession = new Map<string, typeof recentVisitRows>()
    const visitsByUser = new Map<string, typeof recentVisitRows>()

    for (const v of recentVisitRows) {
        if (v.sessionId) {
            const list = visitsBySession.get(v.sessionId) ?? []
            if (list.length < 10) {
                list.push(v)
                visitsBySession.set(v.sessionId, list)
            }
        }
        const userList = visitsByUser.get(v.userId) ?? []
        if (userList.length < 10) {
            userList.push(v)
            visitsByUser.set(v.userId, userList)
        }
    }

    return sessions.map((s) => {
        const sessionVisits = visitsBySession.get(s.id) ?? visitsByUser.get(s.userId) ?? []
        const latestVisit = sessionVisits[0]
        const lastAccessedAt = latestVisit?.visitedAt ?? s.updatedAt ?? s.createdAt
        const isOnline = new Date(lastAccessedAt).getTime() >= onlineThreshold.getTime()

        return {
            ...s,
            // Hide full token — expose only last 8 chars for identification
            tokenPreview: s.token.slice(-8),
            isCurrent: currentSessionId ? s.id === currentSessionId : false,
            lastAccessedAt,
            lastPath: latestVisit?.path ?? null,
            lastPageTitle: latestVisit?.pageTitle ?? null,
            isOnline,
            recentPages: sessionVisits.map((v) => ({
                path: v.path,
                pageTitle: v.pageTitle,
                visitedAt: v.visitedAt,
            })),
        }
    })
}

export async function getSessionTrafficAnalytics() {
    const session = await getAuthenticatedSession("security", "view")
    const dbUser = await db.query.user.findFirst({
        where: eq(user.id, session.user.id),
    })
    const isAdmin =
        dbUser?.role?.toLowerCase() === "admin" ||
        dbUser?.role?.toLowerCase() === "superuser"

    const now = new Date()
    const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000)
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 11, 1)

    const userFilter = isAdmin ? undefined : eq(userPageVisits.userId, session.user.id)

    const [
        summaryRows,
        liveVisitRows,
        dailyRows,
        monthlyRows,
        topPageRows,
        recentLogRows,
    ] = await Promise.all([
        db
            .select({
                todayVisits: sql<number>`COUNT(*) FILTER (WHERE (${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar')::date = (NOW() AT TIME ZONE 'Asia/Makassar')::date)`,
                todayUniqueUsers: sql<number>`COUNT(DISTINCT ${userPageVisits.userId}) FILTER (WHERE (${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar')::date = (NOW() AT TIME ZONE 'Asia/Makassar')::date)`,
                monthVisits: sql<number>`COUNT(*) FILTER (WHERE TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM') = TO_CHAR(NOW() AT TIME ZONE 'Asia/Makassar', 'YYYY-MM'))`,
                monthUniqueUsers: sql<number>`COUNT(DISTINCT ${userPageVisits.userId}) FILTER (WHERE TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM') = TO_CHAR(NOW() AT TIME ZONE 'Asia/Makassar', 'YYYY-MM'))`,
            })
            .from(userPageVisits)
            .where(and(gte(userPageVisits.visitedAt, twelveMonthsAgo), userFilter)),

        db
            .select({
                userId: userPageVisits.userId,
                userName: user.name,
                userEmail: user.email,
                userRole: user.role,
                path: userPageVisits.path,
                pageTitle: userPageVisits.pageTitle,
                ipAddress: userPageVisits.ipAddress,
                userAgent: userPageVisits.userAgent,
                visitedAt: userPageVisits.visitedAt,
            })
            .from(userPageVisits)
            .leftJoin(user, eq(userPageVisits.userId, user.id))
            .where(and(gte(userPageVisits.visitedAt, fiveMinutesAgo), userFilter))
            .orderBy(desc(userPageVisits.visitedAt))
            .limit(200),

        db
            .select({
                date: sql<string>`TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM-DD')`,
                visits: sql<number>`COUNT(*)`,
                uniqueUsers: sql<number>`COUNT(DISTINCT ${userPageVisits.userId})`,
            })
            .from(userPageVisits)
            .where(and(gte(userPageVisits.visitedAt, thirtyDaysAgo), userFilter))
            .groupBy(sql`TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM-DD')`)
            .orderBy(sql`TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM-DD') ASC`),

        db
            .select({
                month: sql<string>`TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM')`,
                visits: sql<number>`COUNT(*)`,
                uniqueUsers: sql<number>`COUNT(DISTINCT ${userPageVisits.userId})`,
            })
            .from(userPageVisits)
            .where(and(gte(userPageVisits.visitedAt, twelveMonthsAgo), userFilter))
            .groupBy(sql`TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM')`)
            .orderBy(sql`TO_CHAR(${userPageVisits.visitedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Makassar', 'YYYY-MM') ASC`),

        db
            .select({
                path: userPageVisits.path,
                pageTitle: sql<string | null>`MAX(${userPageVisits.pageTitle})`,
                visits: sql<number>`COUNT(*)`,
                uniqueUsers: sql<number>`COUNT(DISTINCT ${userPageVisits.userId})`,
                lastVisitedAt: sql<Date>`MAX(${userPageVisits.visitedAt})`,
            })
            .from(userPageVisits)
            .where(and(gte(userPageVisits.visitedAt, thirtyDaysAgo), userFilter))
            .groupBy(userPageVisits.path)
            .orderBy(sql`COUNT(*) DESC`)
            .limit(15),

        db
            .select({
                id: userPageVisits.id,
                userId: userPageVisits.userId,
                userName: user.name,
                userEmail: user.email,
                path: userPageVisits.path,
                pageTitle: userPageVisits.pageTitle,
                ipAddress: userPageVisits.ipAddress,
                userAgent: userPageVisits.userAgent,
                visitedAt: userPageVisits.visitedAt,
            })
            .from(userPageVisits)
            .leftJoin(user, eq(userPageVisits.userId, user.id))
            .where(userFilter)
            .orderBy(desc(userPageVisits.visitedAt))
            .limit(50),
    ])

    const liveUserMap = new Map<
        string,
        {
            userId: string
            userName: string | null
            userEmail: string | null
            userRole: string | null
            lastPath: string
            lastPageTitle: string | null
            lastAccessedAt: Date
            ipAddress: string | null
            userAgent: string | null
            recentPages: { path: string; pageTitle: string | null; visitedAt: Date }[]
        }
    >()

    for (const row of liveVisitRows) {
        const existing = liveUserMap.get(row.userId)
        if (!existing) {
            liveUserMap.set(row.userId, {
                userId: row.userId,
                userName: row.userName,
                userEmail: row.userEmail,
                userRole: row.userRole,
                lastPath: row.path,
                lastPageTitle: row.pageTitle,
                lastAccessedAt: row.visitedAt,
                ipAddress: row.ipAddress,
                userAgent: row.userAgent,
                recentPages: [
                    {
                        path: row.path,
                        pageTitle: row.pageTitle,
                        visitedAt: row.visitedAt,
                    },
                ],
            })
        } else if (existing.recentPages.length < 10) {
            existing.recentPages.push({
                path: row.path,
                pageTitle: row.pageTitle,
                visitedAt: row.visitedAt,
            })
        }
    }

    const summary = summaryRows[0]
    const liveUsers = Array.from(liveUserMap.values())

    return {
        summary: {
            onlineNowCount: liveUsers.length,
            todayVisits: Number(summary?.todayVisits ?? 0),
            todayUniqueUsers: Number(summary?.todayUniqueUsers ?? 0),
            monthVisits: Number(summary?.monthVisits ?? 0),
            monthUniqueUsers: Number(summary?.monthUniqueUsers ?? 0),
        },
        liveUsers,
        dailyTraffic: dailyRows.map((d) => ({
            date: d.date,
            visits: Number(d.visits ?? 0),
            uniqueUsers: Number(d.uniqueUsers ?? 0),
        })),
        monthlyTraffic: monthlyRows.map((m) => ({
            month: m.month,
            visits: Number(m.visits ?? 0),
            uniqueUsers: Number(m.uniqueUsers ?? 0),
        })),
        topPages: topPageRows.map((p) => ({
            path: p.path,
            pageTitle: p.pageTitle,
            visits: Number(p.visits ?? 0),
            uniqueUsers: Number(p.uniqueUsers ?? 0),
            lastVisitedAt: p.lastVisitedAt,
        })),
        recentLogs: recentLogRows,
    }
}

export async function revokeSession(targetSessionId: string) {
    const session = await getAuthenticatedSession("security", "edit")

    const [targetSession] = await db
        .select()
        .from(sessionTable)
        .where(eq(sessionTable.id, targetSessionId))

    if (!targetSession) return { success: false, error: "Session not found" }

    const dbUser = await db.query.user.findFirst({ where: eq(user.id, session.user.id) })
    const isAdmin =
        dbUser?.role?.toLowerCase() === "admin" ||
        dbUser?.role?.toLowerCase() === "superuser"

    // Non-admins can only revoke their own sessions
    if (!isAdmin && targetSession.userId !== session.user.id) {
        return { success: false, error: "Permission denied" }
    }

    await db.delete(sessionTable).where(eq(sessionTable.id, targetSessionId))

    await writeAuditLog(
        session.user.id,
        "session.revoke",
        `Revoked session for user ${targetSession.userId}`
    )

    revalidatePath("/dashboard/security/sessions")
    return { success: true }
}

export async function revokeAllOtherSessions() {
    const session = await getAuthenticatedSession("security", "edit")
    const currentSessionId = (session as { session?: { id?: string } }).session?.id

    if (!currentSessionId) {
        return { success: false, error: "Current session not found" }
    }

    await db
        .delete(sessionTable)
        .where(
            and(
                eq(sessionTable.userId, session.user.id),
                sql`${sessionTable.id} != ${currentSessionId}`
            )
        )

    await writeAuditLog(
        session.user.id,
        "session.revoke_all",
        "Revoked all other sessions"
    )

    revalidatePath("/dashboard/security/sessions")
    return { success: true }
}

// ─── Seed security permissions for admin role ──────────────────────────────────

export async function ensureSecurityPermissions() {
    await getAuthenticatedSession("security", "view")

    const actions = ["view", "create", "edit", "delete"] as const
    const resource = "security"

    for (const action of actions) {
        await db
            .insert(permissions)
            .values({
                resource,
                action,
                description: `Can ${action} security settings`,
            })
            .onConflictDoNothing()
    }

    // Assign all security permissions to admin role
    const adminRole = await db.query.roles.findFirst({
        where: ilike(roles.name, "admin"),
    })

    if (adminRole) {
        const securityPerms = await db
            .select()
            .from(permissions)
            .where(eq(permissions.resource, resource))

        for (const perm of securityPerms) {
            await db
                .insert(rolePermissions)
                .values({ roleId: adminRole.id, permissionId: perm.id })
                .onConflictDoNothing()
        }
    }

    revalidatePath("/dashboard/security")
    return { success: true }
}

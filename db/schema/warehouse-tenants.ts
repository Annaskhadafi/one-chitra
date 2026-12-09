import { pgTable, serial, integer, varchar, text, boolean, timestamp, unique } from "drizzle-orm/pg-core"
import { relations } from "drizzle-orm"
import { user } from "./auth"
import { warehouses } from "./warehouses"

export const warehouseTenants = pgTable("warehouse_tenants", {
    id: serial("id").primaryKey(),
    name: varchar("name", { length: 150 }).notNull(),
    code: varchar("code", { length: 50 }).notNull().unique(),
    description: text("description"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
})

export const warehouseTenantWarehouses = pgTable(
    "warehouse_tenant_warehouses",
    {
        id: serial("id").primaryKey(),
        tenantId: integer("tenant_id")
            .references(() => warehouseTenants.id, { onDelete: "cascade" })
            .notNull(),
        warehouseId: integer("warehouse_id")
            .references(() => warehouses.id, { onDelete: "cascade" })
            .notNull(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [unique("warehouse_tenant_wh_unique").on(table.tenantId, table.warehouseId)],
)

export const warehouseTenantUsers = pgTable(
    "warehouse_tenant_users",
    {
        id: serial("id").primaryKey(),
        tenantId: integer("tenant_id")
            .references(() => warehouseTenants.id, { onDelete: "cascade" })
            .notNull(),
        userId: text("user_id")
            .references(() => user.id, { onDelete: "cascade" })
            .notNull(),
        role: varchar("role", { length: 30 }).default("auditor").notNull(), // 'viewer' | 'auditor' | 'admin'
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [unique("warehouse_tenant_user_unique").on(table.tenantId, table.userId)],
)

export const warehouseTenantsRelations = relations(warehouseTenants, ({ many }) => ({
    warehouses: many(warehouseTenantWarehouses),
    users: many(warehouseTenantUsers),
}))

export const warehouseTenantWarehousesRelations = relations(warehouseTenantWarehouses, ({ one }) => ({
    tenant: one(warehouseTenants, {
        fields: [warehouseTenantWarehouses.tenantId],
        references: [warehouseTenants.id],
    }),
    warehouse: one(warehouses, {
        fields: [warehouseTenantWarehouses.warehouseId],
        references: [warehouses.id],
    }),
}))

export const warehouseTenantUsersRelations = relations(warehouseTenantUsers, ({ one }) => ({
    tenant: one(warehouseTenants, {
        fields: [warehouseTenantUsers.tenantId],
        references: [warehouseTenants.id],
    }),
    user: one(user, {
        fields: [warehouseTenantUsers.userId],
        references: [user.id],
    }),
}))

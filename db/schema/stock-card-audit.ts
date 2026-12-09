import { pgTable, serial, integer, varchar, text, timestamp, unique, index } from "drizzle-orm/pg-core"
import { relations } from "drizzle-orm"
import { user } from "./auth"

export const stockCardAuditSettings = pgTable("stock_card_audit_settings", {
    id: integer("id").primaryKey().default(1),
    activeMode: varchar("active_mode", { length: 20 }).default("original").notNull(),
    updatedBy: text("updated_by").references(() => user.id),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
})

export const stockCardAuditStocks = pgTable(
    "stock_card_audit_stocks",
    {
        id: serial("id").primaryKey(),
        stockId: integer("stock_id"),
        productId: integer("product_id"),
        warehouseId: integer("warehouse_id"),
        category: varchar("category", { length: 100 }).default("Uncategorized").notNull(),
        materialNumber: varchar("material_number", { length: 100 }).notNull(),
        oldMaterialNo: varchar("old_material_no", { length: 100 }),
        materialDescription: text("material_description"),
        warehouseCode: varchar("warehouse_code", { length: 50 }).notNull(),
        warehouseName: text("warehouse_name"),
        warehouseType: varchar("warehouse_type", { length: 50 }),
        openingQty: integer("opening_qty").default(0).notNull(),
        sapQty: integer("sap_qty").default(0).notNull(),
        currentQty: integer("current_qty").default(0).notNull(),
        lastSyncedAt: timestamp("last_synced_at"),
        updatedAt: timestamp("updated_at").defaultNow().notNull(),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [
        unique("stock_card_audit_material_warehouse_unique").on(table.materialNumber, table.warehouseCode),
        index("stock_card_audit_stock_id_idx").on(table.stockId),
    ],
)

export const stockCardAuditMovements = pgTable(
    "stock_card_audit_movements",
    {
        id: serial("id").primaryKey(),
        auditStockId: integer("audit_stock_id")
            .references(() => stockCardAuditStocks.id, { onDelete: "cascade" })
            .notNull(),
        direction: varchar("direction", { length: 10 }).notNull(),
        quantity: integer("quantity").notNull(),
        type: varchar("type", { length: 50 }).notNull(),
        referenceNumber: varchar("reference_number", { length: 100 }),
        notes: text("notes"),
        movementDate: timestamp("movement_date").defaultNow().notNull(),
        recordedBy: text("recorded_by").references(() => user.id),
        createdAt: timestamp("created_at").defaultNow().notNull(),
    },
    (table) => [index("stock_card_audit_movements_stock_idx").on(table.auditStockId)],
)

export const stockCardAuditStocksRelations = relations(stockCardAuditStocks, ({ many }) => ({
    movements: many(stockCardAuditMovements),
}))

export const stockCardAuditMovementsRelations = relations(stockCardAuditMovements, ({ one }) => ({
    auditStock: one(stockCardAuditStocks, {
        fields: [stockCardAuditMovements.auditStockId],
        references: [stockCardAuditStocks.id],
    }),
    recordedByUser: one(user, {
        fields: [stockCardAuditMovements.recordedBy],
        references: [user.id],
    }),
}))

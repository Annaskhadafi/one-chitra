import { pgTable, serial, integer, text, timestamp, decimal, date, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";
import { user } from "./auth";

// Table Header PR (Purchase Requisition)
export const procurementPrs = pgTable("procurement_prs", {
    id: serial("id").primaryKey(),
    prNumber: text("pr_number").notNull().unique(), // Contoh: CTR-PR-202611-0001
    requestorId: text("requestor_id").references(() => user.id, { onDelete: "set null" }),
    requestorName: text("requestor_name").notNull(),
    requestorDept: text("requestor_dept"),
    docType: text("doc_type").notNull().default("ZMU"), // ZMU - MDU/Chitra Purchase Req.
    companyCode: text("company_code").notNull().default("6000"), // 6000 - PT Mahadana Dasha Utama / Chitra
    plant: text("plant").notNull().default("6000"),
    purchasingOrg: text("purchasing_org").notNull().default("6000"),
    purchasingGroup: text("purchasing_group").notNull().default("M01"),
    headerNote: text("header_note"),
    currency: text("currency").notNull().default("IDR"),
    totalEstimatedValue: decimal("total_estimated_value", { precision: 20, scale: 2 }).default("0").notNull(),
    budgetStatus: text("budget_status").notNull().default("BUDGETED"), // BUDGETED, UNBUDGETED, OVER_BUDGET
    status: text("status").notNull().default("DRAFT"), // DRAFT, WAITING_APPROVAL, APPROVED, REJECTED, CANCELLED
    currentApprovalStage: integer("current_approval_stage").default(1),
    
    // Kesiapan untuk Fase Next Development (RPA & Integrasi SAP)
    sapPrNumber: text("sap_pr_number"), // Nomor PR resmi dari SAP jika sudah tersinkronisasi (contoh: 3810004382)
    syncStatus: text("sync_status").notNull().default("PENDING"), // PENDING, READY_FOR_SAP, SYNCED_TO_SAP, FAILED
    syncError: text("sync_error"),
    syncedAt: timestamp("synced_at"),
    
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => ({
    prNumberIdx: index("procurement_prs_number_idx").on(table.prNumber),
    statusIdx: index("procurement_prs_status_idx").on(table.status),
    sapPrNumberIdx: index("procurement_prs_sap_pr_idx").on(table.sapPrNumber),
}));

// Table Line Items PR
export const procurementPrItems = pgTable("procurement_pr_items", {
    id: serial("id").primaryKey(),
    prId: integer("pr_id").references(() => procurementPrs.id, { onDelete: "cascade" }).notNull(),
    itemNo: integer("item_no").notNull().default(10),
    itemCategory: text("item_category").default("K"), // K = Cost Center, A = Asset, etc.
    materialNo: text("material_no"), // Kode SAP Material (misal: G-001-GNRL-004-01)
    shortText: text("short_text").notNull(),
    itemText: text("item_text"), // Detail spesifikasi barang/jasa
    quantity: decimal("quantity", { precision: 12, scale: 2 }).notNull().default("1.00"),
    uom: text("uom").notNull().default("UNT"),
    estPrice: decimal("est_price", { precision: 20, scale: 2 }).default("0").notNull(),
    totalValue: decimal("total_value", { precision: 20, scale: 2 }).default("0").notNull(),
    deliveryDate: date("delivery_date"),
    plant: text("plant").default("6000"),
    costCenter: text("cost_center"), // Contoh: 60A81
    glAccount: text("gl_account"), // Contoh: 6200012800
    coArea: text("co_area").default("1000"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
    prIdIdx: index("procurement_pr_items_pr_id_idx").on(table.prId),
}));

// Table Workflow Approval PR
export const procurementPrApprovals = pgTable("procurement_pr_approvals", {
    id: serial("id").primaryKey(),
    prId: integer("pr_id").references(() => procurementPrs.id, { onDelete: "cascade" }).notNull(),
    stage: integer("stage").notNull(), // 1, 2, 3
    stageName: text("stage_name").notNull(), // "Supervisor Review", "Manager / GM Review"
    approverId: text("approver_id").references(() => user.id, { onDelete: "set null" }),
    approverName: text("approver_name"),
    approverRole: text("approver_role"), // "SUPERVISOR", "MANAGER", "GM"
    status: text("status").notNull().default("WAITING"), // WAITING, APPROVED, REJECTED, SKIPPED
    actionAt: timestamp("action_at"),
    notes: text("notes"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
    prIdIdx: index("procurement_pr_approvals_pr_id_idx").on(table.prId),
    statusIdx: index("procurement_pr_approvals_status_idx").on(table.status),
}));

// Table Lampiran Berkas PR
export const procurementPrAttachments = pgTable("procurement_pr_attachments", {
    id: serial("id").primaryKey(),
    prId: integer("pr_id").references(() => procurementPrs.id, { onDelete: "cascade" }).notNull(),
    fileName: text("file_name").notNull(),
    fileUrl: text("file_url").notNull(),
    fileSize: integer("file_size"),
    fileType: text("file_type"),
    uploadedBy: text("uploaded_by"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
    prIdIdx: index("procurement_pr_attachments_pr_id_idx").on(table.prId),
}));

// Relations
export const procurementPrsRelations = relations(procurementPrs, ({ one, many }) => ({
    requestor: one(user, {
        fields: [procurementPrs.requestorId],
        references: [user.id],
    }),
    items: many(procurementPrItems),
    approvals: many(procurementPrApprovals),
    attachments: many(procurementPrAttachments),
}));

export const procurementPrItemsRelations = relations(procurementPrItems, ({ one }) => ({
    pr: one(procurementPrs, {
        fields: [procurementPrItems.prId],
        references: [procurementPrs.id],
    }),
}));

export const procurementPrApprovalsRelations = relations(procurementPrApprovals, ({ one }) => ({
    pr: one(procurementPrs, {
        fields: [procurementPrApprovals.prId],
        references: [procurementPrs.id],
    }),
    approver: one(user, {
        fields: [procurementPrApprovals.approverId],
        references: [user.id],
    }),
}));

export const procurementPrAttachmentsRelations = relations(procurementPrAttachments, ({ one }) => ({
    pr: one(procurementPrs, {
        fields: [procurementPrAttachments.prId],
        references: [procurementPrs.id],
    }),
}));

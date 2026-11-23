"use server"

import { db } from "@/db";
import {
    procurementPrs,
    procurementPrItems,
    procurementPrApprovals,
    procurementPrAttachments,
    zmc9StockSap,
    products,
    user
} from "@/db/schema";
import { eq, desc, sql, ilike, or, and } from "drizzle-orm";
import { revalidatePath } from "next/cache";

// Helper Generate Nomor PR Chitra: CTR-PR-YYYYMM-XXXX
async function generatePrNumber(): Promise<string> {
    const now = new Date();
    const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prefix = `CTR-PR-${yearMonth}-`;

    const latestPr = await db
        .select({ prNumber: procurementPrs.prNumber })
        .from(procurementPrs)
        .where(sql`${procurementPrs.prNumber} LIKE ${prefix + "%"}`)
        .orderBy(desc(procurementPrs.id))
        .limit(1);

    if (latestPr.length === 0) {
        return `${prefix}0001`;
    }

    const lastNum = latestPr[0].prNumber.replace(prefix, "");
    const nextSeq = (parseInt(lastNum, 10) || 0) + 1;
    return `${prefix}${String(nextSeq).padStart(4, "0")}`;
}

// 1. Get Metrics Dashboard
export async function getProcurementMetrics() {
    try {
        const totalPrs = await db.select({ count: sql<number>`count(*)` }).from(procurementPrs);
        const waitingApproval = await db
            .select({ count: sql<number>`count(*)` })
            .from(procurementPrs)
            .where(eq(procurementPrs.status, "WAITING_APPROVAL"));
        const approved = await db
            .select({ count: sql<number>`count(*)` })
            .from(procurementPrs)
            .where(eq(procurementPrs.status, "APPROVED"));
        const readyForSap = await db
            .select({ count: sql<number>`count(*)` })
            .from(procurementPrs)
            .where(and(eq(procurementPrs.status, "APPROVED"), eq(procurementPrs.syncStatus, "READY_FOR_SAP")));
        const totalValue = await db
            .select({ sum: sql<string>`coalesce(sum(${procurementPrs.totalEstimatedValue}), 0)` })
            .from(procurementPrs);

        return {
            totalPrs: Number(totalPrs[0]?.count || 0),
            waitingApproval: Number(waitingApproval[0]?.count || 0),
            approved: Number(approved[0]?.count || 0),
            readyForSap: Number(readyForSap[0]?.count || 0),
            totalValue: Number(totalValue[0]?.sum || 0),
        };
    } catch (error) {
        console.error("Error getProcurementMetrics:", error);
        return {
            totalPrs: 0,
            waitingApproval: 0,
            approved: 0,
            readyForSap: 0,
            totalValue: 0,
        };
    }
}

// 2. Get List PRs dengan Filter
export async function getPurchaseRequisitions(params?: {
    search?: string;
    status?: string;
    page?: number;
    pageSize?: number;
}) {
    try {
        const page = params?.page || 1;
        const pageSize = params?.pageSize || 10;
        const offset = (page - 1) * pageSize;

        let conditions = [];

        if (params?.status && params.status !== "ALL") {
            conditions.push(eq(procurementPrs.status, params.status));
        }

        if (params?.search && params.search.trim()) {
            const query = `%${params.search.trim()}%`;
            conditions.push(
                or(
                    ilike(procurementPrs.prNumber, query),
                    ilike(procurementPrs.requestorName, query),
                    ilike(procurementPrs.headerNote, query),
                    ilike(procurementPrs.sapPrNumber, query)
                )
            );
        }

        const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

        const data = await db
            .select()
            .from(procurementPrs)
            .where(whereClause)
            .orderBy(desc(procurementPrs.createdAt))
            .limit(pageSize)
            .offset(offset);

        const countResult = await db
            .select({ count: sql<number>`count(*)` })
            .from(procurementPrs)
            .where(whereClause);

        const totalRecords = Number(countResult[0]?.count || 0);

        return {
            success: true,
            data,
            totalRecords,
            totalPages: Math.ceil(totalRecords / pageSize),
            currentPage: page,
        };
    } catch (error: any) {
        console.error("Error getPurchaseRequisitions:", error);
        return { success: false, data: [], totalRecords: 0, totalPages: 0, currentPage: 1, error: error.message };
    }
}

// 3. Get Detail PR by ID
export async function getPurchaseRequisitionById(id: number) {
    try {
        const pr = await db.query.procurementPrs.findFirst({
            where: eq(procurementPrs.id, id),
            with: {
                items: true,
                approvals: {
                    orderBy: (approvals, { asc }) => [asc(approvals.stage)],
                },
                attachments: true,
            },
        });

        if (!pr) {
            return { success: false, error: "PR tidak ditemukan" };
        }

        return { success: true, data: pr };
    } catch (error: any) {
        console.error("Error getPurchaseRequisitionById:", error);
        return { success: false, error: error.message };
    }
}

// 4. Create Purchase Requisition (PR / SPR)
export type CreatePrInput = {
    requestorId?: string;
    requestorName: string;
    requestorDept?: string;
    docType: string; // ZMU
    companyCode: string; // 6000
    plant: string; // 6000
    purchasingOrg: string; // 6000
    purchasingGroup: string; // M01
    headerNote?: string;
    budgetStatus?: string;
    items: {
        itemNo: number;
        itemCategory: string;
        materialNo?: string;
        shortText: string;
        itemText?: string;
        quantity: number;
        uom: string;
        estPrice: number;
        deliveryDate?: string;
        costCenter?: string;
        glAccount?: string;
        coArea?: string;
    }[];
    attachments?: {
        fileName: string;
        fileUrl: string;
        fileSize?: number;
        fileType?: string;
    }[];
};

export async function createPurchaseRequisition(input: CreatePrInput) {
    try {
        if (!input.items || input.items.length === 0) {
            return { success: false, error: "Minimal harus ada 1 item material/layanan" };
        }

        const prNumber = await generatePrNumber();
        const totalEstimatedValue = input.items.reduce(
            (sum, item) => sum + (Number(item.quantity) * Number(item.estPrice) || 0),
            0
        );

        // Buat Header PR
        const [newPr] = await db
            .insert(procurementPrs)
            .values({
                prNumber,
                requestorId: input.requestorId || null,
                requestorName: input.requestorName,
                requestorDept: input.requestorDept || "Operations / Procurement",
                docType: input.docType || "ZMU",
                companyCode: input.companyCode || "6000",
                plant: input.plant || "6000",
                purchasingOrg: input.purchasingOrg || "6000",
                purchasingGroup: input.purchasingGroup || "M01",
                headerNote: input.headerNote || "",
                totalEstimatedValue: totalEstimatedValue.toString(),
                budgetStatus: input.budgetStatus || "BUDGETED",
                status: "WAITING_APPROVAL",
                currentApprovalStage: 1,
                syncStatus: "PENDING",
            })
            .returning();

        // Buat Line Items
        const itemRows = input.items.map((item, idx) => ({
            prId: newPr.id,
            itemNo: item.itemNo || (idx + 1) * 10,
            itemCategory: item.itemCategory || "K",
            materialNo: item.materialNo || null,
            shortText: item.shortText,
            itemText: item.itemText || "",
            quantity: item.quantity.toString(),
            uom: item.uom || "UNT",
            estPrice: item.estPrice.toString(),
            totalValue: (Number(item.quantity) * Number(item.estPrice)).toString(),
            deliveryDate: item.deliveryDate || null,
            plant: input.plant || "6000",
            costCenter: item.costCenter || "60A81",
            glAccount: item.glAccount || "6200012800",
            coArea: item.coArea || "1000",
        }));

        await db.insert(procurementPrItems).values(itemRows);

        // Buat Tingkatan Approval Standar (2 Tahap sesuai sistem grup)
        const approvalRows = [
            {
                prId: newPr.id,
                stage: 1,
                stageName: "Superior / Dept Head Review",
                approverRole: "SUPERVISOR",
                status: "WAITING",
            },
            {
                prId: newPr.id,
                stage: 2,
                stageName: "General Manager / Division Head Review",
                approverRole: "GM",
                status: "WAITING",
            },
        ];

        await db.insert(procurementPrApprovals).values(approvalRows);

        // Masukkan attachments jika ada
        if (input.attachments && input.attachments.length > 0) {
            const attachmentRows = input.attachments.map((att) => ({
                prId: newPr.id,
                fileName: att.fileName,
                fileUrl: att.fileUrl,
                fileSize: att.fileSize || 0,
                fileType: att.fileType || "application/octet-stream",
                uploadedBy: input.requestorName,
            }));
            await db.insert(procurementPrAttachments).values(attachmentRows);
        }

        try {
            revalidatePath("/dashboard/procurement");
            revalidatePath("/dashboard/procurement/approvals");
            revalidatePath("/dashboard/procurement/tracking");
        } catch {}

        return { success: true, prId: newPr.id, prNumber: newPr.prNumber };
    } catch (error: any) {
        console.error("Error createPurchaseRequisition:", error);
        return { success: false, error: error.message };
    }
}

// 5. Approve Purchase Requisition
export async function approvePurchaseRequisition(params: {
    prId: number;
    approverId?: string;
    approverName: string;
    notes?: string;
}) {
    try {
        const pr = await db.query.procurementPrs.findFirst({
            where: eq(procurementPrs.id, params.prId),
            with: { approvals: true },
        });

        if (!pr) {
            return { success: false, error: "PR tidak ditemukan" };
        }

        if (pr.status !== "WAITING_APPROVAL") {
            return { success: false, error: `PR tidak dalam status WAITING_APPROVAL (Status saat ini: ${pr.status})` };
        }

        const currentStage = pr.currentApprovalStage || 1;
        const currentApproval = pr.approvals.find((a) => a.stage === currentStage);

        if (currentApproval) {
            await db
                .update(procurementPrApprovals)
                .set({
                    status: "APPROVED",
                    approverId: params.approverId || null,
                    approverName: params.approverName,
                    notes: params.notes || "Approved",
                    actionAt: new Date(),
                })
                .where(eq(procurementPrApprovals.id, currentApproval.id));
        }

        const nextStage = currentStage + 1;
        const hasNextStage = pr.approvals.some((a) => a.stage === nextStage);

        if (hasNextStage) {
            // Naik ke stage berikutnya
            await db
                .update(procurementPrs)
                .set({
                    currentApprovalStage: nextStage,
                    updatedAt: new Date(),
                })
                .where(eq(procurementPrs.id, params.prId));
        } else {
            // Full Approved -> Siap untuk sinkronisasi SAP (RPA next development)
            await db
                .update(procurementPrs)
                .set({
                    status: "APPROVED",
                    syncStatus: "READY_FOR_SAP",
                    updatedAt: new Date(),
                })
                .where(eq(procurementPrs.id, params.prId));
        }

        try {
            revalidatePath("/dashboard/procurement");
            revalidatePath("/dashboard/procurement/approvals");
            revalidatePath("/dashboard/procurement/tracking");
        } catch {}

        return { success: true };
    } catch (error: any) {
        console.error("Error approvePurchaseRequisition:", error);
        return { success: false, error: error.message };
    }
}

// 6. Reject Purchase Requisition
export async function rejectPurchaseRequisition(params: {
    prId: number;
    approverId?: string;
    approverName: string;
    reason: string;
}) {
    try {
        const pr = await db.query.procurementPrs.findFirst({
            where: eq(procurementPrs.id, params.prId),
        });

        if (!pr) {
            return { success: false, error: "PR tidak ditemukan" };
        }

        await db
            .update(procurementPrApprovals)
            .set({
                status: "REJECTED",
                approverId: params.approverId || null,
                approverName: params.approverName,
                notes: params.reason,
                actionAt: new Date(),
            })
            .where(
                and(
                    eq(procurementPrApprovals.prId, params.prId),
                    eq(procurementPrApprovals.stage, pr.currentApprovalStage || 1)
                )
            );

        await db
            .update(procurementPrs)
            .set({
                status: "REJECTED",
                syncStatus: "PENDING",
                syncError: `Ditolak oleh ${params.approverName}: ${params.reason}`,
                updatedAt: new Date(),
            })
            .where(eq(procurementPrs.id, params.prId));

        try {
            revalidatePath("/dashboard/procurement");
            revalidatePath("/dashboard/procurement/approvals");
            revalidatePath("/dashboard/procurement/tracking");
        } catch {}

        return { success: true };
    } catch (error: any) {
        console.error("Error rejectPurchaseRequisition:", error);
        return { success: false, error: error.message };
    }
}

// 7. Update Nomor PR SAP (Bridge untuk RPA atau Input Manual)
export async function updateSapPrNumber(prId: number, sapPrNumber: string) {
    try {
        await db
            .update(procurementPrs)
            .set({
                sapPrNumber: sapPrNumber.trim(),
                syncStatus: "SYNCED_TO_SAP",
                syncedAt: new Date(),
                syncError: null,
                updatedAt: new Date(),
            })
            .where(eq(procurementPrs.id, prId));

        try {
            revalidatePath("/dashboard/procurement");
            revalidatePath("/dashboard/procurement/tracking");
        } catch {}

        return { success: true };
    } catch (error: any) {
        console.error("Error updateSapPrNumber:", error);
        return { success: false, error: error.message };
    }
}

// 8. Search SAP Material Master (Untuk Modal Pencarian Material)
export async function searchSapMaterials(query: string = "") {
    try {
        const trimmed = query.trim();

        // 1. Ambil dari master stock SAP lokal jika ada
        const sapRecords = await db
            .select({
                materialNo: zmc9StockSap.materialNo,
                materialDesc: zmc9StockSap.materialDesc,
                uom: zmc9StockSap.baseUnitOfMeasure,
                plant: zmc9StockSap.plantCode,
            })
            .from(zmc9StockSap)
            .where(
                trimmed
                    ? or(
                          ilike(zmc9StockSap.materialNo, `%${trimmed}%`),
                          ilike(zmc9StockSap.materialDesc, `%${trimmed}%`)
                      )
                    : undefined
            )
            .limit(20);

        if (sapRecords.length > 0) {
            return {
                success: true,
                data: sapRecords.map((r) => ({
                    materialNo: r.materialNo || "-",
                    materialName: r.materialDesc || "-",
                    uom: r.uom || "UNT",
                    plant: r.plant || "6000",
                    materialGroup: "GENERAL",
                })),
            };
        }

        // 2. Fallback ke master products internal
        const internalProducts = await db
            .select({
                materialNo: products.sku,
                materialName: products.name,
                uom: products.unit,
            })
            .from(products)
            .where(
                trimmed
                    ? or(ilike(products.sku, `%${trimmed}%`), ilike(products.name, `%${trimmed}%`))
                    : undefined
            )
            .limit(20);

        if (internalProducts.length > 0) {
            return {
                success: true,
                data: internalProducts.map((p) => ({
                    materialNo: p.materialNo || "-",
                    materialName: p.materialName || "-",
                    uom: p.uom || "UNT",
                    plant: "6000",
                    materialGroup: "GENERAL",
                })),
            };
        }

        // 3. Fallback dummy data procurement umum (alat tulis, seragam, maintenance) jika belum ada sinkronisasi
        const mockGeneralMaterials = [
            { materialNo: "G-001-GNRL-004-01", materialName: "Uniform/Outfit Operasional", uom: "UNT", plant: "6000", materialGroup: "GENERAL" },
            { materialNo: "G-001-GNRL-001-01", materialName: "Event Material/Supplies", uom: "UNT", plant: "6000", materialGroup: "GENERAL" },
            { materialNo: "G-001-GNRL-005-01", materialName: "Pantry Supplies Office", uom: "LOT", plant: "6000", materialGroup: "GENERAL" },
            { materialNo: "G-002-IT-001-01", materialName: "Laptop / Workstation Staff", uom: "UNT", plant: "6000", materialGroup: "IT_EQUIPMENT" },
            { materialNo: "G-003-MNT-002-01", materialName: "Jasa Maintenance & Servis AC", uom: "LOT", plant: "6000", materialGroup: "SERVICES" },
        ];

        return {
            success: true,
            data: mockGeneralMaterials.filter(
                (m) =>
                    !trimmed ||
                    m.materialNo.toLowerCase().includes(trimmed.toLowerCase()) ||
                    m.materialName.toLowerCase().includes(trimmed.toLowerCase())
            ),
        };
    } catch (error: any) {
        console.error("Error searchSapMaterials:", error);
        return { success: false, data: [] };
    }
}

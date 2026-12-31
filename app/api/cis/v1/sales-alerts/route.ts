import { and, desc, eq, isNotNull, notIlike, or, sql } from "drizzle-orm"
import { db } from "@/db"
import { customers } from "@/db/schema/customers"
import { noStockMonitoringAllocations } from "@/db/schema/no-stock-monitoring"
import { productBundleItems } from "@/db/schema/product-bundles"
import { products } from "@/db/schema/products"
import { salesOrderItems, salesOrders } from "@/db/schema/sales-orders"
import { salesRevenueSap } from "@/db/schema/sap"
import { slowMovingProducts } from "@/db/schema/slow-moving-products"
import { stockLevels } from "@/db/schema/stock-levels"
import { cisRoute, requirePermission } from "@/lib/cis/handler"

export const dynamic = "force-dynamic"

const baseRevFilter = () =>
    and(
        isNotNull(salesRevenueSap.billingDate),
        or(
            sql`${salesRevenueSap.customerName} IS NULL`,
            notIlike(salesRevenueSap.customerName, "%Chitra Paratama Singapore Branch%"),
        ),
        notIlike(salesRevenueSap.customer, "%ITC008%"),
        notIlike(salesRevenueSap.customerName, "%Chitra Paratama%"),
        notIlike(salesRevenueSap.customerName, "%Transityre%"),
    )

/**
 * Sales Action Center API:
 * - reorder: customer at-risk / lewat siklus repeat order
 * - no_stock: item SO tertunda yang stoknya kini SUDAH ready
 * - slow_moving: SKU slow moving yang masih ada stok tersedia
 * - bundle: paket product bundling aktif
 */
export const GET = cisRoute(async (user, url) => {
    await requirePermission(user, "sales-dashboard")
    const q = (url.searchParams.get("q")?.trim() ?? "").toLowerCase()

    const [orderCycles, noStockRows, slowRows, bundleRows, stockAggRows] = await Promise.all([
        // 1. Reorder / At-Risk Customer (18 bulan terakhir)
        db
            .select({
                customerName: sql<string>`TRIM(${salesRevenueSap.customerName})`,
                salesman: sql<string>`MAX(NULLIF(TRIM(${salesRevenueSap.salesman}), ''))`,
                orderCount: sql<number>`COUNT(DISTINCT ${salesRevenueSap.billingDate})::int`,
                lastOrder: sql<string>`MAX(${salesRevenueSap.billingDate})::text`,
                firstOrder: sql<string>`MIN(${salesRevenueSap.billingDate})::text`,
                revenue: sql<number>`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`,
            })
            .from(salesRevenueSap)
            .where(
                and(
                    baseRevFilter(),
                    sql`${salesRevenueSap.billingDate} >= CURRENT_DATE - INTERVAL '540 days'`,
                    isNotNull(salesRevenueSap.customerName),
                ),
            )
            .groupBy(sql`TRIM(${salesRevenueSap.customerName})`)
            .having(sql`COUNT(DISTINCT ${salesRevenueSap.billingDate}) >= 2`)
            .orderBy(desc(sql`COALESCE(SUM(COALESCE(${salesRevenueSap.revenueInDocCurr}, 0)), 0)`))
            .limit(200),

        // 2. No-Stock Follow-Up (alokasi no stock monitoring)
        db
            .select({
                allocationId: noStockMonitoringAllocations.id,
                salesOrderId: salesOrderItems.salesOrderId,
                invoiceNumber: salesOrders.invoiceNumber,
                customerPo: salesOrders.customerPo,
                customerName: customers.name,
                productId: salesOrderItems.productId,
                materialNumber: products.materialNumber,
                description: products.materialDescription,
                orderedQty: salesOrderItems.quantity,
                allocatedQty: noStockMonitoringAllocations.allocatedQty,
            })
            .from(noStockMonitoringAllocations)
            .innerJoin(salesOrderItems, eq(noStockMonitoringAllocations.salesOrderItemId, salesOrderItems.id))
            .innerJoin(salesOrders, eq(salesOrderItems.salesOrderId, salesOrders.id))
            .innerJoin(customers, eq(salesOrders.customerId, customers.id))
            .innerJoin(products, eq(salesOrderItems.productId, products.id))
            .orderBy(desc(noStockMonitoringAllocations.updatedAt))
            .limit(150),

        // 3. Slow-Moving Products
        db.select().from(slowMovingProducts).orderBy(desc(slowMovingProducts.initialStock)).limit(200),

        // 4. Product Bundles
        db
            .select({
                id: productBundleItems.id,
                parentId: productBundleItems.parentProductId,
                childId: productBundleItems.childProductId,
                qty: productBundleItems.quantity,
            })
            .from(productBundleItems)
            .limit(250),

        // Stock aggregate by product & materialNumber
        db
            .select({
                productId: products.id,
                materialNumber: products.materialNumber,
                description: products.materialDescription,
                available: sql<number>`COALESCE(SUM(GREATEST(0, ${stockLevels.totalStock} - ${stockLevels.bookedStock})), 0)::int`,
            })
            .from(products)
            .leftJoin(stockLevels, eq(stockLevels.productId, products.id))
            .groupBy(products.id, products.materialNumber, products.materialDescription),
    ])

    const availByProductId = new Map<number, number>()
    const availByMaterial = new Map<string, number>()
    const productMeta = new Map<number, { materialNumber: string; description: string }>()
    for (const s of stockAggRows) {
        const av = Number(s.available) || 0
        availByProductId.set(s.productId, av)
        const key = (s.materialNumber || "").trim().toUpperCase()
        availByMaterial.set(key, (availByMaterial.get(key) ?? 0) + av)
        productMeta.set(s.productId, { materialNumber: s.materialNumber, description: s.description ?? "" })
    }

    const nowMs = Date.now()
    const reorder = orderCycles
        .map((c) => {
            const lastMs = new Date(c.lastOrder).getTime()
            const firstMs = new Date(c.firstOrder).getTime()
            const daysSinceLast = Math.max(0, Math.floor((nowMs - lastMs) / 86_400_000))
            const spanDays = Math.max(1, Math.floor((lastMs - firstMs) / 86_400_000))
            const avgInterval = Math.max(7, Math.round(spanDays / Math.max(1, c.orderCount - 1)))
            const overdueRatio = daysSinceLast / avgInterval
            return {
                customerName: c.customerName,
                salesman: c.salesman ?? "",
                orderCount: c.orderCount,
                lastOrderDate: c.lastOrder.slice(0, 10),
                daysSinceLast,
                avgIntervalDays: avgInterval,
                overdueRatio: Number(overdueRatio.toFixed(2)),
                revenue: Number(c.revenue) || 0,
            }
        })
        .filter((r) => r.daysSinceLast >= Math.max(30, r.avgIntervalDays))
        .filter((r) => (!q ? true : `${r.customerName} ${r.salesman}`.toLowerCase().includes(q)))
        .sort((a, b) => b.overdueRatio - a.overdueRatio)
        .slice(0, 60)

    const noStock = noStockRows
        .map((n) => {
            const availableStock =
                (n.productId !== null ? availByProductId.get(n.productId) : undefined) ??
                availByMaterial.get(n.materialNumber.toUpperCase()) ??
                0
            return {
                allocationId: n.allocationId,
                salesOrderId: n.salesOrderId,
                invoiceNumber: n.invoiceNumber ?? `SO-${n.salesOrderId}`,
                customerPo: n.customerPo ?? "",
                customerName: n.customerName,
                materialNumber: n.materialNumber,
                description: n.description ?? "",
                orderedQty: Number(n.orderedQty) || 0,
                availableStock,
                restocked: availableStock > 0,
            }
        })
        .filter((n) => (!q ? true : `${n.customerName} ${n.materialNumber} ${n.description} ${n.invoiceNumber}`.toLowerCase().includes(q)))
        .sort((a, b) => Number(b.restocked) - Number(a.restocked) || b.availableStock - a.availableStock)
        .slice(0, 80)

    const slowMoving = slowRows
        .map((sm) => {
            const availableStock = availByMaterial.get((sm.materialNumber || "").trim().toUpperCase()) ?? 0
            return {
                id: sm.id,
                materialNumber: sm.materialNumber,
                description: sm.description ?? "",
                initialStock: sm.initialStock,
                availableStock,
            }
        })
        .filter((sm) => sm.availableStock > 0 || sm.initialStock > 0)
        .filter((sm) => (!q ? true : `${sm.materialNumber} ${sm.description}`.toLowerCase().includes(q)))
        .sort((a, b) => b.availableStock - a.availableStock)
        .slice(0, 100)

    const bundleMap = new Map<
        number,
        { parentId: number; parentMaterial: string; parentDescription: string; children: Array<{ materialNumber: string; description: string; qty: number; available: number }> }
    >()
    for (const b of bundleRows) {
        const pMeta = productMeta.get(b.parentId)
        const cMeta = productMeta.get(b.childId)
        if (!pMeta || !cMeta) continue
        if (!bundleMap.has(b.parentId)) {
            bundleMap.set(b.parentId, {
                parentId: b.parentId,
                parentMaterial: pMeta.materialNumber,
                parentDescription: pMeta.description,
                children: [],
            })
        }
        bundleMap.get(b.parentId)!.children.push({
            materialNumber: cMeta.materialNumber,
            description: cMeta.description,
            qty: b.qty,
            available: availByProductId.get(b.childId) ?? 0,
        })
    }
    const bundles = Array.from(bundleMap.values()).filter((b) =>
        !q ? true : `${b.parentMaterial} ${b.parentDescription} ${b.children.map((c) => c.materialNumber).join(" ")}`.toLowerCase().includes(q),
    )

    return {
        reorder,
        noStock,
        slowMoving,
        bundles,
        summary: {
            reorderCount: reorder.length,
            restockedCount: noStock.filter((n) => n.restocked).length,
            slowMovingCount: slowMoving.length,
            bundleCount: bundles.length,
        },
        updatedAt: new Date().toISOString(),
    }
})

import { and, asc, eq, ilike, inArray, or, sql } from "drizzle-orm"

import { db } from "@/db"
import { customers, deliveries, products, salesOrderItems, salesOrders, stockLevels, warehouses } from "@/db/schema"
import { getWarehouseAccessContextForUserId } from "@/lib/warehouse-access"

// Hanya baca. Harga, biaya, dan nilai persediaan sengaja tidak dikirim ke ponsel.

/** Stok per gudang, dibatasi ke gudang yang boleh dilihat pengguna. */
export async function searchStock(userId: string, query: string) {
    const scope = await getWarehouseAccessContextForUserId(userId, "view")
    if (!scope.isGlobal && scope.warehouseIds.length === 0) return []

    const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`
    const rows = await db
        .select({
            materialNumber: products.materialNumber,
            description: products.materialDescription,
            brand: products.brand,
            sloc: warehouses.sloc,
            warehouse: warehouses.description,
            total: stockLevels.totalStock,
            booked: stockLevels.bookedStock,
            draftBooked: stockLevels.draftBookedStock,
            updatedAt: stockLevels.updatedAt,
        })
        .from(stockLevels)
        .innerJoin(products, eq(stockLevels.productId, products.id))
        .innerJoin(warehouses, eq(stockLevels.warehouseId, warehouses.id))
        .where(and(
            or(
                ilike(products.materialNumber, pattern),
                ilike(products.materialDescription, pattern),
                ilike(products.oldMaterialNo, pattern),
            ),
            scope.isGlobal ? undefined : inArray(stockLevels.warehouseId, scope.warehouseIds),
        ))
        .orderBy(asc(products.materialNumber), asc(warehouses.sloc))
        .limit(20)

    // Rumus "tersedia" sama dengan app/api/stocks/route.ts.
    return rows.map(({ booked, draftBooked, ...row }) => ({
        ...row,
        booked: booked + draftBooked,
        available: Math.max(0, row.total - booked - draftBooked),
    }))
}

/** Sales order berdasarkan nomor SO atau nomor PO pelanggan. */
export async function findOrders(number: string) {
    const wanted = number.toLowerCase()
    const orders = await db
        .select({
            id: salesOrders.id,
            number: salesOrders.invoiceNumber,
            customerPo: salesOrders.customerPo,
            customer: customers.name,
            status: salesOrders.status,
            salesDate: salesOrders.salesDate,
            updatedAt: salesOrders.updatedAt,
        })
        .from(salesOrders)
        .innerJoin(customers, eq(salesOrders.customerId, customers.id))
        .where(or(sql`lower(${salesOrders.invoiceNumber}) = ${wanted}`, sql`lower(${salesOrders.customerPo}) = ${wanted}`))
        .limit(5)
    if (orders.length === 0) return []

    const ids = orders.map((order) => order.id)
    const [items, shipments] = await Promise.all([
        db
            .select({
                orderId: salesOrderItems.salesOrderId,
                materialNumber: products.materialNumber,
                description: sql<string | null>`coalesce(${salesOrderItems.description}, ${products.materialDescription})`,
                quantity: salesOrderItems.quantity,
            })
            .from(salesOrderItems)
            .leftJoin(products, eq(salesOrderItems.productId, products.id))
            .where(inArray(salesOrderItems.salesOrderId, ids))
            .orderBy(asc(salesOrderItems.itemOrder), asc(salesOrderItems.id)),
        db
            .select({ orderId: deliveries.salesOrderId, number: deliveries.deliveryNumber, status: deliveries.status })
            .from(deliveries)
            .where(inArray(deliveries.salesOrderId, ids))
            .orderBy(asc(deliveries.createdAt)),
    ])

    return orders.map(({ id, ...order }) => ({
        ...order,
        items: items.filter((item) => item.orderId === id).map(({ orderId: _orderId, ...item }) => item),
        deliveries: shipments.filter((item) => item.orderId === id).map(({ orderId: _orderId, ...item }) => item),
    }))
}

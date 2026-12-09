import type { Metadata } from "next"

export const metadata: Metadata = {
    title: "Warehouse Portal | Chitra Paratama",
    description: "Warehouse Stock Card & Inventory Portal",
}

export default function WarehousePortalLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return children
}

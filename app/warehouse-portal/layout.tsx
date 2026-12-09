import type { Metadata } from "next"

export const metadata: Metadata = {
    title: "Warehouse Portal | Chitra Paratama",
    description: "Warehouse Audit & Stock Card Portal",
}

export default function WarehousePortalLayout({
    children,
}: {
    children: React.ReactNode
}) {
    return children
}

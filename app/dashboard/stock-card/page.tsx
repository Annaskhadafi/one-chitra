import { getStockCardDashboardDataAction } from "@/app/actions/stock-card"
import { AutoCloseSidebar } from "@/components/auto-close-sidebar"
import { PageHeader } from "@/components/page-header"
import { QrCode } from "lucide-react"
import { StockCardManager } from "./_components/stock-card-manager"

export const dynamic = "force-dynamic"

export default async function StockCardPage() {
    const data = await getStockCardDashboardDataAction()

    return (
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-8 lg:p-10">
            <AutoCloseSidebar />
            <PageHeader
                title="Stock Card Management"
                subtitle="Kelola Stock Card versi Original & Audit (terintegrasi Stock SAP & Movement Log), pantau histori masuk/keluar, dan cetak stiker barcode."
                icon={QrCode}
            />

            <StockCardManager
                initialItems={data.items}
                initialMode={data.activeMode}
                canManageAudit={data.canManageAudit}
            />
        </div>
    )
}

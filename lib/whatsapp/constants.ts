export const ALL_WHATSAPP_MCP_TOOLS = [
    {
        name: "check_stock_inventory",
        label: "Cek Stok Gudang",
        description: "Mengecek ketersediaan stok ban/produk dan posisi gudang.",
    },
    {
        name: "get_revenue_summary",
        label: "Ringkasan Revenue",
        description: "Mengakses laporan omset penjualan hari ini, bulan ini, atau tahun ini.",
    },
    {
        name: "create_sales_quotation",
        label: "Buat Quotation & PDF",
        description: "Membuat penawaran harga resmi dan mengirim PDF ke WhatsApp.",
    },
    {
        name: "get_pending_approvals",
        label: "Antrean Approval",
        description: "Melihat daftar quotation yang menunggu persetujuan.",
    },
    {
        name: "get_quotation_detail",
        label: "Detail & Margin Quotation",
        description: "Melihat rincian item, harga, estimasi margin %, dan progress approval.",
    },
    {
        name: "get_customer_info",
        label: "Profil & Riwayat Customer",
        description: "Mencari profil pelanggan, PIC, alamat, dan riwayat Sales Order.",
    },
    {
        name: "get_delivery_status",
        label: "Lacak Surat Jalan (DO)",
        description: "Melacak status pengiriman, armada truk, supir, dan estimasi tiba.",
    },
] as const;

export const DAY_LABELS: Array<{ key: "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday"; label: string }> = [
    { key: "monday", label: "Senin" },
    { key: "tuesday", label: "Selasa" },
    { key: "wednesday", label: "Rabu" },
    { key: "thursday", label: "Kamis" },
    { key: "friday", label: "Jumat" },
    { key: "saturday", label: "Sabtu" },
    { key: "sunday", label: "Minggu" },
];

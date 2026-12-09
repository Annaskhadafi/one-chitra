"use client"

import { useState, useMemo, useCallback, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createSalesOrder, updateSalesOrder, getSalesOrderCategories } from "@/app/actions/sales-order"
import { finalizeQuotationOcrSalesOrderLink } from "@/app/actions/quotation"
import { getBundleItemsForExpansion } from "@/app/actions/product-bundle"
import { uploadFile } from "@/app/actions/upload"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Label } from "@/components/ui/label"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table"
import {
    Command,
    CommandEmpty,
    CommandGroup,
    CommandInput,
    CommandItem,
    CommandList,
} from "@/components/ui/command"
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { toast } from "sonner"
import { Search, Package, Plus, Check, Save, Trash2, ArrowLeft, AlertTriangle, XCircle, ChevronsUpDown, ExternalLink, GripVertical, ChevronUp, ChevronDown } from "lucide-react"
import Link from "next/link"
import { findCkDefaultMasterPriceSuggestion, getCkMasterPriceLabel, isCkCustomer, type CkMasterPriceReference } from "@/lib/ck-master-price"
import {
    formatSalesOrderCurrency,
    getSalesOrderCurrencyStep,
    getSalesOrderCurrencySymbol,
    normalizeSalesOrderCurrency,
    type SalesOrderCurrency,
} from "@/lib/sales-order-currency"
import { cn } from "@/lib/utils"
import type { Customer, Product, Warehouse, User } from "@/lib/types"
import { QuickAddProductDialog } from "./quick-add-product-dialog"
import { resolveUploadDocumentUrl } from "@/lib/upload-url"
import { usePermissions } from "@/hooks/use-permissions"
import { ActionBlockedDialog, type ActionBlockedDetails } from "@/components/action-blocked-dialog"
import { buildActionErrorDetails, buildPermissionBlockedDetails, buildValidationBlockedDetails } from "@/lib/action-blocked"

interface OrderItem {
    id?: number
    productId: number
    productName: string
    quantity: number
    unitPrice: number
    discount: number
    tax: number
    itemOrder?: number
}

interface SalesOrderFormProps {
    customers: Customer[]
    products: Product[]
    warehouses: Warehouse[]
    users: Pick<User, "id" | "name" | "email" | "role">[]
    ckMasterPrices: CkMasterPriceReference[]
    quotationContext?: {
        quotationId: number
        ocrSessionId?: number | null
    }
    initialData?: {
        id: number
        invoiceNumber: string | null
        customerPo: string | null
        tripDestination?: string | null
        customerId: number
        salesPersonId?: string | null
        warehouseId?: number | null
        salesDate: Date
        poReceive?: Date | null
        categoryPo?: string | null
        categoryProduct?: string | null
        poDocument?: string | null
        status: string
        termsConditions: string | null
        notes: string | null
        discount: string
        shipping: string
        currency?: string | null
        quotationCurrency?: string | null
        items: {
            id: number
            productId: number
            quantity: number
            unitPrice: string
            discount: string
            tax: string
            product: Product
        }[]
    }
}

function formatDateForInput(date: Date | string | null | undefined): string {
    if (!date) return ""
    const d = new Date(date)
    if (isNaN(d.getTime())) return ""
    try {
        return d.toISOString().split("T")[0]
    } catch {
        return ""
    }
}

export function SalesOrderForm({
    customers,
    products,
    warehouses,
    users,
    ckMasterPrices,
    quotationContext,
    initialData,
}: SalesOrderFormProps) {
    const router = useRouter()
    const isEdit = !!initialData && initialData.id > 0
    const { hasResourcePermission } = usePermissions()
    const canSubmit = hasResourcePermission("sales-orders", isEdit ? "edit" : "create")

    // Form State
    const [invoiceNumber, setInvoiceNumber] = useState(initialData?.invoiceNumber || "")
    const [customerPo, setCustomerPo] = useState(initialData?.customerPo || "")
    const [tripDestination, setTripDestination] = useState(initialData?.tripDestination || "")
    const [customerId, setCustomerId] = useState<number | undefined>(initialData?.customerId || undefined)
    const [salesPersonId, setSalesPersonId] = useState(initialData?.salesPersonId || "")
    const [warehouseId, setWarehouseId] = useState<number | undefined>(initialData?.warehouseId || undefined)
    const [salesDate, setSalesDate] = useState(
        initialData?.salesDate
            ? formatDateForInput(initialData.salesDate)
            : formatDateForInput(new Date())
    )
    const [poReceive, setPoReceive] = useState(
        formatDateForInput(initialData?.poReceive)
    )
    const [categoryPo, setCategoryPo] = useState(initialData?.categoryPo || "Normal")
    const [categoryProduct, setCategoryProduct] = useState(initialData?.categoryProduct || "Prime Product")
    const [categories, setCategories] = useState<string[]>(["Prime Product", "Product Accessories", "Wheel & Rim", "SPM"])
    const [categoryOpen, setCategoryOpen] = useState(false)
    const [poDocument, setPoDocument] = useState(initialData?.poDocument || "")
    const [isUploading, setIsUploading] = useState(false)
    const [uploadProgress, setUploadProgress] = useState(0)

    useEffect(() => {
        getSalesOrderCategories().then(fetched => {
            if (fetched && fetched.length > 0) {
                // Merge with defaults and remove duplicates
                setCategories(prev => Array.from(new Set([...prev, ...fetched])))
            }
        })
    }, [])

    const [status, setStatus] = useState(initialData?.status || "draft")
    const [termsConditions, setTermsConditions] = useState(
        initialData?.termsConditions || "1. Goods once sold will not be taken back or exchanged\n2. All disputes are subject to jurisdiction only"
    )
    const [notes, setNotes] = useState(initialData?.notes || "")
    const [discount, setDiscount] = useState(Number(initialData?.discount || 0))
    const [shipping, setShipping] = useState(Number(initialData?.shipping || 0))
    const [currency, setCurrency] = useState<SalesOrderCurrency>(
        normalizeSalesOrderCurrency(initialData?.currency, initialData?.quotationCurrency)
    )
    const currencySymbol = getSalesOrderCurrencySymbol(currency)
    const currencyInputStep = getSalesOrderCurrencyStep(currency)
    const formatCurrency = useCallback(
        (value: number) => formatSalesOrderCurrency(value, currency),
        [currency]
    )

    // Items
    const [items, setItems] = useState<OrderItem[]>(
        initialData?.items.map(item => ({
            id: item.id,
            productId: item.productId,
            productName: item.product?.materialDescription || item.product?.materialNumber || "",
            quantity: item.quantity,
            unitPrice: Number(item.unitPrice),
            discount: Number(item.discount),
            tax: Number(item.tax),
        })) || []
    )

    // Customer search popover
    const [customerOpen, setCustomerOpen] = useState(false)
    const [whOpen, setWhOpen] = useState(false)
    const [salesPicOpen, setSalesPicOpen] = useState(false)
    // Product search popover
    const [productOpen, setProductOpen] = useState(false)

    const [isSubmitting, setIsSubmitting] = useState(false)
    const [submitAlert, setSubmitAlert] = useState<string | null>(null)
    const [customerPoError, setCustomerPoError] = useState<string | null>(null)
    const [blockedDialog, setBlockedDialog] = useState<ActionBlockedDetails | null>(null)

    const uniqueProducts = useMemo(() => {
        const seen = new Set()
        return products.filter(p => {
            const key = p.materialNumber
            if (seen.has(key)) return false
            seen.add(key)
            return true
        })
    }, [products])

    const productById = useMemo(
        () => new Map(products.map((product) => [product.id, product])),
        [products]
    )

    const selectedCustomer = useMemo(
        () => customers.find(c => c.id === customerId),
        [customers, customerId]
    )
    const selectedSalesPerson = useMemo(
        () => users.find((user) => user.id === salesPersonId),
        [salesPersonId, users]
    )
    const isSelectedCkCustomer = useMemo(
        () => isCkCustomer(selectedCustomer),
        [selectedCustomer]
    )
    const salesRoleUsers = useMemo(
        () => users.filter((user) => user.role.toLowerCase().includes("sales")),
        [users]
    )
    const otherPicUsers = useMemo(
        () => users.filter((user) => !user.role.toLowerCase().includes("sales")),
        [users]
    )

    const selectedWarehouse = useMemo(
        () => warehouses.find(w => w.id === warehouseId),
        [warehouses, warehouseId]
    )
    const getWarehouseLabel = useCallback(
        (warehouse?: { sloc: string; description: string | null } | null) =>
            warehouse?.description?.trim() || warehouse?.sloc || "Select Warehouse...",
        []
    )
    const defaultWarehouse = useMemo(
        () => warehouses.find((warehouse) => warehouse.sloc === "101"),
        [warehouses]
    )
    const ckPriceSuggestionLabel = useMemo(
        () => getCkMasterPriceLabel("default"),
        []
    )
    const getSuggestedCkUnitPrice = useCallback((product: Product) => {
        if (!isSelectedCkCustomer || currency === "USD") {
            return null
        }

        const suggestion = findCkDefaultMasterPriceSuggestion({
            product: {
                materialNumber: product.materialNumber,
                materialNumberCk: product.materialNumberCk,
            },
            masterPrices: ckMasterPrices,
        })

        return suggestion?.unitPrice ?? null
    }, [ckMasterPrices, currency, isSelectedCkCustomer])

    const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (!file) return

        // 20MB limit check on client side
        if (file.size > 20 * 1024 * 1024) {
            toast.error("File terlalu besar. Maksimal 20MB.")
            return
        }

        setIsUploading(true)
        setUploadProgress(0)
        const formData = new FormData()
        formData.append("file", file)

        try {
            // Start realistic progress animation
            const progressInterval = setInterval(() => {
                setUploadProgress(prev => {
                    // Slower progress after 70%
                    const increment = prev > 70 ? 2 : 10;
                    if (prev >= 90) {
                        clearInterval(progressInterval)
                        return 90 // Stop at 90% until server responds
                    }
                    return prev + increment
                })
            }, 200)

            const result = await uploadFile(formData)

            // Clear interval
            clearInterval(progressInterval)

            if (result.success && result.url) {
                setUploadProgress(100)
                setPoDocument(result.url)
                toast.success("PO Document berhasil diupload")

                // Hide progress bar after success
                setTimeout(() => {
                    setIsUploading(false)
                    setUploadProgress(0)
                }, 1500)
            } else {
                setUploadProgress(0)
                setIsUploading(false)
                console.error("[Upload] Error details:", result.error)
                toast.error(result.error || "Gagal upload dokumen")
            }
        } catch (error) {
            setUploadProgress(0)
            setIsUploading(false)
            console.error("[Upload] Exception:", error)
            toast.error("Terjadi kesalahan koneksi saat upload")
        }
    }

    // Add product to order
    const addProduct = useCallback(async (product: Product) => {
        if (product.isBundle) {
            const bundleItems = await getBundleItemsForExpansion(product.id)
            if (bundleItems && bundleItems.length > 0) {
                // We use localized variable to avoid closure issues with state
                setItems(prev => {
                    const nextItems = [...prev]
                    bundleItems.forEach(bi => {
                        const childProduct = bi.childProduct as Product
                        
                        // User requested: unit price for bundle components should be empty (0)
                        const unitPrice = 0
                        
                        const existingIdx = nextItems.findIndex(i => i.productId === bi.childProductId)
                        if (existingIdx > -1) {
                            nextItems[existingIdx] = {
                                ...nextItems[existingIdx],
                                quantity: nextItems[existingIdx].quantity + bi.quantity,
                                unitPrice: unitPrice // Reset to 0 when bundle is added/merged? 
                                // Actually, usually better to just add quantity but if user says "biarkan kosong", 
                                // maybe they want it 0 for all items coming from bundle.
                            }
                        } else {
                            nextItems.push({
                                productId: bi.childProductId,
                                productName: childProduct.materialDescription || childProduct.materialNumber,
                                quantity: bi.quantity,
                                unitPrice: unitPrice,
                                discount: 0,
                                tax: 0,
                            })
                        }
                    })
                    return nextItems
                })
                toast.success(`Bundle ${product.materialNumber} exploded into ${bundleItems.length} items`)
            } else {
                toast.error("Bundle has no components")
            }
            setProductOpen(false)
            return
        }

        const suggestedUnitPrice = getSuggestedCkUnitPrice(product) ?? 0

        // Check if already exists
        const existing = items.find(i => i.productId === product.id)
        if (existing) {
            setItems(prev =>
                prev.map(i => i.productId === product.id ? { ...i, quantity: i.quantity + 1 } : i)
            )
        } else {
            setItems(prev => [...prev, {
                productId: product.id,
                productName: product.materialDescription || product.materialNumber,
                quantity: 1,
                unitPrice: suggestedUnitPrice,
                discount: 0,
                tax: 0,
            }])
        }
        setProductOpen(false)
    }, [getSuggestedCkUnitPrice, items])

    useEffect(() => {
        if (initialData || warehouseId || !defaultWarehouse) {
            return
        }

        setWarehouseId(defaultWarehouse.id)
    }, [defaultWarehouse, initialData, warehouseId])

    useEffect(() => {
        if (!isSelectedCkCustomer || currency === "USD" || items.length === 0) {
            return
        }

        setItems((previousItems) => {
            let hasChanges = false

            const nextItems = previousItems.map((item) => {
                if (item.unitPrice > 0) {
                    return item
                }

                const product = productById.get(item.productId)
                if (!product) {
                    return item
                }

                const suggestedUnitPrice = getSuggestedCkUnitPrice(product)
                if (suggestedUnitPrice == null || suggestedUnitPrice <= 0) {
                    return item
                }

                hasChanges = true

                return {
                    ...item,
                    unitPrice: suggestedUnitPrice,
                }
            })

            return hasChanges ? nextItems : previousItems
        })
    }, [currency, getSuggestedCkUnitPrice, isSelectedCkCustomer, items.length, productById])

    const removeItem = (index: number) => {
        setItems(prev => prev.filter((_, i) => i !== index))
    }

    const [draggedIndex, setDraggedIndex] = useState<number | null>(null)
    const [dragOverIndex, setDragOverIndex] = useState<number | null>(null)

    const moveItem = (fromIndex: number, toIndex: number) => {
        if (toIndex < 0 || toIndex >= items.length || fromIndex === toIndex) return
        setItems(prev => {
            const next = [...prev]
            const [moved] = next.splice(fromIndex, 1)
            next.splice(toIndex, 0, moved)
            return next
        })
    }

    const updateItem = (index: number, field: keyof OrderItem, value: number) => {
        setItems(prev => prev.map((item, i) => i === index ? { ...item, [field]: value } : item))
    }

    // Calculations
    const subTotal = useMemo(() => {
        return items.reduce((sum, item) => {
            return sum + (item.quantity * item.unitPrice - item.discount + item.tax)
        }, 0)
    }, [items])

    const grandTotal = useMemo(() => {
        return subTotal - discount + shipping
    }, [subTotal, discount, shipping])

    const showBlockedDialog = useCallback((details: ActionBlockedDetails) => {
        setBlockedDialog(details)
    }, [])

    const handleSubmit = async () => {
        console.log("🔍 SO Submit clicked")
        console.log("customerId:", customerId)
        console.log("items:", items)
        setSubmitAlert(null)
        setCustomerPoError(null)

        if (!canSubmit) {
            showBlockedDialog(buildPermissionBlockedDetails(
                isEdit ? "Edit Sales Order" : "Create Sales Order",
                "Sales Order"
            ))
            return
        }

        // Validation
        const errors: string[] = []

        if (!customerId) {
            errors.push("Customer belum dipilih")
        }
        if (items.length === 0) {
            errors.push("Belum ada produk - Tambahkan minimal 1 produk")
        }
        if (!warehouseId) {
            errors.push("Book Warehouse belum dipilih")
        }
        if (customerPo && customerPo.length > 100) {
            errors.push("Customer PO maksimal 100 karakter")
        }
        if (poDocument && poDocument.length > 255) {
            errors.push("URL Dokumen PO terlalu panjang (maksimal 255 karakter)")
        }
        if (poReceive && isNaN(new Date(poReceive).getTime())) {
            errors.push("Format tanggal PO Receive tidak valid")
        }
        
        // Validate Items
        items.forEach((item, index) => {
            if (item.quantity <= 0) {
                errors.push(`Produk #${index + 1} (${item.productName}) harus memiliki jumlah lebih dari 0`)
            }
        })

        if (errors.length > 0) {
            console.log("❌ Validation failed", errors)
            showBlockedDialog(buildValidationBlockedDetails("Sales Order belum bisa disimpan", errors))
            return
        }

        if (quotationContext && !isEdit && typeof window !== "undefined") {
            const warehouseLabel = selectedWarehouse
                ? getWarehouseLabel(selectedWarehouse)
                : "Belum dipilih"
            const defaultWarehouseNote =
                defaultWarehouse && selectedWarehouse && selectedWarehouse.id !== defaultWarehouse.id
                    ? `\n\nCatatan: warehouse default saat ini adalah ${getWarehouseLabel(defaultWarehouse)}, tetapi Anda memilih warehouse yang berbeda.`
                    : ""

            const confirmed = window.confirm(
                `Pastikan Book Warehouse sudah sesuai sebelum membuat Sales Order.\n\nBook Warehouse: ${warehouseLabel}\n\nStok akan dibooking ke warehouse ini dan delivery akan mengikuti Sales Order tersebut.${defaultWarehouseNote}\n\nLanjut simpan Sales Order?`
            )

            if (!confirmed) {
                return
            }
        }

        console.log("✅ Validation passed, submitting...")
        setIsSubmitting(true)
        try {
            const payload = {
                invoiceNumber: invoiceNumber || undefined,
                customerPo: customerPo || undefined,
                tripDestination: tripDestination || undefined,
                customerId: customerId as number,
                salesPersonId: salesPersonId || undefined,
                warehouseId,
                salesDate,
                poReceive: poReceive || undefined,
                categoryPo,
                categoryProduct,
                poDocument: poDocument || undefined,
                status: status as "draft" | "confirmed" | "completed" | "cancelled",
                termsConditions: termsConditions || undefined,
                notes: notes || undefined,
                discount,
                shipping,
                currency,
                items: items.map((item, index) => ({
                    id: item.id,
                    productId: item.productId,
                    quantity: item.quantity,
                    unitPrice: item.unitPrice,
                    discount: item.discount,
                    tax: item.tax,
                    itemOrder: index,
                })),
            }

            console.log("🚀 SO Payload:", payload)

            const result = isEdit
                ? await updateSalesOrder(initialData!.id, payload)
                : await createSalesOrder(payload)

            console.log("📦 SO Result:", result)

            if (result.success) {
                toast.success(`Sales order ${isEdit ? "updated" : "created"} successfully`)
                const savedId =
                    ("id" in result && typeof result.id === "number")
                        ? result.id
                        : initialData?.id

                if (!isEdit && savedId && quotationContext?.quotationId) {
                    const linkResult = await finalizeQuotationOcrSalesOrderLink({
                        quotationId: quotationContext.quotationId,
                        salesOrderId: savedId,
                        ocrSessionId: quotationContext.ocrSessionId,
                    })

                    if (!linkResult.success) {
                        toast.warning("Sales Order tersimpan, tapi belum berhasil terhubung ke quotation")
                    }
                }

                const listParams = new URLSearchParams({
                    refresh: Date.now().toString(),
                })
                if (status === "draft" || status === "ocr") {
                    listParams.set("tab", "ocr")
                } else if (savedId) {
                    listParams.set("focusId", String(savedId))
                }
                const listUrl = `/dashboard/sales-orders?${listParams.toString()}`
                if (typeof window !== "undefined") {
                    window.location.assign(listUrl)
                    return
                }
                router.replace(listUrl)
            } else {
                const serverDetailErrors: string[] = []
                const fieldErrors =
                    "fieldErrors" in result && result.fieldErrors
                        ? result.fieldErrors
                        : null

                if (fieldErrors && typeof fieldErrors === "object") {
                    for (const value of Object.values(fieldErrors as Record<string, unknown>)) {
                        if (typeof value === "string" && value.trim()) {
                            serverDetailErrors.push(value)
                        } else if (Array.isArray(value)) {
                            for (const message of value) {
                                if (typeof message === "string" && message.trim()) {
                                    serverDetailErrors.push(message)
                                }
                            }
                        }
                    }
                }

                const customerPoFieldError =
                    fieldErrors &&
                        typeof fieldErrors === "object" &&
                        "customerPo" in fieldErrors &&
                        typeof (fieldErrors as Record<string, unknown>).customerPo === "string"
                        ? (fieldErrors as Record<string, string>).customerPo
                        : null

                if (customerPoFieldError) {
                    setCustomerPoError(customerPoFieldError)
                    setSubmitAlert(customerPoFieldError)
                }

                // Check if result has error property (type guard)
                if ('error' in result && result.error) {
                    if (serverDetailErrors.length > 0) {
                        showBlockedDialog(buildActionErrorDetails(
                            isEdit ? "Edit Sales Order" : "Create Sales Order",
                            "Sales Order",
                            serverDetailErrors[0] || result.error
                        ))
                    } else {
                        showBlockedDialog(buildActionErrorDetails(
                            isEdit ? "Edit Sales Order" : "Create Sales Order",
                            "Sales Order",
                            result.error
                        ))
                    }
                } else {
                    if (serverDetailErrors.length > 0) {
                        showBlockedDialog(buildValidationBlockedDetails("Sales Order belum bisa disimpan", serverDetailErrors))
                    } else {
                        showBlockedDialog(buildActionErrorDetails(
                            isEdit ? "Edit Sales Order" : "Create Sales Order",
                            "Sales Order",
                            "Terjadi kesalahan yang tidak diketahui"
                        ))
                    }
                }
            }
        } catch (err) {
            console.error("Submit exception:", err)
            showBlockedDialog(buildActionErrorDetails(
                isEdit ? "Edit Sales Order" : "Create Sales Order",
                "Sales Order",
                err instanceof Error ? err.message : "Gagal menyimpan sales order. Periksa koneksi internet anda."
            ))
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 p-0 sm:gap-5 sm:p-4 md:gap-6 md:p-8 lg:p-10">
            <ActionBlockedDialog
                open={blockedDialog !== null}
                onOpenChange={(open) => {
                    if (!open) setBlockedDialog(null)
                }}
                title={blockedDialog?.title || "Aksi tidak bisa dilakukan"}
                description={blockedDialog?.description || ""}
                reasons={blockedDialog?.reasons || []}
            />
            {/* Header */}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                    <Link href="/dashboard/sales-orders">
                        <Button variant="ghost" size="icon">
                            <ArrowLeft className="h-4 w-4" />
                        </Button>
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold tracking-tight">
                            {isEdit ? "Edit" : "Create"} Sales Order
                        </h1>
                        <p className="text-sm text-muted-foreground">
                            Dashboard &rsaquo; Sales Orders &rsaquo; {isEdit ? "Edit" : "Create"}
                        </p>
                    </div>
                </div>
                <Button onClick={handleSubmit} disabled={isSubmitting} className="w-full gap-2 sm:w-auto">
                    <Save className="h-4 w-4" />
                    {isSubmitting ? "Saving..." : "Save"}
                </Button>
            </div>

            {/* Validation Alert */}
            {(!customerId || items.length === 0) && (
                <Card className="border-red-200 bg-red-50 dark:bg-red-950/20">
                    <CardContent className="pt-4 sm:pt-6">
                        <div className="flex items-start gap-3">
                            <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5" />
                            <div className="flex-1">
                                <h3 className="font-semibold text-red-900 dark:text-red-100 mb-2">
                                    Form Tidak Lengkap - Tidak Bisa Submit
                                </h3>
                                <ul className="space-y-1 text-sm text-red-800 dark:text-red-200">
                                    {!customerId && (
                                        <li className="flex items-center gap-2">
                                            <XCircle className="h-4 w-4" />
                                            <span>Customer belum dipilih - Pilih customer terlebih dahulu</span>
                                        </li>
                                    )}
                                    {items.length === 0 && (
                                        <li className="flex items-center gap-2">
                                            <XCircle className="h-4 w-4" />
                                            <span>Belum ada produk - Tambahkan minimal 1 produk</span>
                                        </li>
                                    )}
                                </ul>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {submitAlert && (
                <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>No PO Customer Sudah Pernah Diinput</AlertTitle>
                    <AlertDescription>{submitAlert}</AlertDescription>
                </Alert>
            )}

            {quotationContext ? (
                <Alert className="border-amber-200 bg-amber-50 text-amber-950">
                    <AlertTriangle className="h-4 w-4 text-amber-700" />
                    <AlertTitle>Periksa Book Warehouse Sebelum Create Sales Order</AlertTitle>
                    <AlertDescription>
                        Sales Order ini dibuat dari flow quotation OCR. Pastikan <span className="font-semibold">Warehouse (Book Stock)</span> sudah sesuai
                        karena stok akan dibooking ke warehouse tersebut dan relasi ke delivery akan mengikuti Sales Order ini.
                    </AlertDescription>
                </Alert>
            ) : null}

            {/* Order Header Fields */}
            <Card>
                <CardContent className="p-4 sm:p-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                        {/* Invoice Number */}
                        <div className="space-y-2">
                            <Label className="text-blue-600 font-semibold">Invoice Number</Label>
                            <Input
                                placeholder="Leave blank to auto-generate"
                                value={invoiceNumber}
                                onChange={(e) => setInvoiceNumber(e.target.value)}
                            />
                            <p className="text-xs text-muted-foreground">Leave it blank to generate automatically</p>
                        </div>

                        {/* Customer */}
                        <div className="space-y-2">
                            <Label className="font-semibold">
                                <span className="text-red-500">*</span> Customer
                            </Label>
                            <Popover open={customerOpen} onOpenChange={setCustomerOpen}>
                                <PopoverTrigger asChild>
                                    <Button
                                        variant="outline"
                                        role="combobox"
                                        aria-expanded={customerOpen}
                                        className="w-full justify-between font-normal"
                                    >
                                        {selectedCustomer ? selectedCustomer.name : "Select Customer..."}
                                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[300px] p-0">
                                    <Command>
                                        <CommandInput placeholder="Search customer..." />
                                        <CommandList>
                                            <CommandEmpty>No customer found.</CommandEmpty>
                                            <CommandGroup>
                                                {customers.map(customer => (
                                                    <CommandItem
                                                        key={customer.id}
                                                        value={customer.name}
                                                        onSelect={() => {
                                                            setCustomerId(customer.id)
                                                            setCustomerOpen(false)
                                                        }}
                                                    >
                                                        <Check className={cn("mr-2 h-4 w-4", customerId === customer.id ? "opacity-100" : "opacity-0")} />
                                                        <div>
                                                            <p className="font-medium">{customer.name}</p>
                                                            <p className="text-xs text-muted-foreground">{customer.customerCode}</p>
                                                        </div>
                                                    </CommandItem>
                                                ))}
                                            </CommandGroup>
                                        </CommandList>
                                    </Command>
                                </PopoverContent>
                            </Popover>
                            {isSelectedCkCustomer ? (
                                currency === "USD" ? (
                                    <p className="text-xs text-amber-600">
                                        Mode USD aktif: auto-fill Master Price CK (IDR) dinonaktifkan, silakan isi Unit Price dalam USD.
                                    </p>
                                ) : (
                                    <p className="text-xs text-emerald-700">
                                        {ckPriceSuggestionLabel}: Unit Price akan otomatis diambil dari Master Price CK.
                                    </p>
                                )
                            ) : null}
                        </div>

                        {/* PIC Sales */}
                        <div className="space-y-2">
                            <Label className="font-semibold">PIC Sales</Label>
                            <Popover open={salesPicOpen} onOpenChange={setSalesPicOpen}>
                                <PopoverTrigger asChild>
                                    <Button
                                        variant="outline"
                                        role="combobox"
                                        aria-expanded={salesPicOpen}
                                        className="w-full justify-between font-normal"
                                    >
                                        {selectedSalesPerson ? (
                                            <div className="flex min-w-0 flex-col items-start text-left">
                                                <span className="truncate">{selectedSalesPerson.name}</span>
                                                <span className="text-xs text-muted-foreground">
                                                    {selectedSalesPerson.role}
                                                </span>
                                            </div>
                                        ) : "Select PIC Sales..."}
                                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[360px] p-0">
                                    <Command>
                                        <CommandInput placeholder="Search PIC by name, email, or role..." />
                                        <CommandList>
                                            <CommandEmpty>PIC Sales tidak ditemukan.</CommandEmpty>
                                            <CommandGroup heading="Pilihan">
                                                <CommandItem
                                                    value="tanpa pic sales kosong clear"
                                                    onSelect={() => {
                                                        setSalesPersonId("")
                                                        setSalesPicOpen(false)
                                                    }}
                                                >
                                                    <Check className={cn("mr-2 h-4 w-4", !salesPersonId ? "opacity-100" : "opacity-0")} />
                                                    <div className="flex flex-col">
                                                        <span>Tanpa PIC Sales</span>
                                                        <span className="text-xs text-muted-foreground">Kosongkan pilihan</span>
                                                    </div>
                                                </CommandItem>
                                            </CommandGroup>
                                            {salesRoleUsers.length > 0 ? (
                                                <CommandGroup heading="Role Sales">
                                                    {salesRoleUsers.map((salesUser) => (
                                                        <CommandItem
                                                            key={salesUser.id}
                                                            value={`${salesUser.name} ${salesUser.email} ${salesUser.role}`}
                                                            onSelect={() => {
                                                                setSalesPersonId(salesUser.id)
                                                                setSalesPicOpen(false)
                                                            }}
                                                        >
                                                            <Check className={cn("mr-2 h-4 w-4", salesPersonId === salesUser.id ? "opacity-100" : "opacity-0")} />
                                                            <div className="flex min-w-0 flex-col">
                                                                <span className="truncate font-medium">{salesUser.name}</span>
                                                                <span className="truncate text-xs text-muted-foreground">
                                                                    {salesUser.role} · {salesUser.email}
                                                                </span>
                                                            </div>
                                                        </CommandItem>
                                                    ))}
                                                </CommandGroup>
                                            ) : null}
                                            {otherPicUsers.length > 0 ? (
                                                <CommandGroup heading="Role Lainnya">
                                                    {otherPicUsers.map((otherUser) => (
                                                        <CommandItem
                                                            key={otherUser.id}
                                                            value={`${otherUser.name} ${otherUser.email} ${otherUser.role}`}
                                                            onSelect={() => {
                                                                setSalesPersonId(otherUser.id)
                                                                setSalesPicOpen(false)
                                                            }}
                                                        >
                                                            <Check className={cn("mr-2 h-4 w-4", salesPersonId === otherUser.id ? "opacity-100" : "opacity-0")} />
                                                            <div className="flex min-w-0 flex-col">
                                                                <span className="truncate font-medium">{otherUser.name}</span>
                                                                <span className="truncate text-xs text-muted-foreground">
                                                                    {otherUser.role} · {otherUser.email}
                                                                </span>
                                                            </div>
                                                        </CommandItem>
                                                    ))}
                                                </CommandGroup>
                                            ) : null}
                                        </CommandList>
                                    </Command>
                                </PopoverContent>
                            </Popover>
                        </div>

                        {/* Warehouse */}
                        <div className="space-y-2">
                            <Label className="font-semibold">Warehouse (Book Stock)</Label>
                            <Popover open={whOpen} onOpenChange={setWhOpen}>
                                <PopoverTrigger asChild>
                                    <Button
                                        variant="outline"
                                        role="combobox"
                                        aria-expanded={whOpen}
                                        className="w-full justify-between font-normal"
                                    >
                                        {selectedWarehouse ? getWarehouseLabel(selectedWarehouse) : "Select Warehouse..."}
                                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[300px] p-0">
                                    <Command>
                                        <CommandInput placeholder="Search warehouse..." />
                                        <CommandList>
                                            <CommandEmpty>No warehouse found.</CommandEmpty>
                                            <CommandGroup>
                                                {warehouses.map(wh => (
                                                    <CommandItem
                                                        key={wh.id}
                                                        value={`${wh.description || ""} ${wh.sloc}`.trim()}
                                                        onSelect={() => {
                                                            setWarehouseId(wh.id)
                                                            setWhOpen(false)
                                                        }}
                                                    >
                                                        <Check className={cn("mr-2 h-4 w-4", warehouseId === wh.id ? "opacity-100" : "opacity-0")} />
                                                        <div>
                                                            <p className="font-medium">{getWarehouseLabel(wh)}</p>
                                                            <p className="text-xs text-muted-foreground">{wh.sloc}</p>
                                                        </div>
                                                    </CommandItem>
                                                ))}
                                            </CommandGroup>
                                        </CommandList>
                                    </Command>
                                </PopoverContent>
                            </Popover>
                            {quotationContext ? (
                                <p className="text-xs text-amber-700">
                                    Pastikan book warehouse sesuai dengan rencana pengiriman. Saat ini:
                                    {" "}
                                    <span className="font-semibold">{selectedWarehouse ? getWarehouseLabel(selectedWarehouse) : "belum dipilih"}</span>.
                                </p>
                            ) : null}
                        </div>

                        {/* No PO Customer */}
                        <div className="space-y-2">
                            <Label className="text-blue-600 font-semibold">No PO Customer</Label>
                            <Input
                                placeholder="Enter Customer PO Number"
                                value={customerPo}
                                onChange={(e) => {
                                    setCustomerPo(e.target.value)
                                    if (customerPoError) {
                                        setCustomerPoError(null)
                                    }
                                    if (submitAlert) {
                                        setSubmitAlert(null)
                                    }
                                }}
                                className={cn(customerPoError && "border-red-500 focus-visible:ring-red-500")}
                            />
                            {customerPoError && (
                                <p className="text-sm font-medium text-red-600">{customerPoError}</p>
                            )}
                        </div>


                        {/* Trip Destination */}
                        <div className="space-y-2">
                            <Label className="font-semibold">Trip Destination</Label>
                            <Input
                                placeholder="e.g. Jakarta Pusat, Bandung..."
                                value={tripDestination}
                                onChange={(e) => setTripDestination(e.target.value)}
                            />
                        </div>

                        {/* Sales Date / Date PO */}
                        <div className="space-y-2">
                            <Label className="font-semibold">
                                <span className="text-red-500">*</span> Date PO
                            </Label>
                            <Input
                                type="date"
                                value={salesDate}
                                onChange={(e) => setSalesDate(e.target.value)}
                            />
                        </div>

                        {/* PO Receive */}
                        <div className="space-y-2">
                            <Label className="font-semibold">PO Receive</Label>
                            <Input
                                type="date"
                                value={poReceive}
                                onChange={(e) => setPoReceive(e.target.value)}
                            />
                        </div>

                        {/* PO Category */}
                        <div className="space-y-2">
                            <Label className="font-semibold">Category PO</Label>
                            <Select value={categoryPo} onValueChange={setCategoryPo}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select Category" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="Normal">Normal</SelectItem>
                                    <SelectItem value="VHS/Consignment">VHS/Consignment</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Upload PO */}
                        <div className="space-y-2">
                            <Label className="font-semibold text-blue-600">Upload PO (PDF/Image)</Label>
                            <div className="flex items-center gap-2 mt-1">
                                <Input
                                    type="file"
                                    accept=".pdf,image/*"
                                    className="hidden"
                                    id="po-upload"
                                    onChange={handleFileUpload}
                                    disabled={isUploading}
                                />
                                <Label
                                    htmlFor="po-upload"
                                    className="flex items-center justify-center w-full px-4 py-2 border border-input rounded-md cursor-pointer bg-background hover:bg-muted font-medium text-sm transition-colors"
                                >
                                    {isUploading ? `Uploading... ${uploadProgress}%` : "Choose File"}
                                </Label>
                                {poDocument && (
                                    <Button
                                        variant="outline"
                                        size="icon"
                                        onClick={(e) => {
                                            e.preventDefault()
                                            const previewUrl = resolveUploadDocumentUrl(poDocument)
                                            if (!previewUrl) return
                                            window.open(previewUrl, "_blank")
                                        }}
                                        title="Preview PDF"
                                    >
                                        <ExternalLink className="h-4 w-4" />
                                    </Button>
                                )}
                            </div>
                            {isUploading && (
                                <div className="w-full bg-gray-200 rounded-full h-2 overflow-hidden">
                                    <div
                                        className="bg-blue-600 h-2 transition-all duration-300 ease-out"
                                        style={{ width: `${uploadProgress}%` }}
                                    />
                                </div>
                            )}
                            {poDocument && !isUploading && (
                                <p className="text-xs text-green-600 font-medium truncate mt-1">
                                    Document attached.
                                </p>
                            )}
                        </div>

                        {/* Category Product */}
                        <div className="space-y-2">
                            <Label className="font-semibold">Category Product</Label>
                            <Popover open={categoryOpen} onOpenChange={setCategoryOpen}>
                                <PopoverTrigger asChild>
                                    <Button
                                        variant="outline"
                                        role="combobox"
                                        aria-expanded={categoryOpen}
                                        className="w-full justify-between font-normal"
                                    >
                                        {categoryProduct || "Select Category..."}
                                        <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                                    </Button>
                                </PopoverTrigger>
                                <PopoverContent className="w-[300px] p-0">
                                    <Command>
                                        <CommandInput placeholder="Search category..." />
                                        <CommandList>
                                            <CommandEmpty>No category found.</CommandEmpty>
                                            <CommandGroup heading="Suggestions">
                                                {categories.map(cat => (
                                                    <CommandItem
                                                        key={cat}
                                                        value={cat}
                                                        onSelect={(currentValue) => {
                                                            setCategoryProduct(currentValue)
                                                            setCategoryOpen(false)
                                                        }}
                                                    >
                                                        <Check
                                                            className={cn(
                                                                "mr-2 h-4 w-4",
                                                                categoryProduct === cat ? "opacity-100" : "opacity-0"
                                                            )}
                                                        />
                                                        {cat}
                                                    </CommandItem>
                                                ))}
                                            </CommandGroup>
                                            <CommandGroup heading="Custom">
                                                <CommandItem
                                                    value="create-custom"
                                                    onSelect={() => {
                                                        const custom = prompt("Enter new category name:")
                                                        if (custom) {
                                                            setCategories(prev => [...prev, custom])
                                                            setCategoryProduct(custom)
                                                            setCategoryOpen(false)
                                                        }
                                                    }}
                                                >
                                                    <Plus className="mr-2 h-4 w-4" />
                                                    Create New Category
                                                </CommandItem>
                                            </CommandGroup>
                                        </CommandList>
                                    </Command>
                                </PopoverContent>
                            </Popover>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Product Search + Add */}
            <Card>
                <CardContent className="p-4 sm:p-6">
                    <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <Label className="font-semibold">Product</Label>
                            <div
                                role="group"
                                aria-label="Currency"
                                className="inline-flex items-center rounded-lg border bg-muted p-1"
                            >
                                {(["IDR", "USD"] as const).map((option) => {
                                    const active = currency === option
                                    const label = option === "IDR" ? "IDR (Rp)" : "USD ($)"
                                    return (
                                        <button
                                            key={option}
                                            type="button"
                                            aria-pressed={active}
                                            onClick={() => setCurrency(option)}
                                            className={cn(
                                                "cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-all",
                                                active
                                                    ? "bg-background text-foreground shadow-sm"
                                                    : "text-muted-foreground hover:text-foreground"
                                            )}
                                        >
                                            {label}
                                        </button>
                                    )
                                })}
                            </div>
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row">
                            <div className="min-w-0 flex-1">
                                <Popover open={productOpen} onOpenChange={setProductOpen}>
                                    <PopoverTrigger asChild>
                                        <Button variant="outline" className="w-full min-w-0 justify-start overflow-hidden font-normal text-muted-foreground">
                                            <Search className="mr-2 h-4 w-4 shrink-0" />
                                            <span className="truncate text-left">
                                                Search Product Name / Item Code / Scan bar code
                                            </span>
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[calc(100vw-2rem)] max-w-[500px] p-0" align="start">
                                    <Command>
                                        <CommandInput placeholder="Search products..." className="min-w-0" />
                                        <CommandList className="max-h-[50vh]">
                                            <CommandEmpty>No product found.</CommandEmpty>
                                            <CommandGroup>
                                                {uniqueProducts.map(product => (
                                                    <CommandItem
                                                        key={product.id}
                                                        value={`${product.materialNumber} ${product.materialDescription}`}
                                                        onSelect={() => addProduct(product)}
                                                    >
                                                        <Package className="mr-2 h-4 w-4 text-muted-foreground" />
                                                        <div className="min-w-0">
                                                            <p className="truncate font-medium">{product.materialNumber}</p>
                                                            {product.materialNumberCk ? (
                                                                <p className="truncate text-xs text-orange-600">CK: {product.materialNumberCk}</p>
                                                            ) : null}
                                                            <p className="line-clamp-2 break-words text-xs text-muted-foreground">{product.materialDescription}</p>
                                                        </div>
                                                    </CommandItem>
                                                ))}
                                            </CommandGroup>
                                        </CommandList>
                                    </Command>
                                    </PopoverContent>
                                </Popover>
                            </div>
                            <QuickAddProductDialog
                                warehouses={warehouses}
                                onProductCreated={(product) => {
                                    addProduct(product)
                                    toast.success(`Added ${product.materialNumber} to order`)
                                }}
                            />
                        </div>

                        {/* Items Mobile Cards */}
                        <div className="space-y-3 md:hidden">
                            {items.length === 0 ? (
                                <div className="flex h-32 flex-col items-center justify-center gap-2 rounded-md border text-muted-foreground">
                                    <Package className="h-10 w-10 opacity-30" />
                                    <p>No data</p>
                                </div>
                            ) : (
                                items.map((item, index) => {
                                    const lineSubtotal = item.quantity * item.unitPrice - item.discount + item.tax
                                    return (
                                        <div
                                            key={item.id ?? `m-item-${index}`}
                                            draggable
                                            onDragStart={(e) => {
                                                setDraggedIndex(index)
                                                e.dataTransfer.effectAllowed = "move"
                                            }}
                                            onDragOver={(e) => {
                                                e.preventDefault()
                                                e.dataTransfer.dropEffect = "move"
                                                if (dragOverIndex !== index) setDragOverIndex(index)
                                            }}
                                            onDrop={(e) => {
                                                e.preventDefault()
                                                if (draggedIndex !== null && draggedIndex !== index) {
                                                    moveItem(draggedIndex, index)
                                                }
                                                setDraggedIndex(null)
                                                setDragOverIndex(null)
                                            }}
                                            onDragEnd={() => {
                                                setDraggedIndex(null)
                                                setDragOverIndex(null)
                                            }}
                                            className={cn(
                                                "rounded-xl border bg-background p-4 shadow-sm transition-all",
                                                draggedIndex === index && "opacity-40 scale-[0.98]",
                                                dragOverIndex === index && draggedIndex !== index && "border-primary ring-2 ring-primary/20"
                                            )}
                                        >
                                            <div className="mb-3 flex items-start justify-between gap-3">
                                                <div className="flex items-start gap-2 min-w-0">
                                                    <GripVertical className="h-5 w-5 text-muted-foreground shrink-0 cursor-grab active:cursor-grabbing mt-0.5" />
                                                    <div className="min-w-0">
                                                        <div className="flex items-center gap-1.5 mb-1">
                                                            <p className="text-xs font-semibold text-muted-foreground">#{index + 1}</p>
                                                            <div className="flex items-center gap-0.5 ml-1">
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="icon"
                                                                    className="h-6 w-6 text-muted-foreground disabled:opacity-20"
                                                                    disabled={index === 0}
                                                                    onClick={() => moveItem(index, index - 1)}
                                                                    title="Geser ke atas"
                                                                >
                                                                    <ChevronUp className="h-3.5 w-3.5" />
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    variant="outline"
                                                                    size="icon"
                                                                    className="h-6 w-6 text-muted-foreground disabled:opacity-20"
                                                                    disabled={index === items.length - 1}
                                                                    onClick={() => moveItem(index, index + 1)}
                                                                    title="Geser ke bawah"
                                                                >
                                                                    <ChevronDown className="h-3.5 w-3.5" />
                                                                </Button>
                                                            </div>
                                                        </div>
                                                        <p className="break-words font-semibold text-foreground">{item.productName}</p>
                                                    </div>
                                                </div>
                                                <Button
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-9 w-9 shrink-0 text-destructive hover:text-destructive"
                                                    onClick={() => removeItem(index)}
                                                >
                                                    <Trash2 className="h-4 w-4" />
                                                </Button>
                                            </div>

                                            <div className="grid grid-cols-1 gap-3">
                                                <div className="space-y-1.5">
                                                    <Label className="text-xs font-medium text-muted-foreground">Quantity</Label>
                                                    <Input
                                                        type="number"
                                                        min={1}
                                                        value={item.quantity}
                                                        onChange={(e) => updateItem(index, "quantity", Number(e.target.value))}
                                                        className="h-10"
                                                    />
                                                </div>
                                                <div className="space-y-1.5">
                                                    <Label className="text-xs font-medium text-muted-foreground">Unit Price ({currencySymbol})</Label>
                                                    <Input
                                                        type="number"
                                                        min={0}
                                                        step={currencyInputStep}
                                                        value={item.unitPrice}
                                                        onChange={(e) => updateItem(index, "unitPrice", Number(e.target.value))}
                                                        className="h-10"
                                                    />
                                                </div>
                                                <div className="grid grid-cols-2 gap-3">
                                                    <div className="space-y-1.5">
                                                        <Label className="text-xs font-medium text-muted-foreground">Discount ({currencySymbol})</Label>
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            step={currencyInputStep}
                                                            value={item.discount}
                                                            onChange={(e) => updateItem(index, "discount", Number(e.target.value))}
                                                            className="h-10"
                                                        />
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label className="text-xs font-medium text-muted-foreground">Tax ({currencySymbol})</Label>
                                                        <Input
                                                            type="number"
                                                            min={0}
                                                            step={currencyInputStep}
                                                            value={item.tax}
                                                            onChange={(e) => updateItem(index, "tax", Number(e.target.value))}
                                                            className="h-10"
                                                        />
                                                    </div>
                                                </div>
                                            </div>

                                            <div className="mt-4 flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                                                <span className="text-sm font-medium text-muted-foreground">SubTotal</span>
                                                <span className="text-base font-semibold">{formatCurrency(lineSubtotal)}</span>
                                            </div>
                                        </div>
                                    )
                                })
                            )}

                            <div className="flex items-center justify-between rounded-xl border bg-muted/20 px-4 py-3">
                                <span className="font-semibold text-sm">SubTotal</span>
                                <span className="text-right font-semibold">{formatCurrency(subTotal)}</span>
                            </div>
                        </div>

                        {/* Items Table */}
                        <div className="hidden overflow-hidden rounded-md border md:block">
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader>
                                        <TableRow className="bg-muted/50">
                                            <TableHead className="w-[85px]">#</TableHead>
                                            <TableHead>Name</TableHead>
                                            <TableHead className="w-[100px]">Quantity</TableHead>
                                            <TableHead className="w-[140px]">Unit Price</TableHead>
                                            <TableHead className="w-[120px]">Discount</TableHead>
                                            <TableHead className="w-[120px]">Tax</TableHead>
                                            <TableHead className="w-[140px]">SubTotal</TableHead>
                                            <TableHead className="w-[60px]">Action</TableHead>
                                        </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                        {items.length === 0 ? (
                                            <TableRow>
                                                <TableCell colSpan={8} className="h-32 text-center">
                                                    <div className="flex flex-col items-center gap-2 text-muted-foreground">
                                                        <Package className="h-10 w-10 opacity-30" />
                                                        <p>No data</p>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        ) : (
                                            items.map((item, index) => {
                                                const lineSubtotal = item.quantity * item.unitPrice - item.discount + item.tax
                                                return (
                                                    <TableRow
                                                        key={item.id ?? `d-item-${index}`}
                                                        draggable
                                                        onDragStart={(e) => {
                                                            setDraggedIndex(index)
                                                            e.dataTransfer.effectAllowed = "move"
                                                        }}
                                                        onDragOver={(e) => {
                                                            e.preventDefault()
                                                            e.dataTransfer.dropEffect = "move"
                                                            if (dragOverIndex !== index) setDragOverIndex(index)
                                                        }}
                                                        onDrop={(e) => {
                                                            e.preventDefault()
                                                            if (draggedIndex !== null && draggedIndex !== index) {
                                                                moveItem(draggedIndex, index)
                                                            }
                                                            setDraggedIndex(null)
                                                            setDragOverIndex(null)
                                                        }}
                                                        onDragEnd={() => {
                                                            setDraggedIndex(null)
                                                            setDragOverIndex(null)
                                                        }}
                                                        className={cn(
                                                            "transition-colors",
                                                            draggedIndex === index && "opacity-40 bg-muted/40",
                                                            dragOverIndex === index && draggedIndex !== index && "border-t-2 border-t-primary bg-primary/5"
                                                        )}
                                                    >
                                                        <TableCell className="p-2">
                                                            <div className="flex items-center gap-1.5">
                                                                <GripVertical className="h-4 w-4 text-muted-foreground shrink-0 cursor-grab active:cursor-grabbing hover:text-foreground" />
                                                                <span className="font-mono text-xs text-muted-foreground w-4 text-center">{index + 1}</span>
                                                                <div className="flex flex-col -space-y-1">
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-4 w-4 text-muted-foreground hover:text-foreground p-0 disabled:opacity-20"
                                                                        disabled={index === 0}
                                                                        onClick={() => moveItem(index, index - 1)}
                                                                        title="Geser ke atas"
                                                                    >
                                                                        <ChevronUp className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                    <Button
                                                                        type="button"
                                                                        variant="ghost"
                                                                        size="icon"
                                                                        className="h-4 w-4 text-muted-foreground hover:text-foreground p-0 disabled:opacity-20"
                                                                        disabled={index === items.length - 1}
                                                                        onClick={() => moveItem(index, index + 1)}
                                                                        title="Geser ke bawah"
                                                                    >
                                                                        <ChevronDown className="h-3.5 w-3.5" />
                                                                    </Button>
                                                                </div>
                                                            </div>
                                                        </TableCell>
                                                        <TableCell className="font-medium">{item.productName}</TableCell>
                                                        <TableCell>
                                                            <Input
                                                                type="number"
                                                                min={1}
                                                                value={item.quantity}
                                                                onChange={(e) => updateItem(index, "quantity", Number(e.target.value))}
                                                                className="h-8 w-20"
                                                            />
                                                        </TableCell>
                                                        <TableCell>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                step={currencyInputStep}
                                                                value={item.unitPrice}
                                                                onChange={(e) => updateItem(index, "unitPrice", Number(e.target.value))}
                                                                className="h-8 w-28"
                                                            />
                                                        </TableCell>
                                                        <TableCell>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                step={currencyInputStep}
                                                                value={item.discount}
                                                                onChange={(e) => updateItem(index, "discount", Number(e.target.value))}
                                                                className="h-8 w-24"
                                                            />
                                                        </TableCell>
                                                        <TableCell>
                                                            <Input
                                                                type="number"
                                                                min={0}
                                                                step={currencyInputStep}
                                                                value={item.tax}
                                                                onChange={(e) => updateItem(index, "tax", Number(e.target.value))}
                                                                className="h-8 w-24"
                                                            />
                                                        </TableCell>
                                                        <TableCell className="font-medium">
                                                            {formatCurrency(lineSubtotal)}
                                                        </TableCell>
                                                        <TableCell>
                                                            <Button
                                                                variant="ghost"
                                                                size="icon"
                                                                className="h-8 w-8 text-destructive hover:text-destructive"
                                                                onClick={() => removeItem(index)}
                                                            >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                            </Button>
                                                        </TableCell>
                                                    </TableRow>
                                                )
                                            })
                                        )}
                                    </TableBody>
                                </Table>
                            </div>

                            <div className="flex items-center justify-end gap-8 border-t bg-muted/20 px-4 py-3">
                                <span className="text-sm font-semibold">SubTotal</span>
                                <span className="w-[140px] text-right font-semibold">{formatCurrency(subTotal)}</span>
                            </div>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Footer: Terms & Summary */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left: Terms + Notes */}
                <Card>
                    <CardContent className="space-y-4 p-4 sm:p-6">
                        <div className="space-y-2">
                            <Label className="text-blue-600 font-semibold">Terms & Conditions</Label>
                            <Textarea
                                rows={4}
                                value={termsConditions}
                                onChange={(e) => setTermsConditions(e.target.value)}
                            />
                        </div>
                        <div className="space-y-2">
                            <Label className="font-semibold">Notes</Label>
                            <Textarea
                                rows={3}
                                placeholder="Notes"
                                value={notes}
                                onChange={(e) => setNotes(e.target.value)}
                            />
                        </div>
                    </CardContent>
                </Card>

                {/* Right: Order Status + Financials */}
                <Card>
                    <CardContent className="space-y-4 p-4 sm:p-6">
                        {/* Order Status */}
                        <div className="space-y-2">
                            <Label className="font-semibold">
                                <span className="text-red-500">*</span> Order Status
                            </Label>
                            <Select value={status} onValueChange={setStatus}>
                                <SelectTrigger>
                                    <SelectValue placeholder="Select Order Status..." />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="draft">Draft</SelectItem>
                                    <SelectItem value="confirmed">Confirmed</SelectItem>
                                    <SelectItem value="completed">Completed</SelectItem>
                                    <SelectItem value="cancelled">Cancelled</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Discount */}
                        <div className="space-y-2">
                            <Label className="font-semibold">Discount</Label>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-muted-foreground bg-muted px-3 py-2 rounded-l-md border border-r-0">{currencySymbol}</span>
                                <Input
                                    type="number"
                                    min={0}
                                    step={currencyInputStep}
                                    value={discount}
                                    onChange={(e) => setDiscount(Number(e.target.value))}
                                    className="rounded-l-none"
                                />
                            </div>
                        </div>

                        {/* Shipping */}
                        <div className="space-y-2">
                            <Label className="font-semibold">Shipping</Label>
                            <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-muted-foreground bg-muted px-3 py-2 rounded-l-md border border-r-0">{currencySymbol}</span>
                                <Input
                                    type="number"
                                    min={0}
                                    step={currencyInputStep}
                                    value={shipping}
                                    onChange={(e) => setShipping(Number(e.target.value))}
                                    className="rounded-l-none"
                                />
                            </div>
                        </div>

                        <Separator />

                        {/* Totals Summary */}
                        <div className="space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">SubTotal</span>
                                <span className="font-medium">{formatCurrency(subTotal)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">Discount</span>
                                <span className="font-medium text-red-500">-{formatCurrency(discount)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-muted-foreground">Shipping</span>
                                <span className="font-medium">{formatCurrency(shipping)}</span>
                            </div>
                            <Separator />
                            <div className="flex justify-between text-base font-bold">
                                <span>Grand Total</span>
                                <span>{formatCurrency(grandTotal)}</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Bottom Save Button */}
            <div className="flex justify-center pb-6">
                <Button onClick={handleSubmit} disabled={isSubmitting} size="lg" className="w-full max-w-md gap-2">
                    <Save className="h-4 w-4" />
                    {isSubmitting ? "Saving..." : "Save"}
                </Button>
            </div>
        </div>
    )
}

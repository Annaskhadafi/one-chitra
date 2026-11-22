/**
 * Helper Standarisasi RBAC & Segregation of Duties (SoD) untuk Modul Vendor Invoices.
 * Memastikan peran Admin Procurement, Finance, dan Manager terisolasi dan tidak
 * dapat mengeksekusi fitur peran lainnya.
 */

export type VendorInvoiceRole = 'admin_procurement' | 'finance' | 'manager' | 'superadmin' | 'staff'

export function normalizeVendorInvoiceRole(rawRole?: string | null): VendorInvoiceRole {
    if (!rawRole) return 'staff'
    const r = rawRole.toLowerCase().trim()
    
    // Superadmin sistem
    if (r === 'superadmin' || r === 'superuser' || r === 'super admin' || r === 'super_admin') {
        return 'superadmin'
    }
    
    // Finance
    if (r === 'finance' || r === 'finance admin' || r === 'finance_staff') {
        return 'finance'
    }
    
    // Manager
    if (r === 'manager' || r === 'management') {
        return 'manager'
    }
    
    // Admin Procurement / SCM
    if (
        r === 'admin procurement' || 
        r === 'admin_procurement' || 
        r === 'procurement admin' || 
        r === 'procurement' || 
        r === 'scm' || 
        r === 'scm_admin' || 
        r === 'admin'
    ) {
        return 'admin_procurement'
    }
    
    return 'staff'
}

export function canAccessAdminFeatures(role: VendorInvoiceRole): boolean {
    return role === 'admin_procurement' || role === 'superadmin'
}

export function canAccessFinanceFeatures(role: VendorInvoiceRole): boolean {
    return role === 'finance' || role === 'superadmin'
}

export function canAccessManagerFeatures(role: VendorInvoiceRole): boolean {
    return role === 'manager' || role === 'superadmin'
}

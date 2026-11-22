import 'dotenv/config';
import { Pool } from 'pg';

const INVOICE_NUMBERS = [
  'NO.47/HS/MT/NOVEMBER',
  'NO.47/HS/MT/NOVEMBER 2026',
  '123',
  'INV/2026/XI/002',
  'INV/2026/XI/001',
  'INV/2026/XI/003',
];

const VENDOR_NAME = 'PT Multi Sarana Mandiri';

async function main() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL!,
    connectionTimeoutMillis: 10000,
  });

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // ----------------------------------------------------------------
    // STEP 1: Cari invoice IDs yang akan dihapus
    // ----------------------------------------------------------------
    const placeholders = INVOICE_NUMBERS.map((_, i) => `$${i + 1}`).join(', ');
    const invoiceQuery = await client.query(
      `SELECT id, invoice_number FROM vendor_invoices WHERE invoice_number ILIKE ANY(ARRAY[${placeholders}])`,
      INVOICE_NUMBERS
    );

    const invoiceIds: string[] = invoiceQuery.rows.map((r: { id: string }) => r.id);
    console.log(`\nInvoice ditemukan (${invoiceIds.length}):`);
    invoiceQuery.rows.forEach((r: { id: string; invoice_number: string }) =>
      console.log(`  - [${r.id}] ${r.invoice_number}`)
    );

    // ----------------------------------------------------------------
    // STEP 2: Hapus invoice_logs terkait
    // ----------------------------------------------------------------
    let deletedLogs = 0;
    if (invoiceIds.length > 0) {
      const idPlaceholders = invoiceIds.map((_, i) => `$${i + 1}`).join(', ');
      const logsResult = await client.query(
        `DELETE FROM vendor_invoice_logs WHERE invoice_id IN (${idPlaceholders})`,
        invoiceIds
      );
      deletedLogs = logsResult.rowCount ?? 0;
    }
    console.log(`\nvendor_invoice_logs dihapus: ${deletedLogs} baris`);

    // ----------------------------------------------------------------
    // STEP 3: Hapus invoice dari vendor_invoices
    // ----------------------------------------------------------------
    let deletedInvoices = 0;
    if (invoiceIds.length > 0) {
      const idPlaceholders = invoiceIds.map((_, i) => `$${i + 1}`).join(', ');
      const invoicesResult = await client.query(
        `DELETE FROM vendor_invoices WHERE id IN (${idPlaceholders})`,
        invoiceIds
      );
      deletedInvoices = invoicesResult.rowCount ?? 0;
    }
    console.log(`vendor_invoices dihapus: ${deletedInvoices} baris`);

    // ----------------------------------------------------------------
    // STEP 4: Cari vendor_tenant ID PT Multi Sarana Mandiri
    // ----------------------------------------------------------------
    const vendorQuery = await client.query(
      `SELECT id FROM vendor_tenants WHERE name = $1`,
      [VENDOR_NAME]
    );
    const vendorIds: string[] = vendorQuery.rows.map((r: { id: string }) => r.id);
    console.log(`\nVendor "${VENDOR_NAME}" ditemukan: ${vendorIds.length} record`);

    // ----------------------------------------------------------------
    // STEP 5: Hapus vendor_tenant_users terkait
    // ----------------------------------------------------------------
    let deletedVendorUsers = 0;
    if (vendorIds.length > 0) {
      const idPlaceholders = vendorIds.map((_, i) => `$${i + 1}`).join(', ');
      const vendorUsersResult = await client.query(
        `DELETE FROM vendor_tenant_users WHERE tenant_id IN (${idPlaceholders})`,
        vendorIds
      );
      deletedVendorUsers = vendorUsersResult.rowCount ?? 0;
    }
    console.log(`vendor_tenant_users dihapus: ${deletedVendorUsers} baris`);

    // ----------------------------------------------------------------
    // STEP 6: Hapus vendor_tenants
    // ----------------------------------------------------------------
    const vendorDeleteResult = await client.query(
      `DELETE FROM vendor_tenants WHERE name = $1`,
      [VENDOR_NAME]
    );
    const deletedVendors = vendorDeleteResult.rowCount ?? 0;
    console.log(`vendor_tenants dihapus: ${deletedVendors} baris`);

    await client.query('COMMIT');

    console.log('\n✅ Semua data UAT berhasil dihapus!');
    console.log('='.repeat(50));
    console.log('RINGKASAN:');
    console.log(`  vendor_invoice_logs  : ${deletedLogs} baris dihapus`);
    console.log(`  vendor_invoices      : ${deletedInvoices} baris dihapus`);
    console.log(`  vendor_tenant_users  : ${deletedVendorUsers} baris dihapus`);
    console.log(`  vendor_tenants       : ${deletedVendors} baris dihapus`);
    console.log('='.repeat(50));
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('❌ Error, transaksi di-rollback:', err);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

import 'dotenv/config';
import { Pool } from 'pg';

async function main() {
    const pool = new Pool({
        connectionString: process.env.DATABASE_URL!,
    });

    console.log('Connecting to PostgreSQL database...');
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        console.log('Applying procurement schema migration...');

        await client.query(`
            CREATE TABLE IF NOT EXISTS "procurement_prs" (
                "id" serial PRIMARY KEY NOT NULL,
                "pr_number" text NOT NULL UNIQUE,
                "requestor_id" text REFERENCES "user"("id") ON DELETE SET NULL,
                "requestor_name" text NOT NULL,
                "requestor_dept" text,
                "doc_type" text DEFAULT 'ZMU' NOT NULL,
                "company_code" text DEFAULT '6000' NOT NULL,
                "plant" text DEFAULT '6000' NOT NULL,
                "purchasing_org" text DEFAULT '6000' NOT NULL,
                "purchasing_group" text DEFAULT 'M01' NOT NULL,
                "header_note" text,
                "currency" text DEFAULT 'IDR' NOT NULL,
                "total_estimated_value" numeric(20, 2) DEFAULT '0' NOT NULL,
                "budget_status" text DEFAULT 'BUDGETED' NOT NULL,
                "status" text DEFAULT 'DRAFT' NOT NULL,
                "current_approval_stage" integer DEFAULT 1,
                "sap_pr_number" text,
                "sync_status" text DEFAULT 'PENDING' NOT NULL,
                "sync_error" text,
                "synced_at" timestamp,
                "created_at" timestamp DEFAULT now() NOT NULL,
                "updated_at" timestamp DEFAULT now() NOT NULL
            );

            CREATE TABLE IF NOT EXISTS "procurement_pr_items" (
                "id" serial PRIMARY KEY NOT NULL,
                "pr_id" integer NOT NULL REFERENCES "procurement_prs"("id") ON DELETE CASCADE,
                "item_no" integer DEFAULT 10 NOT NULL,
                "item_category" text DEFAULT 'K',
                "material_no" text,
                "short_text" text NOT NULL,
                "item_text" text,
                "quantity" numeric(12, 2) DEFAULT '1.00' NOT NULL,
                "uom" text DEFAULT 'UNT' NOT NULL,
                "est_price" numeric(20, 2) DEFAULT '0' NOT NULL,
                "total_value" numeric(20, 2) DEFAULT '0' NOT NULL,
                "delivery_date" date,
                "plant" text DEFAULT '6000',
                "cost_center" text,
                "gl_account" text,
                "co_area" text DEFAULT '1000',
                "created_at" timestamp DEFAULT now() NOT NULL
            );

            CREATE TABLE IF NOT EXISTS "procurement_pr_approvals" (
                "id" serial PRIMARY KEY NOT NULL,
                "pr_id" integer NOT NULL REFERENCES "procurement_prs"("id") ON DELETE CASCADE,
                "stage" integer NOT NULL,
                "stage_name" text NOT NULL,
                "approver_id" text REFERENCES "user"("id") ON DELETE SET NULL,
                "approver_name" text,
                "approver_role" text,
                "status" text DEFAULT 'WAITING' NOT NULL,
                "action_at" timestamp,
                "notes" text,
                "created_at" timestamp DEFAULT now() NOT NULL
            );

            CREATE TABLE IF NOT EXISTS "procurement_pr_attachments" (
                "id" serial PRIMARY KEY NOT NULL,
                "pr_id" integer NOT NULL REFERENCES "procurement_prs"("id") ON DELETE CASCADE,
                "file_name" text NOT NULL,
                "file_url" text NOT NULL,
                "file_size" integer,
                "file_type" text,
                "uploaded_by" text,
                "created_at" timestamp DEFAULT now() NOT NULL
            );

            CREATE INDEX IF NOT EXISTS "procurement_prs_number_idx" ON "procurement_prs" ("pr_number");
            CREATE INDEX IF NOT EXISTS "procurement_prs_status_idx" ON "procurement_prs" ("status");
            CREATE INDEX IF NOT EXISTS "procurement_prs_sap_pr_idx" ON "procurement_prs" ("sap_pr_number");
            CREATE INDEX IF NOT EXISTS "procurement_pr_items_pr_id_idx" ON "procurement_pr_items" ("pr_id");
            CREATE INDEX IF NOT EXISTS "procurement_pr_approvals_pr_id_idx" ON "procurement_pr_approvals" ("pr_id");
            CREATE INDEX IF NOT EXISTS "procurement_pr_approvals_status_idx" ON "procurement_pr_approvals" ("status");
            CREATE INDEX IF NOT EXISTS "procurement_pr_attachments_pr_id_idx" ON "procurement_pr_attachments" ("pr_id");
        `);

        await client.query('COMMIT');
        console.log('✅ Procurement tables successfully created/verified!');
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('❌ Failed to apply procurement migration:', error);
        process.exit(1);
    } finally {
        client.release();
        await pool.end();
    }
}

main().catch(console.error);

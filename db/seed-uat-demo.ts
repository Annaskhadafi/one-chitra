/**
 * UAT DEMO ACCOUNT SEEDER
 * ========================
 * Script untuk membuat akun demo sementara keperluan User Acceptance Testing (UAT).
 * Akun yang dibuat:
 *   1. Admin Procurement  → uat.admin@demo.chitra
 *   2. Finance            → uat.finance@demo.chitra
 *   3. Manager            → uat.manager@demo.chitra
 *
 * Jalankan dengan: npx tsx db/seed-uat-demo.ts
 * Hapus akun UAT:  npx tsx db/seed-uat-demo.ts --cleanup
 */

import 'dotenv/config'
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { user, account } from './schema/auth'
import { eq, inArray } from 'drizzle-orm'
import bcrypt from 'bcryptjs'
import crypto from 'crypto'

const pool = new Pool({ connectionString: process.env.DATABASE_URL! })
const db = drizzle(pool)

const UAT_ACCOUNTS = [
    {
        name: 'UAT Admin Procurement',
        email: 'uat.admin@demo.chitra',
        password: 'UATAdmin@2026!',
        role: 'admin procurement',
        department: 'Procurement',
        jobTitle: 'Admin Procurement (UAT Demo)',
    },
    {
        name: 'UAT Finance',
        email: 'uat.finance@demo.chitra',
        password: 'UATFinance@2026!',
        role: 'finance',
        department: 'Finance',
        jobTitle: 'Staff Finance (UAT Demo)',
    },
    {
        name: 'UAT Manager',
        email: 'uat.manager@demo.chitra',
        password: 'UATManager@2026!',
        role: 'Manager',
        department: 'Management',
        jobTitle: 'Manager (UAT Demo)',
    },
]

const UAT_EMAILS = UAT_ACCOUNTS.map((a) => a.email)

async function createUATAccounts() {
    console.log('🚀 Membuat akun demo UAT...\n')

    for (const acc of UAT_ACCOUNTS) {
        // Cek apakah akun sudah ada
        const existing = await db
            .select({ id: user.id, email: user.email })
            .from(user)
            .where(eq(user.email, acc.email))
            .limit(1)

        if (existing.length > 0) {
            console.log(`⚠️  Akun ${acc.email} sudah ada (id: ${existing[0].id}), dilewati.`)
            continue
        }

        const userId = crypto.randomUUID()
        const hashedPassword = await bcrypt.hash(acc.password, 10)
        const now = new Date()

        // Insert user
        await db.insert(user).values({
            id: userId,
            name: acc.name,
            email: acc.email,
            emailVerified: true, // langsung verified untuk UAT
            role: acc.role,
            department: acc.department,
            jobTitle: acc.jobTitle,
            createdAt: now,
            updatedAt: now,
        })

        // Insert account (credential provider)
        await db.insert(account).values({
            id: crypto.randomUUID(),
            accountId: userId,
            providerId: 'credential',
            userId: userId,
            password: hashedPassword,
            createdAt: now,
            updatedAt: now,
        })

        console.log(`✅ Akun berhasil dibuat:`)
        console.log(`   Email    : ${acc.email}`)
        console.log(`   Password : ${acc.password}`)
        console.log(`   Role     : ${acc.role}`)
        console.log(`   Jabatan  : ${acc.jobTitle}`)
        console.log()
    }

    console.log('🎉 Selesai! Semua akun UAT berhasil dipersiapkan.\n')
    printSummary()
}

async function cleanupUATAccounts() {
    console.log('🧹 Menghapus akun demo UAT...\n')

    // Ambil user IDs
    const usersToDelete = await db
        .select({ id: user.id, email: user.email })
        .from(user)
        .where(inArray(user.email, UAT_EMAILS))

    if (usersToDelete.length === 0) {
        console.log('ℹ️  Tidak ada akun UAT yang ditemukan untuk dihapus.')
        return
    }

    const userIds = usersToDelete.map((u) => u.id)

    // Hapus account records dulu (cascade)
    for (const uid of userIds) {
        await db.delete(account).where(eq(account.userId, uid))
    }

    // Hapus user records
    for (const u of usersToDelete) {
        await db.delete(user).where(eq(user.id, u.id))
        console.log(`🗑️  Akun ${u.email} berhasil dihapus.`)
    }

    console.log('\n✅ Semua akun UAT telah dibersihkan.')
}

function printSummary() {
    console.log('═══════════════════════════════════════════════════════')
    console.log('           RINGKASAN AKUN DEMO UAT ONE CHITRA           ')
    console.log('═══════════════════════════════════════════════════════')
    for (const acc of UAT_ACCOUNTS) {
        console.log(`\n👤 ${acc.name}`)
        console.log(`   📧 Email    : ${acc.email}`)
        console.log(`   🔑 Password : ${acc.password}`)
        console.log(`   🏷️  Role     : ${acc.role}`)
    }
    console.log('\n═══════════════════════════════════════════════════════')
    console.log('⚠️  PERHATIAN: Akun ini hanya untuk keperluan UAT.')
    console.log('   Jalankan --cleanup setelah UAT selesai.')
    console.log('═══════════════════════════════════════════════════════\n')
}

// Main
const isCleanup = process.argv.includes('--cleanup')

if (isCleanup) {
    cleanupUATAccounts()
        .catch((err) => {
            console.error('❌ Gagal cleanup:', err)
            process.exit(1)
        })
        .finally(() => process.exit(0))
} else {
    createUATAccounts()
        .catch((err) => {
            console.error('❌ Gagal membuat akun UAT:', err)
            process.exit(1)
        })
        .finally(() => process.exit(0))
}

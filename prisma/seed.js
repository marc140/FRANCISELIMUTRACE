import 'dotenv/config'
import argon2 from 'argon2'
import pg from 'pg'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

async function main() {
  const email = process.env.ADMIN_SEED_EMAIL
  const password = process.env.ADMIN_SEED_PASSWORD
  if (!email || !password) {
    console.log('Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD before running the development seed.')
    return
  }
  const passwordHash = await argon2.hash(password)
  await prisma.user.upsert({
    where: { email: email.toLowerCase() },
    update: { passwordHash, role: 'ADMIN', status: 'ACTIVE' },
    create: { email: email.toLowerCase(), passwordHash, role: 'ADMIN', status: 'ACTIVE' },
  })
  console.log(`Development administrator seeded: ${email}`)
}

main().finally(async () => { await prisma.$disconnect(); await pool.end() })

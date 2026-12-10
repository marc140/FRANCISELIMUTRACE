import 'dotenv/config'
import argon2 from 'argon2'
import pg from 'pg'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { counties, constituencies, wards } from '../shared/kenya-geo.js'

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

function geoId(prefix, code, width) {
  return `${prefix}-${String(code).padStart(width, '0')}`
}

async function seedGeography() {
  if (counties.length !== 47 || constituencies.length !== 290 || wards.length !== 1450) {
    throw new Error('Refusing to seed incomplete IEBC geography data.')
  }

  const updatedAt = new Date()
  await prisma.country.upsert({
    where: { code: 'KE' },
    update: { name: 'Kenya', updatedAt },
    create: { id: 'KE', code: 'KE', name: 'Kenya', updatedAt },
  })

  await prisma.county.createMany({
    data: counties.map(county => ({
      id: geoId('KE-COUNTY', county.code, 3),
      code: county.code,
      name: county.name,
      countryId: 'KE',
      updatedAt,
    })),
    skipDuplicates: true,
  })

  await prisma.subCounty.createMany({
    data: constituencies.map(constituency => ({
      id: geoId('KE-CONSTITUENCY', constituency.code, 3),
      code: constituency.code,
      name: constituency.name,
      countyId: geoId('KE-COUNTY', constituency.countyCode, 3),
      updatedAt,
    })),
    skipDuplicates: true,
  })

  await prisma.ward.createMany({
    data: wards.map(ward => ({
      id: geoId('KE-WARD', ward.code, 4),
      code: ward.code,
      name: ward.name,
      subCountyId: geoId('KE-CONSTITUENCY', ward.constituencyCode, 3),
      updatedAt,
    })),
    skipDuplicates: true,
  })
}

async function main() {
  await seedGeography()
  console.log(`Seeded Kenyan electoral geography: ${counties.length} counties, ${constituencies.length} constituencies, ${wards.length} wards.`)

  const email = process.env.ADMIN_SEED_EMAIL
  const password = process.env.ADMIN_SEED_PASSWORD
  if (!email || !password) {
    console.log('Set ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD to also create the development administrator.')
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

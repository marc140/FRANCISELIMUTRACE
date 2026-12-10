import assert from 'node:assert/strict'
import 'dotenv/config'
import argon2 from 'argon2'
import pg from 'pg'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { digestToken } from '../server/auth-utils.js'

const apiBase = process.env.SMOKE_API_URL || `http://localhost:${process.env.PORT || 4000}`
const origin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
const runId = Date.now()
const identifier = `smoke-rate-limit-${runId}@example.invalid`
const invalidIdentifier = `smoke-invalid-${runId}@example.invalid`
const password = 'Rate-Limit-Test-Password-2026!'
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
let userId

async function postLogin(loginIdentifier, loginPassword, role) {
  const response = await fetch(`${apiBase}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ identifier: loginIdentifier, password: loginPassword, role }),
  })
  const text = await response.text()
  let body
  try {
    body = text ? JSON.parse(text) : null
  } catch {
    body = text
  }
  return { response, body }
}

try {
  const user = await prisma.user.create({
    data: {
      email: identifier,
      passwordHash: await argon2.hash(password),
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    select: { id: true },
  })
  userId = user.id

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const { response, body } = await postLogin(identifier, password, 'ADMIN')
    assert.equal(response.status, 200, `Successful login ${attempt} should not be rate limited.`)
    assert.equal(body.user?.role, 'ADMIN')
  }
  console.log('PASS 10 successful logins: HTTP 200')

  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const { response, body } = await postLogin(invalidIdentifier, 'Definitely-Wrong-Password')
    assert.equal(response.status, 401, `Invalid login ${attempt} should be rejected before the limit.`)
    assert.equal(body.message, 'Invalid credentials.')
  }
  console.log('PASS 10 invalid logins: HTTP 401')

  const limited = await postLogin(invalidIdentifier, 'Definitely-Wrong-Password')
  assert.equal(limited.response.status, 429)
  const retryAfter = Number(limited.response.headers.get('retry-after'))
  assert.ok(Number.isInteger(retryAfter) && retryAfter > 0)
  assert.equal(limited.body.retryAfterSeconds, retryAfter)
  assert.match(limited.body.message, /try again in \d+ seconds/i)
  console.log(`PASS login rate limit: HTTP 429; retry after ${retryAfter} seconds`)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
} finally {
  try {
    if (userId) {
      await prisma.auditLog.deleteMany({ where: { actorId: userId } })
      await prisma.user.delete({ where: { id: userId } })
    }
    await pool.query(
      `DELETE FROM "AuditLog" WHERE action = 'LOGIN_FAILED' AND "entityType" = 'Authentication' AND metadata->>'identifierHash' = $1`,
      [digestToken(invalidIdentifier)],
    )
  } catch (error) {
    console.error(`Rate-limit smoke-test cleanup failed: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
  await prisma.$disconnect()
  await pool.end()
}

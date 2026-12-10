import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import cookieParser from 'cookie-parser'
import rateLimit from 'express-rate-limit'
import argon2 from 'argon2'
import jwt from 'jsonwebtoken'
import crypto from 'crypto'
import { z } from 'zod'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import nodemailer from 'nodemailer'
import pg from 'pg'
import 'dotenv/config'
import { authCookieOptions, digestToken, getJwtSecrets, isTrustedOrigin, tokenMatchesDigest } from './auth-utils.js'
import { getGeoIds, getValidLocation, kenyaGeoSource } from '../shared/kenya-geo.js'
import {
  employerRegistrationSchema,
  institutionRegistrationSchema,
  isMinorOnDate,
  studentRegistrationSchema,
  teacherRegistrationSchema,
} from '../shared/registration-validation.js'

const app = express()
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
const port = Number(process.env.PORT || 4000)
const isProduction = process.env.NODE_ENV === 'production'
const configuredOrigins = process.env.FRONTEND_ORIGINS || process.env.FRONTEND_ORIGIN
const frontendOrigins = configuredOrigins
  ? configuredOrigins.split(',').map(value => value.trim()).filter(Boolean)
  : [isProduction ? 'https://marc140.github.io' : 'http://localhost:5173']
const frontendUrl = process.env.FRONTEND_URL
  || (isProduction ? 'https://marc140.github.io/FRANCISELIMUTRACE' : 'http://localhost:5173')
if (frontendOrigins.length === 0) throw new Error('Configure at least one frontend origin.')
const { access: jwtSecret, refresh: jwtRefreshSecret } = getJwtSecrets()
const smtpReady = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM)
const mailTransport = smtpReady ? nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === 'true',
  ...(process.env.SMTP_USER && process.env.SMTP_PASSWORD
    ? { auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } }
    : {}),
}) : null

app.use(helmet())
app.use(cors({ origin: frontendOrigins, credentials: true }))
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (!isTrustedOrigin(req.get('origin'), frontendOrigins)) {
    return res.status(403).json({ message: 'Request origin is not allowed.' })
  }
  next()
})
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(morgan('dev'))

const loginWindowMs = 15 * 60 * 1000
const loginLimiter = rateLimit({
  windowMs: loginWindowMs,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (req, res) => {
    const resetTime = req.rateLimit?.resetTime
    const retryAfterSeconds = resetTime
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.ceil(loginWindowMs / 1000)
    res.setHeader('Retry-After', retryAfterSeconds)
    res.status(429).json({
      message: `Too many unsuccessful login attempts. Try again in ${retryAfterSeconds} seconds.`,
      retryAfterSeconds,
    })
  },
})
const passwordResetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false })

function signAccess(user) {
  return jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '15m', algorithm: 'HS256' })
}

function signRefresh(user, remember) {
  const expiresIn = remember ? '7d' : '1d'
  return jwt.sign({ sub: user.id, role: user.role, remember, nonce: crypto.randomUUID() }, jwtRefreshSecret, { expiresIn, algorithm: 'HS256' })
}

function createSessionTokens(user, remember) {
  return {
    accessToken: signAccess(user),
    refreshToken: signRefresh(user, remember),
  }
}

function setAuthCookies(res, tokens, remember) {
  const accessMaxAge = remember ? 15 * 60 * 1000 : undefined
  const refreshMaxAge = remember ? 7 * 24 * 60 * 60 * 1000 : undefined
  res.cookie('elimu_access', tokens.accessToken, authCookieOptions(isProduction, accessMaxAge))
  res.cookie('elimu_refresh', tokens.refreshToken, authCookieOptions(isProduction, refreshMaxAge))
}

function clearAuthCookies(res) {
  res.clearCookie('elimu_access', authCookieOptions(isProduction))
  res.clearCookie('elimu_refresh', authCookieOptions(isProduction))
}

function getPublicUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    student: user.student,
    institution: user.institutionUser?.institution,
    teacher: user.teacher,
    employer: user.employer,
  }
}

function audit(actorId, action, entityType, entityId, req, metadata, transaction = prisma) {
  return transaction.auditLog.create({ data: { actorId, action, entityType, entityId, metadata, ipAddress: req.ip } })
}

async function authenticate(req, res, next) {
  const token = req.cookies.elimu_access
  if (!token) return res.status(401).json({ message: 'Authentication required.' })

  let payload
  try {
    payload = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] })
  } catch {
    return res.status(401).json({ message: 'Session expired or invalid.' })
  }

  if (typeof payload.sub !== 'string') return res.status(401).json({ message: 'Session expired or invalid.' })
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { student: true, institutionUser: { include: { institution: true } }, teacher: { include: { institution: true } }, employer: true },
  })
  if (!user || user.status !== 'ACTIVE' || !user.refreshToken) {
    return res.status(401).json({ message: 'Account is unavailable.' })
  }
  req.user = user
  next()
}

function authorize(...roles) {
  return (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'You do not have permission to access this resource.' })
}

function generateNein() {
  return `NEIN-KE-${crypto.randomBytes(6).toString('hex').toUpperCase()}`
}

app.get('/api/health', async (_, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok', database: 'connected' })
  } catch {
    res.status(503).json({ status: 'degraded', database: 'disconnected', message: 'PostgreSQL is unavailable.' })
  }
})

app.get('/api/public/geography', (_, res) => {
  res.json(kenyaGeoSource)
})

app.get('/api/public/institutions', async (_, res) => {
  const institutions = await prisma.institution.findMany({
    where: { status: 'APPROVED' },
    select: { id: true, name: true, county: true, level: true },
    orderBy: { name: 'asc' },
  })
  res.json({ institutions })
})

app.post('/api/auth/register/student', async (req, res) => {
  const parsed = studentRegistrationSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.', issues: parsed.error.flatten() })
  const data = parsed.data
  try {
    const location = getValidLocation(data)
    const geoIds = getGeoIds(data)
    const institution = await prisma.institution.findFirst({
      where: { id: data.currentInstitutionId, status: 'APPROVED' },
      select: { id: true, name: true },
    })
    if (!location || !geoIds) return res.status(400).json({ message: 'Select a valid county, constituency, and ward.' })
    if (!institution) return res.status(400).json({ message: 'Select an approved current institution.' })

    const nationalId = data.nationalId?.toUpperCase()
    const birthCertificateNo = data.birthCertificateNo?.toUpperCase()
    const identityValues = [nationalId, birthCertificateNo].filter(Boolean)
    if (identityValues.length) {
      const existingIdentity = await prisma.student.findFirst({
        where: {
          OR: identityValues.flatMap(value => [
            { nationalId: { equals: value, mode: 'insensitive' } },
            { birthCertificateNo: { equals: value, mode: 'insensitive' } },
          ]),
        },
        select: { id: true },
      })
      if (existingIdentity) return res.status(409).json({ message: 'A learner with this identity number is already registered.' })
    }

    const passwordHash = await argon2.hash(data.password)
    let nein = generateNein()
    while (await prisma.student.findUnique({ where: { nein } })) nein = generateNein()
    const user = await prisma.user.create({
      data: {
        email: data.email.toLowerCase(),
        passwordHash,
        role: 'STUDENT',
        status: 'ACTIVE',
        student: { create: {
          fullName: data.fullName, nationalId, birthCertificateNo,
          dateOfBirth: new Date(`${data.dateOfBirth}T00:00:00.000Z`), gender: data.gender, phone: data.phone,
          county: location.county.name, subCounty: location.constituency.name,
          countyId: geoIds.countyId, subCountyId: geoIds.subCountyId,
          wardId: geoIds.wardId, locality: data.locality,
          currentLevel: data.currentLevel, currentInstitution: institution.name, currentInstitutionId: institution.id,
          nein,
          ...(isMinorOnDate(data.dateOfBirth) ? {
            guardianConsent: { create: {
              guardianName: data.guardianName,
              guardianEmail: data.guardianEmail,
              guardianPhone: data.guardianPhone,
              consentMethod: 'SELF_ATTESTED',
              consentedAt: new Date(),
            } },
          } : {}),
        } },
      },
      include: { student: true },
    })
    await audit(user.id, 'STUDENT_REGISTERED', 'User', user.id, req)
    res.status(201).json({ message: 'Student account created.', nein })
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: 'An account with this email or identity already exists.' })
    res.status(500).json({ message: 'Registration could not be completed.' })
  }
})

app.post('/api/auth/register/teacher', async (req, res) => {
  const parsed = teacherRegistrationSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid teacher registration data.' })

  const data = parsed.data
  const location = getValidLocation(data)
  const geoIds = getGeoIds(data)
  if (!location || !geoIds) return res.status(400).json({ message: 'Select a valid county, constituency, and ward.' })

  const institution = await prisma.institution.findUnique({
    where: { id: data.institutionId },
    select: { id: true, status: true },
  })
  if (!institution || institution.status !== 'APPROVED') {
    return res.status(400).json({ message: 'Select an approved institution.' })
  }

  try {
    const passwordHash = await argon2.hash(data.password)
    const user = await prisma.user.create({
      data: {
        email: data.email.toLowerCase(),
        passwordHash,
        role: 'TEACHER',
        status: 'PENDING',
        teacher: { create: {
          fullName: data.fullName,
          phone: data.phone,
          countyId: geoIds.countyId, subCountyId: geoIds.subCountyId,
          institutionId: institution.id,
          wardId: geoIds.wardId,
          locality: data.locality,
        } },
      },
      include: { teacher: true },
    })
    await audit(user.id, 'TEACHER_REGISTERED', 'User', user.id, req)
    res.status(201).json({ message: 'Teacher registration submitted for institution administrator approval.' })
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: 'An account with this email already exists.' })
    res.status(500).json({ message: 'Teacher registration could not be completed.' })
  }
})

app.post('/api/auth/register/institution', async (req, res) => {
  const parsed = institutionRegistrationSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.' })
  const data = parsed.data
  const location = getValidLocation(data)
  const geoIds = getGeoIds(data)
  if (!location || !geoIds) return res.status(400).json({ message: 'Select a valid county, constituency, and ward.' })

  try {
    const passwordHash = await argon2.hash(data.password)
    const institution = await prisma.institution.create({
      data: {
        name: data.institutionName, registrationNo: data.registrationNo, category: data.institutionCategory,
        level: data.institutionLevel, county: location.county.name, subCounty: location.constituency.name,
        countyId: geoIds.countyId, subCountyId: geoIds.subCountyId,
        wardId: geoIds.wardId, locality: data.locality, address: data.address,
        officialEmail: data.officialEmail.toLowerCase(), phone: data.phone, status: 'PENDING',
        users: { create: { fullName: data.administratorName, user: { create: { email: data.officialEmail.toLowerCase(), passwordHash, role: 'INSTITUTION', status: 'PENDING' } } } },
      },
      include: { users: { include: { user: true } } },
    })
    await audit(institution.users[0]?.userId, 'INSTITUTION_REGISTERED', 'Institution', institution.id, req)
    res.status(201).json({ message: 'Institution registration submitted for administrator approval.' })
  } catch (error) {
    console.error('Institution registration failed:', error)
    if (error.code === 'P2002') return res.status(409).json({ message: 'Institution or email already exists.' })
    res.status(500).json({ message: 'Registration could not be completed.' })
  }
})

app.post('/api/auth/register/employer', async (req, res) => {
  const parsed = employerRegistrationSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.' })
  const data = parsed.data
  const location = getValidLocation(data)
  const geoIds = getGeoIds(data)
  if (!location || !geoIds) return res.status(400).json({ message: 'Select a valid county, constituency, and ward.' })

  try {
    const passwordHash = await argon2.hash(data.password)
    const user = await prisma.user.create({
      data: {
        email: data.officialEmail.toLowerCase(), passwordHash, role: 'EMPLOYER', status: 'PENDING',
        employer: { create: { organizationName: data.organizationName, registrationNo: data.registrationNo,
          organizationType: data.organizationType, contactName: data.contactName, phone: data.phone, address: data.address,
          countyId: geoIds.countyId, subCountyId: geoIds.subCountyId,
          wardId: geoIds.wardId, locality: data.locality, status: 'PENDING' } },
      },
      include: { employer: true },
    })
    await audit(user.id, 'EMPLOYER_REGISTERED', 'Employer', user.employer.id, req)
    res.status(201).json({ message: 'Employer registration submitted for administrator approval.' })
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: 'Organization or email already exists.' })
    res.status(500).json({ message: 'Registration could not be completed.' })
  }
})

app.post('/api/auth/login', loginLimiter, async (req, res) => {
  const schema = z.object({
    identifier: z.string().trim().min(2),
    password: z.string().min(1),
    role: z.enum(['STUDENT', 'INSTITUTION', 'TEACHER', 'EMPLOYER', 'ADMIN']).optional(),
    rememberMe: z.boolean().optional().default(false),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Email and password are required.' })
  const normalizedEmail = parsed.data.identifier.toLowerCase()
  const normalizedNein = parsed.data.identifier.toUpperCase()
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: normalizedEmail },
        { student: { is: { nein: normalizedNein } } },
      ],
    },
    include: { student: true, institutionUser: { include: { institution: true } }, teacher: { include: { institution: true } }, employer: true },
  })
  if (!user) {
    await audit(null, 'LOGIN_FAILED', 'Authentication', null, req, { identifierHash: digestToken(normalizedEmail) })
    return res.status(401).json({ message: 'Invalid credentials.' })
  }
  const valid = await argon2.verify(user.passwordHash, parsed.data.password)
  if (!valid || (parsed.data.role && parsed.data.role !== user.role)) {
    await audit(null, 'LOGIN_FAILED', 'Authentication', null, req, { identifierHash: digestToken(normalizedEmail) })
    return res.status(401).json({ message: 'Invalid credentials.' })
  }
  if (user.status !== 'ACTIVE') {
    await audit(user.id, 'LOGIN_BLOCKED', 'User', user.id, req, { status: user.status })
    return res.status(403).json({ message: 'This account is pending approval or unavailable.' })
  }
  const tokens = createSessionTokens(user, parsed.data.rememberMe)
  await prisma.user.update({ where: { id: user.id }, data: { refreshToken: digestToken(tokens.refreshToken) } })
  setAuthCookies(res, tokens, parsed.data.rememberMe)
  await audit(user.id, 'LOGIN_SUCCESS', 'User', user.id, req)
  res.json({ user: getPublicUser(user) })
})

app.post('/api/auth/refresh', async (req, res) => {
  const refreshToken = req.cookies.elimu_refresh
  if (!refreshToken) {
    clearAuthCookies(res)
    return res.status(401).json({ message: 'Session expired. Please sign in again.' })
  }

  let payload
  try {
    payload = jwt.verify(refreshToken, jwtRefreshSecret, { algorithms: ['HS256'] })
  } catch {
    clearAuthCookies(res)
    return res.status(401).json({ message: 'Session expired. Please sign in again.' })
  }

  if (typeof payload.sub !== 'string') {
    clearAuthCookies(res)
    return res.status(401).json({ message: 'Session expired. Please sign in again.' })
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { student: true, institutionUser: { include: { institution: true } }, teacher: { include: { institution: true } }, employer: true },
  })
  if (!user || user.status !== 'ACTIVE' || !tokenMatchesDigest(refreshToken, user.refreshToken)) {
    clearAuthCookies(res)
    return res.status(401).json({ message: 'Session expired. Please sign in again.' })
  }

  const remember = payload.remember === true
  const tokens = createSessionTokens(user, remember)
  await prisma.user.update({ where: { id: user.id }, data: { refreshToken: digestToken(tokens.refreshToken) } })
  setAuthCookies(res, tokens, remember)
  res.json({ user: getPublicUser(user) })
})

app.post('/api/auth/logout', async (req, res) => {
  const refreshToken = req.cookies.elimu_refresh
  if (refreshToken) {
    const payload = jwt.decode(refreshToken)
    if (payload && typeof payload.sub === 'string') {
      const user = await prisma.user.findUnique({ where: { id: payload.sub } })
      if (user && tokenMatchesDigest(refreshToken, user.refreshToken)) {
        await prisma.user.update({ where: { id: user.id }, data: { refreshToken: null } })
        await audit(user.id, 'LOGOUT', 'User', user.id, req)
      }
    }
  }
  clearAuthCookies(res)
  res.json({ message: 'Logged out securely.' })
})

app.post('/api/auth/forgot-password', passwordResetLimiter, async (req, res) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'A valid email is required.' })
  if (!mailTransport) return res.status(503).json({ message: 'Password reset delivery is not configured.' })

  const email = parsed.data.email.toLowerCase()
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } })
  if (user) {
    const token = crypto.randomBytes(32).toString('hex')
    const reset = await prisma.passwordResetToken.create({
      data: { email, tokenHash: digestToken(token), expiresAt: new Date(Date.now() + 30 * 60 * 1000) },
    })
    const resetUrl = `${frontendUrl.replace(/\/$/, '')}/#/reset-password?token=${encodeURIComponent(token)}`

    try {
      await mailTransport.sendMail({
        from: process.env.SMTP_FROM,
        to: email,
        subject: 'Reset your ELIMU TRACE password',
        text: `Use this link within 30 minutes to reset your password: ${resetUrl}`,
      })
    } catch {
      await prisma.passwordResetToken.update({ where: { id: reset.id }, data: { usedAt: new Date() } })
      console.error('Password reset email delivery failed.')
      return res.status(503).json({ message: 'Password reset delivery is temporarily unavailable.' })
    }
    await prisma.passwordResetToken.updateMany({
      where: { email, id: { not: reset.id }, usedAt: null },
      data: { usedAt: new Date() },
    })
  }
  res.json({ message: 'If the account exists, password reset instructions will be sent.' })
})

app.post('/api/auth/reset-password', passwordResetLimiter, async (req, res) => {
  const parsed = z.object({
    token: z.string().regex(/^[a-f\d]{64}$/i),
    password: z.string().min(8),
  }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'A valid reset token and password are required.' })

  const passwordHash = await argon2.hash(parsed.data.password)
  const now = new Date()
  const reset = await prisma.$transaction(async tx => {
    const record = await tx.passwordResetToken.findUnique({ where: { tokenHash: digestToken(parsed.data.token) } })
    if (!record || record.usedAt || record.expiresAt <= now) return null

    const user = await tx.user.findUnique({ where: { email: record.email }, select: { id: true } })
    if (!user) return null

    const claimed = await tx.passwordResetToken.updateMany({
      where: { id: record.id, usedAt: null, expiresAt: { gt: now } },
      data: { usedAt: now },
    })
    if (claimed.count !== 1) return null

    await tx.passwordResetToken.updateMany({
      where: { email: record.email, usedAt: null },
      data: { usedAt: now },
    })
    await tx.user.update({ where: { id: user.id }, data: { passwordHash, refreshToken: null } })
    return user
  })

  if (!reset) return res.status(400).json({ message: 'This password reset link is invalid or expired.' })
  await audit(reset.id, 'PASSWORD_RESET', 'User', reset.id, req)
  res.json({ message: 'Your password has been reset. You can now sign in.' })
})

app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({ user: getPublicUser(req.user) })
})

app.get('/api/admin/pending', authenticate, authorize('ADMIN'), async (_, res) => {
  const [institutions, employers, teachers] = await Promise.all([
    prisma.institution.findMany({ where: { status: 'PENDING' } }),
    prisma.employer.findMany({ where: { status: 'PENDING' } }),
    prisma.teacher.findMany({
      where: { user: { status: 'PENDING' } },
      include: {
        institution: { select: { id: true, name: true } },
        user: { select: { id: true, email: true, status: true } },
      },
    }),
  ])
  res.json({ institutions, employers, teachers })
})

app.get('/api/admin/students', authenticate, authorize('ADMIN'), async (req, res) => {
  const county = typeof req.query.county === 'string' ? req.query.county.trim() : ''
  const constituency = typeof req.query.subCounty === 'string' ? req.query.subCounty.trim() : ''
  const wardId = typeof req.query.wardId === 'string' ? req.query.wardId.trim() : ''
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : ''
  const incomplete = req.query.incomplete === 'true'

  const records = await prisma.student.findMany({
    include: {
      user: { select: { id: true, email: true, status: true } },
      ward: { include: { subCounty: { include: { county: true } } } },
    },
    orderBy: { fullName: 'asc' },
  })

  const filtered = records.filter(student => {
    if (county && student.county !== county) return false
    if (constituency && student.subCounty !== constituency) return false
    if (wardId && student.wardId !== wardId) return false
    if (incomplete && (student.fullName && student.county && student.subCounty && student.wardId)) return false
    if (search && ![student.fullName, student.nein, student.nationalId, student.birthCertificateNo]
      .some(value => value && value.toLowerCase().includes(search))) return false
    return true
  })

  if (req.query.export === 'csv') {
    const escapeCsv = value => `"${String(value ?? '').replaceAll('"', '""')}"`
    const rows = [
      ['NEIN', 'Full name', 'Gender', 'County', 'Sub-county', 'Ward', 'Locality', 'Status'],
      ...filtered.map(student => [
        student.nein,
        student.fullName,
        student.gender,
        student.county,
        student.subCounty,
        student.ward?.name,
        student.locality,
        student.user.status,
      ]),
    ]
    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', 'attachment; filename="elimu-learner-statistics.csv"')
    return res.send(rows.map(row => row.map(escapeCsv).join(',')).join('\r\n'))
  }

  res.json({ students: filtered })
})

app.patch('/api/admin/students/:id/location', authenticate, authorize('ADMIN'), async (req, res) => {
  const parsed = z.object({
    countyCode: z.coerce.number().int().positive(),
    constituencyCode: z.coerce.number().int().positive(),
    wardCode: z.coerce.number().int().positive(),
    locality: z.string().trim().max(100).optional(),
  }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid learner location data.' })

  const location = getValidLocation(parsed.data)
  if (!location) return res.status(400).json({ message: 'Select a valid county, sub-county, and ward.' })
  const geoIds = getGeoIds(parsed.data)

  const existing = await prisma.student.findUnique({ where: { id: req.params.id } })
  if (!existing) return res.status(404).json({ message: 'Student not found.' })

  const student = await prisma.$transaction(async transaction => {
    const updatedStudent = await transaction.student.update({
      where: { id: existing.id },
      data: {
        county: location.county.name,
        subCounty: location.constituency.name,
        countyId: geoIds.countyId,
        subCountyId: geoIds.subCountyId,
        wardId: geoIds.wardId,
        locality: parsed.data.locality || null,
      },
    })
    await audit(req.user.id, 'STUDENT_LOCATION_CORRECTED', 'Student', updatedStudent.id, req, {
      previous: { county: existing.county, subCounty: existing.subCounty, wardId: existing.wardId, locality: existing.locality },
      corrected: { county: updatedStudent.county, subCounty: updatedStudent.subCounty, wardId: updatedStudent.wardId, locality: updatedStudent.locality },
    }, transaction)
    return updatedStudent
  })
  res.json({ student })
})

app.get('/api/admin/institutions', authenticate, authorize('ADMIN'), async (req, res) => {
  const county = typeof req.query.county === 'string' ? req.query.county.trim() : ''
  const constituency = typeof req.query.subCounty === 'string' ? req.query.subCounty.trim() : ''
  const incomplete = req.query.incomplete === 'true'

  const records = await prisma.institution.findMany({
    include: { ward: { include: { subCounty: { include: { county: true } } } } },
    orderBy: { name: 'asc' },
  })
  const institutions = records.filter(institution => {
    if (county && institution.county !== county) return false
    if (constituency && institution.subCounty !== constituency) return false
    if (incomplete && (institution.name && institution.registrationNo && institution.county && institution.subCounty && institution.wardId)) return false
    return true
  })
  res.json({ institutions })
})

app.get('/api/admin/employers', authenticate, authorize('ADMIN'), async (_, res) => {
  const employers = await prisma.employer.findMany({
    include: { user: { select: { id: true, email: true, status: true } } },
    orderBy: { organizationName: 'asc' },
  })
  res.json({ employers })
})

app.get('/api/admin/academic-records', authenticate, authorize('ADMIN'), async (_, res) => {
  const records = await prisma.academicRecord.findMany({
    include: {
      student: { select: { id: true, nein: true, fullName: true } },
      institution: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: 500,
  })
  res.json({ records })
})

app.patch('/api/admin/institutions/:id/location', authenticate, authorize('ADMIN'), async (req, res) => {
  const parsed = z.object({
    countyCode: z.coerce.number().int().positive(),
    constituencyCode: z.coerce.number().int().positive(),
    wardCode: z.coerce.number().int().positive(),
    locality: z.string().trim().max(100).optional(),
  }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid institution location data.' })

  const location = getValidLocation(parsed.data)
  if (!location) return res.status(400).json({ message: 'Select a valid county, sub-county, and ward.' })
  const geoIds = getGeoIds(parsed.data)
  const existing = await prisma.institution.findUnique({ where: { id: req.params.id } })
  if (!existing) return res.status(404).json({ message: 'Institution not found.' })

  const institution = await prisma.$transaction(async transaction => {
    const updatedInstitution = await transaction.institution.update({
      where: { id: existing.id },
      data: {
        county: location.county.name,
        subCounty: location.constituency.name,
        countyId: geoIds.countyId,
        subCountyId: geoIds.subCountyId,
        wardId: geoIds.wardId,
        locality: parsed.data.locality || null,
      },
    })
    await audit(req.user.id, 'INSTITUTION_LOCATION_CORRECTED', 'Institution', updatedInstitution.id, req, {
      previous: { county: existing.county, subCounty: existing.subCounty, wardId: existing.wardId, locality: existing.locality },
      corrected: { county: updatedInstitution.county, subCounty: updatedInstitution.subCounty, wardId: updatedInstitution.wardId, locality: updatedInstitution.locality },
    }, transaction)
    return updatedInstitution
  })
  res.json({ institution })
})

app.post('/api/admin/institutions/:id/:decision', authenticate, authorize('ADMIN'), async (req, res) => {
  if (!['approve', 'reject'].includes(req.params.decision)) return res.status(400).json({ message: 'Decision must be approve or reject.' })
  const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED'
  const institution = await prisma.$transaction(async transaction => {
    const updatedInstitution = await transaction.institution.update({
      where: { id: req.params.id },
      data: { status },
      include: { users: true },
    })
    for (const item of updatedInstitution.users) {
      const userStatus = status === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED'
      await transaction.user.update({ where: { id: item.userId }, data: { status: userStatus } })
      await transaction.notification.create({
        data: {
          userId: item.userId,
          title: `Institution application ${status.toLowerCase()}`,
          message: status === 'APPROVED' ? 'Your institution account has been approved.' : 'Your institution account was not approved.',
        },
      })
    }
    await audit(req.user.id, `INSTITUTION_${status}`, 'Institution', updatedInstitution.id, req, undefined, transaction)
    return transaction.institution.findUnique({
      where: { id: updatedInstitution.id },
      include: { users: { include: { user: { select: { id: true, email: true, role: true, status: true } } } } },
    })
  })
  res.json({ institution })
})

app.post('/api/admin/employers/:id/:decision', authenticate, authorize('ADMIN'), async (req, res) => {
  if (!['approve', 'reject'].includes(req.params.decision)) return res.status(400).json({ message: 'Decision must be approve or reject.' })
  const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED'
  const employer = await prisma.$transaction(async transaction => {
    const updatedEmployer = await transaction.employer.update({
      where: { id: req.params.id },
      data: { status },
    })
    await transaction.user.update({
      where: { id: updatedEmployer.userId },
      data: { status: status === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED' },
    })
    await transaction.notification.create({
      data: {
        userId: updatedEmployer.userId,
        title: `Employer application ${status.toLowerCase()}`,
        message: status === 'APPROVED' ? 'Your employer account has been approved.' : 'Your employer account was not approved.',
      },
    })
    await audit(req.user.id, `EMPLOYER_${status}`, 'Employer', updatedEmployer.id, req, undefined, transaction)
    return transaction.employer.findUnique({
      where: { id: updatedEmployer.id },
      include: { user: { select: { id: true, email: true, role: true, status: true } } },
    })
  })
  res.json({ employer })
})

app.post('/api/institution/teachers/:id/:decision', authenticate, authorize('INSTITUTION'), async (req, res) => {
  const institution = req.user.institutionUser?.institution
  if (!institution || institution.status !== 'APPROVED') {
    return res.status(403).json({ message: 'Only approved institutions can review teacher registrations.' })
  }
  if (!['approve', 'reject'].includes(req.params.decision)) {
    return res.status(400).json({ message: 'Decision must be approve or reject.' })
  }

  const teacher = await prisma.teacher.findUnique({
    where: { id: req.params.id },
    include: { user: true },
  })
  if (!teacher) return res.status(404).json({ message: 'Teacher registration not found.' })
  if (teacher.institutionId !== institution.id) {
    return res.status(403).json({ message: 'This teacher registration belongs to another institution.' })
  }

  const status = req.params.decision === 'approve' ? 'ACTIVE' : 'REJECTED'
  await prisma.$transaction(async transaction => {
    await transaction.user.update({ where: { id: teacher.userId }, data: { status } })
    await transaction.notification.create({
      data: {
        userId: teacher.userId,
        title: `Teacher application ${req.params.decision === 'approve' ? 'approved' : 'rejected'}`,
        message: req.params.decision === 'approve'
          ? 'Your teacher account has been approved by your institution.'
          : 'Your teacher account was not approved by your institution.',
      },
    })
    await audit(req.user.id, `TEACHER_${status}`, 'Teacher', teacher.id, req, undefined, transaction)
  })
  res.json({ teacher: { id: teacher.id, fullName: teacher.fullName, status } })
})

app.get('/api/student/profile', authenticate, authorize('STUDENT'), async (req, res) => {
  if (!req.user.student) return res.status(404).json({ message: 'Student profile not found.' })
  res.json({ student: req.user.student })
})

app.get('/api/student/academic-records', authenticate, authorize('STUDENT'), async (req, res) => {
  if (!req.user.student) return res.status(404).json({ message: 'Student profile not found.' })
  const records = await prisma.academicRecord.findMany({
    where: { studentId: req.user.student.id },
    include: { institution: { select: { id: true, name: true } } },
    orderBy: { year: 'desc' },
  })
  res.json({ records })
})

app.get('/api/institution/students', authenticate, authorize('INSTITUTION'), async (req, res) => {
  const institutionId = req.user.institutionUser?.institutionId
  if (!institutionId) return res.status(403).json({ message: 'Institution membership is required.' })
  const students = await prisma.student.findMany({
    where: {
      OR: [
        { currentInstitutionId: institutionId },
        { academicRecords: { some: { institutionId } } },
      ],
    },
    include: {
      academicRecords: { where: { institutionId } },
    },
    orderBy: { fullName: 'asc' },
  })
  res.json({ students })
})

app.post('/api/institution/academic-records', authenticate, authorize('INSTITUTION'), async (req, res) => {
  const institution = req.user.institutionUser?.institution
  if (!institution || institution.status !== 'APPROVED') return res.status(403).json({ message: 'Only approved institutions can submit academic records.' })
  const currentYear = new Date().getFullYear()
  const schema = z.object({
    studentNein: z.string().trim().min(1).max(64),
    title: z.string().trim().min(1).max(120),
    subject: z.string().trim().min(1).max(120).optional(),
    level: z.string().trim().min(1).max(80),
    grade: z.string().trim().min(1).max(40).optional(),
    performance: z.string().trim().min(1).max(150).optional(),
    year: z.number().int().min(1900).max(currentYear + 1),
  })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Invalid academic record.',
      issues: parsed.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    })
  }
  const student = await prisma.student.findUnique({
    where: { nein: parsed.data.studentNein },
    include: { academicRecords: { where: { institutionId: institution.id }, select: { id: true }, take: 1 } },
  })
  if (!student) return res.status(404).json({ message: 'Student NEIN not found.' })
  if (student.currentInstitutionId !== institution.id && student.academicRecords.length === 0) {
    return res.status(403).json({ message: 'This learner is not associated with your institution.' })
  }
  const record = await prisma.$transaction(async transaction => {
    const createdRecord = await transaction.academicRecord.create({
      data: {
        studentId: student.id,
        institutionId: institution.id,
        title: parsed.data.title,
        subject: parsed.data.subject || parsed.data.title,
        level: parsed.data.level,
        grade: parsed.data.grade,
        performance: parsed.data.performance,
        year: parsed.data.year,
        status: 'PENDING',
      },
    })
    await audit(req.user.id, 'ACADEMIC_RECORD_SUBMITTED', 'AcademicRecord', createdRecord.id, req, undefined, transaction)
    return createdRecord
  })
  res.status(201).json({ record })
})

app.post('/api/employer/verification-request', authenticate, authorize('EMPLOYER'), async (req, res) => {
  const employer = req.user.employer
  if (!employer || employer.status !== 'APPROVED') return res.status(403).json({ message: 'Only approved employers can request verification.' })
  const parsed = z.object({
    studentNein: z.string().trim().min(1, 'Student NEIN is required.').max(64),
    credentialId: z.string().trim().min(1).max(100).optional(),
  }).safeParse(req.body)
  if (!parsed.success) {
    return res.status(400).json({
      message: 'Invalid verification request.',
      issues: parsed.error.issues.map(issue => ({ field: issue.path.join('.'), message: issue.message })),
    })
  }
  const student = await prisma.student.findUnique({ where: { nein: parsed.data.studentNein } })
  if (!student) return res.status(404).json({ message: 'Student not found.' })
  if (parsed.data.credentialId) {
    const certificate = await prisma.certificate.findFirst({
      where: { studentId: student.id, verificationRef: parsed.data.credentialId },
      select: { id: true },
    })
    if (!certificate) return res.status(404).json({ message: 'Credential not found for this learner.' })
  }
  const dedupeKey = `${employer.id}:${student.id}:${parsed.data.credentialId || ''}`
  const duplicate = await prisma.verificationRequest.findUnique({
    where: { dedupeKey },
    select: { id: true },
  })
  if (duplicate) return res.status(409).json({ message: 'An equivalent verification request is already pending.' })

  let request
  try {
    request = await prisma.$transaction(async transaction => {
      const createdRequest = await transaction.verificationRequest.create({
        data: {
          studentId: student.id,
          employerId: employer.id,
          credentialId: parsed.data.credentialId,
          dedupeKey,
          status: 'PENDING_CONSENT',
        },
      })
      await transaction.consentRecord.create({
        data: { studentId: student.id, requestId: createdRequest.id, granted: false },
      })
      await audit(req.user.id, 'VERIFICATION_REQUEST_CREATED', 'VerificationRequest', createdRequest.id, req, undefined, transaction)
      return createdRequest
    })
  } catch (error) {
    if (error.code === 'P2002') {
      return res.status(409).json({ message: 'An equivalent verification request is already pending.' })
    }
    throw error
  }
  res.status(201).json({ request })
})

app.get('/api/admin/audit', authenticate, authorize('ADMIN'), async (req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
  res.json({ logs })
})

app.use((err, req, res, _next) => {
  console.error(err)
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Malformed JSON request body.' })
  }
  res.status(500).json({ message: 'An unexpected server error occurred.' })
})

app.listen(port, '0.0.0.0', () => console.log(`ELIMU TRACE API listening on 0.0.0.0:${port}`))

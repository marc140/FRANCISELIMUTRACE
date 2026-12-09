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

const app = express()
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
const port = Number(process.env.PORT || 4000)
const origin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173'
const isProduction = process.env.NODE_ENV === 'production'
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
app.use(cors({ origin, credentials: true }))
app.use((req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next()
  if (!isTrustedOrigin(req.get('origin'), origin)) {
    return res.status(403).json({ message: 'Request origin is not allowed.' })
  }
  next()
})
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(morgan('dev'))

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false })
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

function audit(actorId, action, entityType, entityId, req, metadata) {
  return prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata, ipAddress: req.ip } }).catch(() => null)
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

const studentSchema = z.object({
  fullName: z.string().min(2),
  nationalId: z.string().min(5).optional(),
  birthCertificateNo: z.string().optional(),
  dateOfBirth: z.coerce.date().optional(),
  gender: z.string().optional(),
  email: z.string().email(),
  phone: z.string().min(7),
  county: z.string(),
  subCounty: z.string(),
  currentLevel: z.string(),
  currentInstitution: z.string().optional(),
  password: z.string().min(8),
})

const teacherSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(7),
  institutionId: z.string().min(1),
  password: z.string().min(8),
})

const institutionSchema = z.object({
  institutionName: z.string().min(2),
  registrationNo: z.string().min(3),
  institutionCategory: z.string(),
  institutionLevel: z.string(),
  county: z.string(),
  subCounty: z.string(),
  address: z.string(),
  officialEmail: z.string().email(),
  phone: z.string().min(7),
  administratorName: z.string().min(2),
  password: z.string().min(8),
})

const employerSchema = z.object({
  organizationName: z.string().min(2),
  registrationNo: z.string().min(3),
  organizationType: z.string(),
  contactName: z.string().min(2),
  officialEmail: z.string().email(),
  phone: z.string().min(7),
  address: z.string(),
  password: z.string().min(8),
})

app.get('/api/health', async (_, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`
    res.json({ status: 'ok', database: 'connected' })
  } catch {
    res.status(503).json({ status: 'degraded', database: 'disconnected', message: 'PostgreSQL is unavailable.' })
  }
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
  const parsed = studentSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.', issues: parsed.error.flatten() })
  const data = parsed.data
  try {
    const identityValues = [data.nationalId, data.birthCertificateNo].filter(Boolean)
    if (identityValues.length) {
      const existingIdentity = await prisma.student.findFirst({
        where: {
          OR: identityValues.flatMap(value => [{ nationalId: value }, { birthCertificateNo: value }]),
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
          fullName: data.fullName, nationalId: data.nationalId, birthCertificateNo: data.birthCertificateNo,
          dateOfBirth: data.dateOfBirth, gender: data.gender, phone: data.phone, county: data.county,
          subCounty: data.subCounty, currentLevel: data.currentLevel, currentInstitution: data.currentInstitution,
          nein,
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
  const parsed = teacherSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid teacher registration data.' })

  const data = parsed.data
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
          institutionId: institution.id,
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
  const parsed = institutionSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.' })
  const data = parsed.data
  try {
    const passwordHash = await argon2.hash(data.password)
    const institution = await prisma.institution.create({
      data: {
        name: data.institutionName, registrationNo: data.registrationNo, category: data.institutionCategory,
        level: data.institutionLevel, county: data.county, subCounty: data.subCounty, address: data.address,
        officialEmail: data.officialEmail.toLowerCase(), phone: data.phone, status: 'PENDING',
        users: { create: { fullName: data.administratorName, user: { create: { email: data.officialEmail.toLowerCase(), passwordHash, role: 'INSTITUTION', status: 'PENDING' } } } },
      },
      include: { users: { include: { user: true } } },
    })
    await audit(institution.users[0]?.userId, 'INSTITUTION_REGISTERED', 'Institution', institution.id, req)
    res.status(201).json({ message: 'Institution registration submitted for administrator approval.' })
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: 'Institution or email already exists.' })
    res.status(500).json({ message: 'Registration could not be completed.' })
  }
})

app.post('/api/auth/register/employer', async (req, res) => {
  const parsed = employerSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.' })
  const data = parsed.data
  try {
    const passwordHash = await argon2.hash(data.password)
    const user = await prisma.user.create({
      data: {
        email: data.officialEmail.toLowerCase(), passwordHash, role: 'EMPLOYER', status: 'PENDING',
        employer: { create: { organizationName: data.organizationName, registrationNo: data.registrationNo,
          organizationType: data.organizationType, contactName: data.contactName, phone: data.phone, address: data.address, status: 'PENDING' } },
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
  const institutions = await prisma.institution.findMany({ where: { status: 'PENDING' } })
  const employers = await prisma.employer.findMany({ where: { status: 'PENDING' } })
  res.json({ institutions, employers })
})

app.post('/api/admin/institutions/:id/:decision', authenticate, authorize('ADMIN'), async (req, res) => {
  if (!['approve', 'reject'].includes(req.params.decision)) return res.status(400).json({ message: 'Decision must be approve or reject.' })
  const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED'
  const institution = await prisma.institution.update({ where: { id: req.params.id }, data: { status }, include: { users: { include: { user: true } } } })
  await Promise.all(institution.users.map(async item => {
    const userStatus = status === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED'
    await prisma.user.update({ where: { id: item.userId }, data: { status: userStatus } })
    await prisma.notification.create({
      data: {
        userId: item.userId,
        title: `Institution application ${status.toLowerCase()}`,
        message: status === 'APPROVED' ? 'Your institution account has been approved.' : 'Your institution account was not approved.',
      },
    })
  }))
  await audit(req.user.id, `INSTITUTION_${status}`, 'Institution', institution.id, req)
  res.json({ institution })
})

app.post('/api/admin/employers/:id/:decision', authenticate, authorize('ADMIN'), async (req, res) => {
  if (!['approve', 'reject'].includes(req.params.decision)) return res.status(400).json({ message: 'Decision must be approve or reject.' })
  const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED'
  const employer = await prisma.employer.update({ where: { id: req.params.id }, data: { status }, include: { user: true } })
  await prisma.user.update({ where: { id: employer.userId }, data: { status: status === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED' } })
  await prisma.notification.create({
    data: {
      userId: employer.userId,
      title: `Employer application ${status.toLowerCase()}`,
      message: status === 'APPROVED' ? 'Your employer account has been approved.' : 'Your employer account was not approved.',
    },
  })
  await audit(req.user.id, `EMPLOYER_${status}`, 'Employer', employer.id, req)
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

  const teacher = await prisma.teacher.findFirst({
    where: { id: req.params.id, institutionId: institution.id },
    include: { user: true },
  })
  if (!teacher) return res.status(404).json({ message: 'Teacher registration not found.' })

  const status = req.params.decision === 'approve' ? 'ACTIVE' : 'REJECTED'
  await prisma.$transaction([
    prisma.user.update({ where: { id: teacher.userId }, data: { status } }),
    prisma.notification.create({
      data: {
        userId: teacher.userId,
        title: `Teacher application ${req.params.decision === 'approve' ? 'approved' : 'rejected'}`,
        message: req.params.decision === 'approve'
          ? 'Your teacher account has been approved by your institution.'
          : 'Your teacher account was not approved by your institution.',
      },
    }),
  ])
  await audit(req.user.id, `TEACHER_${status}`, 'Teacher', teacher.id, req)
  res.json({ teacher: { id: teacher.id, fullName: teacher.fullName, status } })
})

app.get('/api/student/profile', authenticate, authorize('STUDENT'), async (req, res) => {
  res.json({ student: req.user.student })
})

app.get('/api/institution/students', authenticate, authorize('INSTITUTION'), async (req, res) => {
  const institutionId = req.user.institutionUser?.institutionId
  if (!institutionId) return res.status(403).json({ message: 'Institution membership is required.' })
  const records = await prisma.academicRecord.findMany({ where: { institutionId }, include: { student: true } })
  res.json({ students: records.map(record => record.student) })
})

app.post('/api/institution/academic-records', authenticate, authorize('INSTITUTION'), async (req, res) => {
  const institution = req.user.institutionUser?.institution
  if (!institution || institution.status !== 'APPROVED') return res.status(403).json({ message: 'Only approved institutions can submit academic records.' })
  const schema = z.object({ studentNein: z.string(), title: z.string(), level: z.string(), grade: z.string().optional(), year: z.number().int() })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid academic record.' })
  const student = await prisma.student.findUnique({ where: { nein: parsed.data.studentNein } })
  if (!student) return res.status(404).json({ message: 'Student NEIN not found.' })
  const record = await prisma.academicRecord.create({ data: { studentId: student.id, institutionId: institution.id, title: parsed.data.title, level: parsed.data.level, grade: parsed.data.grade, year: parsed.data.year, status: 'PENDING' } })
  await audit(req.user.id, 'ACADEMIC_RECORD_SUBMITTED', 'AcademicRecord', record.id, req)
  res.status(201).json({ record })
})

app.post('/api/employer/verification-request', authenticate, authorize('EMPLOYER'), async (req, res) => {
  const employer = req.user.employer
  if (!employer || employer.status !== 'APPROVED') return res.status(403).json({ message: 'Only approved employers can request verification.' })
  const parsed = z.object({ studentNein: z.string(), credentialId: z.string().optional() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Student NEIN is required.' })
  const student = await prisma.student.findUnique({ where: { nein: parsed.data.studentNein } })
  if (!student) return res.status(404).json({ message: 'Student not found.' })
  const request = await prisma.verificationRequest.create({ data: { studentId: student.id, employerId: employer.id, credentialId: parsed.data.credentialId, status: 'PENDING_CONSENT' } })
  await prisma.consentRecord.create({ data: { studentId: student.id, requestId: request.id, granted: false } })
  await audit(req.user.id, 'VERIFICATION_REQUEST_CREATED', 'VerificationRequest', request.id, req)
  res.status(201).json({ request })
})

app.get('/api/admin/audit', authenticate, authorize('ADMIN'), async (req, res) => {
  const logs = await prisma.auditLog.findMany({ orderBy: { createdAt: 'desc' }, take: 100 })
  res.json({ logs })
})

app.use((err, req, res, _next) => {
  console.error(err)
  res.status(500).json({ message: 'An unexpected server error occurred.' })
})

app.listen(port, () => console.log(`ELIMU TRACE API listening on http://localhost:${port}`))

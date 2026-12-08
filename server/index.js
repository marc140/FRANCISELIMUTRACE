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
import pg from 'pg'
import 'dotenv/config'

const app = express()
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
const port = Number(process.env.PORT || 4000)
const origin = process.env.FRONTEND_ORIGIN || 'http://localhost:5173'

app.use(helmet())
app.use(cors({ origin, credentials: true }))
app.use(express.json({ limit: '1mb' }))
app.use(cookieParser())
app.use(morgan('dev'))

const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false })

function signAccess(user) {
  return jwt.sign({ sub: user.id, role: user.role }, process.env.JWT_SECRET || 'development-only-change-me', { expiresIn: '15m' })
}

function signRefresh(user) {
  return jwt.sign({ sub: user.id, role: user.role, nonce: crypto.randomUUID() }, process.env.JWT_REFRESH_SECRET || 'development-refresh-change-me', { expiresIn: '7d' })
}

function setAuthCookies(res, user) {
  const accessToken = signAccess(user)
  const refreshToken = signRefresh(user)
  res.cookie('elimu_access', accessToken, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 15 * 60 * 1000 })
  res.cookie('elimu_refresh', refreshToken, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', maxAge: 7 * 24 * 60 * 60 * 1000 })
  return accessToken
}

function audit(actorId, action, entityType, entityId, req, metadata) {
  return prisma.auditLog.create({ data: { actorId, action, entityType, entityId, metadata, ipAddress: req.ip } }).catch(() => null)
}

async function authenticate(req, res, next) {
  try {
    const token = req.cookies.elimu_access
    if (!token) return res.status(401).json({ message: 'Authentication required.' })
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'development-only-change-me')
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, include: { student: true, institutionUser: true, employer: true } })
    if (!user || user.status === 'SUSPENDED') return res.status(401).json({ message: 'Account is unavailable.' })
    req.user = user
    next()
  } catch {
    res.status(401).json({ message: 'Session expired or invalid.' })
  }
}

function authorize(...roles) {
  return (req, res, next) => roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'You do not have permission to access this resource.' })
}

function generateNein() {
  const time = Date.now().toString().slice(-6)
  return `NEIN-KE-${time}-${crypto.randomInt(100, 999)}`
}

const studentSchema = z.object({
  fullName: z.string().min(2),
  nationalId: z.string().min(5),
  birthCertificateNo: z.string().optional(),
  dateOfBirth: z.string(),
  gender: z.string(),
  email: z.string().email(),
  phone: z.string().min(7),
  county: z.string(),
  subCounty: z.string(),
  currentLevel: z.string(),
  currentInstitution: z.string().optional(),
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

app.post('/api/auth/register/student', async (req, res) => {
  const parsed = studentSchema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Invalid registration data.', issues: parsed.error.flatten() })
  const data = parsed.data
  try {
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
          dateOfBirth: new Date(data.dateOfBirth), gender: data.gender, phone: data.phone, county: data.county,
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
  const schema = z.object({ identifier: z.string().min(2), password: z.string().min(1) })
  const parsed = schema.safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'Email and password are required.' })
  const identifier = parsed.data.identifier.trim()
  const normalizedEmail = identifier.toLowerCase()
  const normalizedNein = identifier.toUpperCase()
  const user = await prisma.user.findFirst({
    where: {
      OR: [
        { email: normalizedEmail },
        { student: { is: { nein: normalizedNein } } },
      ],
    },
    include: { student: true, institutionUser: { include: { institution: true } }, employer: true },
  })
  if (!user) return res.status(401).json({ message: 'Invalid credentials.' })
  const valid = await argon2.verify(user.passwordHash, parsed.data.password)
  if (!valid) return res.status(401).json({ message: 'Invalid credentials.' })
  if (user.status !== 'ACTIVE') return res.status(403).json({ message: 'This account is pending approval or unavailable.' })
  const refreshToken = signRefresh(user)
  await prisma.user.update({ where: { id: user.id }, data: { refreshToken } })
  setAuthCookies(res, user)
  await audit(user.id, 'LOGIN_SUCCESS', 'User', user.id, req)
  res.json({ user: { id: user.id, email: user.email, role: user.role, student: user.student, institution: user.institutionUser?.institution, employer: user.employer } })
})

app.post('/api/auth/logout', authenticate, async (req, res) => {
  await prisma.user.update({ where: { id: req.user.id }, data: { refreshToken: null } })
  await audit(req.user.id, 'LOGOUT', 'User', req.user.id, req)
  res.clearCookie('elimu_access').clearCookie('elimu_refresh').json({ message: 'Logged out securely.' })
})

app.post('/api/auth/forgot-password', loginLimiter, async (req, res) => {
  const parsed = z.object({ email: z.string().email() }).safeParse(req.body)
  if (!parsed.success) return res.status(400).json({ message: 'A valid email is required.' })
  const token = crypto.randomBytes(32).toString('hex')
  await prisma.passwordResetToken.create({ data: { email: parsed.data.email.toLowerCase(), tokenHash: crypto.createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 30 * 60 * 1000) } })
  res.json({ message: 'If the account exists, password reset instructions will be sent.', developmentToken: process.env.NODE_ENV === 'production' ? undefined : token })
})

app.get('/api/auth/me', authenticate, (req, res) => {
  res.json({ user: { id: req.user.id, email: req.user.email, role: req.user.role, student: req.user.student, institution: req.user.institutionUser?.institution, employer: req.user.employer } })
})

app.get('/api/admin/pending', authenticate, authorize('ADMIN'), async (_, res) => {
  const institutions = await prisma.institution.findMany({ where: { status: 'PENDING' } })
  const employers = await prisma.employer.findMany({ where: { status: 'PENDING' } })
  res.json({ institutions, employers })
})

app.post('/api/admin/institutions/:id/:decision', authenticate, authorize('ADMIN'), async (req, res) => {
  const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED'
  const institution = await prisma.institution.update({ where: { id: req.params.id }, data: { status }, include: { users: { include: { user: true } } } })
  await Promise.all(institution.users.map(item => prisma.user.update({ where: { id: item.userId }, data: { status: status === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED' } })))
  await audit(req.user.id, `INSTITUTION_${status}`, 'Institution', institution.id, req)
  res.json({ institution })
})

app.post('/api/admin/employers/:id/:decision', authenticate, authorize('ADMIN'), async (req, res) => {
  const status = req.params.decision === 'approve' ? 'APPROVED' : 'REJECTED'
  const employer = await prisma.employer.update({ where: { id: req.params.id }, data: { status }, include: { user: true } })
  await prisma.user.update({ where: { id: employer.userId }, data: { status: status === 'APPROVED' ? 'ACTIVE' : 'SUSPENDED' } })
  await audit(req.user.id, `EMPLOYER_${status}`, 'Employer', employer.id, req)
  res.json({ employer })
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

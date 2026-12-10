import assert from 'node:assert/strict'
import 'dotenv/config'
import argon2 from 'argon2'
import pg from 'pg'
import { PrismaClient } from '@prisma/client'
import { PrismaPg } from '@prisma/adapter-pg'
import { counties, getConstituencies, getWards } from '../shared/kenya-geo.js'

const apiBase = process.env.SMOKE_API_URL || `http://localhost:${process.env.PORT || 4000}`
const password = 'Smoke-Test-Password-2026!'
const runId = `${Date.now()}`
const email = role => `smoke-${role}-${runId}@example.invalid`
const registrationNo = suffix => `SMOKE-${suffix}-${runId}`
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })
const results = []
const createdEmails = []
const institutionRegistrationNos = []
const createdStudentIds = []

async function postJson(name, path, body, expectedStatus = 201, { captureCookies = false } = {}) {
  const response = await fetch(`${apiBase}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    },
    body: JSON.stringify(body),
  })
  const responseBody = await response.text()
  let parsedBody
  try {
    parsedBody = responseBody ? JSON.parse(responseBody) : null
  } catch {
    parsedBody = responseBody
  }

  if (response.status !== expectedStatus) {
    throw new Error(`${name} failed: HTTP ${response.status}\nResponse body: ${responseBody || '<empty>'}`)
  }

  results.push({ name, status: response.status, body: parsedBody })
  if (captureCookies) {
    const setCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [response.headers.get('set-cookie')].filter(Boolean)
    return {
      body: parsedBody,
      cookie: setCookies.map(cookie => cookie.split(';', 1)[0]).join('; '),
    }
  }
  return parsedBody
}

async function getWithSession(name, path, cookie, expectedStatus = 200) {
  const response = await fetch(`${apiBase}${path}`, {
    headers: {
      Cookie: cookie,
      Origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    },
  })
  const responseBody = await response.text()
  let parsedBody
  try {
    parsedBody = responseBody ? JSON.parse(responseBody) : null
  } catch {
    parsedBody = responseBody
  }
  if (response.status !== expectedStatus) {
    throw new Error(`${name} failed: HTTP ${response.status}\nResponse body: ${responseBody || '<empty>'}`)
  }
  results.push({ name, status: response.status, body: parsedBody })
  return parsedBody
}

async function postWithSession(name, path, body, cookie, expectedStatus) {
  const response = await fetch(`${apiBase}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: cookie,
      Origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    },
    body: JSON.stringify(body),
  })
  const responseBody = await response.text()
  let parsedBody
  try {
    parsedBody = responseBody ? JSON.parse(responseBody) : null
  } catch {
    parsedBody = responseBody
  }
  if (response.status !== expectedStatus) {
    throw new Error(`${name} failed: HTTP ${response.status}\nResponse body: ${responseBody || '<empty>'}`)
  }
  results.push({ name, status: response.status, body: parsedBody })
  return parsedBody
}

async function registerTestInstitution(name, institutionEmail, location) {
  const registrationNoValue = registrationNo(name)
  institutionRegistrationNos.push(registrationNoValue)
  await postJson('institution registration', '/api/auth/register/institution', {
    institutionName: `Smoke Test ${name} Academy ${runId}`,
    registrationNo: registrationNoValue,
    institutionCategory: 'Primary School',
    institutionLevel: 'Primary School',
    countyCode: location.county.code,
    constituencyCode: location.subCounty.code,
    wardCode: location.ward.code,
    address: 'Kisii town',
    officialEmail: institutionEmail,
    phone: '0712345678',
    administratorName: 'Smoke Test Administrator',
    password,
    confirmPassword: password,
  })

  const institution = await prisma.institution.findUnique({
    where: { registrationNo: registrationNoValue },
    include: { users: true },
  })
  assert.ok(institution, `${name} institution registration must persist in PostgreSQL`)
  assert.equal(institution.status, 'PENDING')
  assert.ok(institution.users[0]?.userId)
  return institution
}

async function registerTestEmployer(employerEmail, suffix, location) {
  const registrationNoValue = registrationNo(suffix)
  await postJson('employer registration', '/api/auth/register/employer', {
    organizationName: `Smoke Test Employer ${suffix} ${runId}`,
    registrationNo: registrationNoValue,
    organizationType: 'Private company',
    contactName: 'Smoke Test Contact',
    officialEmail: employerEmail,
    phone: '0112345678',
    countyCode: location.county.code,
    constituencyCode: location.subCounty.code,
    wardCode: location.ward.code,
    address: 'Kisii town',
    password,
    confirmPassword: password,
  })
  const employer = await prisma.employer.findUnique({ where: { registrationNo: registrationNoValue } })
  assert.ok(employer, `Employer registration ${suffix} must persist in PostgreSQL`)
  assert.equal(employer.status, 'PENDING')
  return employer
}

async function main() {
  const county = counties.find(item => item.name === 'Kisii')
  assert.ok(county, 'Kisii must exist in the geography dataset')
  const subCounty = getConstituencies(county.code).find(item => item.name === 'Bonchari')
  assert.ok(subCounty, 'Bonchari must exist in Kisii')
  const ward = getWards(subCounty.code)[0]
  assert.ok(ward, 'Bonchari must contain at least one ward')

  const institutionEmail = email('institution')
  const secondInstitutionEmail = email('institution-secondary')
  const rejectedInstitutionEmail = email('institution-rejected')
  const studentEmail = email('student')
  const secondStudentEmail = email('student-secondary')
  const teacherEmail = email('teacher')
  const employerEmail = email('employer')
  const rejectedEmployerEmail = email('employer-rejected')
  const adminEmail = email('admin')
  createdEmails.push(
    institutionEmail,
    secondInstitutionEmail,
    rejectedInstitutionEmail,
    studentEmail,
    secondStudentEmail,
    email('invalid-gender'),
    email('invalid-location'),
    teacherEmail,
    employerEmail,
    rejectedEmployerEmail,
    adminEmail,
  )
  const location = { county, subCounty, ward }
  const institution = await registerTestInstitution('INST', institutionEmail, location)
  const secondInstitution = await registerTestInstitution('INST-OTHER', secondInstitutionEmail, location)
  const rejectedInstitution = await registerTestInstitution('REJ', rejectedInstitutionEmail, location)
  const employer = await registerTestEmployer(employerEmail, 'EMP', location)
  const rejectedEmployer = await registerTestEmployer(rejectedEmployerEmail, 'EMP-R', location)
  const pendingEmployerLogin = await postJson('pending employer login is blocked', '/api/auth/login', {
    identifier: employerEmail,
    password,
    role: 'EMPLOYER',
  }, 403)
  assert.equal(pendingEmployerLogin.message, 'This account is pending approval or unavailable.')

  const adminUser = await prisma.user.create({
    data: {
      email: adminEmail,
      passwordHash: await argon2.hash(password),
      role: 'ADMIN',
      status: 'ACTIVE',
    },
    select: { id: true, email: true, role: true, status: true },
  })
  assert.equal(adminUser.role, 'ADMIN')
  assert.equal(adminUser.status, 'ACTIVE')

  const adminLogin = await postJson('login (ADMIN)', '/api/auth/login', {
    identifier: adminEmail,
    password,
    role: 'ADMIN',
    rememberMe: false,
  }, 200, { captureCookies: true })
  assert.equal(adminLogin.body.user?.role, 'ADMIN')
  const sessions = { ADMIN: adminLogin.cookie }

  const pendingBeforeApproval = await getWithSession(
    'administrator views pending institution and employer approvals',
    '/api/admin/pending',
    sessions.ADMIN,
  )
  assert.ok(pendingBeforeApproval.institutions.some(item => item.id === institution.id))
  assert.ok(pendingBeforeApproval.institutions.some(item => item.id === secondInstitution.id))
  assert.ok(pendingBeforeApproval.institutions.some(item => item.id === rejectedInstitution.id))
  assert.ok(pendingBeforeApproval.employers.some(item => item.id === employer.id))
  assert.ok(pendingBeforeApproval.employers.some(item => item.id === rejectedEmployer.id))
  assert.ok(Array.isArray(pendingBeforeApproval.teachers))

  for (const [label, candidate] of [['first', institution], ['second', secondInstitution]]) {
    const approval = await postWithSession(
      `administrator approves ${label} test institution`,
      `/api/admin/institutions/${candidate.id}/approve`,
      {},
      sessions.ADMIN,
      200,
    )
    assert.equal(approval.institution.id, candidate.id)
    assert.equal(approval.institution.status, 'APPROVED')
  }
  const institutionRejection = await postWithSession(
    'administrator rejects pending institution',
    `/api/admin/institutions/${rejectedInstitution.id}/reject`,
    {},
    sessions.ADMIN,
    200,
  )
  assert.equal(institutionRejection.institution.status, 'REJECTED')
  assert.equal(institutionRejection.institution.users[0].user.status, 'SUSPENDED')
  assert.equal('passwordHash' in institutionRejection.institution.users[0].user, false)
  assert.equal('refreshToken' in institutionRejection.institution.users[0].user, false)
  const approvalAudit = await prisma.auditLog.findFirst({
    where: { actorId: adminUser.id, action: 'INSTITUTION_APPROVED', entityId: institution.id },
    select: { id: true },
  })
  assert.ok(approvalAudit, 'Administrator institution approvals must be audited')
  assert.ok(await prisma.auditLog.findFirst({
    where: { actorId: adminUser.id, action: 'INSTITUTION_REJECTED', entityId: rejectedInstitution.id },
    select: { id: true },
  }))
  const employerApproval = await postWithSession(
    'administrator approves pending employer',
    `/api/admin/employers/${employer.id}/approve`,
    {},
    sessions.ADMIN,
    200,
  )
  assert.equal(employerApproval.employer.status, 'APPROVED')
  assert.ok(await prisma.auditLog.findFirst({
    where: { actorId: adminUser.id, action: 'EMPLOYER_APPROVED', entityId: employer.id },
    select: { id: true },
  }))
  const employerRejection = await postWithSession(
    'administrator rejects pending employer',
    `/api/admin/employers/${rejectedEmployer.id}/reject`,
    {},
    sessions.ADMIN,
    200,
  )
  assert.equal(employerRejection.employer.status, 'REJECTED')
  assert.equal(employerRejection.employer.user.status, 'SUSPENDED')
  assert.equal('passwordHash' in employerRejection.employer.user, false)
  assert.equal('refreshToken' in employerRejection.employer.user, false)
  assert.ok(await prisma.auditLog.findFirst({
    where: { actorId: adminUser.id, action: 'EMPLOYER_REJECTED', entityId: rejectedEmployer.id },
    select: { id: true },
  }))
  const rejectedEmployerLogin = await postJson('rejected employer login is blocked', '/api/auth/login', {
    identifier: rejectedEmployerEmail,
    password,
    role: 'EMPLOYER',
  }, 403)
  assert.equal(rejectedEmployerLogin.message, 'This account is pending approval or unavailable.')
  const managedInstitutions = await getWithSession(
    'administrator institution management list',
    '/api/admin/institutions',
    sessions.ADMIN,
  )
  assert.ok(managedInstitutions.institutions.some(item => item.id === institution.id && item.status === 'APPROVED'))
  assert.ok(managedInstitutions.institutions.some(item => item.id === rejectedInstitution.id && item.status === 'REJECTED'))
  const managedEmployers = await getWithSession(
    'administrator employer management list',
    '/api/admin/employers',
    sessions.ADMIN,
  )
  assert.ok(managedEmployers.employers.some(item => item.id === employer.id && item.status === 'APPROVED'))
  assert.ok(managedEmployers.employers.some(item => item.id === rejectedEmployer.id && item.status === 'REJECTED'))

  const studentBody = {
    fullName: 'Smoke Test Student',
    nationalId: `ST${runId}`,
    dateOfBirth: '2000-04-12',
    gender: 'Female',
    email: studentEmail,
    phone: '0712345678',
    countyCode: county.code,
    constituencyCode: subCounty.code,
    wardCode: ward.code,
    locality: 'Kisii town',
    currentLevel: 'Senior School',
    currentInstitutionId: institution.id,
    password,
    confirmPassword: password,
  }

  const studentResponse = await postJson('student registration', '/api/auth/register/student', studentBody)
  const student = await prisma.student.findUnique({ where: { nein: studentResponse.nein } })
  assert.ok(student, 'Student registration must persist in PostgreSQL')
  assert.equal((await prisma.user.findUnique({ where: { id: student.userId } })).status, 'ACTIVE')
  createdStudentIds.push(student.id)

  const secondStudentBody = {
    ...studentBody,
    fullName: 'Smoke Test Other Student',
    nationalId: `OT${runId}`,
    email: secondStudentEmail,
    currentInstitutionId: secondInstitution.id,
  }
  const secondStudentResponse = await postJson('second institution student registration', '/api/auth/register/student', secondStudentBody)
  const secondStudent = await prisma.student.findUnique({ where: { nein: secondStudentResponse.nein } })
  assert.ok(secondStudent, 'Second student registration must persist in PostgreSQL')
  createdStudentIds.push(secondStudent.id)

  const invalidGender = await postJson(
    'invalid gender validation',
    '/api/auth/register/student',
    { ...studentBody, email: email('invalid-gender'), nationalId: `G${runId}`, gender: 'Other' },
    400,
  )
  assert.deepEqual(invalidGender.issues?.fieldErrors?.gender, ['Select Male or Female.'])

  const invalidLocation = await postJson(
    'invalid location validation',
    '/api/auth/register/student',
    { ...studentBody, email: email('invalid-location'), nationalId: `L${runId}`, countyCode: 1 },
    400,
  )
  assert.deepEqual(invalidLocation.issues?.fieldErrors?.wardCode, [
    'Select a ward that belongs to the selected constituency and county.',
  ])

  await postJson('teacher registration', '/api/auth/register/teacher', {
    fullName: 'Smoke Test Teacher',
    email: teacherEmail,
    phone: '0712345678',
    institutionId: institution.id,
    countyCode: county.code,
    constituencyCode: subCounty.code,
    wardCode: ward.code,
    locality: 'Kisii town',
    password,
    confirmPassword: password,
  })

  const teacher = await prisma.teacher.findFirst({ where: { user: { email: teacherEmail } } })
  assert.ok(teacher, 'Teacher registration must persist in PostgreSQL')
  assert.equal(teacher.userId ? (await prisma.user.findUnique({ where: { id: teacher.userId } })).status : null, 'PENDING')
  const pendingAfterRegistrations = await getWithSession(
    'administrator can view institution-managed pending teacher approvals',
    '/api/admin/pending',
    sessions.ADMIN,
  )
  assert.ok(pendingAfterRegistrations.teachers.some(item => item.id === teacher.id))
  assert.ok(pendingAfterRegistrations.institutions.every(item => item.id !== rejectedInstitution.id))

  const institutionLogin = await postJson('login (INSTITUTION)', '/api/auth/login', {
    identifier: institutionEmail,
    password,
    role: 'INSTITUTION',
    rememberMe: false,
  }, 200, { captureCookies: true })
  const secondInstitutionLogin = await postJson('login (second INSTITUTION)', '/api/auth/login', {
    identifier: secondInstitutionEmail,
    password,
    role: 'INSTITUTION',
    rememberMe: false,
  }, 200, { captureCookies: true })
  sessions.INSTITUTION = institutionLogin.cookie
  sessions.INSTITUTION_SECONDARY = secondInstitutionLogin.cookie

  await postWithSession(
    'different institution cannot approve teacher',
    `/api/institution/teachers/${teacher.id}/approve`,
    {},
    sessions.INSTITUTION_SECONDARY,
    403,
  )
  await postWithSession(
    'unknown teacher ID returns 404',
    '/api/institution/teachers/not-a-real-teacher/approve',
    {},
    sessions.INSTITUTION,
    404,
  )
  await postWithSession(
    'administrator cannot bypass institution-scoped teacher approval',
    `/api/institution/teachers/${teacher.id}/approve`,
    {},
    sessions.ADMIN,
    403,
  )
  const teacherApproval = await postWithSession(
    'own institution approves pending teacher',
    `/api/institution/teachers/${teacher.id}/approve`,
    {},
    sessions.INSTITUTION,
    200,
  )
  assert.equal(teacherApproval.teacher.status, 'ACTIVE')
  assert.equal((await prisma.user.findUnique({ where: { id: teacher.userId } })).status, 'ACTIVE')
  assert.ok(await prisma.auditLog.findFirst({
    where: { action: 'TEACHER_ACTIVE', entityId: teacher.id },
    select: { id: true },
  }))

  for (const [role, identifier] of [
    ['STUDENT', studentEmail],
    ['TEACHER', teacherEmail],
    ['EMPLOYER', employerEmail],
  ]) {
    const login = await postJson(`login (${role})`, '/api/auth/login', {
      identifier,
      password,
      role,
      rememberMe: false,
    }, 200, { captureCookies: true })
    assert.equal(login.body.user?.role, role, `Login should authenticate the ${role} account`)
    assert.ok(login.cookie.includes('elimu_access='), `Login should establish an authenticated ${role} session`)
    sessions[role] = login.cookie
  }

  for (const [sessionKey, cookie] of Object.entries(sessions)) {
    const role = sessionKey === 'INSTITUTION_SECONDARY' ? 'INSTITUTION' : sessionKey
    const session = await getWithSession(`session identity (${sessionKey})`, '/api/auth/me', cookie)
    assert.equal(session.user?.role, role, `/api/auth/me should return the ${role} role`)
    if (role === 'ADMIN') {
      const pending = await getWithSession('administrator pending-management permission', '/api/admin/pending', cookie)
      assert.ok(Array.isArray(pending.institutions) && Array.isArray(pending.employers) && Array.isArray(pending.teachers))
      const adminStudents = await getWithSession('administrator learner oversight permission', '/api/admin/students', cookie)
      assert.ok(adminStudents.students.some(item => item.id === student.id))
    } else if (role === 'TEACHER') {
      assert.equal(session.user.teacher.id, teacher.id)
      assert.equal(session.user.teacher.institutionId, institution.id)
    } else {
      await getWithSession(`admin route denied (${role})`, '/api/admin/pending', cookie, 403)
    }
  }

  const studentProfile = await getWithSession(
    'student self-profile permission',
    `/api/student/profile?studentId=${encodeURIComponent(secondStudent.id)}`,
    sessions.STUDENT,
  )
  assert.equal(studentProfile.student.id, student.id)
  assert.notEqual(studentProfile.student.id, secondStudent.id)

  const institutionStudents = await getWithSession(
    'institution own-student directory permission',
    '/api/institution/students',
    sessions.INSTITUTION,
  )
  assert.ok(institutionStudents.students.some(item => item.id === student.id))
  assert.ok(institutionStudents.students.every(item => item.currentInstitutionId === institution.id))
  assert.ok(institutionStudents.students.every(item => item.id !== secondStudent.id))
  const secondInstitutionStudents = await getWithSession(
    'second institution sees only its own student directory',
    '/api/institution/students',
    sessions.INSTITUTION_SECONDARY,
  )
  assert.ok(secondInstitutionStudents.students.some(item => item.id === secondStudent.id))
  assert.ok(secondInstitutionStudents.students.every(item => item.currentInstitutionId === secondInstitution.id))
  assert.ok(secondInstitutionStudents.students.every(item => item.id !== student.id))

  await getWithSession('student route denied to institution', '/api/student/profile', sessions.INSTITUTION, 403)
  await getWithSession('institution route denied to student', '/api/institution/students', sessions.STUDENT, 403)
  await getWithSession('student route denied to teacher', '/api/student/profile', sessions.TEACHER, 403)
  await getWithSession('institution route denied to teacher', '/api/institution/students', sessions.TEACHER, 403)
  await getWithSession('student route denied to employer', '/api/student/profile', sessions.EMPLOYER, 403)
  await getWithSession('institution route denied to employer', '/api/institution/students', sessions.EMPLOYER, 403)

  await postWithSession(
    'institution record creation denied for another institution student',
    '/api/institution/academic-records',
    { studentNein: secondStudent.nein, title: 'Unauthorized record', level: 'Senior School', year: 2026 },
    sessions.INSTITUTION,
    403,
  )
  const ownAcademicRecord = await postWithSession(
    'institution record creation for own student',
    '/api/institution/academic-records',
    {
      studentNein: student.nein,
      title: 'Mathematics Term 2',
      subject: 'Mathematics',
      level: 'Senior School',
      grade: 'A-',
      performance: '87%',
      year: 2026,
    },
    sessions.INSTITUTION,
    201,
  )
  assert.equal(ownAcademicRecord.record.studentId, student.id)
  const persistedRecord = await prisma.academicRecord.findUnique({ where: { id: ownAcademicRecord.record.id } })
  assert.equal(persistedRecord?.institutionId, institution.id)
  assert.equal(persistedRecord?.year, 2026)
  assert.equal(persistedRecord?.grade, 'A-')
  assert.equal(persistedRecord?.subject, 'Mathematics')
  assert.equal(persistedRecord?.performance, '87%')
  assert.ok(await prisma.auditLog.findFirst({
    where: { actorId: (await prisma.user.findUnique({ where: { email: institutionEmail }, select: { id: true } })).id, action: 'ACADEMIC_RECORD_SUBMITTED', entityId: persistedRecord.id },
    select: { id: true },
  }))

  const invalidAcademicYear = await postWithSession(
    'institution record rejects an invalid academic year',
    '/api/institution/academic-records',
    { studentNein: student.nein, title: 'Future record', level: 'Senior School', year: 0 },
    sessions.INSTITUTION,
    400,
  )
  assert.equal(invalidAcademicYear.issues[0].field, 'year')
  await postWithSession(
    'institution record rejects an unknown student',
    '/api/institution/academic-records',
    { studentNein: `NOT-FOUND-${runId}`, title: 'Unknown record', level: 'Senior School', year: 2026 },
    sessions.INSTITUTION,
    404,
  )
  await postWithSession(
    'student cannot create institution academic records',
    '/api/institution/academic-records',
    { studentNein: student.nein, title: 'Unauthorized record', level: 'Senior School', year: 2026 },
    sessions.STUDENT,
    403,
  )
  const studentHistory = await getWithSession(
    'student views only own academic history',
    `/api/student/academic-records?studentId=${encodeURIComponent(secondStudent.id)}`,
    sessions.STUDENT,
  )
  assert.ok(studentHistory.records.some(item => item.id === persistedRecord.id))
  assert.ok(studentHistory.records.every(item => item.studentId === student.id))
  const adminAcademicRecords = await getWithSession(
    'administrator inspects academic records',
    '/api/admin/academic-records',
    sessions.ADMIN,
  )
  assert.ok(adminAcademicRecords.records.some(item =>
    item.id === persistedRecord.id
    && item.student.id === student.id
    && item.institution.id === institution.id
    && item.subject === 'Mathematics'
    && item.performance === '87%',
  ))
  const adminAudit = await getWithSession('administrator inspects audit logs', '/api/admin/audit', sessions.ADMIN)
  assert.ok(adminAudit.logs.some(log => log.action === 'ACADEMIC_RECORD_SUBMITTED' && log.entityId === persistedRecord.id))

  const employerCheck = await postWithSession(
    'employer verification of existing student',
    '/api/employer/verification-request',
    { studentNein: student.nein },
    sessions.EMPLOYER,
    201,
  )
  assert.equal(employerCheck.request.studentId, student.id)
  assert.equal(employerCheck.request.employerId, employer.id)
  assert.equal(employerCheck.request.status, 'PENDING_CONSENT')
  assert.equal('student' in employerCheck.request, false)
  assert.equal('fullName' in employerCheck.request, false)
  const consent = await prisma.consentRecord.findFirst({ where: { requestId: employerCheck.request.id } })
  assert.equal(consent?.studentId, student.id)
  assert.equal(consent?.granted, false)
  const verificationAudit = await prisma.auditLog.findFirst({
    where: {
      actorId: employer.userId,
      action: 'VERIFICATION_REQUEST_CREATED',
      entityId: employerCheck.request.id,
    },
    select: { id: true },
  })
  assert.ok(verificationAudit, 'Successful employer requests must be audited')

  const duplicateVerification = await postWithSession(
    'duplicate employer verification is rejected',
    '/api/employer/verification-request',
    { studentNein: student.nein },
    sessions.EMPLOYER,
    409,
  )
  assert.equal(duplicateVerification.message, 'An equivalent verification request is already pending.')
  assert.equal(await prisma.verificationRequest.count({
    where: { employerId: employer.id, studentId: student.id, status: 'PENDING_CONSENT' },
  }), 1)

  const certificate = await prisma.certificate.create({
    data: {
      studentId: student.id,
      institutionId: institution.id,
      qualification: 'Smoke-test certificate',
      verificationRef: `SMOKE-CERT-${runId}`,
      issuedAt: new Date(),
      status: 'APPROVED',
    },
  })
  const credentialVerification = await postWithSession(
    'employer requests verification for an existing credential',
    '/api/employer/verification-request',
    { studentNein: student.nein, credentialId: certificate.verificationRef },
    sessions.EMPLOYER,
    201,
  )
  assert.equal(credentialVerification.request.credentialId, certificate.verificationRef)
  assert.ok(await prisma.consentRecord.findFirst({
    where: { requestId: credentialVerification.request.id, studentId: student.id, granted: false },
    select: { id: true },
  }))
  await postWithSession(
    'duplicate credential verification is rejected',
    '/api/employer/verification-request',
    { studentNein: student.nein, credentialId: certificate.verificationRef },
    sessions.EMPLOYER,
    409,
  )

  const missingStudentIdentity = await postWithSession(
    'employer verification requires student NEIN',
    '/api/employer/verification-request',
    { studentNein: '' },
    sessions.EMPLOYER,
    400,
  )
  assert.equal(missingStudentIdentity.message, 'Invalid verification request.')
  assert.deepEqual(missingStudentIdentity.issues, [{ field: 'studentNein', message: 'Student NEIN is required.' }])

  await postWithSession(
    'employer verification rejects unknown NEIN',
    '/api/employer/verification-request',
    { studentNein: `NOT-FOUND-${runId}` },
    sessions.EMPLOYER,
    404,
  )
  await postWithSession(
    'employer verification rejects an unknown credential',
    '/api/employer/verification-request',
    { studentNein: student.nein, credentialId: `NOT-FOUND-${runId}` },
    sessions.EMPLOYER,
    404,
  )

  for (const role of ['INSTITUTION', 'STUDENT', 'TEACHER']) {
    await postWithSession(
      `employer route denied (${role})`,
      '/api/employer/verification-request',
      { studentNein: `NOT-FOUND-${runId}` },
      sessions[role],
      403,
    )
  }

  for (const result of results) {
    console.log(`PASS ${result.name}: HTTP ${result.status}`)
    if (result.status >= 400) console.log(`  ${JSON.stringify(result.body)}`)
  }
}

try {
  await main()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
} finally {
  if (createdEmails.length) {
    try {
      const testUsers = await prisma.user.findMany({
        where: { email: { in: createdEmails } },
        select: { id: true },
      })
      const testEmployers = await prisma.employer.findMany({
        where: { user: { email: email('employer') } },
        select: { id: true },
      })
      const verificationRequests = await prisma.verificationRequest.findMany({
        where: { employerId: { in: testEmployers.map(item => item.id) } },
        select: { id: true },
      })
      await prisma.consentRecord.deleteMany({
        where: { requestId: { in: verificationRequests.map(item => item.id) } },
      })
      await prisma.verificationRequest.deleteMany({
        where: { id: { in: verificationRequests.map(item => item.id) } },
      })
      await prisma.academicRecord.deleteMany({ where: { studentId: { in: createdStudentIds } } })
      await prisma.certificate.deleteMany({ where: { studentId: { in: createdStudentIds } } })
      await prisma.institution.deleteMany({ where: { registrationNo: { in: institutionRegistrationNos } } })
      await prisma.auditLog.deleteMany({ where: { actorId: { in: testUsers.map(item => item.id) } } })
      await prisma.user.deleteMany({ where: { email: { in: createdEmails } } })
    } catch (error) {
      console.error(`Smoke-test cleanup failed: ${error instanceof Error ? error.message : String(error)}`)
      process.exitCode = 1
    }
  }
  await prisma.$disconnect()
  await pool.end()
}

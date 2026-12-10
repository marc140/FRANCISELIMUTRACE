import assert from 'node:assert/strict'
import test from 'node:test'
import {
  dateOfBirthSchema,
  genderSchema,
  kenyanPhoneSchema,
  normalizeKenyanPhone,
  passwordSchema,
  personNameSchema,
  studentRegistrationSchema,
  employerRegistrationSchema,
  institutionRegistrationSchema,
  isMinorOnDate,
  teacherRegistrationSchema,
} from './registration-validation.js'
import { counties, constituencies, getConstituencies, getWards } from './kenya-geo.js'

test('gender accepts only Male and Female', () => {
  assert.equal(genderSchema.safeParse('Male').success, true)
  assert.equal(genderSchema.safeParse('Female').success, true)
  assert.equal(genderSchema.safeParse('Other').success, false)
  assert.equal(genderSchema.safeParse('male').success, false)
})

test('Kenyan mobile numbers validate and normalize to +254 format', () => {
  for (const [input, expected] of [
    ['0712345678', '+254712345678'],
    ['0112345678', '+254112345678'],
    ['+254712345678', '+254712345678'],
    ['+254112345678', '+254112345678'],
    ['0712 345 678', '+254712345678'],
  ]) {
    assert.equal(normalizeKenyanPhone(input), expected)
    assert.equal(kenyanPhoneSchema.parse(input), expected)
  }
  assert.equal(kenyanPhoneSchema.safeParse('071234567').success, false)
  assert.equal(kenyanPhoneSchema.safeParse('07123abc78').success, false)
})

test('names, dates, and passwords reject malformed or unsafe values', () => {
  assert.equal(personNameSchema.safeParse("Amina O'Neil-Kamau").success, true)
  assert.equal(personNameSchema.safeParse('Amina 4').success, false)
  assert.equal(dateOfBirthSchema.safeParse('2020-02-29').success, true)
  assert.equal(dateOfBirthSchema.safeParse('2023-02-29').success, false)
  assert.equal(dateOfBirthSchema.safeParse('2999-01-01').success, false)
  assert.equal(passwordSchema.safeParse('password1').success, false)
  assert.equal(passwordSchema.safeParse('A-reasonably-strong-password!').success, true)
  assert.equal(isMinorOnDate('2015-01-01'), true)
  assert.equal(isMinorOnDate('1990-01-01'), false)
})

test('student validation checks all county/constituency/ward combinations', () => {
  const invalid = []
  for (const county of counties) {
    for (const constituency of getConstituencies(county.code)) {
      for (const ward of getWards(constituency.code)) {
        const valid = studentRegistrationSchema.safeParse({
          fullName: 'Amina Njeri',
          nationalId: '12345678',
          dateOfBirth: '2005-04-12',
          gender: 'Female',
          email: 'AMINA@example.com',
          phone: '0712345678',
          countyCode: String(county.code),
          constituencyCode: String(constituency.code),
          wardCode: String(ward.code),
          locality: '',
          currentLevel: 'Senior School',
          currentInstitutionId: 'approved-institution',
          password: 'A-reasonably-strong-password!',
          confirmPassword: 'A-reasonably-strong-password!',
        })
        if (!valid.success) invalid.push({ county: county.name, constituency: constituency.name, ward: ward.name })
      }
    }
  }

  assert.deepEqual(invalid, [])
})

test('student registration rejects cross-county wards and unconfirmed passwords', () => {
  const county = counties.find(item => item.name === 'Kisii')
  const otherCounty = counties.find(item => item.name === 'Mombasa')
  const constituency = getConstituencies(county.code)[0]
  const ward = getWards(constituency.code)[0]
  const form = {
    fullName: 'Amina Njeri',
    nationalId: '12345678',
    dateOfBirth: '2005-04-12',
    gender: 'Female',
    email: 'amina@example.com',
    phone: '0712345678',
    countyCode: county.code,
    constituencyCode: constituency.code,
    wardCode: ward.code,
    currentLevel: 'Senior School',
    currentInstitutionId: 'approved-institution',
    password: 'A-reasonably-strong-password!',
    confirmPassword: 'A-reasonably-strong-password!',
  }

  assert.equal(studentRegistrationSchema.safeParse({ ...form, countyCode: otherCounty.code }).success, false)
  assert.equal(studentRegistrationSchema.safeParse({ ...form, confirmPassword: 'different-password' }).success, false)
  assert.ok(constituencies.some(item => item.code === constituency.code))
})

test('all registration workflows share strict location and password validation', () => {
  const county = counties.find(item => item.name === 'Kisii')
  const constituency = getConstituencies(county.code)[0]
  const ward = getWards(constituency.code)[0]
  const common = {
    countyCode: county.code,
    constituencyCode: constituency.code,
    wardCode: ward.code,
    password: 'A-reasonably-strong-password!',
    confirmPassword: 'A-reasonably-strong-password!',
  }

  const institution = institutionRegistrationSchema.safeParse({
    ...common,
    institutionName: 'Kisii Academy',
    registrationNo: 'EDU-12345',
    institutionCategory: 'Primary School',
    institutionLevel: 'Primary School',
    address: 'Kisii town',
    officialEmail: 'ADMIN@EXAMPLE.KE',
    phone: '0112345678',
    administratorName: 'Amina Njeri',
  })
  assert.equal(institution.success, true)
  if (institution.success) assert.equal(institution.data.officialEmail, 'admin@example.ke')

  const employer = employerRegistrationSchema.safeParse({
    ...common,
    organizationName: 'Education Partners Ltd',
    registrationNo: 'ORG-12345',
    organizationType: 'Private company',
    contactName: 'Amina Njeri',
    officialEmail: 'contact@example.ke',
    phone: '+254712345678',
    address: 'Kisii town',
  })
  assert.equal(employer.success, true)

  const teacher = teacherRegistrationSchema.safeParse({
    ...common,
    fullName: 'Amina Njeri',
    email: 'teacher@example.ke',
    phone: '0712345678',
    institutionId: 'approved-institution',
  })
  assert.equal(teacher.success, true)
  assert.equal(institutionRegistrationSchema.safeParse({
    ...common,
    institutionName: 'Kisii Academy',
    registrationNo: 'EDU-12345',
    institutionCategory: 'Primary School',
    institutionLevel: 'University',
    address: 'Kisii town',
    officialEmail: 'admin@example.ke',
    phone: '0712345678',
    administratorName: 'Amina Njeri',
  }).success, false)
})

test('minor learner registration requires self-attested guardian contact and consent', () => {
  const county = counties.find(item => item.name === 'Kisii')
  const constituency = getConstituencies(county.code)[0]
  const ward = getWards(constituency.code)[0]
  const form = {
    fullName: 'Amina Njeri',
    nationalId: '12345678',
    dateOfBirth: '2015-04-12',
    gender: 'Female',
    email: 'amina@example.com',
    phone: '0712345678',
    countyCode: county.code,
    constituencyCode: constituency.code,
    wardCode: ward.code,
    currentLevel: 'Primary',
    currentInstitutionId: 'approved-institution',
    password: 'A-reasonably-strong-password!',
    confirmPassword: 'A-reasonably-strong-password!',
  }

  assert.equal(studentRegistrationSchema.safeParse(form).success, false)
  assert.equal(studentRegistrationSchema.safeParse({
    ...form,
    guardianName: 'Grace Njeri',
    guardianEmail: 'grace@example.com',
    guardianPhone: '0712345678',
    guardianConsent: true,
  }).success, true)
})

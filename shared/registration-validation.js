import { z } from 'zod'
import { getValidLocation } from './kenya-geo.js'

const personNamePattern = /^[\p{L}\p{M}][\p{L}\p{M}\s.'’-]*$/u
const organizationNamePattern = /^[\p{L}\p{M}0-9][\p{L}\p{M}0-9\s&.,'’()-/]*$/u
const localityPattern = /^[\p{L}\p{M}0-9][\p{L}\p{M}0-9\s.,'’()/-]*$/u
const phonePattern = /^\+254[17]\d{8}$/
const commonPasswords = new Set([
  'password',
  'password1',
  'passw0rd',
  'qwerty123',
  '12345678',
  '123456789',
  'letmein',
  'welcome1',
  'admin123',
])

export function normalizeKenyanPhone(value) {
  const compact = value.trim().replace(/[\s()-]/g, '')
  if (/^0[17]\d{8}$/.test(compact)) return `+254${compact.slice(1)}`
  return compact
}

export const personNameSchema = z.string()
  .trim()
  .min(2, 'Enter at least 2 characters.')
  .max(100, 'Names must be 100 characters or fewer.')
  .regex(personNamePattern, 'Use letters, spaces, apostrophes, or hyphens only.')

export const organizationNameSchema = z.string()
  .trim()
  .min(2, 'Enter at least 2 characters.')
  .max(120, 'Names must be 120 characters or fewer.')
  .regex(organizationNamePattern, 'The organization name contains unsupported characters.')

export const emailAddressSchema = z.string()
  .trim()
  .max(254)
  .email('Enter a valid email address.')
  .transform(value => value.toLowerCase())

export const kenyanPhoneSchema = z.string()
  .trim()
  .min(9)
  .max(20)
  .transform(normalizeKenyanPhone)
  .pipe(z.string().regex(phonePattern, 'Enter a valid Kenyan mobile number, such as 0712345678 or +254712345678.'))

export const passwordSchema = z.string()
  .min(8, 'Passwords must be at least 8 characters.')
  .max(128, 'Passwords must be 128 characters or fewer.')
  .refine(value => !commonPasswords.has(value.toLowerCase()), 'Choose a less common password.')
  .refine(value => !/(.)\1{6,}/.test(value), 'Avoid repeating the same character.')

export const dateOfBirthSchema = z.iso.date()
  .refine(value => new Date(`${value}T00:00:00.000Z`) <= new Date(), 'Date of birth cannot be in the future.')

export const genderSchema = z.enum(['Male', 'Female'], {
  error: 'Select Male or Female.',
})

export const currentLevelSchema = z.enum([
  'ECDE',
  'Primary',
  'Junior School',
  'Senior School',
  'TVET',
  'College',
  'University',
])

export const institutionCategorySchema = z.enum([
  'ECDE Centre',
  'Primary School',
  'Junior School',
  'Senior School',
  'TVET Institution',
  'College',
  'University',
])

export const employerTypeSchema = z.enum([
  'Private company',
  'Public sector',
  'Non-profit organization',
  'Recruitment agency',
  'Other',
])

const optionalIdentityNumber = z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().trim().min(5).max(30).regex(/^[A-Za-z0-9/-]+$/).optional(),
)

const optionalLocality = z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  z.string().trim().max(100).regex(localityPattern, 'Use letters, numbers, spaces, and common locality punctuation only.').optional(),
)

const optionalGuardianName = z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  personNameSchema.optional(),
)

const optionalGuardianEmail = z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  emailAddressSchema.optional(),
)

const optionalGuardianPhone = z.preprocess(
  value => typeof value === 'string' && !value.trim() ? undefined : value,
  kenyanPhoneSchema.optional(),
)

const addressSchema = z.string()
  .trim()
  .min(3, 'Enter a physical address.')
  .max(160, 'Address must be 160 characters or fewer.')
  .regex(localityPattern, 'The address contains unsupported characters.')

const locationFields = {
  countyCode: z.coerce.number().int().positive(),
  constituencyCode: z.coerce.number().int().positive(),
  wardCode: z.coerce.number().int().positive(),
  locality: optionalLocality,
}

function withValidLocation(schema) {
  return schema.superRefine((value, context) => {
    if (!getValidLocation(value)) {
      context.addIssue({
        code: 'custom',
        path: ['wardCode'],
        message: 'Select a ward that belongs to the selected constituency and county.',
      })
    }
  })
}

function withPasswordConfirmation(schema) {
  return schema.refine(value => value.password === value.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match.',
  })
}

export function isMinorOnDate(dateOfBirth) {
  const [year, month, day] = dateOfBirth.split('-').map(Number)
  const today = new Date()
  let age = today.getFullYear() - year
  if (today.getMonth() + 1 < month || (today.getMonth() + 1 === month && today.getDate() < day)) age -= 1
  return age < 18
}

export const studentRegistrationSchema = withPasswordConfirmation(withValidLocation(z.object({
  fullName: personNameSchema,
  nationalId: optionalIdentityNumber,
  birthCertificateNo: optionalIdentityNumber,
  dateOfBirth: dateOfBirthSchema,
  gender: genderSchema,
  email: emailAddressSchema,
  phone: kenyanPhoneSchema,
  ...locationFields,
  currentLevel: currentLevelSchema,
  currentInstitutionId: z.string().trim().min(1, 'Select your current institution.'),
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
  guardianName: optionalGuardianName,
  guardianEmail: optionalGuardianEmail,
  guardianPhone: optionalGuardianPhone,
  guardianConsent: z.boolean().optional(),
}).superRefine((value, context) => {
  if (!value.nationalId && !value.birthCertificateNo) {
    context.addIssue({ code: 'custom', path: ['nationalId'], message: 'Provide a National ID or birth certificate number.' })
  }
  if (isMinorOnDate(value.dateOfBirth)) {
    if (!value.guardianName || !value.guardianEmail || !value.guardianPhone || value.guardianConsent !== true) {
      context.addIssue({
        code: 'custom',
        path: ['guardianConsent'],
        message: 'Learners under 18 need guardian contact details and recorded guardian consent.',
      })
    }
  }
})))

export const institutionRegistrationSchema = withPasswordConfirmation(withValidLocation(z.object({
  institutionName: organizationNameSchema,
  registrationNo: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9/-]+$/, 'Use letters, numbers, slashes, or hyphens only.'),
  institutionCategory: institutionCategorySchema,
  institutionLevel: institutionCategorySchema,
  countyCode: locationFields.countyCode,
  constituencyCode: locationFields.constituencyCode,
  wardCode: locationFields.wardCode,
  locality: optionalLocality,
  address: addressSchema,
  officialEmail: emailAddressSchema,
  phone: kenyanPhoneSchema,
  administratorName: personNameSchema,
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
})).refine(value => value.institutionCategory === value.institutionLevel, {
  path: ['institutionLevel'],
  message: 'Institution type and education level must match.',
}))

export const employerRegistrationSchema = withPasswordConfirmation(withValidLocation(z.object({
  organizationName: organizationNameSchema,
  registrationNo: z.string().trim().min(3).max(30).regex(/^[A-Za-z0-9/-]+$/, 'Use letters, numbers, slashes, or hyphens only.'),
  organizationType: employerTypeSchema,
  contactName: personNameSchema,
  officialEmail: emailAddressSchema,
  phone: kenyanPhoneSchema,
  ...locationFields,
  address: addressSchema,
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
})))

export const teacherRegistrationSchema = withPasswordConfirmation(withValidLocation(z.object({
  fullName: personNameSchema,
  email: emailAddressSchema,
  phone: kenyanPhoneSchema,
  institutionId: z.string().trim().min(1),
  ...locationFields,
  password: passwordSchema,
  confirmPassword: z.string().min(1, 'Confirm your password.'),
})))

export const registrationSchemas = {
  Students: studentRegistrationSchema,
  Institutions: institutionRegistrationSchema,
  Teachers: teacherRegistrationSchema,
  Employers: employerRegistrationSchema,
}

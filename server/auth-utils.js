import crypto from 'node:crypto'

export function getJwtSecrets(env = process.env, generateSecret = () => crypto.randomBytes(32).toString('hex')) {
  const accessSecret = env.JWT_SECRET
  const refreshSecret = env.JWT_REFRESH_SECRET
  const isProduction = env.NODE_ENV === 'production'
  const validProductionSecret = secret =>
    typeof secret === 'string' && secret.length >= 32 && !/replace-with/i.test(secret)

  if (isProduction && (!validProductionSecret(accessSecret) || !validProductionSecret(refreshSecret))) {
    throw new Error('Production requires distinct JWT_SECRET and JWT_REFRESH_SECRET values of at least 32 characters.')
  }

  const secrets = {
    access: accessSecret || generateSecret(),
    refresh: refreshSecret || generateSecret(),
  }

  if (secrets.access === secrets.refresh) {
    throw new Error('JWT_SECRET and JWT_REFRESH_SECRET must be different.')
  }

  return secrets
}

export function digestToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex')
}

export function tokenMatchesDigest(token, digest) {
  if (typeof token !== 'string' || typeof digest !== 'string' || !/^[a-f\d]{64}$/i.test(digest)) {
    return false
  }

  const actual = Buffer.from(digestToken(token), 'hex')
  const expected = Buffer.from(digest, 'hex')
  return crypto.timingSafeEqual(actual, expected)
}

export function authCookieOptions(isProduction, maxAge) {
  return {
    httpOnly: true,
    sameSite: isProduction ? 'none' : 'lax',
    secure: isProduction,
    path: '/',
    ...(maxAge ? { maxAge } : {}),
  }
}

export function isTrustedOrigin(requestOrigin, trustedOrigin) {
  if (typeof requestOrigin !== 'string') return false
  return Array.isArray(trustedOrigin)
    ? trustedOrigin.includes(requestOrigin)
    : requestOrigin === trustedOrigin
}

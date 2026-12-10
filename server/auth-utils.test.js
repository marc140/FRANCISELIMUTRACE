import assert from 'node:assert/strict'
import test from 'node:test'
import { authCookieOptions, digestToken, getJwtSecrets, isTrustedOrigin, tokenMatchesDigest } from './auth-utils.js'

test('production requires strong, distinct JWT secrets', () => {
  assert.throws(() => getJwtSecrets({ NODE_ENV: 'production' }), /Production requires/)
  assert.throws(() => getJwtSecrets({
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'a'.repeat(32),
  }), /must be different/)

  assert.deepEqual(getJwtSecrets({
    NODE_ENV: 'production',
    JWT_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
  }), { access: 'a'.repeat(32), refresh: 'b'.repeat(32) })
})

test('development secrets are generated separately when not configured', () => {
  let counter = 0
  const secrets = getJwtSecrets({}, () => `generated-${++counter}`)
  assert.deepEqual(secrets, { access: 'generated-1', refresh: 'generated-2' })
})

test('refresh-token digests are verifiable without storing the original token', () => {
  const digest = digestToken('refresh-token')
  assert.notEqual(digest, 'refresh-token')
  assert.equal(tokenMatchesDigest('refresh-token', digest), true)
  assert.equal(tokenMatchesDigest('another-token', digest), false)
  assert.equal(tokenMatchesDigest('refresh-token', 'invalid'), false)
})

test('production auth cookies support cross-origin HTTPS while dev cookies remain local', () => {
  assert.deepEqual(authCookieOptions(true, 60_000), {
    httpOnly: true,
    sameSite: 'none',
    secure: true,
    path: '/',
    maxAge: 60_000,
  })
  assert.deepEqual(authCookieOptions(false), {
    httpOnly: true,
    sameSite: 'lax',
    secure: false,
    path: '/',
  })
})

test('state-changing requests accept only the configured browser origin', () => {
  assert.equal(isTrustedOrigin('https://elimutrace.example', 'https://elimutrace.example'), true)
  assert.equal(isTrustedOrigin('https://attacker.example', 'https://elimutrace.example'), false)
  assert.equal(isTrustedOrigin(undefined, 'https://elimutrace.example'), false)
  assert.equal(isTrustedOrigin('https://marc140.github.io', ['https://marc140.github.io', 'http://localhost:5173']), true)
  assert.equal(isTrustedOrigin('https://attacker.example', ['https://marc140.github.io', 'http://localhost:5173']), false)
})

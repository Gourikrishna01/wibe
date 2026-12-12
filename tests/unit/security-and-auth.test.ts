import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import test from 'node:test'
import jwt from 'jsonwebtoken'
import type { NextFunction, Request, Response } from 'express'
import { parseAllowedOrigins } from '../../src/app'
import {
  buildPoolConfig,
  DbConfigError,
  isDbConfigured,
  resolveDbSslConfig,
  sanitizeDbError,
} from '../../src/config/db'
import { env } from '../../src/config/env'
import { createWibeChatClient } from '../../src/config/wibechat'
import { createRateLimiter, resetRateLimiters } from '../../src/middleware/rateLimit'
import {
  AuthConfigError,
  AuthUnauthorizedError,
  signAuthToken,
  verifyAuthToken,
} from '../../src/modules/auth/jwt'
import { hashPassword, verifyPassword } from '../../src/modules/auth/password'
import { buildIceServersForUser } from '../../src/modules/calls/call.service'
import { validateCreateUserInput } from '../../src/modules/users/user.service'

function createMockRes() {
  const headers = new Map<string, string>()
  let statusCode = 200
  let jsonBody: unknown = null

  const res = {
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), value)
    },
    status(code: number) {
      statusCode = code
      return res
    },
    json(body: unknown) {
      jsonBody = body
      return res
    },
  } as unknown as Response

  return {
    res,
    getStatus: () => statusCode,
    getBody: () => jsonBody,
    getHeader: (name: string) => headers.get(name.toLowerCase()),
  }
}

test('password hashing uses bcrypt and rejects wrong passwords', async () => {
  const plain = 'StrongPass123!'
  const hash = await hashPassword(plain)

  assert.ok(hash.startsWith('$2b$12$'))
  assert.notEqual(hash, plain)
  assert.equal(await verifyPassword(plain, hash), true)
  assert.equal(await verifyPassword('WrongPass123!', hash), false)
  assert.equal(await verifyPassword('', hash), false)
})

test('JWT signing, validation, expiration, and production secret check', () => {
  const origSecret = env.jwtSecret
  const origNodeEnv = env.nodeEnv

  try {
    env.jwtSecret = 'unit-test-super-secret-at-least-32-chars!!'
    env.nodeEnv = 'test'

    const token = signAuthToken({
      userId: '11111111-1111-4111-8111-111111111111',
      username: 'alice_test',
      email: 'alice@example.com',
    })

    const claims = verifyAuthToken(token)
    assert.equal(claims.userId, '11111111-1111-4111-8111-111111111111')
    assert.equal(claims.username, 'alice_test')
    assert.equal(claims.email, 'alice@example.com')

    assert.throws(() => verifyAuthToken(`${token}tampered`), AuthUnauthorizedError)

    const expired = jwt.sign(
      { username: 'alice_test', email: 'alice@example.com' },
      env.jwtSecret,
      { subject: '11111111-1111-4111-8111-111111111111', expiresIn: -10 },
    )
    assert.throws(() => verifyAuthToken(expired), AuthUnauthorizedError)

    env.nodeEnv = 'production'
    env.jwtSecret = 'replace-with-a-long-random-secret'
    assert.throws(
      () =>
        signAuthToken({
          userId: '11111111-1111-4111-8111-111111111111',
          username: 'alice_test',
          email: 'alice@example.com',
        }),
      AuthConfigError,
    )
  } finally {
    env.jwtSecret = origSecret
    env.nodeEnv = origNodeEnv
  }
})

test('validateCreateUserInput enforces required fields, normalization, and bounds', () => {
  const valid = validateCreateUserInput({
    fullName: '  Alice Rivera  ',
    username: '  Alice_01 ',
    email: '  ALICE@Example.com  ',
    password: 'Password123!',
  })

  assert.equal(valid.fullName, 'Alice Rivera')
  assert.equal(valid.username, 'alice_01')
  assert.equal(valid.email, 'alice@example.com')

  assert.throws(() =>
    validateCreateUserInput({
      fullName: 'Bob',
      username: 'bad name!',
      email: 'bob@example.com',
      password: 'Password123!',
    }),
  )
  assert.throws(() =>
    validateCreateUserInput({
      fullName: 'Bob',
      username: 'bob_ok',
      email: 'not-email',
      password: 'Password123!',
    }),
  )
  assert.throws(() =>
    validateCreateUserInput({
      fullName: 'Bob',
      username: 'bob_ok',
      email: 'bob@example.com',
      password: 'short',
    }),
  )
})

test('rate limiter blocks excess requests with 429 and resets cleanly', () => {
  resetRateLimiters()
  const limiter = createRateLimiter({
    windowMs: 60_000,
    max: 2,
    keyPrefix: 'unit-rl',
    message: 'Too many test attempts',
  })

  const fakeReq = Object.assign(new EventEmitter(), {
    ip: '203.0.113.10',
    socket: { remoteAddress: '203.0.113.10' },
  }) as unknown as Request

  let nextCount = 0
  const next: NextFunction = () => {
    nextCount += 1
  }

  const r1 = createMockRes()
  limiter(fakeReq, r1.res, next)
  assert.equal(nextCount, 1)
  assert.equal(r1.getHeader('ratelimit-remaining'), '1')

  const r2 = createMockRes()
  limiter(fakeReq, r2.res, next)
  assert.equal(nextCount, 2)
  assert.equal(r2.getHeader('ratelimit-remaining'), '0')

  const r3 = createMockRes()
  limiter(fakeReq, r3.res, next)
  assert.equal(nextCount, 2)
  assert.equal(r3.getStatus(), 429)
  assert.deepEqual(r3.getBody(), {
    status: 'error',
    message: 'Too many test attempts',
  })
  assert.ok(Number(r3.getHeader('retry-after')) >= 1)

  resetRateLimiters()
})

test('parseAllowedOrigins and sanitizeDbError prevent secret leakage', () => {
  assert.deepEqual(
    parseAllowedOrigins('http://localhost:5173/, https://app.example.com/, * '),
    ['http://localhost:5173', 'https://app.example.com'],
  )

  const sanitizedAuth = sanitizeDbError({ code: '28P01', message: 'secret password leak' })
  assert.equal(sanitizedAuth.code, '28P01')
  assert.equal(sanitizedAuth.message, 'Database authentication failed')

  const sanitizedTls = sanitizeDbError({
    code: 'SELF_SIGNED_CERT_IN_CHAIN',
    message: 'tls details',
  })
  assert.equal(sanitizedTls.message, 'PostgreSQL SSL certificate verification failed')

  const configErr = new DbConfigError('DB_PASSWORD is not configured in server/.env')
  assert.equal(sanitizeDbError(configErr).message, 'DB_PASSWORD is not configured in server/.env')
})

test('resolveDbSslConfig and buildPoolConfig handle Neon DATABASE_URL and local PostgreSQL', () => {
  assert.equal(
    resolveDbSslConfig({
      databaseUrl: '',
      host: 'localhost',
      sslMode: '',
      nodeEnv: 'development',
    }),
    undefined,
  )

  assert.deepEqual(
    resolveDbSslConfig({
      databaseUrl: 'postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/wibe_social_db?sslmode=require',
      host: 'localhost',
      sslMode: '',
      nodeEnv: 'production',
    }),
    { rejectUnauthorized: true },
  )

  assert.equal(
    resolveDbSslConfig({
      databaseUrl: 'postgresql://user:pass@localhost:5432/wibe_social_db',
      host: 'localhost',
      sslMode: 'false',
      nodeEnv: 'production',
    }),
    undefined,
  )

  const origUrl = env.databaseUrl
  const origSsl = env.db.sslMode
  const origEnv = env.nodeEnv
  try {
    env.databaseUrl = 'postgresql://user:pass@ep-demo.neon.tech/wibe_social_db?sslmode=require'
    env.db.sslMode = ''
    env.nodeEnv = 'production'

    const cfg = buildPoolConfig()
    assert.equal(cfg.connectionString, env.databaseUrl)
    assert.deepEqual(cfg.ssl, { rejectUnauthorized: true })
  } finally {
    env.databaseUrl = origUrl
    env.db.sslMode = origSsl
    env.nodeEnv = origEnv
  }
})

test('isDbConfigured handles DATABASE_URL and local credentials safely', () => {
  const origUrl = env.databaseUrl
  const origPw = env.db.password
  try {
    env.databaseUrl = 'postgresql://user:pass@ep-demo.neon.tech/neondb?sslmode=require'
    env.db.password = ''
    assert.equal(isDbConfigured(), true)

    env.databaseUrl = 'postgresql://user:YOUR_POSTGRES_PASSWORD@localhost:5432/wibe_social_db'
    assert.equal(isDbConfigured(), false)

    env.databaseUrl = ''
    env.db.password = ''
    assert.equal(isDbConfigured(), false)

    env.db.password = 'real-local-pw'
    assert.equal(isDbConfigured(), true)
  } finally {
    env.databaseUrl = origUrl
    env.db.password = origPw
  }
})

test('buildIceServersForUser signs ephemeral HMAC TURN credentials without returning secret', () => {
  const origTurnUrls = env.webrtc.turnUrls
  const origShared = env.webrtc.turnSharedSecret

  try {
    env.webrtc.turnUrls = ['turn:turn.example.com:3478']
    env.webrtc.turnSharedSecret = 'super-private-turn-hmac-secret'

    const servers = buildIceServersForUser('user-uuid-123')
    const turnEntry = servers.find((s) =>
      Array.isArray(s.urls) && s.urls.includes('turn:turn.example.com:3478'),
    )

    assert.ok(turnEntry)
    assert.ok(turnEntry.username?.endsWith(':user-uuid-123'))
    assert.ok(turnEntry.credential && turnEntry.credential !== env.webrtc.turnSharedSecret)
  } finally {
    env.webrtc.turnUrls = origTurnUrls
    env.webrtc.turnSharedSecret = origShared
  }
})

test('createWibeChatClient requires WIBECHAT_API_KEY configuration', () => {
  const origKey = env.wibeChatApiKey
  try {
    env.wibeChatApiKey = ''
    assert.throws(() => createWibeChatClient(), /WIBECHAT_API_KEY is not set/)
  } finally {
    env.wibeChatApiKey = origKey
  }
})

import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken'
import { env } from '../../config/env'
import { HttpError } from '../../utils/httpError'

export interface AuthTokenClaims {
  userId: string
  username: string
  email: string
}

export class AuthUnauthorizedError extends HttpError {
  constructor(message = 'Authentication required') {
    super(message, 401)
    this.name = 'AuthUnauthorizedError'
  }
}

export class AuthConfigError extends HttpError {
  constructor(message: string) {
    super(message, 500)
    this.name = 'AuthConfigError'
  }
}

const PLACEHOLDER_JWT_SECRET = 'replace-with-a-long-random-secret'

function getJwtSecret(): string {
  if (!env.jwtSecret) {
    throw new AuthConfigError('JWT_SECRET is not configured in environment variables')
  }
  if (
    env.nodeEnv === 'production' &&
    (env.jwtSecret === PLACEHOLDER_JWT_SECRET || env.jwtSecret.length < 32)
  ) {
    throw new AuthConfigError(
      'JWT_SECRET must be replaced with a strong random secret (32+ characters) in production',
    )
  }
  return env.jwtSecret
}

export function signAuthToken(claims: AuthTokenClaims): string {
  const secret = getJwtSecret()
  const options: SignOptions = {
    subject: claims.userId,
    expiresIn: env.jwtExpiresIn as SignOptions['expiresIn'],
  }

  return jwt.sign(
    {
      username: claims.username,
      email: claims.email,
    },
    secret,
    options,
  )
}

export function verifyAuthToken(token: string): AuthTokenClaims {
  const secret = getJwtSecret()

  try {
    const decoded = jwt.verify(token, secret) as JwtPayload | string
    if (
      typeof decoded === 'string' ||
      typeof decoded.sub !== 'string' ||
      typeof decoded.username !== 'string' ||
      typeof decoded.email !== 'string'
    ) {
      throw new AuthUnauthorizedError('Invalid authentication token')
    }

    return {
      userId: decoded.sub,
      username: decoded.username,
      email: decoded.email,
    }
  } catch (err) {
    if (err instanceof HttpError) {
      throw err
    }
    throw new AuthUnauthorizedError('Invalid or expired authentication token')
  }
}

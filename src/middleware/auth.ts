import type { RequestHandler } from 'express'
import { type AuthTokenClaims, AuthUnauthorizedError, verifyAuthToken } from '../modules/auth/jwt'
import { handleRouteError } from '../utils/httpError'

declare global {
  namespace Express {
    interface Request {
      auth?: AuthTokenClaims
    }
  }
}

function extractBearerToken(authorizationHeader: string | undefined): string {
  if (!authorizationHeader) {
    throw new AuthUnauthorizedError('Authorization token is required')
  }

  const parts = authorizationHeader.trim().split(/\s+/)
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AuthUnauthorizedError('Invalid Authorization header format')
  }

  return parts[1]
}

/**
 * Protects private routes by validating the Bearer JWT token.
 */
export const requireAuth: RequestHandler = (req, res, next) => {
  try {
    const token = extractBearerToken(req.headers.authorization)
    req.auth = verifyAuthToken(token)
    next()
  } catch (err) {
    handleRouteError(err, res, 'auth:middleware')
  }
}

import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { authRateLimiter } from '../../middleware/rateLimit'
import { handleRouteError } from '../../utils/httpError'
import { getAuthenticatedUser, loginUser, registerUser } from './auth.service'

export const authRouter = Router()

authRouter.post('/auth/register', authRateLimiter, async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>
    const user = await registerUser({
      fullName: (body.full_name ?? body.fullName) as string,
      username: body.username as string,
      email: body.email as string,
      password: body.password as string,
      profileImage: (body.profile_image ?? body.profileImage) as string | null | undefined,
      bio: body.bio as string | null | undefined,
    })

    res.status(201).json({
      status: 'ok',
      message: 'User registered successfully',
      user,
    })
  } catch (err) {
    handleRouteError(err, res, 'auth:register')
  }
})

authRouter.post('/auth/login', authRateLimiter, async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>
    const result = await loginUser({
      email: body.email as string,
      password: body.password as string,
    })

    res.json({
      status: 'ok',
      token: result.token,
      user: result.user,
    })
  } catch (err) {
    handleRouteError(err, res, 'auth:login')
  }
})

authRouter.get('/auth/me', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({
        status: 'error',
        message: 'Authentication required',
      })
      return
    }

    const user = await getAuthenticatedUser(userId)
    if (!user) {
      res.status(404).json({
        status: 'error',
        message: 'User not found',
      })
      return
    }

    res.json({
      status: 'ok',
      user,
    })
  } catch (err) {
    handleRouteError(err, res, 'auth:me')
  }
})

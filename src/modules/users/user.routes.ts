import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { authRateLimiter } from '../../middleware/rateLimit'
import { handleRouteError } from '../../utils/httpError'
import { isUserVisibleOnline } from '../messaging/presenceRegistry'
import { ensureAndGetRawSettings, isBlockedBetween } from '../settings/settings.repository'
import {
  createUser,
  getPublicUserById,
  getUserByUsername,
  listDiscoverUsers,
} from './user.service'

export const usersRouter = Router()

usersRouter.get('/users', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const rawSearch =
      typeof req.query.search === 'string'
        ? req.query.search
        : typeof req.query.q === 'string'
          ? req.query.q
          : undefined

    const users = await listDiscoverUsers(userId, rawSearch)

    res.json({
      status: 'ok',
      users,
      total: users.length,
    })
  } catch (err) {
    handleRouteError(err, res, 'users:list')
  }
})

usersRouter.post('/users', requireAuth, authRateLimiter, async (req, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>
    const user = await createUser({
      fullName: (body.fullName ?? body.full_name) as string,
      username: body.username as string,
      email: body.email as string,
      password: body.password as string,
      profileImage: (body.profileImage ?? body.profile_image) as string | null | undefined,
      bio: body.bio as string | null | undefined,
    })

    res.status(201).json({
      status: 'ok',
      user,
    })
  } catch (err) {
    handleRouteError(err, res, 'users:create')
  }
})

usersRouter.get('/users/username/:username', requireAuth, async (req, res) => {
  try {
    const viewerId = req.auth?.userId
    if (!viewerId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const user = await getUserByUsername(req.params.username)
    if (!user || (user.id !== viewerId && (await isBlockedBetween(viewerId, user.id)))) {
      res.status(404).json({
        status: 'error',
        message: 'User not found',
      })
      return
    }

    const settings = await ensureAndGetRawSettings(user.id)
    const { email: _email, dateOfBirth: _dob, updatedAt: _updatedAt, ...publicProfile } = user
    res.json({
      status: 'ok',
      user: {
        ...publicProfile,
        isOnline: isUserVisibleOnline(user.id, settings.privacy.showOnlineStatus),
      },
    })
  } catch (err) {
    handleRouteError(err, res, 'users:getByUsername')
  }
})

usersRouter.get('/users/:id', requireAuth, async (req, res) => {
  try {
    const viewerId = req.auth?.userId
    if (!viewerId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const user = await getPublicUserById(req.params.id)
    if (!user || (user.id !== viewerId && (await isBlockedBetween(viewerId, user.id)))) {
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
    handleRouteError(err, res, 'users:getById')
  }
})

import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { handleRouteError } from '../../utils/httpError'
import { optionalAvatarUpload, requiredAvatarUpload } from './avatarStorage'
import {
  getDiscoverPeople,
  getMyProfile,
  updateMyProfile,
  uploadMyAvatar,
} from './profile.service'

export const profileRouter = Router()

profileRouter.get('/profile/me', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const profile = await getMyProfile(userId)
    res.json({
      status: 'ok',
      profile,
    })
  } catch (err) {
    handleRouteError(err, res, 'profile:getMe')
  }
})

profileRouter.put('/profile/me', requireAuth, optionalAvatarUpload, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const profile = await updateMyProfile(
      userId,
      {
        fullName: (body.fullName ?? body.full_name) as string | undefined,
        username: body.username as string | undefined,
        dateOfBirth: (body.dateOfBirth ?? body.date_of_birth) as string | null | undefined,
        gender: body.gender as string | null | undefined,
        location: body.location as string | null | undefined,
        bio: body.bio as string | null | undefined,
        interests: body.interests as string[] | string | undefined,
        profileImage: (body.profileImage ?? body.profile_image) as string | null | undefined,
      },
      req.file,
    )

    res.json({
      status: 'ok',
      message: 'Profile updated successfully',
      profile,
    })
  } catch (err) {
    handleRouteError(err, res, 'profile:updateMe')
  }
})

profileRouter.post('/profile/me/avatar', requireAuth, requiredAvatarUpload, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const profile = await uploadMyAvatar(userId, req.file)
    res.json({
      status: 'ok',
      message: 'Profile picture updated successfully',
      profileImage: profile.profileImage,
      profile,
    })
  } catch (err) {
    handleRouteError(err, res, 'profile:uploadAvatar')
  }
})

profileRouter.get('/profile/discover', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const users = await getDiscoverPeople(userId)
    res.json({
      status: 'ok',
      users,
    })
  } catch (err) {
    handleRouteError(err, res, 'profile:discover')
  }
})

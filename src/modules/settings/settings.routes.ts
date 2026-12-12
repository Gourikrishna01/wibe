import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { authRateLimiter } from '../../middleware/rateLimit'
import { handleRouteError } from '../../utils/httpError'
import {
  blockUser,
  changeMyPassword,
  deleteMyAccount,
  getMySettings,
  unblockUser,
  updateMySettings,
  updateNotificationSettings,
  updatePrivacySettings,
} from './settings.service'
import type { WhoCanMessage } from './settings.types'

export const settingsRouter = Router()

settingsRouter.get('/settings', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const settings = await getMySettings(userId)
    res.json({
      status: 'ok',
      settings,
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:get')
  }
})

settingsRouter.put('/settings', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const result = await updateMySettings(userId, {
      fullName: (body.fullName ?? body.full_name) as string | undefined,
      username: body.username as string | undefined,
      email: body.email as string | undefined,
      showOnlineStatus: (body.showOnlineStatus ??
        body.show_online_status) as boolean | undefined,
      whoCanMessage: (body.whoCanMessage ??
        body.who_can_message) as WhoCanMessage | undefined,
      messageNotifications: (body.messageNotifications ??
        body.message_notifications) as boolean | undefined,
      incomingCallNotifications: (body.incomingCallNotifications ??
        body.incoming_call_notifications) as boolean | undefined,
      missedCallNotifications: (body.missedCallNotifications ??
        body.missed_call_notifications) as boolean | undefined,
    })

    res.json({
      status: 'ok',
      message: 'Settings saved successfully',
      settings: result.settings,
      user: result.user,
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:update')
  }
})

settingsRouter.put('/settings/privacy', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const settings = await updatePrivacySettings(userId, {
      showOnlineStatus: (body.showOnlineStatus ??
        body.show_online_status) as boolean | undefined,
      whoCanMessage: (body.whoCanMessage ??
        body.who_can_message) as WhoCanMessage | undefined,
      blockedUserIds: (body.blockedUserIds ??
        body.blocked_user_ids) as string[] | undefined,
    })

    res.json({
      status: 'ok',
      message: 'Privacy settings updated',
      settings,
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:privacy')
  }
})

settingsRouter.put('/settings/notifications', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const settings = await updateNotificationSettings(userId, {
      messageNotifications: (body.messageNotifications ??
        body.message_notifications) as boolean | undefined,
      incomingCallNotifications: (body.incomingCallNotifications ??
        body.incoming_call_notifications) as boolean | undefined,
      missedCallNotifications: (body.missedCallNotifications ??
        body.missed_call_notifications) as boolean | undefined,
    })

    res.json({
      status: 'ok',
      message: 'Notification preferences updated',
      settings,
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:notifications')
  }
})

settingsRouter.put('/settings/change-password', requireAuth, authRateLimiter, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    await changeMyPassword(userId, {
      currentPassword: (body.currentPassword ?? body.current_password) as string,
      newPassword: (body.newPassword ?? body.new_password) as string,
      confirmPassword: (body.confirmPassword ??
        body.confirm_password) as string | undefined,
    })

    res.json({
      status: 'ok',
      message: 'Password changed successfully',
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:changePassword')
  }
})

settingsRouter.post('/settings/blocked-users', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    const target = (body.userId ?? body.blockedUserId ?? body.username ?? '') as string
    const settings = await blockUser(userId, target)

    res.status(201).json({
      status: 'ok',
      message: 'User blocked',
      settings,
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:blockUser')
  }
})

settingsRouter.delete(
  '/settings/blocked-users/:blockedUserId',
  requireAuth,
  async (req, res) => {
    try {
      const userId = req.auth?.userId
      if (!userId) {
        res.status(401).json({ status: 'error', message: 'Authentication required' })
        return
      }

      const settings = await unblockUser(userId, req.params.blockedUserId)
      res.json({
        status: 'ok',
        message: 'User unblocked',
        settings,
      })
    } catch (err) {
      handleRouteError(err, res, 'settings:unblockUser')
    }
  },
)

settingsRouter.delete('/account', requireAuth, authRateLimiter, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const body = (req.body ?? {}) as Record<string, unknown>
    await deleteMyAccount(userId, {
      password: body.password as string,
      confirmation: body.confirmation as string,
    })

    res.json({
      status: 'ok',
      message: 'Account deleted permanently',
    })
  } catch (err) {
    handleRouteError(err, res, 'settings:deleteAccount')
  }
})

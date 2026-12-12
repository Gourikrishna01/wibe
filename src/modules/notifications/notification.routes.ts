import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { handleRouteError } from '../../utils/httpError'
import {
  getUnreadNotificationCount,
  getUserNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from './notification.service'

export const notificationRouter = Router()

notificationRouter.get('/notifications', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const limitParam =
      typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined

    const data = await getUserNotifications(userId, limitParam)
    res.json({
      status: 'ok',
      notifications: data.notifications,
      unreadCount: data.unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'notifications:list')
  }
})

notificationRouter.get('/notifications/unread-count', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const unreadCount = await getUnreadNotificationCount(userId)
    res.json({
      status: 'ok',
      unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'notifications:unreadCount')
  }
})

notificationRouter.put('/notifications/read-all', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const result = await markAllNotificationsAsRead(userId)
    res.json({
      status: 'ok',
      updatedCount: result.updatedCount,
      unreadCount: result.unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'notifications:readAll')
  }
})

notificationRouter.put('/notifications/:id/read', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const result = await markNotificationAsRead(userId, req.params.id)
    res.json({
      status: 'ok',
      notificationId: result.notificationId,
      unreadCount: result.unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'notifications:markRead')
  }
})

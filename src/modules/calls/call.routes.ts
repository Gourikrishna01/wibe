import { Router } from 'express'
import { requireAuth } from '../../middleware/auth'
import { handleRouteError } from '../../utils/httpError'
import {
  buildIceServersForUser,
  getUnreadMissedCallCount,
  getUserCallHistory,
  markCallMissed,
  markMissedCallsAsSeen,
} from './call.service'

export const callRouter = Router()

callRouter.get('/calls', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const limitParam =
      typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined

    const calls = await getUserCallHistory(userId, limitParam)
    res.json({
      status: 'ok',
      calls,
    })
  } catch (err) {
    handleRouteError(err, res, 'calls:history')
  }
})

callRouter.get('/calls/history', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const limitParam =
      typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined

    const calls = await getUserCallHistory(userId, limitParam)
    res.json({
      status: 'ok',
      calls,
    })
  } catch (err) {
    handleRouteError(err, res, 'calls:history')
  }
})

callRouter.get('/calls/ice-servers', requireAuth, (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const iceServers = buildIceServersForUser(userId)
    res.json({
      status: 'ok',
      iceServers,
    })
  } catch (err) {
    handleRouteError(err, res, 'calls:iceServers')
  }
})

callRouter.get('/calls/missed/count', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const unreadCount = await getUnreadMissedCallCount(userId)
    res.json({
      status: 'ok',
      unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'calls:missedCount')
  }
})

async function handleMarkMissedCallsRead(
  req: Parameters<Parameters<typeof callRouter.put>[1]>[0],
  res: Parameters<Parameters<typeof callRouter.put>[1]>[1],
) {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const result = await markMissedCallsAsSeen(userId)
    res.json({
      status: 'ok',
      updatedIds: result.updatedIds,
      unreadCount: result.unreadCount,
    })
  } catch (err) {
    handleRouteError(err, res, 'calls:markMissedRead')
  }
}

callRouter.put('/calls/missed/read', requireAuth, handleMarkMissedCallsRead)
callRouter.patch('/calls/missed/read', requireAuth, handleMarkMissedCallsRead)

callRouter.patch('/calls/:callId/missed', requireAuth, async (req, res) => {
  try {
    const userId = req.auth?.userId
    if (!userId) {
      res.status(401).json({ status: 'error', message: 'Authentication required' })
      return
    }

    const call = await markCallMissed(userId, req.params.callId)
    res.json({
      status: 'ok',
      call,
    })
  } catch (err) {
    handleRouteError(err, res, 'calls:markMissed')
  }
})

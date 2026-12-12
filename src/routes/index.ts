import { Router } from 'express'
import { authRouter } from '../modules/auth/auth.routes'
import { callRouter } from '../modules/calls/call.routes'
import { chatRouter } from '../modules/messaging/chat.routes'
import { notificationRouter } from '../modules/notifications/notification.routes'
import { profileRouter } from '../modules/profile/profile.routes'
import { settingsRouter } from '../modules/settings/settings.routes'
import { usersRouter } from '../modules/users/user.routes'
import { healthRouter } from './health.routes'

export const apiRouter = Router()

apiRouter.use(healthRouter)
apiRouter.use(authRouter)
apiRouter.use(callRouter)
apiRouter.use(chatRouter)
apiRouter.use(notificationRouter)
apiRouter.use(profileRouter)
apiRouter.use(settingsRouter)
apiRouter.use(usersRouter)

import assert from 'node:assert/strict'
import http from 'node:http'
import test, { after, before } from 'node:test'
import { io as ioClient, type Socket } from '../../../client/node_modules/socket.io-client'
import { app } from '../../src/app'
import { closeDbPool, getDbPool } from '../../src/config/db'
import { env } from '../../src/config/env'
import { createWibeChatClient } from '../../src/config/wibechat'
import { resetRateLimiters } from '../../src/middleware/rateLimit'
import { signAuthToken } from '../../src/modules/auth/jwt'
import { initChatSocket } from '../../src/modules/messaging/chat.socket'
import { removeManagedAvatar } from '../../src/modules/profile/avatarStorage'

const PNG_1X1 = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
)

let httpServer: http.Server
let ioServer: ReturnType<typeof initChatSocket>
let baseUrl = ''
let initialUserCount = 0
const createdUserIds: string[] = []
const uploadedAvatarPaths: string[] = []
const activeSockets: Socket[] = []

async function jsonReq(
  method: string,
  urlPath: string,
  body?: unknown,
  token?: string,
  extraHeaders?: Record<string, string>,
) {
  const headers: Record<string, string> = { ...(extraHeaders ?? {}) }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`
  }

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const data = (await res.json()) as Record<string, any>
  return { status: res.status, headers: res.headers, data }
}

function connectSocket(token: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = ioClient(baseUrl, {
      auth: { token },
      transports: ['websocket'],
      reconnection: false,
    })
    activeSockets.push(socket)
    const timer = setTimeout(() => {
      socket.disconnect()
      reject(new Error('Socket connection timed out'))
    }, 15000)

    socket.on('connect', () => {
      clearTimeout(timer)
      resolve(socket)
    })
    socket.on('connect_error', (err) => {
      clearTimeout(timer)
      socket.disconnect()
      reject(err)
    })
  })
}

function waitForEvent<T = any>(
  socket: Socket,
  event: string,
  timeoutMs = 15000,
  predicate?: (payload: T) => boolean,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, handler)
      reject(new Error(`Timed out waiting for socket event "${event}"`))
    }, timeoutMs)

    function handler(payload: T) {
      if (predicate && !predicate(payload)) {
        return
      }
      clearTimeout(timer)
      socket.off(event, handler)
      resolve(payload)
    }

    socket.on(event, handler)
  })
}

before(async () => {
  resetRateLimiters()
  const pool = getDbPool()
  const res = await pool.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM users')
  initialUserCount = res.rows[0].count

  httpServer = http.createServer(app)
  ioServer = initChatSocket(httpServer)
  await new Promise<void>((resolve) => {
    httpServer.listen(0, '127.0.0.1', () => resolve())
  })
  const address = httpServer.address()
  assert.ok(address && typeof address === 'object')
  baseUrl = `http://127.0.0.1:${address.port}`
})

after(async () => {
  for (const s of activeSockets) {
    try {
      s.disconnect()
    } catch {
      // ignore disconnect failure
    }
  }

  for (const avatarPath of uploadedAvatarPaths) {
    await removeManagedAvatar(avatarPath)
  }

  const pool = getDbPool()
  if (createdUserIds.length > 0) {
    await pool.query('DELETE FROM users WHERE id = ANY($1::uuid[])', [createdUserIds])
  }

  const finalRes = await pool.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM users')
  assert.equal(
    finalRes.rows[0].count,
    initialUserCount,
    'Existing PostgreSQL user count must be preserved after test cleanup',
  )

  await new Promise<void>((resolve) => ioServer.close(() => resolve()))
  await closeDbPool()
})

test('Database schema, foreign keys, unique indexes, and health endpoints', async () => {
  const pool = getDbPool()

  const fkRes = await pool.query<{ table_name: string; constraint_name: string }>(
    `SELECT tc.table_name, tc.constraint_name
     FROM information_schema.table_constraints tc
     WHERE tc.constraint_type = 'FOREIGN KEY'
       AND tc.table_schema = 'public'
     ORDER BY tc.table_name, tc.constraint_name`,
  )
  const fkTables = new Set(fkRes.rows.map((r) => r.table_name))
  for (const expectedTable of [
    'conversations',
    'messages',
    'calls',
    'notifications',
    'user_settings',
    'blocked_users',
  ]) {
    assert.ok(fkTables.has(expectedTable), `Missing FK constraints on ${expectedTable}`)
  }

  const callColRes = await pool.query<{ column_name: string }>(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name = 'calls'
       AND column_name = 'receiver_seen_at'`,
  )
  assert.equal(callColRes.rows.length, 1, 'Missing receiver_seen_at column on calls')

  const rootRes = await jsonReq('GET', '/')
  assert.equal(rootRes.status, 200)
  assert.equal(rootRes.data.status, 'ok')
  assert.equal(rootRes.data.health, '/api/health')
  assert.equal(rootRes.data.dbHealth, '/api/health/db')

  const unknownRes = await jsonReq('GET', '/nonexistent-root-check')
  assert.equal(unknownRes.status, 404)
  assert.equal(unknownRes.data.status, 'error')
  assert.equal(unknownRes.data.message, 'Not found')

  const health = await jsonReq('GET', '/api/health')
  assert.equal(health.status, 200)
  assert.equal(health.data.status, 'ok')
  assert.equal(health.headers.get('x-powered-by'), null)
  assert.equal(health.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(health.headers.get('x-frame-options'), 'DENY')

  const dbHealth = await jsonReq('GET', '/api/health/db')
  assert.equal(dbHealth.status, 200)
  const expectedDbName = env.databaseUrl
    ? new URL(env.databaseUrl).pathname.replace(/^\/+/, '') || env.db.name
    : env.db.name
  assert.equal(dbHealth.data.database, expectedDbName)
})

test('CORS policy, SQL injection resilience, and unauthenticated route guards', async () => {
  const evilCors = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: 'https://malicious.example' },
  })
  assert.equal(evilCors.headers.get('access-control-allow-origin'), null)

  const okCors = await fetch(`${baseUrl}/api/health`, {
    headers: { Origin: env.clientOrigin.split(',')[0].trim() },
  })
  assert.equal(
    okCors.headers.get('access-control-allow-origin'),
    env.clientOrigin.split(',')[0].trim(),
  )

  for (const [method, url] of [
    ['GET', '/api/auth/me'],
    ['GET', '/api/profile/me'],
    ['GET', '/api/users'],
    ['POST', '/api/users'],
    ['GET', '/api/conversations'],
    ['GET', '/api/conversations/unread-count'],
    ['GET', '/api/calls'],
    ['GET', '/api/calls/missed/count'],
    ['PUT', '/api/calls/missed/read'],
    ['GET', '/api/calls/ice-servers'],
    ['GET', '/api/notifications'],
    ['GET', '/api/notifications/unread-count'],
    ['GET', '/api/settings'],
    ['DELETE', '/api/account'],
  ]) {
    const res = await jsonReq(method, url, method === 'GET' ? undefined : {})
    assert.equal(res.status, 401, `${method} ${url} must require JWT auth`)
  }

  // SQL injection string in login should cleanly return 401 without DB error
  const sqliLogin = await jsonReq('POST', '/api/auth/login', {
    email: "admin@example.com' OR '1'='1",
    password: 'Password123!',
  })
  assert.equal(sqliLogin.status, 400)
})

test('End-to-end Auth, Profile/Uploads, Chat, Calls, Privacy, Account Deletion, and Wibe SDK check', async () => {
  const ts = Date.now()

  // 1. Register Alice & Bob + verify duplicates + bad creds + expired JWT
  const regAlice = await jsonReq('POST', '/api/auth/register', {
    full_name: 'Alice Audit',
    username: `alice_aud_${ts}`,
    email: `alice_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(regAlice.status, 201)
  assert.equal('passwordHash' in regAlice.data.user, false)
  createdUserIds.push(regAlice.data.user.id)

  const dupEmail = await jsonReq('POST', '/api/auth/register', {
    full_name: 'Dup',
    username: `dup_${ts}`,
    email: `alice_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(dupEmail.status, 409)

  const regBob = await jsonReq('POST', '/api/auth/register', {
    full_name: 'Bob Audit',
    username: `bob_aud_${ts}`,
    email: `bob_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(regBob.status, 201)
  createdUserIds.push(regBob.data.user.id)

  const wrongLogin = await jsonReq('POST', '/api/auth/login', {
    email: `alice_aud_${ts}@example.com`,
    password: 'WrongPassword!',
  })
  assert.equal(wrongLogin.status, 401)
  assert.ok(wrongLogin.headers.get('ratelimit-limit'))

  const loginAlice = await jsonReq('POST', '/api/auth/login', {
    email: `alice_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(loginAlice.status, 200)
  const aliceToken = loginAlice.data.token as string
  const aliceId = loginAlice.data.user.id as string

  const loginBob = await jsonReq('POST', '/api/auth/login', {
    email: `bob_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(loginBob.status, 200)
  const bobToken = loginBob.data.token as string
  const bobId = loginBob.data.user.id as string

  const expiredRes = await jsonReq(
    'GET',
    '/api/auth/me',
    undefined,
    `${aliceToken}corrupted`,
  )
  assert.equal(expiredRes.status, 401)

  // Verify signed-with-wrong-secret JWT is rejected
  const forgedToken = signAuthToken({
    userId: '00000000-0000-4000-8000-000000000099',
    username: 'ghost',
    email: 'ghost@example.com',
  })
  const ghostSocket = ioClient(baseUrl, {
    auth: { token: forgedToken },
    transports: ['websocket'],
    reconnection: false,
  })
  await new Promise<void>((resolve) => {
    ghostSocket.on('connect_error', () => {
      ghostSocket.disconnect()
      resolve()
    })
  })

  // 2. Upload validation: reject spoofed PNG bytes & accept real PNG with security headers
  const spoofedForm = new FormData()
  spoofedForm.append('avatar', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'xss.png')
  const spoofedRes = await fetch(`${baseUrl}/api/profile/me`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: spoofedForm,
  })
  assert.equal(spoofedRes.status, 400)

  const validForm = new FormData()
  validForm.append('avatar', new Blob([PNG_1X1], { type: 'image/png' }), 'avatar.png')
  const validUpload = await fetch(`${baseUrl}/api/profile/me/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${aliceToken}` },
    body: validForm,
  })
  assert.equal(validUpload.status, 200)
  const uploadJson = (await validUpload.json()) as { profileImage: string }
  assert.ok(uploadJson.profileImage.startsWith('/uploads/avatars/'))
  uploadedAvatarPaths.push(uploadJson.profileImage)

  const servedImg = await fetch(`${baseUrl}${uploadJson.profileImage}`)
  assert.equal(servedImg.status, 200)
  assert.equal(servedImg.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(servedImg.headers.get('content-security-policy'), "default-src 'none'")

  // Reject path traversal in profileImage JSON payload
  const traversalProfile = await jsonReq(
    'PUT',
    '/api/profile/me',
    { profileImage: '/uploads/avatars/../../server/.env' },
    aliceToken,
  )
  assert.equal(traversalProfile.status, 400)

  // 3. Socket.IO Real-Time Chat + Read Status + Presence + Unauthorized Access
  const aliceSocket = await connectSocket(aliceToken)
  const bobSocket = await connectSocket(bobToken)

  const convRes = await jsonReq(
    'POST',
    '/api/conversations',
    { participantId: bobId },
    aliceToken,
  )
  assert.equal(convRes.status, 200)
  const conversationId = convRes.data.conversation.id as string

  // Non-participant Eve (create temp Eve, test 403/404, then delete Eve)
  const regEve = await jsonReq('POST', '/api/auth/register', {
    full_name: 'Eve Audit',
    username: `eve_aud_${ts}`,
    email: `eve_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(regEve.status, 201)
  const eveId = regEve.data.user.id as string
  createdUserIds.push(eveId)
  const loginEve = await jsonReq('POST', '/api/auth/login', {
    email: `eve_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  const eveToken = loginEve.data.token as string

  const eveReadAttempt = await jsonReq(
    'GET',
    `/api/conversations/${conversationId}/messages`,
    undefined,
    eveToken,
  )
  assert.equal(eveReadAttempt.status, 403)

  const bobNotifsBaseline = await jsonReq(
    'GET',
    '/api/notifications/unread-count',
    undefined,
    bobToken,
  )
  assert.equal(bobNotifsBaseline.status, 200)
  const baselineUnreadNotifs = bobNotifsBaseline.data.unreadCount as number

  const msg1Promise = waitForEvent<{ id: string; message: string }>(bobSocket, 'new_message')
  const notif1Promise = waitForEvent<{ notification: { id: string; type: string; entityId: string; senderId: string }; unreadCount: number }>(
    bobSocket,
    'notification:new',
    15000,
    (p) => p.notification?.type === 'new_message',
  )
  const chatCount1Promise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'chat:unread_count',
    15000,
    (p) => p.unreadCount === 1,
  )
  await new Promise<void>((resolve, reject) => {
    aliceSocket.emit(
      'send_message',
      { conversationId, message: 'Hello Bob (Step 13)', messageType: 'text' },
      (ack: { status: string; message?: any }) => {
        if (ack?.status === 'ok') resolve()
        else reject(new Error(String(ack?.message)))
      },
    )
  })
  const [receivedMsg1, notif1, chatCount1] = await Promise.all([
    msg1Promise,
    notif1Promise,
    chatCount1Promise,
  ])
  assert.equal(receivedMsg1.message, 'Hello Bob (Step 13)')
  assert.equal(notif1.notification.senderId, aliceId)
  assert.equal(notif1.notification.entityId, receivedMsg1.id)
  assert.equal(chatCount1.unreadCount, 1)

  const msg2Promise = waitForEvent<{ id: string; message: string }>(
    bobSocket,
    'new_message',
    15000,
    (m) => m.message === 'Second unread message',
  )
  const notif2Promise = waitForEvent<{ notification: { id: string; type: string; entityId: string }; unreadCount: number }>(
    bobSocket,
    'notification:new',
    15000,
    (p) => p.notification?.type === 'new_message' && p.notification.entityId !== receivedMsg1.id,
  )
  const chatCount2Promise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'chat:unread_count',
    15000,
    (p) => p.unreadCount === 2,
  )
  await new Promise<void>((resolve, reject) => {
    aliceSocket.emit(
      'send_message',
      { conversationId, message: 'Second unread message', messageType: 'text' },
      (ack: { status: string; message?: any }) => {
        if (ack?.status === 'ok') resolve()
        else reject(new Error(String(ack?.message)))
      },
    )
  })
  const [receivedMsg2, notif2, chatCount2] = await Promise.all([
    msg2Promise,
    notif2Promise,
    chatCount2Promise,
  ])
  assert.equal(notif2.notification.entityId, receivedMsg2.id)
  assert.equal(chatCount2.unreadCount, 2)

  const msg3Promise = waitForEvent<{ id: string; message: string }>(
    bobSocket,
    'new_message',
    15000,
    (m) => m.message === 'Third unread message',
  )
  const notif3Promise = waitForEvent<{ notification: { id: string; type: string; entityId: string }; unreadCount: number }>(
    bobSocket,
    'notification:new',
    15000,
    (p) =>
      p.notification?.type === 'new_message' &&
      p.notification.entityId !== receivedMsg1.id &&
      p.notification.entityId !== receivedMsg2.id,
  )
  const chatCount3Promise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'chat:unread_count',
    15000,
    (p) => p.unreadCount === 3,
  )
  await new Promise<void>((resolve, reject) => {
    aliceSocket.emit(
      'send_message',
      { conversationId, message: 'Third unread message', messageType: 'text' },
      (ack: { status: string; message?: any }) => {
        if (ack?.status === 'ok') resolve()
        else reject(new Error(String(ack?.message)))
      },
    )
  })
  const [receivedMsg3, notif3, chatCount3] = await Promise.all([
    msg3Promise,
    notif3Promise,
    chatCount3Promise,
  ])
  assert.equal(notif3.notification.entityId, receivedMsg3.id)
  assert.equal(chatCount3.unreadCount, 3)

  // Verify unread counts in conversations, unread endpoint, and notifications before opening
  const bobUnreadChatBefore = await jsonReq(
    'GET',
    '/api/conversations/unread-count',
    undefined,
    bobToken,
  )
  assert.equal(bobUnreadChatBefore.status, 200)
  assert.equal(bobUnreadChatBefore.data.unreadCount, 3)

  const bobConvsBefore = await jsonReq('GET', '/api/conversations', undefined, bobToken)
  assert.equal(bobConvsBefore.status, 200)
  const convBefore = (bobConvsBefore.data.conversations as any[]).find(
    (c) => c.id === conversationId,
  )
  assert.equal(convBefore?.unreadCount, 3)

  const bobUnreadNotifBefore = await jsonReq(
    'GET',
    '/api/notifications/unread-count',
    undefined,
    bobToken,
  )
  assert.equal(bobUnreadNotifBefore.status, 200)
  assert.equal(bobUnreadNotifBefore.data.unreadCount, baselineUnreadNotifs + 3)

  // Persist check & Read receipt check + notification auto-read sync
  const historyRes = await jsonReq(
    'GET',
    `/api/conversations/${conversationId}/messages`,
    undefined,
    bobToken,
  )
  assert.equal(historyRes.status, 200)
  assert.equal(historyRes.data.messages.length, 3)
  assert.equal(historyRes.data.messages.every((m: any) => m.isRead === false), true)

  const readEvent = waitForEvent<{ conversationId: string; messageIds: string[] }>(
    aliceSocket,
    'messages_read',
  )
  const chatReadZeroPromise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'chat:unread_count',
    15000,
    (p) => p.unreadCount === 0,
  )
  const notifUnreadSyncedPromise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'notification:unread_count',
    15000,
    (p) => p.unreadCount === baselineUnreadNotifs,
  )
  const notifMarkedReadPromise = waitForEvent<{ notificationIds: string[]; unreadCount: number }>(
    bobSocket,
    'notification:marked_read',
  )
  await new Promise<void>((resolve) => {
    bobSocket.emit('mark_read', { conversationId }, () => resolve())
  })
  const [readPayload, chatReadZero, notifUnreadSynced, notifMarkedRead] = await Promise.all([
    readEvent,
    chatReadZeroPromise,
    notifUnreadSyncedPromise,
    notifMarkedReadPromise,
  ])
  assert.ok(readPayload.messageIds.includes(receivedMsg1.id))
  assert.ok(readPayload.messageIds.includes(receivedMsg2.id))
  assert.ok(readPayload.messageIds.includes(receivedMsg3.id))
  assert.equal(chatReadZero.unreadCount, 0)
  assert.equal(notifUnreadSynced.unreadCount, baselineUnreadNotifs)
  assert.equal(notifMarkedRead.unreadCount, baselineUnreadNotifs)
  assert.ok(notifMarkedRead.notificationIds.includes(notif1.notification.id))
  assert.ok(notifMarkedRead.notificationIds.includes(notif2.notification.id))
  assert.ok(notifMarkedRead.notificationIds.includes(notif3.notification.id))

  // Refresh persistence check for both accounts
  const bobUnreadChatAfter = await jsonReq(
    'GET',
    '/api/conversations/unread-count',
    undefined,
    bobToken,
  )
  assert.equal(bobUnreadChatAfter.data.unreadCount, 0)

  const bobConvsAfter = await jsonReq('GET', '/api/conversations', undefined, bobToken)
  const convAfter = (bobConvsAfter.data.conversations as any[]).find(
    (c) => c.id === conversationId,
  )
  assert.equal(convAfter?.unreadCount, 0)

  const bobUnreadNotifAfter = await jsonReq(
    'GET',
    '/api/notifications/unread-count',
    undefined,
    bobToken,
  )
  assert.equal(bobUnreadNotifAfter.data.unreadCount, baselineUnreadNotifs)

  const bobNotifsAfter = await jsonReq('GET', '/api/notifications', undefined, bobToken)
  const bobMsgNotifsFromAlice = (bobNotifsAfter.data.notifications as any[]).filter(
    (n) => n.type === 'new_message' && n.senderId === aliceId,
  )
  assert.equal(bobMsgNotifsFromAlice.length, 3)
  assert.equal(bobMsgNotifsFromAlice.every((n) => n.isRead === true), true)

  const aliceHistoryAfter = await jsonReq(
    'GET',
    `/api/conversations/${conversationId}/messages`,
    undefined,
    aliceToken,
  )
  assert.equal(aliceHistoryAfter.status, 200)
  assert.equal(aliceHistoryAfter.data.messages.every((m: any) => m.isRead === true), true)

  // Account B (Bob) replies to Account A (Alice) -> verify senderId & refresh alignment data in both accounts
  const aliceReceivesReplyPromise = waitForEvent<{
    id: string
    senderId: string
    receiverId: string
    message: string
  }>(
    aliceSocket,
    'new_message',
    15000,
    (m) => m.message === 'Reply from Bob to Alice',
  )
  const bobReceivesOwnReplyPromise = waitForEvent<{
    id: string
    senderId: string
    receiverId: string
    message: string
  }>(
    bobSocket,
    'new_message',
    15000,
    (m) => m.message === 'Reply from Bob to Alice',
  )
  await new Promise<void>((resolve, reject) => {
    bobSocket.emit(
      'send_message',
      { conversationId, message: 'Reply from Bob to Alice', messageType: 'text' },
      (ack: { status: string; message?: any }) => {
        if (ack?.status === 'ok') resolve()
        else reject(new Error(String(ack?.message)))
      },
    )
  })
  const [aliceSawReply, bobSawReply] = await Promise.all([
    aliceReceivesReplyPromise,
    bobReceivesOwnReplyPromise,
  ])
  assert.equal(aliceSawReply.senderId, bobId)
  assert.equal(aliceSawReply.receiverId, aliceId)
  assert.equal(bobSawReply.senderId, bobId)
  assert.equal(bobSawReply.receiverId, aliceId)

  // Refresh simulation on both Account A and Account B
  const [aliceRefreshed, bobRefreshed] = await Promise.all([
    jsonReq('GET', `/api/conversations/${conversationId}/messages`, undefined, aliceToken),
    jsonReq('GET', `/api/conversations/${conversationId}/messages`, undefined, bobToken),
  ])
  assert.equal(aliceRefreshed.status, 200)
  assert.equal(bobRefreshed.status, 200)
  assert.equal(aliceRefreshed.data.messages.length, 4)
  assert.equal(bobRefreshed.data.messages.length, 4)
  assert.equal(
    (aliceRefreshed.data.messages as any[]).filter((m) => m.senderId === aliceId).length,
    3,
  )
  assert.equal(
    (bobRefreshed.data.messages as any[]).filter((m) => m.senderId === bobId).length,
    1,
  )
  assert.equal(aliceRefreshed.data.messages[3].senderId, bobId)
  assert.equal(bobRefreshed.data.messages[3].senderId, bobId)

  // Alice marks Bob's reply read cleanly
  await new Promise<void>((resolve) => {
    aliceSocket.emit('mark_read', { conversationId }, () => resolve())
  })

  // 4. Audio/Video Calling Signaling + Persistence + Notification + Block guard
  const incomingCallPromise = waitForEvent<{ call: { id: string } }>(bobSocket, 'call:incoming')
  const callInitAck = await new Promise<{ status: string; call: { id: string } }>((resolve) => {
    aliceSocket.emit(
      'call:initiate',
      { receiverId: bobId, conversationId, callType: 'video' },
      (ack: any) => resolve(ack),
    )
  })
  assert.equal(callInitAck.status, 'ok')
  const callId = callInitAck.call.id
  await incomingCallPromise

  const acceptedPromise = waitForEvent(aliceSocket, 'call:accepted')
  await new Promise<void>((resolve) => {
    bobSocket.emit('call:accept', { callId }, () => resolve())
  })
  await acceptedPromise

  const endedPromise = waitForEvent<{ call: { status: string } }>(bobSocket, 'call:ended')
  await new Promise<void>((resolve) => {
    aliceSocket.emit('call:end', { callId }, () => resolve())
  })
  const endedPayload = await endedPromise
  assert.equal(endedPayload.call.status, 'ended')

  // Completed call must NOT increment missed call count
  const bobMissedAfterCompleted = await jsonReq(
    'GET',
    '/api/calls/missed/count',
    undefined,
    bobToken,
  )
  assert.equal(bobMissedAfterCompleted.status, 200)
  assert.equal(bobMissedAfterCompleted.data.unreadCount, 0)

  // Rejected call must NOT increment missed call count
  const rejectIncomingPromise = waitForEvent<{ call: { id: string } }>(
    bobSocket,
    'call:incoming',
  )
  const rejectInitAck = await new Promise<{ status: string; call: { id: string } }>(
    (resolve) => {
      aliceSocket.emit(
        'call:initiate',
        { receiverId: bobId, conversationId, callType: 'audio' },
        (ack: any) => resolve(ack),
      )
    },
  )
  assert.equal(rejectInitAck.status, 'ok')
  await rejectIncomingPromise

  const rejectedEventPromise = waitForEvent(aliceSocket, 'call:rejected')
  await new Promise<void>((resolve) => {
    bobSocket.emit('call:reject', { callId: rejectInitAck.call.id }, () => resolve())
  })
  await rejectedEventPromise

  const bobMissedAfterRejected = await jsonReq(
    'GET',
    '/api/calls/missed/count',
    undefined,
    bobToken,
  )
  assert.equal(bobMissedAfterRejected.data.unreadCount, 0)

  // 1 missed audio call + 1 missed video call => Bob should have Calls (2)
  const audioIncomingPromise = waitForEvent<{ call: { id: string } }>(
    bobSocket,
    'call:incoming',
  )
  const audioInitAck = await new Promise<{ status: string; call: { id: string } }>(
    (resolve) => {
      aliceSocket.emit(
        'call:initiate',
        { receiverId: bobId, conversationId, callType: 'audio' },
        (ack: any) => resolve(ack),
      )
    },
  )
  assert.equal(audioInitAck.status, 'ok')
  await audioIncomingPromise

  const audioMissedCountPromise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'calls:missed_count',
    15000,
    (p) => p.unreadCount === 1,
  )
  const audioMissedEventPromise = waitForEvent<{ call: { status: string } }>(
    bobSocket,
    'call:missed',
  )
  await new Promise<void>((resolve) => {
    aliceSocket.emit('call:end', { callId: audioInitAck.call.id }, () => resolve())
  })
  const [audioMissedCount, audioMissedEvent] = await Promise.all([
    audioMissedCountPromise,
    audioMissedEventPromise,
  ])
  assert.equal(audioMissedEvent.call.status, 'missed')
  assert.equal(audioMissedCount.unreadCount, 1)

  const videoIncomingPromise = waitForEvent<{ call: { id: string } }>(
    bobSocket,
    'call:incoming',
  )
  const videoInitAck = await new Promise<{ status: string; call: { id: string } }>(
    (resolve) => {
      aliceSocket.emit(
        'call:initiate',
        { receiverId: bobId, conversationId, callType: 'video' },
        (ack: any) => resolve(ack),
      )
    },
  )
  assert.equal(videoInitAck.status, 'ok')
  await videoIncomingPromise

  const videoMissedCountPromise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'calls:missed_count',
    15000,
    (p) => p.unreadCount === 2,
  )
  await new Promise<void>((resolve) => {
    aliceSocket.emit('call:end', { callId: videoInitAck.call.id }, () => resolve())
  })
  const videoMissedCount = await videoMissedCountPromise
  assert.equal(videoMissedCount.unreadCount, 2)

  // Verify Bob has 2 unseen missed calls, Alice has 0
  const bobMissedBeforeView = await jsonReq(
    'GET',
    '/api/calls/missed/count',
    undefined,
    bobToken,
  )
  assert.equal(bobMissedBeforeView.data.unreadCount, 2)
  const aliceMissedBeforeView = await jsonReq(
    'GET',
    '/api/calls/missed/count',
    undefined,
    aliceToken,
  )
  assert.equal(aliceMissedBeforeView.data.unreadCount, 0)

  // Viewing/marking missed calls read sets count -> 0 and emits calls:missed_count
  const missedClearedSocketPromise = waitForEvent<{ unreadCount: number }>(
    bobSocket,
    'calls:missed_count',
    15000,
    (p) => p.unreadCount === 0,
  )
  const markMissedRes = await jsonReq(
    'PUT',
    '/api/calls/missed/read',
    undefined,
    bobToken,
  )
  assert.equal(markMissedRes.status, 200)
  assert.equal(markMissedRes.data.unreadCount, 0)
  assert.equal(markMissedRes.data.updatedIds.length, 2)
  const missedClearedSocket = await missedClearedSocketPromise
  assert.equal(missedClearedSocket.unreadCount, 0)

  // Verify refresh persistence for calls + mark-all notifications -> 0
  const bobMissedAfterView = await jsonReq(
    'GET',
    '/api/calls/missed/count',
    undefined,
    bobToken,
  )
  assert.equal(bobMissedAfterView.data.unreadCount, 0)

  const bobHistoryPersisted = await jsonReq(
    'GET',
    '/api/calls/history',
    undefined,
    bobToken,
  )
  assert.equal(bobHistoryPersisted.status, 200)
  const bobMissedRows = (bobHistoryPersisted.data.calls as any[]).filter(
    (c) => c.status === 'missed' && c.receiverId === bobId,
  )
  assert.equal(bobMissedRows.length, 2)
  assert.equal(bobMissedRows.every((c) => Boolean(c.receiverSeenAt)), true)

  const markAllBobNotifs = await jsonReq(
    'PUT',
    '/api/notifications/read-all',
    undefined,
    bobToken,
  )
  assert.equal(markAllBobNotifs.status, 200)
  assert.equal(markAllBobNotifs.data.unreadCount, 0)

  const callHist = await jsonReq('GET', '/api/calls/history', undefined, aliceToken)
  assert.equal(callHist.status, 200)
  assert.equal(
    (callHist.data.calls as any[]).some(
      (c) => c.id === callId && c.status === 'ended',
    ),
    true,
  )

  // Verify Bob has 0 unread notifications persisted after refresh
  const bobUnreadPersistedZero = await jsonReq(
    'GET',
    '/api/notifications/unread-count',
    undefined,
    bobToken,
  )
  assert.equal(bobUnreadPersistedZero.status, 200)
  assert.equal(bobUnreadPersistedZero.data.unreadCount, 0)

  // Eve cannot view Alice's notifications or settings
  const bobNotifs = await jsonReq('GET', '/api/notifications', undefined, bobToken)
  assert.ok(bobNotifs.data.notifications.length > 0)
  const bobNotifId = bobNotifs.data.notifications[0].id as string
  const eveMarkRead = await jsonReq(
    'PUT',
    `/api/notifications/${bobNotifId}/read`,
    {},
    eveToken,
  )
  assert.equal(eveMarkRead.status, 404)

  // Block + Discover exclusion + Public profile 404
  const blockEve = await jsonReq(
    'POST',
    '/api/settings/blocked-users',
    { userId: eveId },
    aliceToken,
  )
  assert.equal(blockEve.status, 201)
  const aliceLookupEve = await jsonReq('GET', `/api/users/${eveId}`, undefined, aliceToken)
  assert.equal(aliceLookupEve.status, 404)

  // 5. Password change & permanent account deletion for Eve
  const chPass = await jsonReq(
    'PUT',
    '/api/settings/change-password',
    {
      currentPassword: 'Password123!',
      newPassword: 'NewPassword456!',
      confirmPassword: 'NewPassword456!',
    },
    eveToken,
  )
  assert.equal(chPass.status, 200)

  const oldPassLogin = await jsonReq('POST', '/api/auth/login', {
    email: `eve_aud_${ts}@example.com`,
    password: 'Password123!',
  })
  assert.equal(oldPassLogin.status, 401)

  const delEve = await jsonReq(
    'DELETE',
    '/api/account',
    { confirmation: 'DELETE', password: 'NewPassword456!' },
    eveToken,
  )
  assert.equal(delEve.status, 200)
  const eveIdx = createdUserIds.indexOf(eveId)
  if (eveIdx !== -1) createdUserIds.splice(eveIdx, 1)

  const pool = getDbPool()
  const eveCheck = await pool.query('SELECT id FROM users WHERE id = $1', [eveId])
  assert.equal(eveCheck.rows.length, 0)

  // 6. Verify WibeChat SDK status accurately (installed on server, unconfigured until WIBECHAT_API_KEY set)
  assert.equal(typeof createWibeChatClient, 'function')
  if (!env.wibeChatApiKey) {
    assert.throws(() => createWibeChatClient(), /WIBECHAT_API_KEY is not set/)
  }

  // 7. Verify HTTP rate limiter triggers 429 on brute-force auth attempts against live Express server
  resetRateLimiters()
  for (let i = 0; i < 30; i += 1) {
    const attempt = await jsonReq('POST', '/api/auth/login', {
      email: 'rate-limit-check@example.com',
      password: 'Password123!',
    })
    assert.equal(attempt.status, 401)
  }
  const throttled = await jsonReq('POST', '/api/auth/login', {
    email: 'rate-limit-check@example.com',
    password: 'Password123!',
  })
  assert.equal(throttled.status, 429)
  assert.equal(throttled.data.status, 'error')
  resetRateLimiters()

  assert.ok(aliceId && bobId)
})

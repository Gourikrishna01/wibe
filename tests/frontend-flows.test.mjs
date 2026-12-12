import assert from 'node:assert/strict'
import test, { after, before } from 'node:test'
import { createServer } from 'vite'

function createMemoryStorage() {
  const store = new Map()
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => {
      store.set(k, String(v))
    },
    removeItem: (k) => {
      store.delete(k)
    },
    clear: () => {
      store.clear()
    },
  }
}

let vite
let React
let renderToStaticMarkup
let MemoryRouter

before(async () => {
  const localStorageMock = createMemoryStorage()
  const sessionStorageMock = createMemoryStorage()
  const classSet = new Set(['dark'])
  const metaStub = { setAttribute: () => {} }

  globalThis.window = {
    location: { href: 'http://localhost:5173/' },
    localStorage: localStorageMock,
    sessionStorage: sessionStorageMock,
  }
  globalThis.localStorage = localStorageMock
  globalThis.sessionStorage = sessionStorageMock
  globalThis.document = {
    documentElement: {
      classList: {
        toggle: (cls, force) => {
          if (force) classSet.add(cls)
          else classSet.delete(cls)
        },
        contains: (cls) => classSet.has(cls),
      },
      style: {},
    },
    querySelector: () => metaStub,
  }

  vite = await createServer({
    root: process.cwd(),
    server: { middlewareMode: true },
    appType: 'custom',
    logLevel: 'silent',
  })

  React = await import('react')
  ;({ renderToStaticMarkup } = await import('react-dom/server'))
  ;({ MemoryRouter } = await import('react-router-dom'))
})

after(async () => {
  if (vite) {
    await vite.close()
  }
})

test('validateLoginForm and validateRegisterForm catch invalid inputs cleanly', async () => {
  const { validateLoginForm, validateRegisterForm } = await vite.ssrLoadModule(
    '/src/features/auth/validation.ts',
  )

  const badLogin = validateLoginForm({ email: 'not-email', password: '' })
  assert.equal(badLogin.email, 'Please enter a valid email address')
  assert.equal(badLogin.password, 'Password is required')

  const okLogin = validateLoginForm({
    email: 'user@example.com',
    password: 'Password123!',
  })
  assert.deepEqual(okLogin, {})

  const badRegister = validateRegisterForm({
    fullName: '',
    username: 'a b',
    email: 'bad',
    password: '123',
    confirmPassword: '456',
    acceptTerms: false,
  })
  assert.ok(badRegister.fullName)
  assert.ok(badRegister.username)
  assert.ok(badRegister.email)
  assert.ok(badRegister.password)
  assert.equal(badRegister.confirmPassword, 'Passwords do not match')
  assert.ok(badRegister.acceptTerms)
})

test('validateProfileForm and validateAvatarFile validate profile rules and file bounds', async () => {
  const { validateProfileForm, validateAvatarFile } = await vite.ssrLoadModule(
    '/src/features/profile/profileValidation.ts',
  )

  const invalid = validateProfileForm({
    fullName: 'Alice',
    username: 'alice_01',
    dateOfBirth: '2026-02-31',
    gender: 'Female',
    location: 'NYC',
    bio: 'Hello',
    interests: Array.from({ length: 21 }, (_, idx) => `tag${idx}`),
  })
  assert.equal(invalid.dateOfBirth, 'Please enter a valid calendar date')
  assert.equal(invalid.interests, 'You can select at most 20 interests')

  const badMime = validateAvatarFile({ type: 'text/html', size: 120 })
  assert.equal(badMime, 'Profile picture must be a JPEG, PNG, WebP, or GIF image')

  const oversized = validateAvatarFile({ type: 'image/png', size: 6 * 1024 * 1024 })
  assert.equal(oversized, 'Profile picture must be 5 MB or smaller')

  const okFile = validateAvatarFile({ type: 'image/png', size: 1024 })
  assert.equal(okFile, null)
})

test('tokenStorage separates rememberMe storage and verifies JWT expiration', async () => {
  const { setStoredToken, getStoredToken, clearStoredToken, isTokenExpired } =
    await vite.ssrLoadModule('/src/features/auth/tokenStorage.ts')

  const encodeSeg = (obj) => Buffer.from(JSON.stringify(obj)).toString('base64url')
  const validToken = `${encodeSeg({ alg: 'HS256' })}.${encodeSeg({
    exp: Math.floor(Date.now() / 1000) + 3600,
  })}.sig`
  const expiredToken = `${encodeSeg({ alg: 'HS256' })}.${encodeSeg({
    exp: Math.floor(Date.now() / 1000) - 60,
  })}.sig`

  clearStoredToken()
  assert.equal(getStoredToken(), null)

  setStoredToken(validToken, false)
  assert.equal(globalThis.sessionStorage.getItem('wibe_social_auth_token'), validToken)
  assert.equal(globalThis.localStorage.getItem('wibe_social_auth_token'), null)

  // Verify sessionStorage isolates per-tab session ahead of shared localStorage
  const sharedTabToken = `${encodeSeg({ alg: 'HS256' })}.${encodeSeg({
    exp: Math.floor(Date.now() / 1000) + 7200,
  })}.other`
  globalThis.localStorage.setItem('wibe_social_auth_token', sharedTabToken)
  assert.equal(getStoredToken(), validToken)

  setStoredToken(validToken, true)
  assert.equal(globalThis.localStorage.getItem('wibe_social_auth_token'), validToken)
  assert.equal(globalThis.sessionStorage.getItem('wibe_social_auth_token'), null)

  assert.equal(isTokenExpired(validToken), false)
  assert.equal(isTokenExpired(expiredToken), true)
  assert.equal(isTokenExpired('malformed'), true)

  clearStoredToken()
  assert.equal(getStoredToken(), null)
})

test('formatMessageTime and formatConversationTime handle valid and invalid dates', async () => {
  const { formatMessageTime, formatConversationTime } = await vite.ssrLoadModule(
    '/src/features/messaging/formatTime.ts',
  )

  assert.equal(formatMessageTime('invalid-date'), '')
  assert.equal(formatConversationTime('invalid-date'), '')
  assert.ok(formatMessageTime(new Date().toISOString()).length > 0)
  assert.ok(formatConversationTime('2025-01-15T10:00:00.000Z').length > 0)
})

test('LoginPage, RegisterPage, ThemeToggle, and UserAvatar render core UI flows', async () => {
  const { ThemeProvider } = await vite.ssrLoadModule('/src/context/ThemeContext.tsx')
  const { NotificationProvider } = await vite.ssrLoadModule('/src/context/NotificationContext.tsx')
  const { AuthProvider } = await vite.ssrLoadModule('/src/context/AuthContext.tsx')
  const { LoginPage } = await vite.ssrLoadModule('/src/pages/LoginPage.tsx')
  const { RegisterPage } = await vite.ssrLoadModule('/src/pages/RegisterPage.tsx')
  const { UserAvatar } = await vite.ssrLoadModule('/src/components/UserAvatar.tsx')

  const wrap = (element) =>
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          NotificationProvider,
          null,
          React.createElement(AuthProvider, null, element),
        ),
      ),
    )

  const loginHtml = renderToStaticMarkup(wrap(React.createElement(LoginPage)))
  assert.match(loginHtml, /Welcome back/i)
  assert.match(loginHtml, /Remember me/i)
  assert.match(loginHtml, /Forgot password\?/i)
  assert.match(loginHtml, /Switch to light mode/i)

  const registerHtml = renderToStaticMarkup(wrap(React.createElement(RegisterPage)))
  assert.match(registerHtml, /Create your account/i)
  assert.match(registerHtml, /Confirm password/i)
  assert.match(registerHtml, /Terms &amp; Conditions/i)

  const avatarHtml = renderToStaticMarkup(
    React.createElement(UserAvatar, {
      fullName: 'Alice Rivera',
      profileImage: null,
      showPresence: true,
      isOnline: true,
    }),
  )
  assert.match(avatarHtml, />AR</)
  assert.match(avatarHtml, /title="Online"/)
})

test('ProtectedRoute hides content when unauthenticated and renders when authenticated', async () => {
  const { AuthContext } = await vite.ssrLoadModule('/src/context/authContextValue.ts')
  const { ProtectedRoute } = await vite.ssrLoadModule('/src/components/RouteGuards.tsx')

  const unauthHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/dashboard'] },
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            user: null,
            isAuthenticated: false,
            isInitializing: false,
            login: async () => {
              throw new Error('unused')
            },
            register: async () => {
              throw new Error('unused')
            },
            logout: () => {},
            refreshUser: async () => null,
            setAuthenticatedUser: () => {},
          },
        },
        React.createElement(
          ProtectedRoute,
          null,
          React.createElement('div', null, 'SECRET_DASHBOARD'),
        ),
      ),
    ),
  )
  assert.equal(unauthHtml.includes('SECRET_DASHBOARD'), false)

  const authHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/dashboard'] },
      React.createElement(
        AuthContext.Provider,
        {
          value: {
            user: {
              id: 'u1',
              fullName: 'Alice',
              username: 'alice',
              email: 'alice@example.com',
              profileImage: null,
              dateOfBirth: null,
              gender: null,
              location: null,
              bio: null,
              interests: [],
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
            isAuthenticated: true,
            isInitializing: false,
            login: async () => {
              throw new Error('unused')
            },
            register: async () => {
              throw new Error('unused')
            },
            logout: () => {},
            refreshUser: async () => null,
            setAuthenticatedUser: () => {},
          },
        },
        React.createElement(
          ProtectedRoute,
          null,
          React.createElement('div', null, 'SECRET_DASHBOARD'),
        ),
      ),
    ),
  )
  assert.equal(authHtml.includes('SECRET_DASHBOARD'), true)
})

test('activeConversationTracker tracks and clears active sender ID', async () => {
  const { getActiveOpenSenderId, setActiveOpenSenderId } = await vite.ssrLoadModule(
    '/src/features/messaging/activeConversationTracker.ts',
  )

  assert.equal(getActiveOpenSenderId(), null)
  setActiveOpenSenderId('sender-123')
  assert.equal(getActiveOpenSenderId(), 'sender-123')
  setActiveOpenSenderId(null)
  assert.equal(getActiveOpenSenderId(), null)
})

test('AppShell displays live notification, red message, and red missed-call badges in sidebar order', async () => {
  const { ThemeProvider } = await vite.ssrLoadModule('/src/context/ThemeContext.tsx')
  const { AuthContext } = await vite.ssrLoadModule('/src/context/authContextValue.ts')
  const { UserNotificationsContext } = await vite.ssrLoadModule(
    '/src/context/userNotificationsContextValue.ts',
  )
  const { AppShell } = await vite.ssrLoadModule('/src/components/AppShell.tsx')

  const renderShell = (unreadCount, unreadMessageCount, unreadMissedCallCount) =>
    renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/dashboard'] },
          React.createElement(
            AuthContext.Provider,
            {
              value: {
                user: {
                  id: 'u1',
                  fullName: 'Bob Tester',
                  username: 'bobt',
                  email: 'bob@example.com',
                  profileImage: null,
                  dateOfBirth: null,
                  gender: null,
                  location: null,
                  bio: null,
                  interests: [],
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                isAuthenticated: true,
                isInitializing: false,
                login: async () => {
                  throw new Error('unused')
                },
                register: async () => {
                  throw new Error('unused')
                },
                logout: () => {},
                refreshUser: async () => null,
                setAuthenticatedUser: () => {},
              },
            },
            React.createElement(
              UserNotificationsContext.Provider,
              {
                value: {
                  notifications: [],
                  unreadCount,
                  unreadMessageCount,
                  unreadMissedCallCount,
                  isLoading: false,
                  error: null,
                  reloadNotifications: async () => {},
                  markAsRead: async () => {},
                  markAllAsRead: async () => {},
                  markMissedCallsAsRead: async () => {},
                },
              },
              React.createElement(
                AppShell,
                { title: 'Dashboard' },
                React.createElement('div', null, 'CONTENT'),
              ),
            ),
          ),
        ),
      ),
    )

  const unreadHtml = renderShell(5, 3, 2)
  assert.match(unreadHtml, /aria-label="Notifications \(5 unread\)"/)
  assert.match(unreadHtml, /aria-label="5 unread notifications"/)
  assert.match(unreadHtml, /aria-label="3 unread messages"[^>]*from-rose-600/)
  assert.match(unreadHtml, /aria-label="2 missed calls"[^>]*from-rose-600/)

  // Verify sidebar item order matches specification
  const labels = [
    'Dashboard',
    'Discover People',
    'Messages',
    'Calls',
    'Notifications',
    'My Profile',
    'Settings',
    'Logout',
  ]
  let prevIdx = -1
  for (const label of labels) {
    const idx = unreadHtml.indexOf(`>${label}<`)
    assert.ok(idx > prevIdx, `Expected "${label}" in sidebar order after index ${prevIdx}`)
    prevIdx = idx
  }

  const clearedHtml = renderShell(0, 0, 0)
  assert.match(clearedHtml, /aria-label="Notifications"/)
  assert.equal(clearedHtml.includes('unread notifications'), false)
  assert.equal(clearedHtml.includes('unread messages'), false)
  assert.equal(clearedHtml.includes('missed calls'), false)
})

test('MessagesPage and DashboardPage display visible red unread message counts when unread messages exist', async () => {
  const { ThemeProvider } = await vite.ssrLoadModule('/src/context/ThemeContext.tsx')
  const { AuthContext } = await vite.ssrLoadModule('/src/context/authContextValue.ts')
  const { NotificationContext } = await vite.ssrLoadModule(
    '/src/context/notificationContextValue.ts',
  )
  const { SocketContext } = await vite.ssrLoadModule('/src/context/socketContextValue.ts')
  const { CallContext } = await vite.ssrLoadModule('/src/context/callContextValue.ts')
  const { UserNotificationsContext } = await vite.ssrLoadModule(
    '/src/context/userNotificationsContextValue.ts',
  )
  const { MessagesPage } = await vite.ssrLoadModule('/src/pages/MessagesPage.tsx')
  const { DashboardPage } = await vite.ssrLoadModule('/src/pages/DashboardPage.tsx')

  const wrapPage = (pageElement, unreadMessageCount) =>
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/messages'] },
        React.createElement(
          NotificationContext.Provider,
          {
            value: {
              notifications: [],
              notifySuccess: () => {},
              notifyError: () => {},
              notifyInfo: () => {},
              dismissNotification: () => {},
            },
          },
          React.createElement(
            AuthContext.Provider,
            {
              value: {
                user: {
                  id: 'u1',
                  fullName: 'Bob Tester',
                  username: 'bobt',
                  email: 'bob@example.com',
                  profileImage: null,
                  dateOfBirth: null,
                  gender: null,
                  location: null,
                  bio: null,
                  interests: [],
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
                isAuthenticated: true,
                isInitializing: false,
                login: async () => {
                  throw new Error('unused')
                },
                register: async () => {
                  throw new Error('unused')
                },
                logout: () => {},
                refreshUser: async () => null,
                setAuthenticatedUser: () => {},
              },
            },
            React.createElement(
              SocketContext.Provider,
              { value: { socket: null, isConnected: false } },
              React.createElement(
                CallContext.Provider,
                {
                  value: {
                    callUiState: 'idle',
                    activeCall: null,
                    localStream: null,
                    remoteStream: null,
                    isMuted: false,
                    isCameraOff: false,
                    durationSeconds: 0,
                    callError: null,
                    missedCallNotice: null,
                    startCall: async () => {},
                    acceptIncomingCall: async () => {},
                    rejectIncomingCall: () => {},
                    endCurrentCall: () => {},
                    toggleMute: () => {},
                    toggleCamera: () => {},
                    dismissCallError: () => {},
                    dismissMissedNotice: () => {},
                  },
                },
                React.createElement(
                  UserNotificationsContext.Provider,
                  {
                    value: {
                      notifications: [],
                      unreadCount: 0,
                      unreadMessageCount,
                      unreadMissedCallCount: 0,
                      isLoading: false,
                      error: null,
                      reloadNotifications: async () => {},
                      markAsRead: async () => {},
                      markAllAsRead: async () => {},
                      markMissedCallsAsRead: async () => {},
                    },
                  },
                  pageElement,
                ),
              ),
            ),
          ),
        ),
      ),
    )

  const messagesUnreadHtml = renderToStaticMarkup(
    wrapPage(React.createElement(MessagesPage), 3),
  )
  assert.match(messagesUnreadHtml, /3 unread/)
  assert.match(messagesUnreadHtml, /aria-label="3 unread messages in conversations"[^>]*from-rose-600/)
  assert.match(messagesUnreadHtml, /3 unread messages waiting/)

  const messagesZeroHtml = renderToStaticMarkup(
    wrapPage(React.createElement(MessagesPage), 0),
  )
  assert.equal(messagesZeroHtml.includes('unread messages in conversations'), false)

  const dashboardUnreadHtml = renderToStaticMarkup(
    wrapPage(React.createElement(DashboardPage), 3),
  )
  assert.match(dashboardUnreadHtml, /Recent Conversations[\s\S]*3 unread/)
})

test('isMessageSentByUser and MessageBubbleList align sent right and received left across both accounts', async () => {
  const { getMessageSenderId, isMessageSentByUser } = await vite.ssrLoadModule(
    '/src/features/messaging/messageOwnership.ts',
  )
  const { MessageBubbleList } = await vite.ssrLoadModule(
    '/src/components/MessageBubbleList.tsx',
  )

  const aliceId = '11111111-1111-4111-8111-111111111111'
  const bobId = '22222222-2222-4222-8222-222222222222'

  assert.equal(getMessageSenderId({ senderId: ` ${aliceId.toUpperCase()} ` }), aliceId)
  assert.equal(getMessageSenderId({ senderId: '', sender_id: 42 }), '42')

  // Must rely strictly on senderId, never receiverId
  assert.equal(
    isMessageSentByUser({ senderId: bobId, receiverId: aliceId }, aliceId),
    false,
  )
  assert.equal(
    isMessageSentByUser({ senderId: aliceId.toUpperCase(), receiverId: aliceId }, aliceId),
    true,
  )
  assert.equal(isMessageSentByUser({ senderId: aliceId }, null), false)

  const conversationMessages = [
    {
      id: 'm1',
      conversationId: 'c1',
      senderId: aliceId,
      receiverId: bobId,
      message: 'Hey Bob from Alice',
      messageType: 'text',
      isRead: true,
      createdAt: '2026-12-12T10:00:00.000Z',
    },
    {
      id: 'm2',
      conversationId: 'c1',
      senderId: bobId,
      receiverId: aliceId,
      message: 'Hey Alice reply from Bob',
      messageType: 'text',
      isRead: false,
      createdAt: '2026-12-12T10:01:00.000Z',
    },
  ]

  // Account A (Alice) view: Alice's message on RIGHT, Bob's reply on LEFT with Bob's avatar
  const aliceHtml = renderToStaticMarkup(
    React.createElement(MessageBubbleList, {
      messages: conversationMessages,
      currentUserId: aliceId,
      participant: { fullName: 'Bob Audit', profileImage: null },
    }),
  )
  assert.match(
    aliceHtml,
    /data-message-alignment="right"[\s\S]*justify-end[\s\S]*ml-auto[\s\S]*Hey Bob from Alice[\s\S]*· Read/,
  )
  assert.match(
    aliceHtml,
    /data-message-alignment="left"[\s\S]*justify-start[\s\S]*Bob Audit avatar[\s\S]*mr-auto[\s\S]*Hey Alice reply from Bob/,
  )

  // Account B (Bob) view: Alice's message on LEFT with Alice's avatar, Bob's reply on RIGHT
  const bobHtml = renderToStaticMarkup(
    React.createElement(MessageBubbleList, {
      messages: conversationMessages,
      currentUserId: bobId,
      participant: { fullName: 'Alice Audit', profileImage: null },
    }),
  )
  assert.match(
    bobHtml,
    /data-message-alignment="left"[\s\S]*justify-start[\s\S]*Alice Audit avatar[\s\S]*mr-auto[\s\S]*Hey Bob from Alice/,
  )
  assert.match(
    bobHtml,
    /data-message-alignment="right"[\s\S]*justify-end[\s\S]*ml-auto[\s\S]*Hey Alice reply from Bob[\s\S]*· Sent/,
  )
})

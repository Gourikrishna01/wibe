import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { FormInput } from '../components/FormInput'
import { PasswordInput } from '../components/PasswordInput'
import { PrimaryButton } from '../components/PrimaryButton'
import { UserAvatar } from '../components/UserAvatar'
import { useAuth } from '../hooks/useAuth'
import { useNotifications } from '../hooks/useNotifications'
import { useTheme } from '../hooks/useTheme'
import { extractApiErrorMessage } from '../services/httpClient'
import {
  blockUser,
  changeUserPassword,
  deleteUserAccount,
  fetchSettings,
  saveNotificationSettings,
  savePrivacySettings,
  saveSettings,
  unblockUser,
} from '../services/settingsApi'
import type { UserSettings, WhoCanMessage } from '../types/settings'

interface ToggleRowProps {
  id: string
  title: string
  description: string
  checked: boolean
  disabled?: boolean
  onChange: (checked: boolean) => void
}

function ToggleRow({
  id,
  title,
  description,
  checked,
  disabled,
  onChange,
}: ToggleRowProps) {
  return (
    <div className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
      <div className="space-y-0.5">
        <label
          htmlFor={id}
          className="block cursor-pointer text-sm font-medium text-slate-900 dark:text-white"
        >
          {title}
        </label>
        <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">{description}</p>
      </div>

      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          checked
            ? 'bg-gradient-to-r from-violet-500 to-blue-500'
            : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
            checked ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </button>
    </div>
  )
}

export function SettingsPage() {
  const navigate = useNavigate()
  const { logout, setAuthenticatedUser } = useAuth()
  const { notifyError, notifySuccess } = useNotifications()
  const { theme, setTheme } = useTheme()

  const [savedSettings, setSavedSettings] = useState<UserSettings | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Account & preference draft state
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')

  // Privacy state
  const [showOnlineStatus, setShowOnlineStatus] = useState(true)
  const [whoCanMessage, setWhoCanMessage] = useState<WhoCanMessage>('everyone')
  const [blockUsernameDraft, setBlockUsernameDraft] = useState('')
  const [isBlocking, setIsBlocking] = useState(false)

  // Notification state
  const [messageNotifications, setMessageNotifications] = useState(true)
  const [incomingCallNotifications, setIncomingCallNotifications] =
    useState(true)
  const [missedCallNotifications, setMissedCallNotifications] = useState(true)

  // Save Changes feedback
  const [isSavingSettings, setIsSavingSettings] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSuccess, setSettingsSuccess] = useState<string | null>(null)

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmNewPassword, setConfirmNewPassword] = useState('')
  const [isChangingPassword, setIsChangingPassword] = useState(false)
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null)

  // Account deletion state
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deletePassword, setDeletePassword] = useState('')
  const [isDeletingAccount, setIsDeletingAccount] = useState(false)
  const [deleteError, setDeleteError] = useState<string | null>(null)

  const applySettingsToForm = (data: UserSettings) => {
    setFullName(data.account.fullName)
    setUsername(data.account.username)
    setEmail(data.account.email)
    setShowOnlineStatus(data.privacy.showOnlineStatus)
    setWhoCanMessage(data.privacy.whoCanMessage)
    setMessageNotifications(data.notifications.messageNotifications)
    setIncomingCallNotifications(data.notifications.incomingCallNotifications)
    setMissedCallNotifications(data.notifications.missedCallNotifications)
  }

  useEffect(() => {
    let active = true

    fetchSettings()
      .then((data) => {
        if (!active) {
          return
        }
        setSavedSettings(data)
        applySettingsToForm(data)
        setLoadError(null)
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(extractApiErrorMessage(err, 'Unable to load settings.'))
        }
      })
      .finally(() => {
        if (active) {
          setIsLoading(false)
        }
      })

    return () => {
      active = false
    }
  }, [])

  const hasUnsavedChanges = savedSettings
    ? fullName !== savedSettings.account.fullName ||
      username !== savedSettings.account.username ||
      email !== savedSettings.account.email ||
      showOnlineStatus !== savedSettings.privacy.showOnlineStatus ||
      whoCanMessage !== savedSettings.privacy.whoCanMessage ||
      messageNotifications !== savedSettings.notifications.messageNotifications ||
      incomingCallNotifications !==
        savedSettings.notifications.incomingCallNotifications ||
      missedCallNotifications !==
        savedSettings.notifications.missedCallNotifications
    : false

  const handleSaveChanges = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSettingsError(null)
    setSettingsSuccess(null)

    const cleanName = fullName.trim()
    const cleanUsername = username.trim().toLowerCase()
    const cleanEmail = email.trim().toLowerCase()

    if (!cleanName || cleanName.length > 120) {
      setSettingsError('Full name must be between 1 and 120 characters.')
      return
    }
    if (
      cleanUsername.length < 3 ||
      cleanUsername.length > 50 ||
      !/^[a-zA-Z0-9_.]+$/.test(cleanUsername)
    ) {
      setSettingsError(
        'Username must be 3–50 characters using letters, numbers, underscores, or periods.',
      )
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setSettingsError('Please enter a valid email address.')
      return
    }

    setIsSavingSettings(true)
    try {
      const accountRes = await saveSettings({
        fullName: cleanName,
        username: cleanUsername,
        email: cleanEmail,
        showOnlineStatus,
        whoCanMessage,
        messageNotifications,
        incomingCallNotifications,
        missedCallNotifications,
      })

      await savePrivacySettings({ showOnlineStatus, whoCanMessage })
      const latestSettings = await saveNotificationSettings({
        messageNotifications,
        incomingCallNotifications,
        missedCallNotifications,
      })

      setSavedSettings(latestSettings)
      applySettingsToForm(latestSettings)
      if (accountRes.user) {
        setAuthenticatedUser(accountRes.user)
      }

      const msg = 'Your settings have been saved.'
      setSettingsSuccess(msg)
      notifySuccess(msg)
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to save your settings.')
      setSettingsError(msg)
      notifyError(msg)
    } finally {
      setIsSavingSettings(false)
    }
  }

  const handleCancelChanges = () => {
    if (!savedSettings) {
      return
    }
    applySettingsToForm(savedSettings)
    setSettingsError(null)
    setSettingsSuccess(null)
  }

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setPasswordError(null)
    setPasswordSuccess(null)

    if (!currentPassword) {
      setPasswordError('Please enter your current password.')
      return
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      setPasswordError('New password must be between 8 and 128 characters.')
      return
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New password and confirmation do not match.')
      return
    }

    setIsChangingPassword(true)
    try {
      const msg = await changeUserPassword({
        currentPassword,
        newPassword,
        confirmPassword: confirmNewPassword,
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmNewPassword('')
      setPasswordSuccess(msg)
      notifySuccess(msg)
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to change password.')
      setPasswordError(msg)
      notifyError(msg)
    } finally {
      setIsChangingPassword(false)
    }
  }

  const handleBlockUser = async () => {
    const clean = blockUsernameDraft.trim()
    if (!clean) {
      return
    }
    setIsBlocking(true)
    setSettingsError(null)
    try {
      const updated = await blockUser(clean)
      setSavedSettings(updated)
      setBlockUsernameDraft('')
      notifySuccess('User added to blocked list.')
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to block user.')
      setSettingsError(msg)
      notifyError(msg)
    } finally {
      setIsBlocking(false)
    }
  }

  const handleUnblockUser = async (blockedUserId: string) => {
    setSettingsError(null)
    try {
      const updated = await unblockUser(blockedUserId)
      setSavedSettings(updated)
      notifySuccess('User unblocked.')
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to unblock user.')
      setSettingsError(msg)
      notifyError(msg)
    }
  }

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const handleDeleteAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setDeleteError(null)

    if (deleteConfirmText.trim() !== 'DELETE') {
      setDeleteError('Please type DELETE in uppercase to confirm.')
      return
    }
    if (!deletePassword) {
      setDeleteError('Please enter your current password.')
      return
    }

    setIsDeletingAccount(true)
    try {
      await deleteUserAccount({
        password: deletePassword,
        confirmation: deleteConfirmText.trim(),
      })
      logout({ silent: true })
      notifySuccess('Your account has been permanently deleted.')
      navigate('/login', { replace: true })
    } catch (err) {
      const msg = extractApiErrorMessage(err, 'Unable to delete account.')
      setDeleteError(msg)
      notifyError(msg)
    } finally {
      setIsDeletingAccount(false)
    }
  }

  return (
    <AppShell
      title="Settings"
      subtitle="Manage your account, privacy controls, and notifications"
    >
      <div className="space-y-6">
        {loadError && <AlertBanner variant="error" message={loadError} />}

        {isLoading ? (
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white/85 p-8 text-sm text-slate-600 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-300">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
            <span>Loading settings from PostgreSQL...</span>
          </div>
        ) : (
          <>
            {/* Appearance / Theme Settings */}
            <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Appearance
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Choose your preferred interface theme across WibeSocial.
              </p>

              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setTheme('dark')}
                  aria-pressed={theme === 'dark'}
                  className={`flex items-center justify-between gap-4 rounded-2xl border p-4 text-left transition ${
                    theme === 'dark'
                      ? 'border-violet-500 bg-violet-50/80 ring-1 ring-violet-400/50 dark:border-violet-400/60 dark:bg-violet-500/15'
                      : 'border-slate-200 bg-slate-50/90 hover:border-slate-300 dark:border-white/10 dark:bg-slate-950/60 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#060A1A] text-amber-300 ring-1 ring-white/15">
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
                      </svg>
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Dark Mode
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Deep navy canvas with glowing violet accents
                      </p>
                    </div>
                  </div>
                  <span
                    className={`h-4 w-4 rounded-full border-2 ${
                      theme === 'dark'
                        ? 'border-violet-500 bg-violet-500'
                        : 'border-slate-400 dark:border-slate-600'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  onClick={() => setTheme('light')}
                  aria-pressed={theme === 'light'}
                  className={`flex items-center justify-between gap-4 rounded-2xl border p-4 text-left transition ${
                    theme === 'light'
                      ? 'border-violet-500 bg-violet-50/90 ring-1 ring-violet-400/50 dark:border-violet-400/60 dark:bg-violet-500/15'
                      : 'border-slate-200 bg-slate-50/90 hover:border-slate-300 dark:border-white/10 dark:bg-slate-950/60 dark:hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-amber-500 shadow-sm">
                      <svg className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <circle cx="12" cy="12" r="4" />
                        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
                      </svg>
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white">
                        Light Mode
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Bright frosted cards with crisp indigo contrast
                      </p>
                    </div>
                  </div>
                  <span
                    className={`h-4 w-4 rounded-full border-2 ${
                      theme === 'light'
                        ? 'border-violet-500 bg-violet-500'
                        : 'border-slate-400 dark:border-slate-600'
                    }`}
                  />
                </button>
              </div>
            </section>

            {/* Preferences Form: Account Info + Privacy + Notifications */}
            <form onSubmit={handleSaveChanges} noValidate className="space-y-6">
              {settingsError && (
                <AlertBanner variant="error" message={settingsError} />
              )}
              {settingsSuccess && (
                <AlertBanner variant="success" message={settingsSuccess} />
              )}

              {/* 1. Account Settings */}
              <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Account Settings
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Update your name, username, and email address.
                </p>

                <div className="mt-6 grid gap-5 sm:grid-cols-2">
                  <FormInput
                    id="settings-full-name"
                    label="Full name"
                    type="text"
                    value={fullName}
                    disabled={isSavingSettings}
                    onChange={(e) => setFullName(e.target.value)}
                  />
                  <FormInput
                    id="settings-username"
                    label="Username"
                    type="text"
                    value={username}
                    disabled={isSavingSettings}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                  <div className="sm:col-span-2">
                    <FormInput
                      id="settings-email"
                      label="Email address"
                      type="email"
                      value={email}
                      disabled={isSavingSettings}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                  </div>
                </div>
              </section>

              {/* 2. Privacy Settings */}
              <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Privacy Settings
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Control your online visibility, messaging access, and blocked
                  users.
                </p>

                <div className="mt-6 space-y-4">
                  <ToggleRow
                    id="settings-online-status"
                    title="Show online status"
                    description="Allow other members to see when you are active on WibeSocial."
                    checked={showOnlineStatus}
                    disabled={isSavingSettings}
                    onChange={setShowOnlineStatus}
                  />

                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                    <label
                      htmlFor="settings-who-can-message"
                      className="block text-sm font-medium text-slate-900 dark:text-white"
                    >
                      Who can message me
                    </label>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Restrict who can initiate new chats with your account.
                    </p>
                    <select
                      id="settings-who-can-message"
                      value={whoCanMessage}
                      disabled={isSavingSettings}
                      onChange={(e) =>
                        setWhoCanMessage(e.target.value as WhoCanMessage)
                      }
                      className="mt-3 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 sm:max-w-xs dark:border-slate-700/80 dark:bg-slate-900 dark:text-white dark:focus:border-violet-400 dark:focus:ring-violet-500/25"
                    >
                      <option value="everyone">Everyone</option>
                      <option value="connections">
                        Existing connections only
                      </option>
                      <option value="nobody">Nobody</option>
                    </select>
                  </div>

                  {/* Blocked Users */}
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                    <h3 className="text-sm font-medium text-slate-900 dark:text-white">
                      Blocked Users
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Blocked users cannot message or call you and are hidden
                      from Discover People.
                    </p>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={blockUsernameDraft}
                        disabled={isBlocking}
                        onChange={(e) => setBlockUsernameDraft(e.target.value)}
                        placeholder="Block by username (e.g. alex_rivera)"
                        aria-label="Username to block"
                        className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700/80 dark:bg-slate-900 dark:text-white dark:placeholder-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-500/25"
                      />
                      <button
                        type="button"
                        disabled={isBlocking || !blockUsernameDraft.trim()}
                        onClick={() => void handleBlockUser()}
                        className="shrink-0 rounded-xl border border-rose-300 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500/25"
                      >
                        {isBlocking ? 'Blocking...' : 'Block User'}
                      </button>
                    </div>

                    {savedSettings && savedSettings.privacy.blockedUsers.length > 0 ? (
                      <ul className="mt-4 space-y-2">
                        {savedSettings.privacy.blockedUsers.map((blocked) => (
                          <li
                            key={blocked.id}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 dark:border-white/8 dark:bg-slate-900/80"
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <UserAvatar
                                fullName={blocked.fullName}
                                profileImage={blocked.profileImage}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-slate-900 dark:text-white">
                                  {blocked.fullName}
                                </p>
                                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                                  @{blocked.username}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void handleUnblockUser(blocked.id)}
                              className="shrink-0 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                            >
                              Unblock
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                        You have not blocked any users.
                      </p>
                    )}
                  </div>
                </div>
              </section>

              {/* 3. Notification Settings */}
              <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Notification Settings
                </h2>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Choose which real-time alerts are saved and delivered to your
                  account.
                </p>

                <div className="mt-6 space-y-3">
                  <ToggleRow
                    id="settings-notif-messages"
                    title="Message notifications"
                    description="Receive notifications when someone sends you a new message."
                    checked={messageNotifications}
                    disabled={isSavingSettings}
                    onChange={setMessageNotifications}
                  />
                  <ToggleRow
                    id="settings-notif-incoming-calls"
                    title="Incoming call notifications"
                    description="Receive notifications for incoming audio and video calls."
                    checked={incomingCallNotifications}
                    disabled={isSavingSettings}
                    onChange={setIncomingCallNotifications}
                  />
                  <ToggleRow
                    id="settings-notif-missed-calls"
                    title="Missed call notifications"
                    description="Receive notifications when you miss an audio or video call."
                    checked={missedCallNotifications}
                    disabled={isSavingSettings}
                    onChange={setMissedCallNotifications}
                  />
                </div>
              </section>

              {/* Save Changes & Cancel Bar */}
              <div className="flex flex-wrap items-center justify-end gap-3 rounded-2xl border border-slate-200 bg-white/90 px-5 py-4 shadow-sm backdrop-blur-xl dark:border-white/10 dark:bg-slate-900/90">
                <button
                  type="button"
                  disabled={!hasUnsavedChanges || isSavingSettings}
                  onClick={handleCancelChanges}
                  className="rounded-xl border border-slate-200 bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <PrimaryButton
                  type="submit"
                  fullWidth={false}
                  disabled={!hasUnsavedChanges}
                  isLoading={isSavingSettings}
                  loadingText="Saving..."
                >
                  Save Changes
                </PrimaryButton>
              </div>
            </form>

            {/* Change Password Section */}
            <section className="rounded-3xl border border-slate-200 bg-white/85 p-6 shadow-md backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Change Password
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Verify your current password before setting a new one.
              </p>

              <form
                onSubmit={handleChangePassword}
                noValidate
                className="mt-6 space-y-4"
              >
                {passwordError && (
                  <AlertBanner variant="error" message={passwordError} />
                )}
                {passwordSuccess && (
                  <AlertBanner variant="success" message={passwordSuccess} />
                )}

                <div className="grid gap-4 lg:grid-cols-3">
                  <PasswordInput
                    id="settings-current-password"
                    label="Current password"
                    autoComplete="current-password"
                    value={currentPassword}
                    disabled={isChangingPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                  />
                  <PasswordInput
                    id="settings-new-password"
                    label="New password"
                    autoComplete="new-password"
                    hint="Minimum 8 characters"
                    value={newPassword}
                    disabled={isChangingPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <PasswordInput
                    id="settings-confirm-new-password"
                    label="Confirm new password"
                    autoComplete="new-password"
                    value={confirmNewPassword}
                    disabled={isChangingPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                  />
                </div>

                <div className="flex justify-end pt-2">
                  <PrimaryButton
                    type="submit"
                    fullWidth={false}
                    isLoading={isChangingPassword}
                    loadingText="Updating password..."
                  >
                    Update Password
                  </PrimaryButton>
                </div>
              </form>
            </section>

            {/* 4. Account Management */}
            <section className="rounded-3xl border border-rose-200 bg-white/85 p-6 shadow-md backdrop-blur-xl sm:p-8 dark:border-rose-500/25 dark:bg-slate-900/75">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                Account Management
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Sign out of your current session or permanently delete your
                account and associated data.
              </p>

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleLogout}
                  className="rounded-xl border border-slate-200 bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Logout
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm((prev) => !prev)
                    setDeleteError(null)
                  }}
                  className="rounded-xl border border-rose-300 bg-rose-50 px-5 py-2.5 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-400/40 dark:bg-rose-600/20 dark:text-rose-200 dark:hover:bg-rose-600/35"
                >
                  Delete Account
                </button>
              </div>

              {showDeleteConfirm && (
                <form
                  onSubmit={handleDeleteAccount}
                  noValidate
                  className="mt-6 space-y-4 rounded-2xl border border-rose-300 bg-rose-50/90 p-5 dark:border-rose-500/40 dark:bg-rose-950/25"
                >
                  <div>
                    <h3 className="text-sm font-semibold text-rose-800 dark:text-rose-200">
                      Confirm Permanent Account Deletion
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-rose-700 dark:text-rose-200/80">
                      This permanently deletes your profile, conversations,
                      messages, call history, notifications, and settings from
                      PostgreSQL. This action cannot be undone.
                    </p>
                  </div>

                  {deleteError && (
                    <AlertBanner variant="error" message={deleteError} />
                  )}

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormInput
                      id="delete-confirm-text"
                      label='Type "DELETE" to confirm'
                      type="text"
                      placeholder="DELETE"
                      value={deleteConfirmText}
                      disabled={isDeletingAccount}
                      onChange={(e) => setDeleteConfirmText(e.target.value)}
                    />
                    <PasswordInput
                      id="delete-confirm-password"
                      label="Current password"
                      autoComplete="current-password"
                      value={deletePassword}
                      disabled={isDeletingAccount}
                      onChange={(e) => setDeletePassword(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-wrap justify-end gap-3 pt-1">
                    <button
                      type="button"
                      disabled={isDeletingAccount}
                      onClick={() => {
                        setShowDeleteConfirm(false)
                        setDeleteConfirmText('')
                        setDeletePassword('')
                        setDeleteError(null)
                      }}
                      className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isDeletingAccount}
                      className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-5 py-2 text-xs font-semibold text-white shadow-lg shadow-rose-950/60 transition hover:bg-rose-500 disabled:opacity-60"
                    >
                      {isDeletingAccount && (
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      )}
                      <span>
                        {isDeletingAccount
                          ? 'Deleting account...'
                          : 'Permanently Delete Account'}
                      </span>
                    </button>
                  </div>
                </form>
              )}
            </section>
          </>
        )}
      </div>
    </AppShell>
  )
}

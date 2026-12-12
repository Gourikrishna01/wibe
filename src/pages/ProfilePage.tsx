import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AlertBanner } from '../components/AlertBanner'
import { AppShell } from '../components/AppShell'
import { FormInput } from '../components/FormInput'
import { PrimaryButton } from '../components/PrimaryButton'
import { UserAvatar } from '../components/UserAvatar'
import {
  validateAvatarFile,
  validateProfileForm,
  type ProfileFormErrors,
} from '../features/profile/profileValidation'
import { useAuth } from '../hooks/useAuth'
import { useNotifications } from '../hooks/useNotifications'
import { extractApiErrorMessage } from '../services/httpClient'
import {
  fetchMyProfile,
  updateMyProfile,
  uploadProfileAvatar,
} from '../services/profileApi'
import type { AuthUser } from '../types/auth'

const GENDER_OPTIONS = [
  '',
  'Female',
  'Male',
  'Non-binary',
  'Other',
  'Prefer not to say',
]

const SUGGESTED_INTERESTS = [
  'Music',
  'Travel',
  'Photography',
  'Fitness',
  'Coffee',
  'Movies',
  'Tech',
  'Cooking',
  'Art',
  'Gaming',
]

export function ProfilePage() {
  const { user, setAuthenticatedUser } = useAuth()
  const { notifyError, notifySuccess } = useNotifications()
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const [profile, setProfile] = useState<AuthUser | null>(user)
  const [isLoading, setIsLoading] = useState(true)
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)

  // Form state
  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [dateOfBirth, setDateOfBirth] = useState('')
  const [gender, setGender] = useState('')
  const [location, setLocation] = useState('')
  const [bio, setBio] = useState('')
  const [interests, setInterests] = useState<string[]>([])
  const [interestDraft, setInterestDraft] = useState('')
  const [selectedAvatarFile, setSelectedAvatarFile] = useState<File | null>(null)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null)
  const [removeAvatar, setRemoveAvatar] = useState(false)
  const [errors, setErrors] = useState<ProfileFormErrors>({})

  const syncFormFromProfile = (source: AuthUser) => {
    setFullName(source.fullName)
    setUsername(source.username)
    setDateOfBirth(source.dateOfBirth ?? '')
    setGender(source.gender ?? '')
    setLocation(source.location ?? '')
    setBio(source.bio ?? '')
    setInterests(source.interests ?? [])
    setInterestDraft('')
    setSelectedAvatarFile(null)
    setAvatarPreviewUrl(null)
    setRemoveAvatar(false)
    setErrors({})
    setSaveError(null)
  }

  useEffect(() => {
    let active = true

    async function loadProfile() {
      setIsLoading(true)
      setLoadError(null)
      try {
        const fresh = await fetchMyProfile()
        if (!active) {
          return
        }
        setProfile(fresh)
        setAuthenticatedUser(fresh)
        syncFormFromProfile(fresh)
      } catch (err) {
        if (!active) {
          return
        }
        setLoadError(extractApiErrorMessage(err, 'Unable to load your profile.'))
      } finally {
        if (active) {
          setIsLoading(false)
        }
      }
    }

    void loadProfile()

    return () => {
      active = false
    }
  }, [setAuthenticatedUser])

  useEffect(() => {
    return () => {
      if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreviewUrl)
      }
    }
  }, [avatarPreviewUrl])

  const addInterest = (raw: string) => {
    const clean = raw.trim()
    if (!clean) {
      return
    }
    if (clean.length > 40) {
      setErrors((prev) => ({
        ...prev,
        interests: 'Each interest must be 40 characters or less',
      }))
      return
    }
    if (interests.length >= 20) {
      setErrors((prev) => ({
        ...prev,
        interests: 'You can select at most 20 interests',
      }))
      return
    }
    if (interests.some((item) => item.toLowerCase() === clean.toLowerCase())) {
      setInterestDraft('')
      return
    }

    setInterests((prev) => [...prev, clean])
    setInterestDraft('')
    setErrors((prev) => ({ ...prev, interests: undefined }))
  }

  const removeInterest = (target: string) => {
    setInterests((prev) => prev.filter((item) => item !== target))
    setErrors((prev) => ({ ...prev, interests: undefined }))
  }

  const handleAvatarSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) {
      return
    }

    const validationError = validateAvatarFile(file)
    if (validationError) {
      setSaveError(validationError)
      notifyError(validationError)
      return
    }

    setSaveError(null)

    if (isEditing) {
      if (avatarPreviewUrl && avatarPreviewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(avatarPreviewUrl)
      }
      setSelectedAvatarFile(file)
      setAvatarPreviewUrl(URL.createObjectURL(file))
      setRemoveAvatar(false)
      return
    }

    // Immediate upload when in view mode
    setIsUploadingAvatar(true)
    try {
      const updated = await uploadProfileAvatar(file)
      setProfile(updated)
      setAuthenticatedUser(updated)
      syncFormFromProfile(updated)
      notifySuccess('Profile picture updated!')
    } catch (err) {
      const message = extractApiErrorMessage(err, 'Failed to upload profile picture.')
      setLoadError(message)
      notifyError(message)
    } finally {
      setIsUploadingAvatar(false)
    }
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSaveError(null)

    const validationErrors = validateProfileForm({
      fullName,
      username,
      dateOfBirth,
      gender,
      location,
      bio,
      interests,
    })

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }

    setErrors({})
    setIsSaving(true)

    try {
      const updated = await updateMyProfile(
        {
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          dateOfBirth: dateOfBirth.trim() || null,
          gender: gender.trim() || null,
          location: location.trim() || null,
          bio: bio.trim() || null,
          interests,
          ...(removeAvatar && !selectedAvatarFile ? { profileImage: null } : {}),
        },
        selectedAvatarFile,
      )

      setProfile(updated)
      setAuthenticatedUser(updated)
      syncFormFromProfile(updated)
      setIsEditing(false)
      notifySuccess('Your profile has been updated.')
    } catch (err) {
      const message = extractApiErrorMessage(err, 'Unable to save profile changes.')
      setSaveError(message)
      notifyError(message)
    } finally {
      setIsSaving(false)
    }
  }

  const activeProfile = profile ?? user
  const displayAvatar = removeAvatar
    ? null
    : avatarPreviewUrl ?? activeProfile?.profileImage ?? null

  return (
    <AppShell
      title="My Profile"
      subtitle="View and manage your personal details stored in PostgreSQL"
      actions={
        activeProfile && !isEditing ? (
          <button
            type="button"
            onClick={() => {
              syncFormFromProfile(activeProfile)
              setIsEditing(true)
            }}
            className="rounded-xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-950/60 transition hover:from-violet-500 hover:via-indigo-500 hover:to-blue-500"
          >
            Edit Profile
          </button>
        ) : null
      }
    >
      <div className="space-y-6">
        {loadError && <AlertBanner variant="error" message={loadError} />}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleAvatarSelected}
        />

        {isLoading && !activeProfile ? (
          <div className="flex items-center gap-3 rounded-3xl border border-slate-200 bg-white/85 p-8 text-sm text-slate-600 shadow-sm dark:border-white/10 dark:bg-slate-900/75 dark:text-slate-300">
            <span className="h-5 w-5 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-400" />
            <span>Loading your profile...</span>
          </div>
        ) : activeProfile ? (
          isEditing ? (
            <form
              onSubmit={handleSubmit}
              noValidate
              className="rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-xl backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75 dark:shadow-2xl"
            >
              <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6 dark:border-white/10">
                <div className="flex items-center gap-4">
                  <UserAvatar
                    fullName={fullName || activeProfile.fullName}
                    profileImage={displayAvatar}
                    size="xl"
                  />
                  <div className="space-y-2">
                    <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                      Profile Picture
                    </h2>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => fileInputRef.current?.click()}
                        className="rounded-xl border border-violet-300 bg-violet-50 px-3.5 py-1.5 text-xs font-medium text-violet-700 transition hover:bg-violet-100 disabled:opacity-60 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                      >
                        {selectedAvatarFile ? 'Change Selected Photo' : 'Upload Photo'}
                      </button>
                      {(displayAvatar || selectedAvatarFile) && (
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => {
                            setSelectedAvatarFile(null)
                            setAvatarPreviewUrl(null)
                            setRemoveAvatar(true)
                          }}
                          className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-400/30 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      JPEG, PNG, WebP, or GIF up to 5 MB.
                    </p>
                  </div>
                </div>
              </div>

              {saveError && (
                <div className="mb-5">
                  <AlertBanner variant="error" message={saveError} />
                </div>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <FormInput
                  id="profile-full-name"
                  label="Full name"
                  type="text"
                  value={fullName}
                  disabled={isSaving}
                  error={errors.fullName}
                  onChange={(e) => {
                    setFullName(e.target.value)
                    if (errors.fullName) {
                      setErrors((prev) => ({ ...prev, fullName: undefined }))
                    }
                  }}
                />

                <FormInput
                  id="profile-username"
                  label="Username"
                  type="text"
                  value={username}
                  disabled={isSaving}
                  error={errors.username}
                  hint="3–50 characters: letters, numbers, _, ."
                  onChange={(e) => {
                    setUsername(e.target.value)
                    if (errors.username) {
                      setErrors((prev) => ({ ...prev, username: undefined }))
                    }
                  }}
                />

                <FormInput
                  id="profile-dob"
                  label="Date of birth"
                  type="date"
                  value={dateOfBirth}
                  disabled={isSaving}
                  error={errors.dateOfBirth}
                  onChange={(e) => {
                    setDateOfBirth(e.target.value)
                    if (errors.dateOfBirth) {
                      setErrors((prev) => ({ ...prev, dateOfBirth: undefined }))
                    }
                  }}
                />

                <div className="space-y-1.5">
                  <label
                    htmlFor="profile-gender"
                    className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                  >
                    Gender
                  </label>
                  <select
                    id="profile-gender"
                    value={gender}
                    disabled={isSaving}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition outline-none hover:border-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 disabled:opacity-60 dark:border-slate-700/80 dark:bg-slate-950/75 dark:text-white dark:hover:border-slate-600 dark:focus:border-violet-400 dark:focus:ring-violet-500/25"
                  >
                    {GENDER_OPTIONS.map((option) => (
                      <option key={option || 'unset'} value={option} className="bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
                        {option || 'Select gender (optional)'}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <FormInput
                    id="profile-location"
                    label="Location"
                    type="text"
                    placeholder="City, Country"
                    value={location}
                    disabled={isSaving}
                    error={errors.location}
                    onChange={(e) => {
                      setLocation(e.target.value)
                      if (errors.location) {
                        setErrors((prev) => ({ ...prev, location: undefined }))
                      }
                    }}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="profile-bio"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                    >
                      Bio
                    </label>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {bio.length}/500
                    </span>
                  </div>
                  <textarea
                    id="profile-bio"
                    rows={4}
                    placeholder="Share a little about your story, passions, and what brings you here..."
                    value={bio}
                    disabled={isSaving}
                    onChange={(e) => {
                      setBio(e.target.value)
                      if (errors.bio) {
                        setErrors((prev) => ({ ...prev, bio: undefined }))
                      }
                    }}
                    className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 transition outline-none dark:bg-slate-950/75 dark:text-white dark:placeholder-slate-500 ${
                      errors.bio
                        ? 'border-rose-400 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 dark:border-rose-500/70 dark:focus:border-rose-400 dark:focus:ring-rose-500/25'
                        : 'border-slate-300 hover:border-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700/80 dark:hover:border-slate-600 dark:focus:border-violet-400 dark:focus:ring-violet-500/25'
                    } disabled:opacity-60`}
                  />
                  {errors.bio && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{errors.bio}</p>
                  )}
                </div>

                {/* Interests Editor */}
                <div className="space-y-3 sm:col-span-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="profile-interest-input"
                      className="block text-sm font-medium text-slate-700 dark:text-slate-200"
                    >
                      Interests
                    </label>
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      {interests.length}/20 selected
                    </span>
                  </div>

                  <div className="flex gap-2">
                    <input
                      id="profile-interest-input"
                      type="text"
                      placeholder="Add an interest (e.g. Hiking)"
                      value={interestDraft}
                      disabled={isSaving}
                      onChange={(e) => setInterestDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          addInterest(interestDraft)
                        }
                      }}
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 placeholder-slate-400 transition outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-500/20 dark:border-slate-700/80 dark:bg-slate-950/75 dark:text-white dark:placeholder-slate-500 dark:focus:border-violet-400 dark:focus:ring-violet-500/25"
                    />
                    <button
                      type="button"
                      disabled={isSaving || !interestDraft.trim()}
                      onClick={() => addInterest(interestDraft)}
                      className="shrink-0 rounded-xl border border-violet-300 bg-violet-50 px-4 py-2 text-sm font-medium text-violet-700 transition hover:bg-violet-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                    >
                      Add
                    </button>
                  </div>

                  {interests.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {interests.map((interest) => (
                        <span
                          key={interest}
                          className="inline-flex items-center gap-1.5 rounded-full border border-violet-300 bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700 dark:border-violet-400/35 dark:bg-violet-500/15 dark:text-violet-100"
                        >
                          <span>{interest}</span>
                          <button
                            type="button"
                            onClick={() => removeInterest(interest)}
                            aria-label={`Remove ${interest}`}
                            className="rounded-full p-0.5 text-violet-600 hover:bg-violet-200/60 hover:text-violet-900 dark:text-violet-200 dark:hover:bg-white/10 dark:hover:text-white"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">Suggestions:</span>
                    {SUGGESTED_INTERESTS.filter(
                      (s) => !interests.some((i) => i.toLowerCase() === s.toLowerCase()),
                    ).map((suggestion) => (
                      <button
                        key={suggestion}
                        type="button"
                        disabled={isSaving}
                        onClick={() => addInterest(suggestion)}
                        className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700 transition hover:border-violet-400 hover:text-violet-800 dark:border-white/10 dark:bg-white/5 dark:text-slate-300 dark:hover:border-violet-400/40 dark:hover:text-white"
                      >
                        + {suggestion}
                      </button>
                    ))}
                  </div>

                  {errors.interests && (
                    <p className="text-xs text-rose-600 dark:text-rose-400">{errors.interests}</p>
                  )}
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-slate-200 pt-6 dark:border-white/10">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => {
                    syncFormFromProfile(activeProfile)
                    setIsEditing(false)
                  }}
                  className="rounded-xl border border-slate-200 bg-slate-100 px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200 disabled:opacity-60 dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10"
                >
                  Cancel
                </button>
                <PrimaryButton
                  type="submit"
                  fullWidth={false}
                  isLoading={isSaving}
                  loadingText="Saving changes..."
                >
                  Save Profile
                </PrimaryButton>
              </div>
            </form>
          ) : (
            <div className="space-y-6">
              <section className="rounded-3xl border border-slate-200 bg-white/90 p-6 shadow-xl backdrop-blur-xl sm:p-8 dark:border-white/10 dark:bg-slate-900/75 dark:shadow-2xl">
                <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
                    <UserAvatar
                      fullName={activeProfile.fullName}
                      profileImage={activeProfile.profileImage}
                      size="xl"
                    />
                    <div className="min-w-0 space-y-1">
                      <h2 className="truncate text-2xl font-bold text-slate-900 dark:text-white">
                        {activeProfile.fullName}
                      </h2>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                        @{activeProfile.username} · {activeProfile.email}
                      </p>
                      <div className="pt-2">
                        <button
                          type="button"
                          disabled={isUploadingAvatar}
                          onClick={() => fileInputRef.current?.click()}
                          className="inline-flex items-center gap-2 rounded-xl border border-violet-300 bg-violet-50 px-3.5 py-1.5 text-xs font-medium text-violet-700 transition hover:bg-violet-100 disabled:opacity-60 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200 dark:hover:bg-violet-500/25"
                        >
                          {isUploadingAvatar && (
                            <span className="h-3 w-3 animate-spin rounded-full border-2 border-violet-500 border-t-transparent dark:border-violet-300" />
                          )}
                          <span>
                            {isUploadingAvatar ? 'Uploading...' : 'Change Profile Picture'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <dl className="mt-8 grid gap-4 border-t border-slate-200 pt-6 sm:grid-cols-2 lg:grid-cols-3 dark:border-white/10">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Full Name</dt>
                    <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                      {activeProfile.fullName}
                    </dd>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Username</dt>
                    <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                      @{activeProfile.username}
                    </dd>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Date of Birth</dt>
                    <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                      {activeProfile.dateOfBirth || 'Not specified'}
                    </dd>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Gender</dt>
                    <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                      {activeProfile.gender || 'Not specified'}
                    </dd>
                  </div>
                  <div className="rounded-2xl border border-slate-200 bg-slate-50/90 p-4 sm:col-span-2 dark:border-white/8 dark:bg-slate-950/60">
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">Location</dt>
                    <dd className="mt-1 text-sm font-medium text-slate-900 dark:text-white">
                      {activeProfile.location || 'Not specified'}
                    </dd>
                  </div>
                </dl>

                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Bio</p>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                    {activeProfile.bio || 'No bio added yet.'}
                  </p>
                </div>

                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/90 p-4 dark:border-white/8 dark:bg-slate-950/60">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Interests</p>
                  {activeProfile.interests.length > 0 ? (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {activeProfile.interests.map((interest) => (
                        <span
                          key={interest}
                          className="rounded-full border border-violet-200 bg-violet-50 px-3 py-1 text-xs font-medium text-violet-700 dark:border-violet-400/30 dark:bg-violet-500/15 dark:text-violet-200"
                        >
                          {interest}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400">
                      No interests added yet.
                    </p>
                  )}
                </div>
              </section>
            </div>
          )
        ) : null}
      </div>
    </AppShell>
  )
}

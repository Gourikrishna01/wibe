const USERNAME_REGEX = /^[a-zA-Z0-9_.]+$/
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

export interface ProfileFormValues {
  fullName: string
  username: string
  dateOfBirth: string
  gender: string
  location: string
  bio: string
  interests: string[]
}

export type ProfileFormErrors = Partial<Record<keyof ProfileFormValues, string>>

export function validateProfileForm(values: ProfileFormValues): ProfileFormErrors {
  const errors: ProfileFormErrors = {}

  const fullName = values.fullName.trim()
  if (!fullName) {
    errors.fullName = 'Full name is required'
  } else if (fullName.length > 120) {
    errors.fullName = 'Full name must be 120 characters or less'
  }

  const username = values.username.trim()
  if (!username) {
    errors.username = 'Username is required'
  } else if (username.length < 3 || username.length > 50) {
    errors.username = 'Username must be between 3 and 50 characters'
  } else if (!USERNAME_REGEX.test(username)) {
    errors.username =
      'Username may only contain letters, numbers, underscores, and periods'
  }

  const dob = values.dateOfBirth.trim()
  if (dob) {
    if (!DATE_REGEX.test(dob)) {
      errors.dateOfBirth = 'Date of birth must be in YYYY-MM-DD format'
    } else {
      const [y, m, d] = dob.split('-').map(Number)
      const parsed = new Date(Date.UTC(y, m - 1, d))
      const now = new Date()
      const todayUtc = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
      )
      const minUtc = Date.UTC(1900, 0, 1)

      if (
        parsed.getUTCFullYear() !== y ||
        parsed.getUTCMonth() !== m - 1 ||
        parsed.getUTCDate() !== d
      ) {
        errors.dateOfBirth = 'Please enter a valid calendar date'
      } else if (parsed.getTime() < minUtc || parsed.getTime() > todayUtc) {
        errors.dateOfBirth = 'Date of birth must be between 1900-01-01 and today'
      }
    }
  }

  if (values.location.trim().length > 120) {
    errors.location = 'Location must be 120 characters or less'
  }

  if (values.bio.trim().length > 500) {
    errors.bio = 'Bio must be 500 characters or less'
  }

  if (values.interests.length > 20) {
    errors.interests = 'You can select at most 20 interests'
  }

  return errors
}

export function validateAvatarFile(file: File): string | null {
  const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  if (!allowedTypes.includes(file.type)) {
    return 'Profile picture must be a JPEG, PNG, WebP, or GIF image'
  }
  if (file.size > 5 * 1024 * 1024) {
    return 'Profile picture must be 5 MB or smaller'
  }
  return null
}

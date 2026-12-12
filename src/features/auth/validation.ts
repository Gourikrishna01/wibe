const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const USERNAME_REGEX = /^[a-zA-Z0-9_.]+$/

export interface LoginFormValues {
  email: string
  password: string
}

export type LoginFormErrors = Partial<Record<keyof LoginFormValues, string>>

export interface RegisterFormValues {
  fullName: string
  username: string
  email: string
  password: string
  confirmPassword: string
  acceptTerms: boolean
}

export type RegisterFormErrors = Partial<Record<keyof RegisterFormValues, string>>

export function validateLoginForm(values: LoginFormValues): LoginFormErrors {
  const errors: LoginFormErrors = {}
  const email = values.email.trim()

  if (!email) {
    errors.email = 'Email address is required'
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Please enter a valid email address'
  }

  if (!values.password) {
    errors.password = 'Password is required'
  }

  return errors
}

export function validateRegisterForm(values: RegisterFormValues): RegisterFormErrors {
  const errors: RegisterFormErrors = {}
  const fullName = values.fullName.trim()
  const username = values.username.trim()
  const email = values.email.trim()

  if (!fullName) {
    errors.fullName = 'Full name is required'
  } else if (fullName.length > 120) {
    errors.fullName = 'Full name must be 120 characters or less'
  }

  if (!username) {
    errors.username = 'Username is required'
  } else if (username.length < 3 || username.length > 50) {
    errors.username = 'Username must be between 3 and 50 characters'
  } else if (!USERNAME_REGEX.test(username)) {
    errors.username =
      'Username may only contain letters, numbers, underscores, and periods'
  }

  if (!email) {
    errors.email = 'Email address is required'
  } else if (email.length > 255 || !EMAIL_REGEX.test(email)) {
    errors.email = 'Please enter a valid email address'
  }

  if (!values.password) {
    errors.password = 'Password is required'
  } else if (values.password.length < 8) {
    errors.password = 'Password must be at least 8 characters'
  } else if (values.password.length > 128) {
    errors.password = 'Password must be 128 characters or less'
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Please confirm your password'
  } else if (values.password !== values.confirmPassword) {
    errors.confirmPassword = 'Passwords do not match'
  }

  if (!values.acceptTerms) {
    errors.acceptTerms = 'You must accept the terms and conditions to continue'
  }

  return errors
}

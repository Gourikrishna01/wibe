import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AuthLayout } from '../components/AuthLayout'
import { CheckboxField } from '../components/CheckboxField'
import { FormInput } from '../components/FormInput'
import { PasswordInput } from '../components/PasswordInput'
import { PrimaryButton } from '../components/PrimaryButton'
import {
  validateRegisterForm,
  type RegisterFormErrors,
} from '../features/auth/validation'
import { useAuth } from '../hooks/useAuth'
import { useNotifications } from '../hooks/useNotifications'
import { extractApiErrorMessage } from '../services/httpClient'

export function RegisterPage() {
  const navigate = useNavigate()
  const { register } = useAuth()
  const { notifyError } = useNotifications()

  const [fullName, setFullName] = useState('')
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [showTermsNote, setShowTermsNote] = useState(false)

  const [errors, setErrors] = useState<RegisterFormErrors>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setServerError(null)

    const validationErrors = validateRegisterForm({
      fullName,
      username,
      email,
      password,
      confirmPassword,
      acceptTerms,
    })

    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }

    setErrors({})
    setIsSubmitting(true)

    try {
      const normalizedEmail = email.trim().toLowerCase()
      await register({
        full_name: fullName.trim(),
        username: username.trim().toLowerCase(),
        email: normalizedEmail,
        password,
      })

      navigate('/login', {
        replace: true,
        state: {
          registeredEmail: normalizedEmail,
          successMessage:
            'Account created successfully! Sign in with your email and password.',
        },
      })
    } catch (err) {
      const message = extractApiErrorMessage(
        err,
        'Unable to create your account. Please try again.',
      )
      setServerError(message)
      notifyError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Join WibeSocial and start building real connections."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-semibold text-violet-600 transition hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
          >
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {serverError && <AlertBanner variant="error" message={serverError} />}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput
            id="register-full-name"
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="Alex Rivera"
            value={fullName}
            disabled={isSubmitting}
            error={errors.fullName}
            onChange={(e) => {
              setFullName(e.target.value)
              if (errors.fullName) {
                setErrors((prev) => ({ ...prev, fullName: undefined }))
              }
            }}
            icon={
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            }
          />

          <FormInput
            id="register-username"
            label="Username"
            type="text"
            autoComplete="username"
            placeholder="alex_rivera"
            hint="3–50 chars: letters, numbers, _, ."
            value={username}
            disabled={isSubmitting}
            error={errors.username}
            onChange={(e) => {
              setUsername(e.target.value)
              if (errors.username) {
                setErrors((prev) => ({ ...prev, username: undefined }))
              }
            }}
            icon={
              <svg
                className="h-4 w-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" />
              </svg>
            }
          />
        </div>

        <FormInput
          id="register-email"
          label="Email address"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          value={email}
          disabled={isSubmitting}
          error={errors.email}
          onChange={(e) => {
            setEmail(e.target.value)
            if (errors.email) {
              setErrors((prev) => ({ ...prev, email: undefined }))
            }
          }}
          icon={
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect width="20" height="16" x="2" y="4" rx="2" />
              <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
            </svg>
          }
        />

        <PasswordInput
          id="register-password"
          label="Password"
          autoComplete="new-password"
          placeholder="Create a strong password"
          hint="Must be at least 8 characters"
          value={password}
          disabled={isSubmitting}
          error={errors.password}
          onChange={(e) => {
            setPassword(e.target.value)
            if (errors.password) {
              setErrors((prev) => ({ ...prev, password: undefined }))
            }
          }}
        />

        <PasswordInput
          id="register-confirm-password"
          label="Confirm password"
          autoComplete="new-password"
          placeholder="Re-enter your password"
          value={confirmPassword}
          disabled={isSubmitting}
          error={errors.confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value)
            if (errors.confirmPassword) {
              setErrors((prev) => ({ ...prev, confirmPassword: undefined }))
            }
          }}
        />

        <CheckboxField
          id="register-terms"
          checked={acceptTerms}
          disabled={isSubmitting}
          error={errors.acceptTerms}
          onChange={(checked) => {
            setAcceptTerms(checked)
            if (errors.acceptTerms) {
              setErrors((prev) => ({ ...prev, acceptTerms: undefined }))
            }
          }}
          label={
            <span>
              I agree to the{' '}
              <button
                type="button"
                onClick={() => setShowTermsNote((prev) => !prev)}
                className="font-medium text-violet-600 underline decoration-violet-400/50 underline-offset-2 transition hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
              >
                Terms &amp; Conditions
              </button>{' '}
              and community guidelines.
            </span>
          }
        />

        {showTermsNote && (
          <AlertBanner
            variant="info"
            message="By creating an account, you agree to treat fellow members respectfully and keep your account credentials secure."
          />
        )}

        <div className="pt-2">
          <PrimaryButton
            type="submit"
            isLoading={isSubmitting}
            loadingText="Creating account..."
          >
            Create account
          </PrimaryButton>
        </div>
      </form>
    </AuthLayout>
  )
}

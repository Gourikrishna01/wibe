import { useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { AlertBanner } from '../components/AlertBanner'
import { AuthLayout } from '../components/AuthLayout'
import { CheckboxField } from '../components/CheckboxField'
import { FormInput } from '../components/FormInput'
import { PasswordInput } from '../components/PasswordInput'
import { PrimaryButton } from '../components/PrimaryButton'
import {
  validateLoginForm,
  type LoginFormErrors,
} from '../features/auth/validation'
import { useAuth } from '../hooks/useAuth'
import { useNotifications } from '../hooks/useNotifications'
import { extractApiErrorMessage } from '../services/httpClient'

interface LoginLocationState {
  from?: string
  registeredEmail?: string
  successMessage?: string
}

export function LoginPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const state = (location.state as LoginLocationState | null) ?? null

  const { login } = useAuth()
  const { notifyError, notifyInfo } = useNotifications()

  const [email, setEmail] = useState(state?.registeredEmail ?? '')
  const [password, setPassword] = useState('')
  const [rememberMe, setRememberMe] = useState(false)
  const [errors, setErrors] = useState<LoginFormErrors>({})
  const [serverError, setServerError] = useState<string | null>(null)
  const [infoMessage, setInfoMessage] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleForgotPassword = () => {
    const message =
      'Password recovery is coming soon. Please sign in with the credentials you registered.'
    setInfoMessage(message)
    notifyInfo(message)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setServerError(null)
    setInfoMessage(null)

    const validationErrors = validateLoginForm({ email, password })
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors)
      return
    }

    setErrors({})
    setIsSubmitting(true)

    try {
      await login(
        {
          email: email.trim().toLowerCase(),
          password,
        },
        rememberMe,
      )

      const targetPath =
        state?.from && state.from !== '/login' && state.from !== '/register'
          ? state.from
          : '/dashboard'
      navigate(targetPath, { replace: true })
    } catch (err) {
      const message = extractApiErrorMessage(
        err,
        'Unable to sign in. Please check your credentials.',
      )
      setServerError(message)
      notifyError(message)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to your WibeSocial account to continue."
      footer={
        <>
          Don&apos;t have an account?{' '}
          <Link
            to="/register"
            className="font-semibold text-violet-600 transition hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
          >
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {state?.successMessage && !serverError && (
          <AlertBanner variant="success" message={state.successMessage} />
        )}

        {serverError && <AlertBanner variant="error" message={serverError} />}

        {infoMessage && !serverError && (
          <AlertBanner variant="info" message={infoMessage} />
        )}

        <FormInput
          id="login-email"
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
          id="login-password"
          label="Password"
          autoComplete="current-password"
          placeholder="Enter your password"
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
          <CheckboxField
            id="login-remember"
            checked={rememberMe}
            disabled={isSubmitting}
            onChange={setRememberMe}
            label="Remember me"
          />

          <button
            type="button"
            onClick={handleForgotPassword}
            className="text-sm font-medium text-violet-600 transition hover:text-violet-700 dark:text-violet-300 dark:hover:text-violet-200"
          >
            Forgot password?
          </button>
        </div>

        <div className="pt-2">
          <PrimaryButton
            type="submit"
            isLoading={isSubmitting}
            loadingText="Signing in..."
          >
            Login
          </PrimaryButton>
        </div>
      </form>
    </AuthLayout>
  )
}

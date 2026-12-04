import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Eye, EyeOff, Lock, Mail, ShieldAlert, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import { normalizeApiError } from '../../services/httpClient';
import { loginSchema, type LoginFormValues } from '../../utils/validation';

export const REMEMBERED_RIDER_EMAIL_KEY = 'zusko_rider_remembered_email';

function readRememberedEmail(): string {
  try {
    return (localStorage.getItem(REMEMBERED_RIDER_EMAIL_KEY) || '').trim();
  } catch {
    return '';
  }
}

function isActivationRequiredCode(code?: string): boolean {
  const upper = (code || '').toUpperCase();
  return (
    upper === 'EMAIL_VERIFICATION_REQUIRED' ||
    upper === 'ACCOUNT_NOT_ACTIVATED' ||
    upper === 'PENDING_VERIFICATION'
  );
}

export default function LoginPage() {
  const {
    isAuthenticated,
    isSuspended,
    hasPendingOtp,
    suspensionMessage,
    initiateLogin,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const initialRememberedEmail = readRememberedEmail();
  const [rememberEmail, setRememberEmail] = useState<boolean>(Boolean(initialRememberedEmail));
  const [showPassword, setShowPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [needsActivation, setNeedsActivation] = useState(false);
  const [accountSuspendedMsg, setAccountSuspendedMsg] = useState<string | null>(null);

  const redirectTo =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  const {
    register,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: initialRememberedEmail,
      password: '',
    },
  });

  const watchedEmail = watch('email');

  if (isAuthenticated && !isSuspended) {
    return <Navigate to={redirectTo} replace />;
  }

  if (hasPendingOtp) {
    return <Navigate to="/verify-otp" replace state={location.state} />;
  }

  const syncRememberedEmail = (emailValue: string, shouldRemember: boolean) => {
    try {
      if (shouldRemember && emailValue.trim()) {
        localStorage.setItem(REMEMBERED_RIDER_EMAIL_KEY, emailValue.trim().toLowerCase());
      } else {
        localStorage.removeItem(REMEMBERED_RIDER_EMAIL_KEY);
      }
    } catch {
      // Ignore storage quota errors in restricted webviews
    }
  };

  const onStep1Submit = async (values: LoginFormValues) => {
    setServerError(null);
    setNeedsActivation(false);
    setAccountSuspendedMsg(null);
    syncRememberedEmail(values.email, rememberEmail);

    try {
      await initiateLogin({
        email: values.email.trim().toLowerCase(),
        password: values.password,
      });
      navigate('/verify-otp', { replace: true, state: location.state });
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (parsed.isSuspended) {
        setAccountSuspendedMsg(parsed.message);
      } else {
        setNeedsActivation(isActivationRequiredCode(parsed.code));
        setServerError(parsed.message);
      }
    }
  };

  const activeSuspendedMessage =
    accountSuspendedMsg || (isSuspended ? suspensionMessage : null);

  return (
    <AuthLayout
      title="Rider Sign In"
      subtitle="Sign in with your Admin-registered email and password."
    >
      {activeSuspendedMessage && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-red-300 bg-red-50 p-3.5 text-sm text-red-900"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="font-semibold">Account Suspended / Inactive</p>
            <p className="mt-0.5 text-xs text-red-800">{activeSuspendedMessage}</p>
          </div>
        </div>
      )}

      {serverError && !activeSuspendedMessage && (
        <div
          role="alert"
          className={`mb-5 rounded-xl border p-3 text-sm ${
            needsActivation
              ? 'border-amber-300 bg-amber-50 text-amber-950'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {needsActivation ? (
              <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            )}
            <div className="space-y-1.5">
              <p>{serverError}</p>
              {needsActivation && (
                <Link
                  to={`/activate-account${
                    watchedEmail?.trim()
                      ? `?email=${encodeURIComponent(watchedEmail.trim().toLowerCase())}`
                      : ''
                  }`}
                  className="inline-block text-xs font-bold text-[#0A0A0A] underline decoration-[#FFD700] decoration-2 underline-offset-2"
                >
                  Activate Account with Email OTP &rarr;
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit(onStep1Submit)} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="email"
            className="block text-xs font-semibold uppercase tracking-wide text-neutral-700"
          >
            Registered Email
          </label>
          <div className="relative mt-1.5">
            <Mail
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="rider@zusko.in"
              {...register('email')}
              className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-3.5 text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:border-[#0A0A0A] focus:outline-none"
            />
          </div>
          {errors.email && (
            <p className="mt-1 text-xs text-red-600">{errors.email.message}</p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="password"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-700"
            >
              Password
            </label>
            <Link
              to="/forgot-password"
              className="text-xs font-semibold text-[#0A0A0A] underline decoration-[#FFD700] decoration-2 underline-offset-2 hover:text-neutral-700"
            >
              Forgot Password?
            </Link>
          </div>
          <div className="relative mt-1.5">
            <Lock
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              id="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              {...register('password')}
              className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-11 text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:border-[#0A0A0A] focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-[#0A0A0A]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {errors.password && (
            <p className="mt-1 text-xs text-red-600">{errors.password.message}</p>
          )}
        </div>

        <div className="flex items-center justify-between">
          <label
            htmlFor="remember-email"
            className="inline-flex cursor-pointer items-center gap-2 text-xs text-neutral-700 select-none"
          >
            <input
              id="remember-email"
              type="checkbox"
              checked={rememberEmail}
              onChange={(e) => {
                const checked = e.target.checked;
                setRememberEmail(checked);
                if (!checked) {
                  syncRememberedEmail('', false);
                }
              }}
              className="h-4 w-4 rounded border-neutral-300 accent-[#0A0A0A]"
            />
            <span>Remember email</span>
          </label>
          <span className="text-[11px] text-neutral-500">Email only &middot; OTP still required</span>
        </div>

        <div className="pt-1">
          <Button type="submit" variant="primary" size="lg" fullWidth isLoading={isSubmitting}>
            Login
          </Button>
        </div>
      </form>

      <div className="mt-6 border-t border-neutral-200 pt-4 text-center text-xs text-neutral-600">
        First-time ZUSKO partner?{' '}
        <Link to="/activate-account" className="font-semibold text-[#0A0A0A] underline">
          Activate your account
        </Link>
      </div>
    </AuthLayout>
  );
}

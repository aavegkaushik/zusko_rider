import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { PasswordStrengthMeter } from '../../components/auth/PasswordStrengthMeter';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { authService } from '../../services/authService';
import { normalizeApiError } from '../../services/httpClient';
import { resetPasswordSchema, type ResetPasswordFormValues } from '../../utils/validation';

interface ResetLocationState {
  resetToken?: string;
  maskedEmail?: string;
}

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();

  const routeState = (location.state as ResetLocationState | null) || null;
  const resolvedToken = routeState?.resetToken || searchParams.get('token') || '';

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSuccess, setIsSuccess] = useState(false);

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordFormValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      token: resolvedToken,
      newPassword: '',
      confirmPassword: '',
    },
  });

  const passwordWatch = watch('newPassword');

  useEffect(() => {
    if (!isSuccess) return;
    const timer = window.setTimeout(() => {
      navigate('/login', { replace: true });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [isSuccess, navigate]);

  const onSubmit = async (values: ResetPasswordFormValues) => {
    setServerError(null);
    const activeToken = values.token?.trim() || resolvedToken;
    if (!activeToken) {
      setServerError('A verified recovery authorization token is required. Request a new OTP.');
      return;
    }

    try {
      await authService.resetPassword({
        resetToken: activeToken,
        token: activeToken,
        newPassword: values.newPassword,
      });
      setIsSuccess(true);
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  if (isSuccess) {
    return (
      <AuthLayout
        title="Password Updated"
        subtitle="Your password has been reset securely."
      >
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
            <p className="text-sm">
              Your new password is saved and all previous sessions have been revoked. Sign in with
              your new password and email OTP.
            </p>
          </div>
        </div>
        <div className="mt-5">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => navigate('/login', { replace: true })}
          >
            Sign In Now
          </Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Reset Password"
      subtitle="Create a strong new password for your ZUSKO Rider account."
    >
      {routeState?.maskedEmail && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>
            OTP verified for <strong>{routeState.maskedEmail}</strong>
          </span>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      {!resolvedToken ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
            Verify a password-reset email OTP first to obtain your short-lived reset authorization.
          </div>
          <Link to="/forgot-password">
            <Button variant="primary" size="lg" fullWidth>
              Request Password Reset OTP
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <input type="hidden" {...register('token')} />

          <div>
            <label
              htmlFor="newPassword"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-700"
            >
              New Password (12+ characters recommended)
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <input
                id="newPassword"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Enter a strong password"
                {...register('newPassword')}
                className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-11 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-neutral-500 hover:bg-neutral-100"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.newPassword && (
              <p className="mt-1 text-xs text-red-600">{errors.newPassword.message}</p>
            )}
            <PasswordStrengthMeter password={passwordWatch} />
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-700"
            >
              Confirm New Password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <input
                id="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Confirm your new password"
                {...register('confirmPassword')}
                className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-11 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={
                  showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'
                }
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-neutral-500 hover:bg-neutral-100"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
            {errors.confirmPassword && (
              <p className="mt-1 text-xs text-red-600">{errors.confirmPassword.message}</p>
            )}
          </div>

          <Button type="submit" variant="primary" size="lg" fullWidth isLoading={isSubmitting}>
            Reset Password
          </Button>
        </form>
      )}

      <div className="mt-6 border-t border-neutral-200 pt-4 text-center text-xs text-neutral-600">
        <Link to="/login" className="font-semibold text-[#0A0A0A] underline">
          Back to Sign In
        </Link>
      </div>
    </AuthLayout>
  );
}

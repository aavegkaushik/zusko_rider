import { zodResolver } from '@hookform/resolvers/zod';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { OtpVerificationStep } from '../../components/auth/OtpVerificationStep';
import { PasswordStrengthMeter } from '../../components/auth/PasswordStrengthMeter';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { authService } from '../../services/authService';
import { normalizeApiError } from '../../services/httpClient';
import type {
  ActivationCompleteResponse,
  ActivationSendOtpResponse,
  ActivationVerifyOtpResponse,
} from '../../types/auth';
import {
  activationIdentifySchema,
  activationPasswordSchema,
  otpSchema,
  type ActivationIdentifyValues,
  type ActivationPasswordValues,
} from '../../utils/validation';

export default function ActivateAccountPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [step, setStep] = useState<'IDENTIFY' | 'OTP' | 'PASSWORD' | 'DONE'>('IDENTIFY');
  const [identifier, setIdentifier] = useState(
    searchParams.get('riderId') || searchParams.get('email') || '',
  );
  const [otpChallenge, setOtpChallenge] = useState<ActivationSendOtpResponse | null>(null);
  const [verifiedInfo, setVerifiedInfo] = useState<ActivationVerifyOtpResponse | null>(null);
  const [completionInfo, setCompletionInfo] = useState<ActivationCompleteResponse | null>(null);

  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const identifyForm = useForm<ActivationIdentifyValues>({
    resolver: zodResolver(activationIdentifySchema),
    defaultValues: { identifier },
  });

  const passwordForm = useForm<ActivationPasswordValues>({
    resolver: zodResolver(activationPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const passwordWatch = passwordForm.watch('password');

  useEffect(() => {
    if (step !== 'DONE') return;
    const timer = window.setTimeout(() => {
      navigate('/login', { replace: true });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [step, navigate]);

  const onRequestActivationOtp = async (values: ActivationIdentifyValues) => {
    setServerError(null);
    try {
      const res = await authService.sendActivationOtp(values.identifier);
      setIdentifier(values.identifier.trim());
      setOtpChallenge(res);
      setOtp('');
      setOtpError(null);
      setStep('OTP');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  const onVerifyActivationOtp = async () => {
    setServerError(null);
    setOtpError(null);
    const parsedOtp = otpSchema.safeParse({ otp });
    if (!parsedOtp.success) {
      setOtpError(parsedOtp.error.issues[0]?.message || 'Enter all 6 numeric digits.');
      return;
    }

    setIsVerifyingOtp(true);
    try {
      const res = await authService.verifyActivationOtp(
        identifier,
        parsedOtp.data.otp,
        otpChallenge?.challengeId,
      );
      setVerifiedInfo(res);
      setStep('PASSWORD');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const onResendActivationOtp = async () => {
    setServerError(null);
    setOtpError(null);
    setIsResendingOtp(true);
    try {
      const res = await authService.resendActivationOtp(identifier);
      setOtpChallenge(res);
      setOtp('');
      return {
        expiresInSeconds: res.expiresInSeconds || 300,
        cooldownSeconds: res.cooldownSeconds || 60,
      };
    } catch (error) {
      const parsed = normalizeApiError(error);
      setServerError(parsed.message);
      if (parsed.retryAfterSeconds) {
        return { cooldownSeconds: parsed.retryAfterSeconds };
      }
    } finally {
      setIsResendingOtp(false);
    }
  };

  const onCreatePasswordSubmit = async (values: ActivationPasswordValues) => {
    if (!verifiedInfo) return;
    setServerError(null);
    try {
      const result = await authService.completeActivation({
        identifier,
        activationToken: verifiedInfo.activationToken,
        password: values.password,
      });
      setCompletionInfo(result);
      setStep('DONE');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  if (step === 'DONE') {
    const pendingApproval = Boolean(completionInfo?.requiresAdminApproval);
    return (
      <AuthLayout
        title={pendingApproval ? 'Pending Admin Approval' : 'Account Activated'}
        subtitle={
          pendingApproval
            ? 'Your registered email is verified and password is saved.'
            : 'Your ZUSKO Rider credentials are ready.'
        }
      >
        <div
          className={`rounded-xl border p-4 ${
            pendingApproval
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-emerald-200 bg-emerald-50 text-emerald-950'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                pendingApproval ? 'text-amber-600' : 'text-emerald-600'
              }`}
              aria-hidden="true"
            />
            <div className="text-sm">
              <p className="font-semibold">
                {pendingApproval ? 'Awaiting Admin Activation' : 'Activation complete'}
              </p>
              <p className="mt-1 text-xs">
                {completionInfo?.message ||
                  'Please sign in with your registered email, password, and email OTP.'}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            onClick={() => navigate('/login', { replace: true })}
          >
            Continue to Sign In
          </Button>
        </div>
      </AuthLayout>
    );
  }

  if (step === 'PASSWORD' && verifiedInfo) {
    return (
      <AuthLayout
        title="Create Secure Password"
        subtitle="Set a strong password to finish activating your Rider account."
      >
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              Verified email:{' '}
              <strong className="font-bold">{verifiedInfo.rider.maskedEmail}</strong>
            </span>
          </div>
          <span className="rounded bg-white px-2 py-0.5 font-mono font-bold text-[#0A0A0A]">
            {verifiedInfo.rider.riderId}
          </span>
        </div>

        {serverError && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <form
          onSubmit={passwordForm.handleSubmit(onCreatePasswordSubmit)}
          noValidate
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="activation-password"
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
                id="activation-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Create a strong password"
                {...passwordForm.register('password')}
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
            {passwordForm.formState.errors.password && (
              <p className="mt-1 text-xs text-red-600">
                {passwordForm.formState.errors.password.message}
              </p>
            )}
            <PasswordStrengthMeter password={passwordWatch} />
          </div>

          <div>
            <label
              htmlFor="activation-confirm-password"
              className="block text-xs font-semibold uppercase tracking-wide text-neutral-700"
            >
              Confirm Password
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                aria-hidden="true"
              />
              <input
                id="activation-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter password"
                {...passwordForm.register('confirmPassword')}
                className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-11 text-sm text-[#0A0A0A] focus:border-[#0A0A0A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-2 text-neutral-500 hover:bg-neutral-100"
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {passwordForm.formState.errors.confirmPassword && (
              <p className="mt-1 text-xs text-red-600">
                {passwordForm.formState.errors.confirmPassword.message}
              </p>
            )}
          </div>

          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            isLoading={passwordForm.formState.isSubmitting}
          >
            Complete Activation
          </Button>
        </form>
      </AuthLayout>
    );
  }

  if (step === 'OTP' && otpChallenge) {
    return (
      <AuthLayout
        title="Activate Rider Account"
        subtitle="Verify your Admin-registered email before creating a password."
      >
      <OtpVerificationStep
        maskedEmail={otpChallenge.maskedEmail}
        title="Verify Your Email"
        subtitle="Enter the verification code sent to your registered email address."
        submitLabel="Verify OTP & Continue"
        backLabel="Change Rider ID / Email"
        initialExpiresInSeconds={otpChallenge.expiresInSeconds || 300}
        initialCooldownSeconds={otpChallenge.cooldownSeconds || 60}
        resendEligible={otpChallenge.resendEligible}
        resendAllowedAt={otpChallenge.resendAllowedAt}
        otpSent={otpChallenge.otpSent !== false}
        isSubmitting={isVerifyingOtp}
        isResending={isResendingOtp}
        serverError={serverError}
        otpValue={otp}
        otpError={otpError}
        onOtpChange={(next) => {
          setOtp(next);
          if (otpError) setOtpError(null);
          if (serverError) setServerError(null);
        }}
        onSubmit={onVerifyActivationOtp}
        onResend={onResendActivationOtp}
        onBack={() => {
          setStep('IDENTIFY');
          setOtp('');
          setOtpError(null);
          setServerError(null);
        }}
      />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Activate Rider Account"
      subtitle="Enter the Rider ID or registered email added by ZUSKO Admin."
    >
      {serverError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form
        onSubmit={identifyForm.handleSubmit(onRequestActivationOtp)}
        noValidate
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="activation-identifier"
            className="block text-xs font-semibold uppercase tracking-wide text-neutral-700"
          >
            Rider ID or Registered Email
          </label>
          <div className="relative mt-1.5">
            <UserCheck
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
              aria-hidden="true"
            />
            <input
              id="activation-identifier"
              type="text"
              autoComplete="username"
              placeholder="ZRK10001 or rider@zusko.in"
              {...identifyForm.register('identifier')}
              className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-3.5 text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:border-[#0A0A0A] focus:outline-none"
            />
          </div>
          {identifyForm.formState.errors.identifier && (
            <p className="mt-1 text-xs text-red-600">
              {identifyForm.formState.errors.identifier.message}
            </p>
          )}
          <p className="mt-2 text-xs text-neutral-500">
            OTP will be sent solely to your Admin-registered email address. You cannot edit your
            registered email here.
          </p>
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={identifyForm.formState.isSubmitting}
        >
          Send Verification OTP
        </Button>
      </form>

      <div className="mt-6 border-t border-neutral-200 pt-4 text-center text-xs text-neutral-600">
        Already activated?{' '}
        <Link to="/login" className="font-semibold text-[#0A0A0A] underline">
          Back to Sign In
        </Link>
      </div>
    </AuthLayout>
  );
}

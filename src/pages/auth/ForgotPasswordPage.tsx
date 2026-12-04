import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { OtpVerificationStep } from '../../components/auth/OtpVerificationStep';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { Button } from '../../components/ui/Button';
import { authService } from '../../services/authService';
import { normalizeApiError } from '../../services/httpClient';
import type { ForgotPasswordSendOtpResponse } from '../../types/auth';
import {
  forgotPasswordSchema,
  otpSchema,
  type ForgotPasswordFormValues,
} from '../../utils/validation';

function maskLocalEmail(email: string): string {
  const clean = email.trim();
  const idx = clean.indexOf('@');
  if (idx <= 0) return 'your registered email';
  const local = clean.slice(0, idx);
  const domain = clean.slice(idx + 1);
  return `${local.length <= 2 ? local[0] : local.slice(0, 2)}***@${domain}`;
}

export default function ForgotPasswordPage() {
  const navigate = useNavigate();
  const [step, setStep] = useState<'REQUEST' | 'VERIFY_OTP'>('REQUEST');
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [challengeMeta, setChallengeMeta] = useState<ForgotPasswordSendOtpResponse | null>(null);
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { identifier: '' },
  });

  const resolvedMaskedEmail =
    challengeMeta?.maskedEmail?.trim() || maskLocalEmail(submittedEmail);

  const onRequestOtp = async (values: ForgotPasswordFormValues) => {
    setServerError(null);
    const cleanEmail = values.identifier.trim().toLowerCase();
    try {
      const challenge = await authService.forgotPassword({ identifier: cleanEmail });
      setSubmittedEmail(cleanEmail);
      setChallengeMeta(challenge || null);
      setOtp('');
      setOtpError(null);
      setStep('VERIFY_OTP');
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    }
  };

  const onVerifyRecoveryOtp = async () => {
    setServerError(null);
    setOtpError(null);
    const parsedOtp = otpSchema.safeParse({ otp });
    if (!parsedOtp.success) {
      setOtpError(parsedOtp.error.issues[0]?.message || 'Enter all 6 numeric digits.');
      return;
    }

    setIsVerifyingOtp(true);
    try {
      const verified = await authService.verifyForgotPasswordOtp(
        submittedEmail,
        parsedOtp.data.otp,
      );
      navigate('/reset-password', {
        replace: true,
        state: {
          resetToken: verified.resetToken,
          maskedEmail: resolvedMaskedEmail,
        },
      });
    } catch (error) {
      setServerError(normalizeApiError(error).message);
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const onResendRecoveryOtp = async () => {
    setServerError(null);
    setOtpError(null);
    setIsResendingOtp(true);
    try {
      const refreshed = await authService.resendForgotPasswordOtp(submittedEmail);
      if (refreshed) {
        setChallengeMeta(refreshed);
      }
      setOtp('');
      return {
        expiresInSeconds: refreshed?.expiresInSeconds || 300,
        cooldownSeconds: refreshed?.cooldownSeconds || 60,
        resendEligible: refreshed?.resendEligible,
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

  if (step === 'VERIFY_OTP') {
    return (
      <AuthLayout
        title="Verify Recovery OTP"
        subtitle="If an active rider account matches your email, enter the 6-digit recovery code below."
      >
        <OtpVerificationStep
          maskedEmail={resolvedMaskedEmail}
          title="Enter Recovery OTP"
          subtitle="Enter the verification code sent to your registered email address."
          submitLabel="Verify OTP"
          backLabel="Use Different Email"
          initialExpiresInSeconds={challengeMeta?.expiresInSeconds || 300}
          initialCooldownSeconds={challengeMeta?.cooldownSeconds || 60}
          resendEligible={challengeMeta?.resendEligible}
          resendAllowedAt={challengeMeta?.resendAllowedAt}
          otpSent={challengeMeta?.otpSent !== false}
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
          onSubmit={onVerifyRecoveryOtp}
          onResend={onResendRecoveryOtp}
          onBack={() => {
            setStep('REQUEST');
            setChallengeMeta(null);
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
      title="Forgot Password"
      subtitle="Enter your Admin-registered rider email to receive a 6-digit recovery OTP."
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

      <form onSubmit={handleSubmit(onRequestOtp)} noValidate className="space-y-4">
        <div>
          <label
            htmlFor="identifier"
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
              id="identifier"
              type="email"
              autoComplete="email"
              placeholder="rider@zusko.in"
              {...register('identifier')}
              className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-3.5 text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:border-[#0A0A0A] focus:outline-none"
            />
          </div>
          {errors.identifier && (
            <p className="mt-1 text-xs text-red-600">{errors.identifier.message}</p>
          )}
        </div>

        <Button type="submit" variant="primary" size="lg" fullWidth isLoading={isSubmitting}>
          Send Recovery OTP
        </Button>
      </form>

      <div className="mt-6 border-t border-neutral-200 pt-4 text-center text-xs text-neutral-600">
        Remembered your password?{' '}
        <Link to="/login" className="font-semibold text-[#0A0A0A] underline">
          Back to Sign In
        </Link>
      </div>
    </AuthLayout>
  );
}

import { AlertCircle, ArrowLeft, Clock, MailCheck, RefreshCw, ShieldCheck } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { OtpDigitInput } from './OtpDigitInput';

interface OtpVerificationStepProps {
  maskedEmail: string;
  title?: string;
  subtitle?: string;
  submitLabel?: string;
  backLabel?: string;
  initialExpiresInSeconds?: number;
  initialCooldownSeconds?: number;
  resendEligible?: boolean;
  resendAllowedAt?: string | null;
  otpSent?: boolean;
  isSubmitting?: boolean;
  isResending?: boolean;
  serverError?: string | null;
  otpValue: string;
  otpError?: string | null;
  onOtpChange: (value: string) => void;
  onSubmit: () => void;
  onResend: () => Promise<{
    expiresInSeconds?: number;
    cooldownSeconds?: number;
    resendEligible?: boolean;
  } | void>;
  onBack: () => void;
}

function resolveInitialCooldown(cooldownSeconds: number, resendAllowedAt?: string | null): number {
  const fromAllowedAt = resendAllowedAt
    ? Math.max(0, Math.ceil((Date.parse(resendAllowedAt) - Date.now()) / 1000))
    : 0;
  if (resendAllowedAt && Number.isFinite(fromAllowedAt)) {
    return Math.max(cooldownSeconds, fromAllowedAt);
  }
  return Math.max(0, cooldownSeconds);
}

function formatTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function OtpVerificationStep({
  maskedEmail,
  title = 'Verify Your Email',
  subtitle = 'Enter the verification code sent to your registered email address.',
  submitLabel = 'Verify & Login',
  backLabel = 'Back to Login',
  initialExpiresInSeconds = 300,
  initialCooldownSeconds = 60,
  resendEligible = true,
  resendAllowedAt = null,
  otpSent = true,
  isSubmitting = false,
  isResending = false,
  serverError = null,
  otpValue,
  otpError = null,
  onOtpChange,
  onSubmit,
  onResend,
  onBack,
}: OtpVerificationStepProps) {
  const resolvedCooldown = resolveInitialCooldown(initialCooldownSeconds, resendAllowedAt);
  const expiryDeadlineRef = useRef<number>(Date.now() + initialExpiresInSeconds * 1000);
  const cooldownDeadlineRef = useRef<number>(Date.now() + resolvedCooldown * 1000);

  const [expiryRemaining, setExpiryRemaining] = useState(initialExpiresInSeconds);
  const [cooldownRemaining, setCooldownRemaining] = useState(resolvedCooldown);
  const [canResendInWindow, setCanResendInWindow] = useState(resendEligible !== false);

  useEffect(() => {
    expiryDeadlineRef.current = Date.now() + initialExpiresInSeconds * 1000;
    setExpiryRemaining(initialExpiresInSeconds);
  }, [initialExpiresInSeconds]);

  useEffect(() => {
    const secs = resolveInitialCooldown(initialCooldownSeconds, resendAllowedAt);
    cooldownDeadlineRef.current = Date.now() + secs * 1000;
    setCooldownRemaining(secs);
  }, [initialCooldownSeconds, resendAllowedAt]);

  useEffect(() => {
    setCanResendInWindow(resendEligible !== false);
  }, [resendEligible]);

  useEffect(() => {
    const syncTimers = () => {
      const now = Date.now();
      setExpiryRemaining(Math.max(0, Math.ceil((expiryDeadlineRef.current - now) / 1000)));
      setCooldownRemaining(Math.max(0, Math.ceil((cooldownDeadlineRef.current - now) / 1000)));
    };
    const timer = window.setInterval(syncTimers, 1000);
    document.addEventListener('visibilitychange', syncTimers);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', syncTimers);
    };
  }, []);

  const handleResendClick = async () => {
    if (!canResendInWindow || cooldownRemaining > 0 || isResending) return;
    const result = await onResend();
    if (result) {
      if (typeof result.expiresInSeconds === 'number') {
        expiryDeadlineRef.current = Date.now() + result.expiresInSeconds * 1000;
        setExpiryRemaining(result.expiresInSeconds);
      }
      if (typeof result.cooldownSeconds === 'number') {
        cooldownDeadlineRef.current = Date.now() + result.cooldownSeconds * 1000;
        setCooldownRemaining(result.cooldownSeconds);
      }
      if (typeof result.resendEligible === 'boolean') {
        setCanResendInWindow(result.resendEligible);
      }
    }
  };

  const isExpired = expiryRemaining <= 0;

  return (
    <div className="space-y-5">
      <div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FFD700]/25 px-3 py-1 text-xs font-bold text-[#0A0A0A]">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          <span>2-Step Email Verification</span>
        </div>
        <h2 className="mt-2.5 text-lg font-bold tracking-tight text-[#0A0A0A]">{title}</h2>
        <p className="mt-1 text-sm text-neutral-600">{subtitle}</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200 bg-[#F5F5F5] px-3.5 py-2.5">
        <div className="flex items-center gap-2 text-xs text-neutral-700">
          <MailCheck className="h-4 w-4 shrink-0 text-[#0A0A0A]" aria-hidden="true" />
          <span>
            Sent to <strong className="font-bold text-[#0A0A0A]">{maskedEmail}</strong>
          </span>
        </div>
        <div
          className={`inline-flex items-center gap-1 text-xs font-semibold ${
            isExpired ? 'text-red-600' : 'text-neutral-700'
          }`}
        >
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isExpired ? 'Code expired' : `Expires in ${formatTimer(expiryRemaining)}`}</span>
        </div>
      </div>

      {!otpSent && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <span>
            Email delivery could not be confirmed by the mail server. Wait for the cooldown timer
            and tap <strong>Resend OTP</strong> if you do not see the email.
          </span>
        </div>
      )}

      {serverError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        noValidate
        className="space-y-4"
      >
        <div>
          <label
            htmlFor="otp-digit-0"
            className="mb-2 block text-xs font-semibold uppercase tracking-wide text-neutral-700"
          >
            Enter 6-Digit OTP
          </label>
          <OtpDigitInput
            value={otpValue}
            onChange={onOtpChange}
            disabled={isSubmitting}
            error={otpError}
          />
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          fullWidth
          isLoading={isSubmitting}
          disabled={otpValue.replace(/\D/g, '').length !== 6 || isSubmitting}
        >
          {submitLabel}
        </Button>
      </form>

      <div className="flex flex-col gap-2.5 border-t border-neutral-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={handleResendClick}
          disabled={!canResendInWindow || cooldownRemaining > 0 || isResending || isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#0A0A0A] disabled:cursor-not-allowed disabled:text-neutral-400"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isResending
              ? 'Sending OTP...'
              : cooldownRemaining > 0
                ? `Resend OTP in ${cooldownRemaining}s`
                : !canResendInWindow
                  ? 'Resend limit reached'
                  : 'Resend OTP'}
          </span>
        </button>

        <button
          type="button"
          onClick={onBack}
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-[#0A0A0A] disabled:opacity-50"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{backLabel}</span>
        </button>
      </div>
    </div>
  );
}

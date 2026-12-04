import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { OtpVerificationStep } from '../../components/auth/OtpVerificationStep';
import { AuthLayout } from '../../components/layout/AuthLayout';
import { useAuth } from '../../contexts/AuthContext';
import { normalizeApiError } from '../../services/httpClient';
import { otpSchema } from '../../utils/validation';

export default function VerifyOtpPage() {
  const {
    pendingLoginChallenge,
    completeLoginWithOtp,
    resendLoginOtp,
    clearPendingLoginChallenge,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpServerError, setOtpServerError] = useState<string | null>(null);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const [isResendingOtp, setIsResendingOtp] = useState(false);

  const redirectTo =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  if (!pendingLoginChallenge) {
    return null;
  }

  const handleVerifyOtp = async () => {
    setOtpError(null);
    setOtpServerError(null);

    const parsedOtp = otpSchema.safeParse({ otp });
    if (!parsedOtp.success) {
      setOtpError(parsedOtp.error.issues[0]?.message || 'Enter all 6 numeric digits.');
      return;
    }

    setIsVerifyingOtp(true);
    try {
      const profile = await completeLoginWithOtp({
        challengeId: pendingLoginChallenge.challengeId,
        otp: parsedOtp.data.otp,
      });

      if (profile.accountStatus === 'SUSPENDED' || profile.accountStatus === 'DISABLED') {
        clearPendingLoginChallenge();
        navigate('/login', { replace: true });
        return;
      }

      navigate(redirectTo, { replace: true });
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (parsed.isSuspended) {
        clearPendingLoginChallenge();
        navigate('/login', { replace: true });
        return;
      }
      setOtpServerError(parsed.message);
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    setOtpServerError(null);
    setOtpError(null);
    setIsResendingOtp(true);
    try {
      const refreshed = await resendLoginOtp(pendingLoginChallenge.challengeId);
      setOtp('');
      return {
        expiresInSeconds: refreshed.expiresInSeconds || 300,
        cooldownSeconds: refreshed.cooldownSeconds || 60,
        resendEligible: refreshed.resendEligible,
      };
    } catch (error) {
      const parsed = normalizeApiError(error);
      setOtpServerError(parsed.message);
      if (parsed.retryAfterSeconds) {
        return { cooldownSeconds: parsed.retryAfterSeconds };
      }
    } finally {
      setIsResendingOtp(false);
    }
  };

  const handleBackToLogin = () => {
    clearPendingLoginChallenge();
    navigate('/login', { replace: true });
  };

  return (
    <AuthLayout
      title="Verify Your Identity"
      subtitle="Complete mandatory email OTP verification to open your ZUSKO Rider Dashboard."
    >
      <OtpVerificationStep
        maskedEmail={pendingLoginChallenge.maskedEmail}
        title="Verify Your Email"
        subtitle="Enter the verification code sent to your registered email address."
        submitLabel="Verify & Login"
        backLabel="Change Email / Back to Login"
        initialExpiresInSeconds={pendingLoginChallenge.expiresInSeconds || 300}
        initialCooldownSeconds={pendingLoginChallenge.cooldownSeconds || 60}
        resendEligible={pendingLoginChallenge.resendEligible}
        resendAllowedAt={pendingLoginChallenge.resendAllowedAt}
        otpSent={pendingLoginChallenge.otpSent !== false}
        isSubmitting={isVerifyingOtp}
        isResending={isResendingOtp}
        serverError={otpServerError}
        otpValue={otp}
        otpError={otpError}
        onOtpChange={(next) => {
          setOtp(next);
          if (otpError) setOtpError(null);
          if (otpServerError) setOtpServerError(null);
        }}
        onSubmit={handleVerifyOtp}
        onResend={handleResendOtp}
        onBack={handleBackToLogin}
      />
    </AuthLayout>
  );
}

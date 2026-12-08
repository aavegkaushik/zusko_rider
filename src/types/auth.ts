export type AccountStatus =
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'DISABLED'
  | 'PENDING_VERIFICATION'
  | 'PENDING_APPROVAL'
  | 'PENDING_ACTIVATION';

export interface RiderProfile {
  id: string;
  riderId: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl?: string | null;
  accountStatus: AccountStatus;
  emailVerified?: boolean;
  adminApproved?: boolean;
  mustChangePassword?: boolean;
  suspensionReason?: string | null;
  lastLoginAt?: string | null;
  vehicleInfo?: string | null;
  zoneName?: string | null;
  payoutModeReadOnly?: string | null;
}

export interface RiderSession {
  id: string;
  deviceLabel: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  lastActiveAt: string;
  createdAt?: string | null;
  expiresAt?: string | null;
  isCurrent: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginChallengeResponse {
  step: 'OTP_VERIFICATION_REQUIRED';
  challengeId: string;
  expiresAt: string;
  expiresInSeconds: number;
  maskedEmail: string;
  otpSent: boolean;
  otpDeliveryStatus: 'SENT' | 'FAILED';
  resendEligible?: boolean;
  resendAllowedAt?: string;
  cooldownSeconds: number;
  attemptsRemaining?: number;
  message?: string;
}

export interface VerifyLoginOtpRequest {
  challengeId: string;
  otp: string;
}

export interface ActivationSendOtpResponse {
  challengeId: string;
  expiresAt: string;
  expiresInSeconds: number;
  maskedEmail: string;
  otpSent: boolean;
  alreadySentRecently?: boolean;
  resendEligible?: boolean;
  resendAllowedAt?: string;
  cooldownSeconds: number;
  message?: string;
}

export interface ActivationVerifyOtpResponse {
  emailVerified: boolean;
  activationToken: string;
  challengeId: string;
  expiresAt: string;
  accountStatus: AccountStatus;
  adminApproved: boolean;
  rider: {
    riderId: string;
    name: string;
    maskedEmail: string;
  };
}

export interface ActivationCompleteRequest {
  identifier: string;
  activationToken: string;
  password: string;
}

export interface ActivationCompleteResponse {
  activated: boolean;
  requiresAdminApproval: boolean;
  accountStatus: AccountStatus;
  redirectTo: string;
  message: string;
}

export interface ForgotPasswordRequest {
  identifier: string;
}

export interface ForgotPasswordSendOtpResponse {
  challengeId?: string;
  expiresAt?: string;
  expiresInSeconds?: number;
  maskedEmail?: string;
  otpSent?: boolean;
  resendEligible?: boolean;
  resendAllowedAt?: string;
  cooldownSeconds?: number;
  message?: string;
}

export interface VerifyRecoveryOtpResponse {
  resetToken: string;
  expiresAt: string;
}

export interface ResetPasswordRequest {
  resetToken?: string;
  token?: string;
  identifier?: string;
  otp?: string;
  newPassword: string;
}

export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}

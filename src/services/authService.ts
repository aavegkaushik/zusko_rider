import { API_ENDPOINTS } from '../config/apiEndpoints';
import type {
  ActivationCompleteRequest,
  ActivationCompleteResponse,
  ActivationSendOtpResponse,
  ActivationVerifyOtpResponse,
  ChangePasswordRequest,
  ForgotPasswordRequest,
  ForgotPasswordSendOtpResponse,
  LoginChallengeResponse,
  LoginRequest,
  ResetPasswordRequest,
  RiderProfile,
  RiderSession,
  VerifyLoginOtpRequest,
  VerifyRecoveryOtpResponse,
} from '../types/auth';
import { apiMemoryCache } from '../utils/cache';
import {
  clearAccessToken,
  extractCsrfFromResponse,
  extractTokenFromPayload,
  httpClient,
  refreshAccessToken,
  setAccessToken,
  setCsrfToken,
} from './httpClient';
import { normalizeRiderProfile, normalizeSessions, unwrapData } from './normalizers';

function syncTokensFromAuthPayload(headers: Record<string, unknown>, data: unknown): void {
  const token = extractTokenFromPayload(data);
  if (token) {
    setAccessToken(token);
  }
  const csrf = extractCsrfFromResponse(headers, data);
  if (csrf) {
    setCsrfToken(csrf);
  }
}

export const authService = {
  /**
   * Stage B Step 1: Verify registered email & password.
   * Returns challenge metadata ONLY (never issues session tokens or persists auth).
   */
  async loginStep1(payload: LoginRequest): Promise<LoginChallengeResponse> {
    clearAccessToken();
    const response = await httpClient.post(API_ENDPOINTS.auth.login, {
      email: payload.email.trim().toLowerCase(),
      identifier: payload.email.trim().toLowerCase(),
      password: payload.password,
    });
    return unwrapData<LoginChallengeResponse>(response.data);
  },

  /**
   * Stage B Step 2: Verify login 6-digit email OTP against challengeId.
   * Receives short-lived access token into memory & HttpOnly rotating refresh cookie.
   */
  async verifyLoginOtp(payload: VerifyLoginOtpRequest): Promise<RiderProfile> {
    const response = await httpClient.post(API_ENDPOINTS.auth.loginVerifyOtp, {
      challengeId: payload.challengeId.trim(),
      otp: payload.otp.trim(),
    });

    syncTokensFromAuthPayload(
      response.headers as Record<string, unknown>,
      response.data,
    );

    const rider = normalizeRiderProfile(response.data);
    if (!rider.id && !rider.riderId) {
      return this.getMe();
    }
    return rider;
  },

  async resendLoginOtp(challengeId: string): Promise<LoginChallengeResponse> {
    const response = await httpClient.post(API_ENDPOINTS.auth.loginResendOtp, {
      challengeId: challengeId.trim(),
    });
    return unwrapData<LoginChallengeResponse>(response.data);
  },

  async restoreSession(): Promise<RiderProfile | null> {
    try {
      await refreshAccessToken();
      return await this.getMe();
    } catch {
      clearAccessToken();
      return null;
    }
  },

  async getMe(signal?: AbortSignal): Promise<RiderProfile> {
    const response = await httpClient.get(API_ENDPOINTS.auth.me, { signal });
    return normalizeRiderProfile(response.data);
  },

  async logout(): Promise<void> {
    try {
      await httpClient.post(API_ENDPOINTS.auth.logout, {});
    } finally {
      clearAccessToken();
      apiMemoryCache.clear();
    }
  },

  async logoutAll(): Promise<void> {
    try {
      await httpClient.post(API_ENDPOINTS.auth.logoutAll, {});
    } finally {
      clearAccessToken();
      apiMemoryCache.clear();
    }
  },

  /**
   * Stage A Activation Flow
   */
  async sendActivationOtp(identifier: string): Promise<ActivationSendOtpResponse> {
    const response = await httpClient.post(API_ENDPOINTS.auth.activateSendOtp, {
      identifier: identifier.trim(),
    });
    return unwrapData<ActivationSendOtpResponse>(response.data);
  },

  async resendActivationOtp(identifier: string): Promise<ActivationSendOtpResponse> {
    const response = await httpClient.post(API_ENDPOINTS.auth.activateResendOtp, {
      identifier: identifier.trim(),
    });
    return unwrapData<ActivationSendOtpResponse>(response.data);
  },

  async verifyActivationOtp(
    identifier: string,
    otp: string,
    challengeId?: string,
  ): Promise<ActivationVerifyOtpResponse> {
    const response = await httpClient.post(API_ENDPOINTS.auth.activateVerifyOtp, {
      identifier: identifier.trim(),
      otp: otp.trim(),
      ...(challengeId ? { challengeId } : {}),
    });
    return unwrapData<ActivationVerifyOtpResponse>(response.data);
  },

  async completeActivation(
    payload: ActivationCompleteRequest,
  ): Promise<ActivationCompleteResponse> {
    const response = await httpClient.post(API_ENDPOINTS.auth.activateSetPassword, {
      identifier: payload.identifier.trim(),
      activationToken: payload.activationToken.trim(),
      password: payload.password,
    });
    return unwrapData<ActivationCompleteResponse>(response.data);
  },

  /**
   * Stage C Password Recovery Flow
   */
  async forgotPassword(
    payload: ForgotPasswordRequest,
  ): Promise<ForgotPasswordSendOtpResponse | void> {
    const trimmed = payload.identifier.trim().toLowerCase();
    const response = await httpClient.post(API_ENDPOINTS.auth.forgotPassword, {
      identifier: trimmed,
      email: trimmed,
    });
    return response?.data ? unwrapData<ForgotPasswordSendOtpResponse>(response.data) : undefined;
  },

  async resendForgotPasswordOtp(
    identifier: string,
  ): Promise<ForgotPasswordSendOtpResponse | void> {
    const trimmed = identifier.trim().toLowerCase();
    const response = await httpClient.post(API_ENDPOINTS.auth.forgotPasswordResendOtp, {
      identifier: trimmed,
      email: trimmed,
    });
    return response?.data ? unwrapData<ForgotPasswordSendOtpResponse>(response.data) : undefined;
  },

  async verifyForgotPasswordOtp(
    identifier: string,
    otp: string,
  ): Promise<VerifyRecoveryOtpResponse> {
    const trimmed = identifier.trim().toLowerCase();
    const response = await httpClient.post(API_ENDPOINTS.auth.forgotPasswordVerifyOtp, {
      identifier: trimmed,
      email: trimmed,
      otp: otp.trim(),
    });
    return unwrapData<VerifyRecoveryOtpResponse>(response.data);
  },

  async resetPassword(payload: ResetPasswordRequest): Promise<void> {
    await httpClient.post(API_ENDPOINTS.auth.resetPassword, {
      ...(payload.resetToken ? { resetToken: payload.resetToken.trim() } : {}),
      ...(payload.token ? { token: payload.token.trim() } : {}),
      ...(payload.identifier ? { identifier: payload.identifier.trim() } : {}),
      ...(payload.otp ? { otp: payload.otp.trim() } : {}),
      newPassword: payload.newPassword,
    });
  },

  async changePassword(payload: ChangePasswordRequest): Promise<void> {
    const response = await httpClient.post(API_ENDPOINTS.auth.changePassword, payload);
    syncTokensFromAuthPayload(
      response.headers as Record<string, unknown>,
      response.data,
    );
  },

  async getSessions(signal?: AbortSignal): Promise<RiderSession[]> {
    const response = await httpClient.get(API_ENDPOINTS.auth.sessions, { signal });
    return normalizeSessions(response.data);
  },

  async revokeSession(sessionId: string): Promise<void> {
    await httpClient.delete(API_ENDPOINTS.auth.revokeSession(sessionId));
  },
};

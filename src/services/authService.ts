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
  broadcastSessionEvent,
  clearAccessToken,
  extractCsrfFromResponse,
  extractSessionExpiresAtFromPayload,
  extractSessionIdFromResponse,
  extractTokenFromPayload,
  getActiveRiderId,
  getActiveSessionId,
  getSessionExpiresAt,
  httpClient,
  hydrateSessionFromTabStorage,
  isSessionLocallyExpired,
  normalizeApiError,
  refreshAccessToken,
  setAccessToken,
  setSessionContext,
} from './httpClient';
import { normalizeRiderProfile, normalizeSessions, unwrapData } from './normalizers';

const DEFAULT_SESSION_TTL_MS = 5 * 60 * 60 * 1000; // 5 hours
let restoreSessionPromise: Promise<RiderProfile | null> | null = null;

function syncTokensFromAuthPayload(
  headers: Record<string, unknown>,
  data: unknown,
  riderId?: string | null,
): void {
  const sessionId = extractSessionIdFromResponse(headers, data);
  const csrf = extractCsrfFromResponse(headers, data);
  const token = extractTokenFromPayload(data);
  const expiresAt =
    extractSessionExpiresAtFromPayload(data, { allowRelativeExpiresIn: true }) ??
    getSessionExpiresAt() ??
    (sessionId ? Date.now() + DEFAULT_SESSION_TTL_MS : null);

  if (sessionId || csrf || riderId || expiresAt) {
    setSessionContext({
      ...(sessionId ? { sessionId } : {}),
      ...(csrf ? { csrfToken: csrf } : {}),
      ...(riderId ? { riderId } : {}),
      ...(expiresAt ? { expiresAt } : {}),
    });
  }
  if (token) {
    setAccessToken(token);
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

    const rider = normalizeRiderProfile(response.data);
    syncTokensFromAuthPayload(
      response.headers as Record<string, unknown>,
      response.data,
      rider.riderId || rider.id || null,
    );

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
    if (restoreSessionPromise) {
      return restoreSessionPromise;
    }

    const activeRestore = (async () => {
      try {
        if (isSessionLocallyExpired()) {
          clearAccessToken();
          return null;
        }

        const hydrated = hydrateSessionFromTabStorage();
        if (hydrated?.accessToken && hydrated?.sessionId) {
          try {
            const profile = await this.getMe();
            if (isSessionLocallyExpired()) {
              clearAccessToken();
              return null;
            }
            if (profile.riderId || profile.id) {
              setSessionContext({ riderId: profile.riderId || profile.id });
            }
            return profile;
          } catch (meError) {
            const parsedMe = normalizeApiError(meError);
            if (parsedMe.status === 401 || parsedMe.status === 403 || parsedMe.status === 400) {
              clearAccessToken();
              return null;
            }
            throw meError;
          }
        }

        await refreshAccessToken();
        if (isSessionLocallyExpired()) {
          clearAccessToken();
          return null;
        }
        const profile = await this.getMe();
        if (profile.riderId || profile.id) {
          setSessionContext({ riderId: profile.riderId || profile.id });
        }
        return profile;
      } catch (error) {
        const parsed = normalizeApiError(error);
        if (parsed.status === 401 || parsed.status === 403 || parsed.status === 400) {
          clearAccessToken();
          return null;
        }
        throw error;
      }
    })().finally(() => {
      if (restoreSessionPromise === activeRestore) {
        restoreSessionPromise = null;
      }
    });

    restoreSessionPromise = activeRestore;
    return activeRestore;
  },

  async getMe(signal?: AbortSignal): Promise<RiderProfile> {
    const response = await httpClient.get(API_ENDPOINTS.auth.me, { signal });
    const profile = normalizeRiderProfile(response.data);
    syncTokensFromAuthPayload(
      response.headers as Record<string, unknown>,
      response.data,
      profile.riderId || profile.id || null,
    );
    return profile;
  },

  async logout(): Promise<void> {
    const sessionId = getActiveSessionId();
    const riderId = getActiveRiderId();
    try {
      await httpClient.post(
        API_ENDPOINTS.auth.logout,
        sessionId ? { sessionId } : {},
      );
    } finally {
      clearAccessToken();
      apiMemoryCache.clear();
      if (sessionId) {
        broadcastSessionEvent({
          type: 'SESSION_LOGGED_OUT',
          sessionId,
          riderId,
        });
      }
    }
  },

  async logoutAll(): Promise<void> {
    const riderId = getActiveRiderId();
    try {
      await httpClient.post(API_ENDPOINTS.auth.logoutAll, {});
    } finally {
      clearAccessToken();
      apiMemoryCache.clear();
      if (riderId) {
        broadcastSessionEvent({
          type: 'RIDER_LOGOUT_ALL',
          riderId,
        });
      }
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
      getActiveRiderId(),
    );
  },

  async getSessions(signal?: AbortSignal): Promise<RiderSession[]> {
    const response = await httpClient.get(API_ENDPOINTS.auth.sessions, { signal });
    return normalizeSessions(response.data);
  },

  async revokeSession(sessionId: string): Promise<void> {
    await httpClient.delete(API_ENDPOINTS.auth.revokeSession(sessionId));
    const currentSid = getActiveSessionId();
    if (currentSid && currentSid === sessionId) {
      const riderId = getActiveRiderId();
      clearAccessToken();
      apiMemoryCache.clear();
      broadcastSessionEvent({
        type: 'SESSION_LOGGED_OUT',
        sessionId: currentSid,
        riderId,
      });
    }
  },
};

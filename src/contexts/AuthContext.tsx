import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { authService } from '../services/authService';
import {
  clearAccessToken,
  getAccessToken,
  getActiveRiderId,
  getActiveSessionId,
  normalizeApiError,
  setSessionContext,
  subscribeAuthEvents,
  subscribeCrossTabSessionSync,
} from '../services/httpClient';
import { riderSocket } from '../services/socketService';
import type {
  LoginChallengeResponse,
  LoginRequest,
  RiderProfile,
  VerifyLoginOtpRequest,
} from '../types/auth';
import { apiMemoryCache } from '../utils/cache';

interface AuthContextValue {
  rider: RiderProfile | null;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  isSuspended: boolean;
  suspensionMessage: string | null;
  pendingLoginChallenge: LoginChallengeResponse | null;
  hasPendingOtp: boolean;
  initiateLogin: (payload: LoginRequest) => Promise<LoginChallengeResponse>;
  completeLoginWithOtp: (payload: VerifyLoginOtpRequest) => Promise<RiderProfile>;
  resendLoginOtp: (challengeId: string) => Promise<LoginChallengeResponse>;
  clearPendingLoginChallenge: () => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshProfile: () => Promise<RiderProfile | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isAccountDisabled(rider: RiderProfile | null): boolean {
  if (!rider) return false;
  return rider.accountStatus === 'SUSPENDED' || rider.accountStatus === 'DISABLED';
}

function isEligibleAuthenticatedRider(rider: RiderProfile | null): boolean {
  if (!rider) return false;
  if (isAccountDisabled(rider)) return false;
  if (rider.accountStatus !== 'ACTIVE') return false;
  if (rider.emailVerified === false) return false;
  if (rider.adminApproved === false) return false;
  return true;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [rider, setRider] = useState<RiderProfile | null>(null);
  const [isBootstrapping, setIsBootstrapping] = useState(true);
  const [pendingLoginChallenge, setPendingLoginChallenge] =
    useState<LoginChallengeResponse | null>(null);
  const [suspendedState, setSuspendedState] = useState<{
    suspended: boolean;
    message: string | null;
  }>({ suspended: false, message: null });

  const bootstrap = useCallback(async () => {
    setIsBootstrapping(true);
    try {
      const restored = await authService.restoreSession();
      if (restored) {
        if (isAccountDisabled(restored)) {
          setRider(restored);
          setSuspendedState({
            suspended: true,
            message: restored.suspensionReason || 'Your rider account has been suspended.',
          });
          riderSocket.disconnect();
        } else if (isEligibleAuthenticatedRider(restored)) {
          setRider(restored);
          setSuspendedState({ suspended: false, message: null });
        } else {
          clearAccessToken();
          setRider(null);
        }
      } else {
        setRider(null);
      }
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (parsed.isSuspended) {
        setSuspendedState({ suspended: true, message: parsed.message });
      }
      clearAccessToken();
      setRider(null);
    } finally {
      setIsBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const unsubAuth = subscribeAuthEvents((reason, message) => {
      if (reason === 'suspended') {
        setSuspendedState({
          suspended: true,
          message: message || 'Your rider account has been disabled. Contact ZUSKO dispatch.',
        });
        setPendingLoginChallenge(null);
        clearAccessToken();
        riderSocket.disconnect();
      } else if (reason === 'expired') {
        setPendingLoginChallenge(null);
        clearAccessToken();
        setRider(null);
        riderSocket.disconnect();
        apiMemoryCache.clear();
      }
    });

    // Strict per-session / per-rider cross-tab sync: logging in or out as Rider A
    // in one tab NEVER logs out or overwrites Rider B in another tab.
    const unsubSync = subscribeCrossTabSessionSync((evt) => {
      const currentSid = getActiveSessionId();
      const currentRiderId = getActiveRiderId() || rider?.riderId || rider?.id || null;

      if (evt.type === 'SESSION_REFRESHED') {
        if (evt.sessionId && currentSid && evt.sessionId === currentSid && evt.csrfToken) {
          setSessionContext({
            sessionId: evt.sessionId,
            csrfToken: evt.csrfToken,
            riderId: evt.riderId ?? currentRiderId,
          });
        }
        return;
      }

      if (evt.type === 'SESSION_LOGGED_OUT') {
        if (evt.sessionId && currentSid && evt.sessionId === currentSid) {
          setPendingLoginChallenge(null);
          clearAccessToken();
          setRider(null);
          riderSocket.disconnect();
          apiMemoryCache.clear();
        }
        return;
      }

      if (evt.type === 'RIDER_LOGOUT_ALL') {
        if (evt.riderId && currentRiderId && evt.riderId === currentRiderId) {
          setPendingLoginChallenge(null);
          clearAccessToken();
          setRider(null);
          riderSocket.disconnect();
          apiMemoryCache.clear();
        }
        return;
      }

      if (evt.type === 'RIDER_SUSPENDED') {
        if (evt.riderId && currentRiderId && evt.riderId === currentRiderId) {
          setSuspendedState({
            suspended: true,
            message: evt.message || 'Your rider account has been disabled. Contact ZUSKO dispatch.',
          });
          setPendingLoginChallenge(null);
          clearAccessToken();
          riderSocket.disconnect();
        }
      }
    });

    return () => {
      unsubAuth();
      unsubSync();
    };
  }, [rider?.id, rider?.riderId]);

  const isSuspended = suspendedState.suspended || isAccountDisabled(rider);
  const isAuthenticated = isEligibleAuthenticatedRider(rider) && !isSuspended;
  const hasPendingOtp = Boolean(pendingLoginChallenge) && !isAuthenticated && !isSuspended;

  useEffect(() => {
    if (isAuthenticated && getAccessToken()) {
      riderSocket.connect();
    } else {
      riderSocket.disconnect();
    }
  }, [isAuthenticated]);

  const initiateLogin = useCallback(
    async (payload: LoginRequest): Promise<LoginChallengeResponse> => {
      setSuspendedState({ suspended: false, message: null });
      setPendingLoginChallenge(null);
      clearAccessToken();
      apiMemoryCache.clear();
      setRider(null);
      const challenge = await authService.loginStep1(payload);
      setPendingLoginChallenge(challenge);
      return challenge;
    },
    [],
  );

  const completeLoginWithOtp = useCallback(
    async (payload: VerifyLoginOtpRequest): Promise<RiderProfile> => {
      const verifiedRider = await authService.verifyLoginOtp(payload);
      if (isAccountDisabled(verifiedRider)) {
        setPendingLoginChallenge(null);
        setRider(verifiedRider);
        setSuspendedState({
          suspended: true,
          message:
            verifiedRider.suspensionReason || 'Your rider account has been suspended.',
        });
        clearAccessToken();
        riderSocket.disconnect();
        return verifiedRider;
      }

      if (!isEligibleAuthenticatedRider(verifiedRider)) {
        setPendingLoginChallenge(null);
        clearAccessToken();
        setRider(null);
        throw new Error('Account verification or Admin approval is incomplete.');
      }

      setPendingLoginChallenge(null);
      setSuspendedState({ suspended: false, message: null });
      setRider(verifiedRider);
      if (getAccessToken()) {
        riderSocket.connect();
      }
      return verifiedRider;
    },
    [],
  );

  const resendLoginOtp = useCallback(
    async (challengeId: string): Promise<LoginChallengeResponse> => {
      const refreshed = await authService.resendLoginOtp(challengeId);
      setPendingLoginChallenge(refreshed);
      return refreshed;
    },
    [],
  );

  const clearPendingLoginChallenge = useCallback(() => {
    setPendingLoginChallenge(null);
  }, []);

  const logout = useCallback(async () => {
    riderSocket.disconnect();
    setPendingLoginChallenge(null);
    await authService.logout();
    clearAccessToken();
    setRider(null);
    setSuspendedState({ suspended: false, message: null });
  }, []);

  const logoutAll = useCallback(async () => {
    riderSocket.disconnect();
    setPendingLoginChallenge(null);
    await authService.logoutAll();
    clearAccessToken();
    setRider(null);
    setSuspendedState({ suspended: false, message: null });
  }, []);

  const refreshProfile = useCallback(async (): Promise<RiderProfile | null> => {
    try {
      const profile = await authService.getMe();
      setRider(profile);
      if (isAccountDisabled(profile)) {
        setSuspendedState({
          suspended: true,
          message: profile.suspensionReason || 'Your rider account has been suspended.',
        });
      }
      return profile;
    } catch {
      return null;
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      rider,
      isAuthenticated,
      isBootstrapping,
      isSuspended,
      suspensionMessage: suspendedState.message || rider?.suspensionReason || null,
      pendingLoginChallenge,
      hasPendingOtp,
      initiateLogin,
      completeLoginWithOtp,
      resendLoginOtp,
      clearPendingLoginChallenge,
      logout,
      logoutAll,
      refreshProfile,
    }),
    [
      rider,
      isAuthenticated,
      isBootstrapping,
      isSuspended,
      suspendedState.message,
      pendingLoginChallenge,
      hasPendingOtp,
      initiateLogin,
      completeLoginWithOtp,
      resendLoginOtp,
      clearPendingLoginChallenge,
      logout,
      logoutAll,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { authService } from '../services/authService';
import {
  broadcastSessionEvent,
  clearAccessToken,
  getAccessToken,
  getActiveRiderId,
  getActiveSessionId,
  getSessionExpiresAt,
  isSessionLocallyExpired,
  normalizeApiError,
  setSessionContext,
  subscribeAuthEvents,
  subscribeCrossTabSessionSync,
  subscribeTokenChanges,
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
  sessionExpiresAt: number | null;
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
  const [sessionExpiresAt, setSessionExpiresAt] = useState<number | null>(() => getSessionExpiresAt());
  const [pendingLoginChallenge, setPendingLoginChallenge] =
    useState<LoginChallengeResponse | null>(null);
  const sessionExpiredRef = useRef(false);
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
          setSessionExpiresAt(getSessionExpiresAt());
          setSuspendedState({
            suspended: true,
            message: restored.suspensionReason || 'Your rider account has been suspended.',
          });
          riderSocket.disconnect();
        } else if (isEligibleAuthenticatedRider(restored)) {
          if (isSessionLocallyExpired()) {
            clearAccessToken();
            setSessionExpiresAt(null);
            setRider(null);
          } else {
            sessionExpiredRef.current = false;
            setRider(restored);
            setSessionExpiresAt(getSessionExpiresAt());
            setSuspendedState({ suspended: false, message: null });
          }
        } else {
          clearAccessToken();
          setSessionExpiresAt(null);
          setRider(null);
        }
      } else {
        setSessionExpiresAt(null);
        setRider(null);
      }
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (parsed.isSuspended) {
        setSuspendedState({ suspended: true, message: parsed.message });
      }
      if (!parsed.isNetworkError && parsed.status < 500 && parsed.status !== 429) {
        clearAccessToken();
        setSessionExpiresAt(null);
      }
      setRider(null);
    } finally {
      setIsBootstrapping(false);
    }
  }, []);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const unsubToken = subscribeTokenChanges((token) => {
      setSessionExpiresAt(token ? getSessionExpiresAt() : null);
    });

    const unsubAuth = subscribeAuthEvents((reason, message) => {
      if (reason === 'suspended') {
        setSuspendedState({
          suspended: true,
          message: message || 'Your rider account has been disabled. Contact ZUSKO dispatch.',
        });
        setPendingLoginChallenge(null);
        setSessionExpiresAt(null);
        clearAccessToken();
        riderSocket.disconnect();
      } else if (reason === 'expired') {
        setPendingLoginChallenge(null);
        setSessionExpiresAt(null);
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
          setSessionExpiresAt(getSessionExpiresAt());
        }
        return;
      }

      if (evt.type === 'SESSION_LOGGED_OUT') {
        if (evt.sessionId && currentSid && evt.sessionId === currentSid) {
          setPendingLoginChallenge(null);
          setSessionExpiresAt(null);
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
          setSessionExpiresAt(null);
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
          setSessionExpiresAt(null);
          clearAccessToken();
          riderSocket.disconnect();
        }
      }
    });

    return () => {
      unsubToken();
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

  const expireSession = useCallback(() => {
    if (sessionExpiredRef.current) return;
    sessionExpiredRef.current = true;
    const expiredSid = getActiveSessionId();
    const expiredRiderId = getActiveRiderId() || rider?.riderId || rider?.id || null;
    riderSocket.disconnect();
    setPendingLoginChallenge(null);
    setSessionExpiresAt(null);
    clearAccessToken();
    setRider(null);
    setSuspendedState({ suspended: false, message: null });
    apiMemoryCache.clear();
    if (expiredSid) {
      broadcastSessionEvent({
        type: 'SESSION_LOGGED_OUT',
        sessionId: expiredSid,
        riderId: expiredRiderId,
      });
    }
  }, [rider?.id, rider?.riderId]);

  // Auto-logout once the fixed 5-hour session deadline elapses (covering open tabs, wake-from-sleep, and focus/visibility return).
  useEffect(() => {
    if (!isAuthenticated || !sessionExpiresAt) {
      return undefined;
    }

    const checkAndExpireIfDue = () => {
      const latestExpiresAt = getSessionExpiresAt() ?? sessionExpiresAt;
      if (!latestExpiresAt) return false;
      if (Date.now() >= latestExpiresAt) {
        expireSession();
        return true;
      }
      return false;
    };

    if (checkAndExpireIfDue()) {
      return undefined;
    }

    const remainingMs = Math.max(0, sessionExpiresAt - Date.now());
    const MAX_TIMEOUT_MS = 2_147_483_647;
    const timerId = window.setTimeout(() => {
      if (!checkAndExpireIfDue()) {
        setSessionExpiresAt(getSessionExpiresAt());
      }
    }, Math.min(remainingMs, MAX_TIMEOUT_MS));

    const handleResumeCheck = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      checkAndExpireIfDue();
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleResumeCheck);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleResumeCheck);
      window.addEventListener('pageshow', handleResumeCheck);
    }

    return () => {
      window.clearTimeout(timerId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleResumeCheck);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleResumeCheck);
        window.removeEventListener('pageshow', handleResumeCheck);
      }
    };
  }, [isAuthenticated, sessionExpiresAt, expireSession]);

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

      sessionExpiredRef.current = false;
      setPendingLoginChallenge(null);
      setSuspendedState({ suspended: false, message: null });
      setSessionExpiresAt(getSessionExpiresAt());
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
    setSessionExpiresAt(null);
    await authService.logout();
    clearAccessToken();
    setRider(null);
    setSuspendedState({ suspended: false, message: null });
  }, []);

  const logoutAll = useCallback(async () => {
    riderSocket.disconnect();
    setPendingLoginChallenge(null);
    setSessionExpiresAt(null);
    await authService.logoutAll();
    clearAccessToken();
    setRider(null);
    setSuspendedState({ suspended: false, message: null });
  }, []);

  const refreshProfile = useCallback(async (): Promise<RiderProfile | null> => {
    try {
      const profile = await authService.getMe();
      setRider(profile);
      setSessionExpiresAt(getSessionExpiresAt());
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
      sessionExpiresAt,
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
      sessionExpiresAt,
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

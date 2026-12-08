import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { ENV } from '../config/env';
import { API_ENDPOINTS } from '../config/apiEndpoints';
import type { ApiErrorInfo } from '../types/api';

let inMemoryAccessToken: string | null = null;
let inMemoryCsrfToken: string | null = null;
let inMemorySessionId: string | null = null;
let inMemoryRiderId: string | null = null;
let inMemoryExpiresAt: number | null = null;
let refreshPromise: Promise<string | null> | null = null;
let refreshCooldownUntil = 0;

const TAB_SESSION_STORAGE_KEY = 'zusko_rider_tab_session';
const BROADCAST_CHANNEL_NAME = 'zusko_rider_session_sync';
const DEFAULT_SESSION_TTL_MS = 5 * 60 * 60 * 1000; // 5 hours

type TokenListener = (token: string | null) => void;
type AuthEventListener = (reason: 'expired' | 'suspended', message?: string) => void;

export interface SessionSyncMessage {
  type: 'SESSION_LOGGED_OUT' | 'RIDER_LOGOUT_ALL' | 'SESSION_REFRESHED' | 'RIDER_SUSPENDED';
  sessionId?: string | null;
  riderId?: string | null;
  csrfToken?: string | null;
  message?: string;
}

const tokenListeners = new Set<TokenListener>();
const authEventListeners = new Set<AuthEventListener>();

const CSRF_COOKIE_NAMES = [
  'zusko_rider_csrf',
  'rider_csrf',
  'zusko_csrf',
  'csrfToken',
  'csrf_token',
  'XSRF-TOKEN',
  'xsrf-token',
];

export interface StoredTabSessionMeta {
  sessionId?: string | null;
  csrfToken?: string | null;
  riderId?: string | null;
  accessToken?: string | null;
  expiresAt?: number | null;
}

function readTabSessionStorage(): StoredTabSessionMeta | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(TAB_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredTabSessionMeta;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function writeTabSessionStorage(meta: StoredTabSessionMeta | null): void {
  if (typeof sessionStorage === 'undefined') return;
  try {
    if (
      !meta ||
      (!meta.sessionId && !meta.csrfToken && !meta.riderId && !meta.accessToken && !meta.expiresAt)
    ) {
      sessionStorage.removeItem(TAB_SESSION_STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(TAB_SESSION_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

function syncTabSessionSnapshot(): void {
  const sid = getActiveSessionId();
  if (!sid) return;
  const existing = readTabSessionStorage();
  const sameSession = existing?.sessionId === sid;
  const nextCsrf = inMemoryCsrfToken ?? (sameSession ? existing?.csrfToken ?? null : null);
  const nextRiderId = inMemoryRiderId ?? (sameSession ? existing?.riderId ?? null : null);
  const nextAccessToken =
    inMemoryAccessToken ?? (sameSession ? existing?.accessToken ?? null : null);
  const nextExpiresAt =
    inMemoryExpiresAt ??
    (sameSession && typeof existing?.expiresAt === 'number' ? existing.expiresAt : null);

  writeTabSessionStorage({
    sessionId: sid,
    csrfToken: nextCsrf,
    riderId: nextRiderId,
    accessToken: nextAccessToken,
    expiresAt: nextExpiresAt,
  });
}

export function getActiveSessionId(): string | null {
  return inMemorySessionId || readTabSessionStorage()?.sessionId || null;
}

export function getActiveRiderId(): string | null {
  return inMemoryRiderId || readTabSessionStorage()?.riderId || null;
}

export function getSessionExpiresAt(): number | null {
  if (typeof inMemoryExpiresAt === 'number' && inMemoryExpiresAt > 0) {
    return inMemoryExpiresAt;
  }
  const stored = readTabSessionStorage();
  return typeof stored?.expiresAt === 'number' && stored.expiresAt > 0 ? stored.expiresAt : null;
}

export function isSessionLocallyExpired(now = Date.now()): boolean {
  const expiresAt = getSessionExpiresAt();
  return typeof expiresAt === 'number' && expiresAt > 0 && now >= expiresAt;
}

export function extractSessionExpiresAtFromPayload(
  payload: unknown,
  options: { allowRelativeExpiresIn?: boolean } = {},
): number | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;

  const hasSessionMarkers = Boolean(
    data.sessionExpiresAt ??
      obj.sessionExpiresAt ??
      data.refreshExpiresAt ??
      obj.refreshExpiresAt ??
      data.sessionId ??
      obj.sessionId ??
      data.accessToken ??
      obj.accessToken,
  );

  if (options.allowRelativeExpiresIn || hasSessionMarkers) {
    const rawSeconds = data.expiresInSeconds ?? obj.expiresInSeconds;
    if (typeof rawSeconds === 'number' && Number.isFinite(rawSeconds)) {
      return rawSeconds <= 0 ? Date.now() : Date.now() + rawSeconds * 1000;
    }
  }

  const rawIso =
    data.sessionExpiresAt ??
    obj.sessionExpiresAt ??
    data.refreshExpiresAt ??
    obj.refreshExpiresAt ??
    (options.allowRelativeExpiresIn ? data.expiresAt ?? obj.expiresAt : undefined);

  if (typeof rawIso === 'string' && rawIso.trim()) {
    const parsed = Date.parse(rawIso.trim());
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed;
    }
  } else if (typeof rawIso === 'number' && Number.isFinite(rawIso) && rawIso > 0) {
    return rawIso;
  }

  return null;
}

export function hydrateSessionFromTabStorage(): StoredTabSessionMeta | null {
  const stored = readTabSessionStorage();
  if (!stored) return null;

  if (typeof stored.expiresAt === 'number' && stored.expiresAt > 0 && Date.now() >= stored.expiresAt) {
    clearAccessToken();
    return null;
  }

  if (stored.sessionId && !inMemorySessionId) {
    inMemorySessionId = stored.sessionId;
  }
  if (stored.csrfToken && !inMemoryCsrfToken) {
    inMemoryCsrfToken = stored.csrfToken;
  }
  if (stored.riderId && !inMemoryRiderId) {
    inMemoryRiderId = stored.riderId;
  }
  if (typeof stored.expiresAt === 'number' && stored.expiresAt > 0 && !inMemoryExpiresAt) {
    inMemoryExpiresAt = stored.expiresAt;
  }
  if (stored.accessToken && !inMemoryAccessToken) {
    inMemoryAccessToken = stored.accessToken;
    tokenListeners.forEach((listener) => listener(stored.accessToken ?? null));
  }

  return stored;
}

export function setSessionContext(meta: {
  sessionId?: string | null;
  csrfToken?: string | null;
  riderId?: string | null;
  expiresAt?: number | null;
}): void {
  if (meta.sessionId !== undefined) {
    inMemorySessionId = meta.sessionId && meta.sessionId.trim() ? meta.sessionId.trim() : null;
  }
  if (meta.csrfToken !== undefined) {
    inMemoryCsrfToken = meta.csrfToken && meta.csrfToken.trim() ? meta.csrfToken.trim() : null;
  }
  if (meta.riderId !== undefined) {
    inMemoryRiderId = meta.riderId && meta.riderId.trim() ? meta.riderId.trim() : null;
  }
  if (meta.expiresAt !== undefined) {
    inMemoryExpiresAt =
      typeof meta.expiresAt === 'number' && Number.isFinite(meta.expiresAt) && meta.expiresAt > 0
        ? meta.expiresAt
        : null;
  }

  // Persist tab-isolated session state (never stores refreshToken and never writes to localStorage)
  // whenever an explicit server sessionId exists.
  syncTabSessionSnapshot();
}

function readCsrfCookie(targetSessionId?: string | null): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const pairs = document.cookie.split(';').map((part) => part.trim());
  const cookieMap = new Map<string, string>();
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = decodeURIComponent(pair.slice(0, eqIdx).trim());
    const val = decodeURIComponent(pair.slice(eqIdx + 1).trim());
    if (val) cookieMap.set(key, val);
  }

  if (targetSessionId) {
    const scoped = cookieMap.get(`zusko_rider_csrf_${targetSessionId}`);
    if (scoped) return scoped;
  }

  for (const name of CSRF_COOKIE_NAMES) {
    const exact = cookieMap.get(name);
    if (exact) return exact;
  }
  if (!targetSessionId) {
    for (const [key, val] of cookieMap.entries()) {
      const lower = key.toLowerCase();
      if ((lower.includes('csrf') || lower.includes('xsrf')) && !lower.startsWith('zusko_rider_csrf_')) {
        return val;
      }
    }
  }
  return null;
}

export function getCsrfToken(sessionId?: string | null): string | null {
  const sid = sessionId ?? getActiveSessionId();
  if (inMemoryCsrfToken) return inMemoryCsrfToken;
  const stored = readTabSessionStorage();
  if (stored?.csrfToken && (!sid || !stored.sessionId || stored.sessionId === sid)) {
    return stored.csrfToken;
  }
  return readCsrfCookie(sid);
}

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token && token.trim() ? token.trim() : null;
  syncTabSessionSnapshot();
}

export function extractCsrfFromResponse(
  headers?: Record<string, unknown>,
  payload?: unknown,
): string | null {
  if (headers) {
    const headerVal = headers['x-csrf-token'] ?? headers['X-CSRF-Token'];
    if (typeof headerVal === 'string' && headerVal.trim()) {
      return headerVal.trim();
    }
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const data =
      obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;
    const candidate =
      data.csrfToken ?? data.csrf_token ?? obj.csrfToken ?? obj.csrf_token;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

export function extractSessionIdFromResponse(
  headers?: Record<string, unknown>,
  payload?: unknown,
): string | null {
  if (headers) {
    const headerVal = headers['x-rider-session-id'] ?? headers['X-Rider-Session-Id'];
    if (typeof headerVal === 'string' && headerVal.trim()) {
      return headerVal.trim();
    }
  }
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const data =
      obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;
    const candidate = data.sessionId ?? obj.sessionId;
    if (typeof candidate === 'string' && candidate.trim()) {
      return candidate.trim();
    }
  }
  return null;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
  syncTabSessionSnapshot();
  tokenListeners.forEach((listener) => listener(token));
}

export function clearAccessToken(): void {
  inMemoryCsrfToken = null;
  inMemorySessionId = null;
  inMemoryRiderId = null;
  inMemoryExpiresAt = null;
  refreshCooldownUntil = 0;
  writeTabSessionStorage(null);
  setAccessToken(null);
}

export function subscribeTokenChanges(listener: TokenListener): () => void {
  tokenListeners.add(listener);
  return () => {
    tokenListeners.delete(listener);
  };
}

export function subscribeAuthEvents(listener: AuthEventListener): () => void {
  authEventListeners.add(listener);
  return () => {
    authEventListeners.delete(listener);
  };
}

export function emitAuthEvent(reason: 'expired' | 'suspended', message?: string): void {
  authEventListeners.forEach((listener) => listener(reason, message));
}

export function broadcastSessionEvent(event: SessionSyncMessage): void {
  if (typeof BroadcastChannel === 'undefined') return;
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.postMessage(event);
    channel.close();
  } catch {
    // Ignore unsupported BroadcastChannel contexts
  }
}

export function subscribeCrossTabSessionSync(
  handler: (event: SessionSyncMessage) => void,
): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => {};
  try {
    const channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    channel.onmessage = (msg: MessageEvent<SessionSyncMessage>) => {
      if (msg?.data && typeof msg.data === 'object') {
        handler(msg.data);
      }
    };
    return () => {
      try {
        channel.close();
      } catch {
        // Ignore close failure
      }
    };
  } catch {
    return () => {};
  }
}

export const httpClient = axios.create({
  baseURL: ENV.apiUrl,
  timeout: ENV.apiTimeoutMs,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
});

const refreshClient = axios.create({
  baseURL: ENV.apiUrl,
  timeout: ENV.apiTimeoutMs,
  withCredentials: true,
  headers: {
    Accept: 'application/json',
  },
});

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

const PUBLIC_AUTH_PATHS = [
  API_ENDPOINTS.auth.login,
  API_ENDPOINTS.auth.loginVerifyOtp,
  API_ENDPOINTS.auth.loginResendOtp,
  API_ENDPOINTS.auth.refresh,
  API_ENDPOINTS.auth.activateSendOtp,
  API_ENDPOINTS.auth.activateResendOtp,
  API_ENDPOINTS.auth.activateVerifyOtp,
  API_ENDPOINTS.auth.activateSetPassword,
  API_ENDPOINTS.auth.activate,
  API_ENDPOINTS.auth.forgotPassword,
  API_ENDPOINTS.auth.forgotPasswordResendOtp,
  API_ENDPOINTS.auth.forgotPasswordVerifyOtp,
  API_ENDPOINTS.auth.resetPassword,
];

const SCOPED_COOKIE_AUTH_PATHS = [
  API_ENDPOINTS.auth.loginVerifyOtp,
  API_ENDPOINTS.auth.refresh,
  API_ENDPOINTS.auth.logout,
  API_ENDPOINTS.auth.changePassword,
];

function isSuspendedResponse(status: number, code?: string, message?: string): boolean {
  const normalizedCode = (code || '').toUpperCase();
  const normalizedMsg = (message || '').toUpperCase();
  if (
    normalizedCode.includes('SUSPEND') ||
    normalizedCode.includes('DISABLED') ||
    normalizedCode.includes('DEACTIVAT') ||
    normalizedCode.includes('RIDER_ACCOUNT_INACTIVE')
  ) {
    return true;
  }
  return (
    status === 403 &&
    (normalizedMsg.includes('SUSPEND') ||
      normalizedMsg.includes('DISABLED') ||
      normalizedMsg.includes('DEACTIVATED'))
  );
}

export function extractTokenFromPayload(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const obj = payload as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;
  const candidate = data.accessToken ?? data.token ?? data.access_token;
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

async function withRefreshLock<T>(sessionId: string | null, fn: () => Promise<T>): Promise<T> {
  const locksApi =
    typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: { request: (name: string, cb: () => Promise<T>) => Promise<T> } }).locks : undefined;

  if (locksApi && typeof locksApi.request === 'function' && sessionId) {
    return locksApi.request(`zusko_rider_refresh_${sessionId}`, fn);
  }
  return fn();
}

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  if (isSessionLocallyExpired()) {
    clearAccessToken();
    const expiredMessage = 'Your 5-hour session has expired. Please log in again.';
    emitAuthEvent('expired', expiredMessage);
    throw new Error(expiredMessage);
  }
  if (Date.now() < refreshCooldownUntil) {
    throw new Error('Session refresh is temporarily rate limited. Please retry shortly.');
  }

  const activeRefresh = (async () => {
    const activeSessionId = getActiveSessionId();
    try {
      return await withRefreshLock(activeSessionId, async () => {
        const sidNow = getActiveSessionId() || activeSessionId;
        const csrf = getCsrfToken(sidNow);
        const headers: Record<string, string> = {
          'X-Rider-Session-Mode': 'scoped',
        };
        if (csrf) headers['X-CSRF-Token'] = csrf;
        if (sidNow) headers['X-Rider-Session-Id'] = sidNow;

        const response = await refreshClient.post(
          API_ENDPOINTS.auth.refresh,
          sidNow ? { sessionId: sidNow } : {},
          { headers },
        );

        const nextSessionId =
          extractSessionIdFromResponse(response.headers as Record<string, unknown>, response.data) ||
          sidNow;
        const nextCsrf = extractCsrfFromResponse(
          response.headers as Record<string, unknown>,
          response.data,
        );
        const respRider =
          (response.data as Record<string, unknown> | undefined)?.rider as Record<string, unknown> | undefined;
        const nextRiderId =
          typeof respRider?.riderId === 'string' ? respRider.riderId : getActiveRiderId();
        const nextExpiresAt =
          extractSessionExpiresAtFromPayload(response.data, { allowRelativeExpiresIn: true }) ??
          getSessionExpiresAt() ??
          Date.now() + DEFAULT_SESSION_TTL_MS;

        setSessionContext({
          sessionId: nextSessionId,
          csrfToken: nextCsrf ?? csrf ?? null,
          riderId: nextRiderId,
          expiresAt: nextExpiresAt,
        });

        if (nextSessionId && nextCsrf) {
          broadcastSessionEvent({
            type: 'SESSION_REFRESHED',
            sessionId: nextSessionId,
            riderId: nextRiderId,
            csrfToken: nextCsrf,
          });
        }

        const nextToken = extractTokenFromPayload(response.data);
        if (nextToken) {
          setAccessToken(nextToken);
          return nextToken;
        }
        return '';
      });
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (parsed.status === 429) {
        const waitSec = Math.min(60, Math.max(2, parsed.retryAfterSeconds ?? 5));
        refreshCooldownUntil = Date.now() + waitSec * 1000;
        throw error;
      }

      // Preserve local auth state on transient network outages or 5xx errors
      if (parsed.isNetworkError || parsed.status >= 500 || parsed.status === 0) {
        throw error;
      }

      if (parsed.isSuspended) {
        const suspendedRiderId = getActiveRiderId();
        clearAccessToken();
        emitAuthEvent('suspended', parsed.message);
        if (suspendedRiderId) {
          broadcastSessionEvent({
            type: 'RIDER_SUSPENDED',
            riderId: suspendedRiderId,
            message: parsed.message,
          });
        }
        throw error;
      }

      // Clear tokens only on genuine 401/403 session invalidation
      clearAccessToken();
      throw error;
    }
  })().finally(() => {
    if (refreshPromise === activeRefresh) {
      refreshPromise = null;
    }
  });

  refreshPromise = activeRefresh;
  return activeRefresh;
}

httpClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  const activeSessionId = getActiveSessionId();
  if (activeSessionId && !config.headers['X-Rider-Session-Id']) {
    config.headers['X-Rider-Session-Id'] = activeSessionId;
  }
  const url = config.url || '';
  if (SCOPED_COOKIE_AUTH_PATHS.some((path) => url.includes(path))) {
    config.headers['X-Rider-Session-Mode'] = 'scoped';
  }
  const method = (config.method || 'get').toLowerCase();
  if (method !== 'get' && method !== 'head' && method !== 'options') {
    const csrf = getCsrfToken(activeSessionId);
    if (csrf && !config.headers['X-CSRF-Token']) {
      config.headers['X-CSRF-Token'] = csrf;
    }
  }
  return config;
});

httpClient.interceptors.response.use(
  (response) => {
    const nextSessionId = extractSessionIdFromResponse(
      response.headers as Record<string, unknown>,
      response.data,
    );
    const nextCsrf = extractCsrfFromResponse(
      response.headers as Record<string, unknown>,
      response.data,
    );
    const requestUrl = response.config?.url || '';
    const isMeOrAuthSessionResponse =
      requestUrl.includes(API_ENDPOINTS.auth.me) ||
      requestUrl.includes(API_ENDPOINTS.auth.loginVerifyOtp) ||
      requestUrl.includes(API_ENDPOINTS.auth.refresh) ||
      requestUrl.includes(API_ENDPOINTS.auth.changePassword);
    const nextExpiresAt = extractSessionExpiresAtFromPayload(response.data, {
      allowRelativeExpiresIn: isMeOrAuthSessionResponse,
    });
    if (nextSessionId || nextCsrf || (nextExpiresAt && getActiveSessionId())) {
      setSessionContext({
        ...(nextSessionId ? { sessionId: nextSessionId } : {}),
        ...(nextCsrf ? { csrfToken: nextCsrf } : {}),
        ...(nextExpiresAt ? { expiresAt: nextExpiresAt } : {}),
      });
    }
    return response;
  },
  async (error: AxiosError) => {
    if (axios.isCancel(error)) {
      return Promise.reject(error);
    }

    const originalRequest = error.config as RetryableRequestConfig | undefined;
    const status = error.response?.status ?? 0;
    const data = error.response?.data as Record<string, unknown> | undefined;
    const code = typeof data?.code === 'string' ? data.code : undefined;
    const message = typeof data?.message === 'string' ? data.message : undefined;

    if (status === 429) {
      // Never treat rate-limiting as a session expiration or trigger refresh storms
      return Promise.reject(error);
    }

    if (isSuspendedResponse(status, code, message)) {
      const suspendedRiderId = getActiveRiderId();
      clearAccessToken();
      emitAuthEvent('suspended', message);
      if (suspendedRiderId) {
        broadcastSessionEvent({
          type: 'RIDER_SUSPENDED',
          riderId: suspendedRiderId,
          message,
        });
      }
      return Promise.reject(error);
    }

    const requestUrl = originalRequest?.url || '';
    const isPublicAuthUrl = PUBLIC_AUTH_PATHS.some((path) => requestUrl.includes(path));

    if (status === 401 && originalRequest && !originalRequest._retry && !isPublicAuthUrl) {
      originalRequest._retry = true;
      try {
        const freshToken = await refreshAccessToken();
        if (freshToken) {
          originalRequest.headers.Authorization = `Bearer ${freshToken}`;
        } else {
          delete originalRequest.headers.Authorization;
        }
        const refreshedSid = getActiveSessionId();
        if (refreshedSid) {
          originalRequest.headers['X-Rider-Session-Id'] = refreshedSid;
        }
        return httpClient(originalRequest);
      } catch (refreshError) {
        const parsedRefresh = normalizeApiError(refreshError);
        if (parsedRefresh.status === 401 || parsedRefresh.status === 403) {
          emitAuthEvent('expired');
        }
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  },
);

export function normalizeApiError(error: unknown): ApiErrorInfo {
  if (axios.isCancel(error)) {
    return {
      status: 0,
      message: 'Request cancelled',
      isCancelled: true,
    };
  }

  if (axios.isAxiosError(error)) {
    const status = error.response?.status ?? 0;
    const data = (error.response?.data || {}) as Record<string, unknown>;
    const headers = (error.response?.headers || {}) as Record<string, unknown>;
    const code = typeof data.code === 'string' ? data.code : undefined;
    const serverMsg =
      (typeof data.message === 'string' && data.message) ||
      (typeof data.error === 'string' && data.error) ||
      (typeof (data.data as Record<string, unknown> | undefined)?.message === 'string' &&
        String((data.data as Record<string, unknown>).message)) ||
      '';

    if (!error.response) {
      return {
        status: 0,
        code: error.code,
        isNetworkError: true,
        message: 'Unable to reach ZUSKO servers. Check your internet connection and retry.',
      };
    }

    const isSuspended = isSuspendedResponse(status, code, serverMsg);
    const headerRetryRaw = headers['retry-after'] ?? headers['Retry-After'];
    const headerRetrySec =
      typeof headerRetryRaw === 'string' || typeof headerRetryRaw === 'number'
        ? Number(headerRetryRaw)
        : NaN;
    const retryAfterSeconds =
      typeof data.retryAfterSeconds === 'number'
        ? data.retryAfterSeconds
        : Number.isFinite(headerRetrySec) && headerRetrySec > 0
          ? Math.ceil(headerRetrySec)
          : undefined;
    const attemptsRemaining =
      typeof data.attemptsRemaining === 'number' ? data.attemptsRemaining : undefined;

    let finalMessage = serverMsg;
    if (!finalMessage) {
      if (status === 429) {
        finalMessage = retryAfterSeconds
          ? `Too many requests. Please wait ${retryAfterSeconds} second(s) before trying again.`
          : 'Too many requests. Please wait before trying again.';
      } else if (status === 401) {
        finalMessage = 'Your session has expired or credentials are invalid.';
      } else if (status >= 500) {
        finalMessage = 'Server error occurred. Please try again shortly.';
      } else {
        finalMessage = 'Request failed. Please check your details and retry.';
      }
    } else if (
      status === 429 &&
      retryAfterSeconds &&
      !/\b\d+\s*(sec|second|min|minute)/i.test(finalMessage)
    ) {
      finalMessage = `${finalMessage} (Retry in ${retryAfterSeconds}s)`;
    }

    return {
      status,
      code,
      retryAfterSeconds,
      attemptsRemaining,
      isSuspended,
      message: finalMessage,
    };
  }

  if (error instanceof Error) {
    return { status: 0, message: error.message };
  }

  return { status: 0, message: 'An unexpected error occurred.' };
}

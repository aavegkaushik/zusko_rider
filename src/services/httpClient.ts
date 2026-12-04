import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { ENV } from '../config/env';
import { API_ENDPOINTS } from '../config/apiEndpoints';
import type { ApiErrorInfo } from '../types/api';

let inMemoryAccessToken: string | null = null;
let inMemoryCsrfToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;

type TokenListener = (token: string | null) => void;
type AuthEventListener = (reason: 'expired' | 'suspended', message?: string) => void;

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

function readCsrfCookie(): string | null {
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
  for (const name of CSRF_COOKIE_NAMES) {
    const exact = cookieMap.get(name);
    if (exact) return exact;
  }
  for (const [key, val] of cookieMap.entries()) {
    const lower = key.toLowerCase();
    if (lower.includes('csrf') || lower.includes('xsrf')) {
      return val;
    }
  }
  return null;
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken || readCsrfCookie();
}

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token && token.trim() ? token.trim() : null;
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

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
  tokenListeners.forEach((listener) => listener(token));
}

export function clearAccessToken(): void {
  inMemoryCsrfToken = null;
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

function emitAuthEvent(reason: 'expired' | 'suspended', message?: string): void {
  authEventListeners.forEach((listener) => listener(reason, message));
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

function isSuspendedResponse(status: number, code?: string, message?: string): boolean {
  const normalizedCode = (code || '').toUpperCase();
  const normalizedMsg = (message || '').toUpperCase();
  if (
    normalizedCode.includes('SUSPEND') ||
    normalizedCode.includes('DISABLED') ||
    normalizedCode.includes('DEACTIVAT') ||
    normalizedCode.includes('INACTIVE')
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

export async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const csrf = getCsrfToken();
      const response = await refreshClient.post(
        API_ENDPOINTS.auth.refresh,
        {},
        csrf ? { headers: { 'X-CSRF-Token': csrf } } : undefined,
      );
      const nextCsrf = extractCsrfFromResponse(
        response.headers as Record<string, unknown>,
        response.data,
      );
      if (nextCsrf) {
        setCsrfToken(nextCsrf);
      }
      const nextToken = extractTokenFromPayload(response.data);
      if (nextToken) {
        setAccessToken(nextToken);
        return nextToken;
      }
      // Support pure cookie-session backends that confirm session via 200 without bearer token
      return '';
    } catch (error) {
      const parsed = normalizeApiError(error);
      clearAccessToken();
      if (parsed.isSuspended) {
        emitAuthEvent('suspended', parsed.message);
      }
      throw error;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

httpClient.interceptors.request.use((config) => {
  if (inMemoryAccessToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${inMemoryAccessToken}`;
  }
  const method = (config.method || 'get').toLowerCase();
  if (method !== 'get' && method !== 'head' && method !== 'options') {
    const csrf = getCsrfToken();
    if (csrf && !config.headers['X-CSRF-Token']) {
      config.headers['X-CSRF-Token'] = csrf;
    }
  }
  return config;
});

httpClient.interceptors.response.use(
  (response) => {
    const nextCsrf = extractCsrfFromResponse(
      response.headers as Record<string, unknown>,
      response.data,
    );
    if (nextCsrf) {
      setCsrfToken(nextCsrf);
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

    if (isSuspendedResponse(status, code, message)) {
      clearAccessToken();
      emitAuthEvent('suspended', message);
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
        return httpClient(originalRequest);
      } catch {
        emitAuthEvent('expired');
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
    const retryAfterSeconds =
      typeof data.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined;
    const attemptsRemaining =
      typeof data.attemptsRemaining === 'number' ? data.attemptsRemaining : undefined;

    return {
      status,
      code,
      retryAfterSeconds,
      attemptsRemaining,
      isSuspended,
      message:
        serverMsg ||
        (status === 429
          ? 'Too many requests. Please wait before trying again.'
          : status === 401
            ? 'Your session has expired or credentials are invalid.'
            : status >= 500
              ? 'Server error occurred. Please try again shortly.'
              : 'Request failed. Please check your details and retry.'),
    };
  }

  if (error instanceof Error) {
    return { status: 0, message: error.message };
  }

  return { status: 0, message: 'An unexpected error occurred.' };
}

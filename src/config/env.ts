const normalizeUrl = (url: string, fallback: string): string => {
  const raw = (url || fallback).trim();
  return raw.endsWith('/') ? raw.slice(0, -1) : raw;
};

const normalizePath = (value: string, fallback: string): string => {
  const raw = (value || fallback).trim();
  if (!raw || raw === '/') return raw || '/';
  return raw.startsWith('/') ? raw : `/${raw}`;
};

export const ENV = {
  appName: import.meta.env.VITE_APP_NAME || 'ZUSKO Rider',
  appDomain: normalizeUrl(import.meta.env.VITE_APP_DOMAIN, 'https://rider.zusko.in'),
  apiUrl: normalizeUrl(import.meta.env.VITE_API_URL, 'https://zusko-api.zusko.workers.dev'),
  apiPrefix: normalizePath(import.meta.env.VITE_API_PREFIX, '/api'),
  socketUrl: normalizeUrl(
    import.meta.env.VITE_SOCKET_URL || import.meta.env.VITE_API_URL,
    'https://zusko-api.zusko.workers.dev',
  ),
  socketPath: normalizePath(import.meta.env.VITE_SOCKET_PATH, '/socket.io'),
  socketNamespace: normalizePath(import.meta.env.VITE_SOCKET_NAMESPACE, '/'),
  apiTimeoutMs: Number(import.meta.env.VITE_API_TIMEOUT_MS || 20000),
  vapidPublicKey: (import.meta.env.VITE_VAPID_PUBLIC_KEY || '').trim(),
} as const;

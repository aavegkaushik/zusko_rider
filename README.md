# ZUSKO Rider Web Application

Production-ready mobile-first Progressive Web App for ZUSKO delivery and pickup partners at `https://rider.zusko.in`, backed by `https://api.zusko.in`.

## Tech Stack

- React 19 + TypeScript + Vite
- Tailwind CSS v4
- React Router v7 (lazy-loaded routes)
- Axios (HttpOnly refresh cookie support via `withCredentials: true`, in-memory access token, single-flight refresh)
- Socket.IO Client (authenticated connection, duplicate event suppression, reconnect synchronization)
- React Hook Form + Zod
- Lucide React + `qrcode.react`
- `vite-plugin-pwa` (caches static app shell assets only; never caches private customer/order/payment API responses)

## Environment Configuration

Copy `.env.example` to `.env` for local development or configure in Vercel:

```env
VITE_APP_NAME=ZUSKO Rider
VITE_APP_DOMAIN=https://rider.zusko.in
VITE_API_URL=https://api.zusko.in
VITE_API_PREFIX=/api
VITE_SOCKET_URL=https://api.zusko.in
VITE_SOCKET_PATH=/socket.io
VITE_SOCKET_NAMESPACE=/
VITE_API_TIMEOUT_MS=20000
VITE_VAPID_PUBLIC_KEY=
```

## Backend API & Socket.IO Contract

All REST paths and Socket.IO event names are centralized in `src/config/apiEndpoints.ts` and normalized defensively in `src/services/normalizers.ts`:

- **Auth & Sessions**: `/api/rider/auth/{login, refresh, logout, logout-all, activate, forgot-password, reset-password, change-password, me, sessions}`
- **Dashboard & Shifts**: `/api/rider/dashboard`, `/api/rider/shifts/{start, end}`
- **Slots, Orders & Tasks**: `/api/rider/slots`, `/api/rider/tasks`, `/api/rider/tasks/:taskId`, `/api/rider/tasks/:taskId/status`, `/api/rider/tasks/:taskId/proof`, `/api/rider/orders/:orderId`
- **Payments (Razorpay QR & COP Cash)**: `/api/rider/payments`, `/api/rider/tasks/:taskId/payment/{qr, status, cash}`
- **Notifications & Web Push**: `/api/rider/notifications`, `/api/rider/notifications/:id/read`, `/api/rider/notifications/read-all`, `/api/rider/notifications/push/{vapid-key, subscribe, unsubscribe}`
- **Support**: `/api/rider/support`, `/api/rider/support/tickets`

If your backend routes or Socket.IO event names differ, update `src/config/apiEndpoints.ts` without modifying UI components.

## Local Scripts

```bash
npm install
npm run dev
npm run typecheck
npm run test
npm run build
```

## Deploying to Vercel (`https://rider.zusko.in`)

1. **Import Project in Vercel**
   - Connect your Git repository or deploy via Vercel CLI (`vercel --prod`).
   - Framework Preset: **Vite**.
   - Build Command: `npm run build`
   - Output Directory: `dist`

2. **Configure Environment Variables in Vercel**
   Add all variables from `.env.production`:
   - `VITE_API_URL=https://api.zusko.in`
   - `VITE_SOCKET_URL=https://api.zusko.in`
   - `VITE_API_PREFIX=/api`
   - `VITE_APP_DOMAIN=https://rider.zusko.in`
   - `VITE_VAPID_PUBLIC_KEY=<your-web-push-vapid-public-key>` (if using env-based VAPID key)

3. **Bind Custom Domain (`rider.zusko.in`)**
   - In Vercel Project Settings -> Domains, add `rider.zusko.in`.
   - Point DNS `CNAME` for `rider` to `cname.vercel-dns.com`.

4. **Verify Backend CORS & HttpOnly Cookie Settings on `api.zusko.in`**
   - Ensure `Access-Control-Allow-Origin` explicitly permits `https://rider.zusko.in` (not `*`, because `withCredentials: true` is enabled).
   - Ensure `Access-Control-Allow-Credentials: true` is present on both REST and Socket.IO responses.
   - Set the refresh cookie with `HttpOnly; Secure; SameSite=None` (or `SameSite=Lax` sharing `.zusko.in` root domain) so browser refresh cookies travel cleanly from `rider.zusko.in` to `api.zusko.in`.

5. **SPA Routing & Security Headers**
   - Included in `vercel.json`: rewrites all paths to `/index.html`, enforces `no-cache` on `/sw.js` and `/manifest.webmanifest`, immutable caching on `/assets/*`, and security headers.

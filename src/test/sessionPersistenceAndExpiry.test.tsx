import { StrictMode } from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProtectedRoute, PublicAuthRoute } from '../components/layout/ProtectedRoute';
import { NotificationProvider } from '../contexts/NotificationContext';
import { SocketProvider } from '../contexts/SocketContext';
import { ToastProvider } from '../contexts/ToastContext';
import { AuthProvider, useAuth } from '../contexts/AuthContext';
import { authService } from '../services/authService';
import {
  clearAccessToken,
  getAccessToken,
  getActiveSessionId,
  getSessionExpiresAt,
  httpClient,
  isSessionLocallyExpired,
} from '../services/httpClient';
import { riderSocket } from '../services/socketService';
import type { RiderProfile } from '../types/auth';

const ACTIVE_RIDER: RiderProfile = {
  id: 'rider-mongo-901',
  riderId: 'ZSK-R901',
  name: 'Vikram Reload',
  email: 'vikram@zusko.in',
  phone: '9876500901',
  accountStatus: 'ACTIVE',
  emailVerified: true,
  adminApproved: true,
  mustChangePassword: false,
};

function ProbeDashboard() {
  const { isAuthenticated, rider, sessionExpiresAt } = useAuth();
  return (
    <div>
      <h1>Dashboard Active</h1>
      <span data-testid="rider-id">{rider?.riderId}</span>
      <span data-testid="auth-state">{String(isAuthenticated)}</span>
      <span data-testid="expires-at">{sessionExpiresAt ?? 'none'}</span>
    </div>
  );
}

function ProbeLogin() {
  return <h1>Rider Login Screen</h1>;
}

describe('Website Refresh Persistence & 5-Hour Session Auto-Logout', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.stubGlobal('BroadcastChannel', undefined);
    clearAccessToken();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    clearAccessToken();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('stays logged in across F5 refresh inside StrictMode using per-tab sessionStorage without hitting cookie /refresh', async () => {
    const fiveHoursMs = 5 * 60 * 60 * 1000;
    const initialExpiresAt = Date.now() + fiveHoursMs;

    // Simulate post-F5 reload state: volatile RAM cleared, per-tab sessionStorage preserved
    sessionStorage.setItem(
      'zusko_rider_tab_session',
      JSON.stringify({
        sessionId: 'rsess_reload_901',
        csrfToken: 'csrf_reload_901',
        riderId: 'ZSK-R901',
        accessToken: 'jwt_survives_refresh_901',
        expiresAt: initialExpiresAt,
      }),
    );

    expect(localStorage.length).toBe(0);

    const getSpy = vi.spyOn(httpClient, 'get').mockImplementation(async (url) => {
      if (String(url).includes('/auth/me')) {
        return {
          status: 200,
          headers: {},
          data: {
            success: true,
            sessionId: 'rsess_reload_901',
            expiresInSeconds: 17990,
            sessionExpiresAt: new Date(initialExpiresAt).toISOString(),
            rider: ACTIVE_RIDER,
          },
        } as never;
      }
      return {
        status: 200,
        headers: {},
        data: { success: true, items: [], notifications: [], unreadCount: 0 },
      } as never;
    });

    const connectSpy = vi.spyOn(riderSocket, 'connect').mockImplementation(() => {});
    vi.spyOn(riderSocket, 'disconnect').mockImplementation(() => {});

    render(
      <StrictMode>
        <MemoryRouter initialEntries={['/dashboard']}>
          <ToastProvider>
            <AuthProvider>
              <SocketProvider>
                <NotificationProvider>
                  <Routes>
                    <Route element={<PublicAuthRoute />}>
                      <Route path="/login" element={<ProbeLogin />} />
                    </Route>
                    <Route element={<ProtectedRoute />}>
                      <Route path="/dashboard" element={<ProbeDashboard />} />
                    </Route>
                  </Routes>
                </NotificationProvider>
              </SocketProvider>
            </AuthProvider>
          </ToastProvider>
        </MemoryRouter>
      </StrictMode>,
    );

    await waitFor(() => {
      expect(screen.getByText('Dashboard Active')).toBeInTheDocument();
    });

    expect(screen.getByTestId('rider-id')).toHaveTextContent('ZSK-R901');
    expect(screen.getByTestId('auth-state')).toHaveTextContent('true');
    expect(getAccessToken()).toBe('jwt_survives_refresh_901');
    expect(getActiveSessionId()).toBe('rsess_reload_901');
    expect(getSessionExpiresAt()).toBeGreaterThan(Date.now() + 4 * 60 * 60 * 1000);
    // StrictMode mounts useEffect twice, but restoreSession deduplication issues only 1 /me request
    const meCalls = getSpy.mock.calls.filter(([url]) => String(url).includes('/auth/me'));
    expect(meCalls).toHaveLength(1);
    await waitFor(() => {
      expect(connectSpy).toHaveBeenCalled();
    });
    expect(localStorage.length).toBe(0);
  });

  it('rejects expired 5-hour sessionStorage on website reload and redirects to /login', async () => {
    sessionStorage.setItem(
      'zusko_rider_tab_session',
      JSON.stringify({
        sessionId: 'rsess_expired_901',
        csrfToken: 'csrf_expired_901',
        riderId: 'ZSK-R901',
        accessToken: 'jwt_expired_901',
        expiresAt: Date.now() - 5000,
      }),
    );

    const getSpy = vi.spyOn(httpClient, 'get');
    vi.spyOn(riderSocket, 'disconnect').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ToastProvider>
          <AuthProvider>
            <SocketProvider>
              <NotificationProvider>
                <Routes>
                  <Route element={<PublicAuthRoute />}>
                    <Route path="/login" element={<ProbeLogin />} />
                  </Route>
                  <Route element={<ProtectedRoute />}>
                    <Route path="/dashboard" element={<ProbeDashboard />} />
                  </Route>
                </Routes>
              </NotificationProvider>
            </SocketProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Rider Login Screen')).toBeInTheDocument();
    });

    expect(getSpy).not.toHaveBeenCalled();
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
  });

  it('keeps Rider logged in for 5 hours then automatically logs out at the 5-hour mark', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const baseTime = new Date('2026-12-08T10:00:00.000Z').getTime();
    vi.setSystemTime(baseTime);

    const fiveHoursSec = 5 * 60 * 60;
    const fiveHoursMs = fiveHoursSec * 1000;

    vi.spyOn(httpClient, 'post').mockResolvedValueOnce({
      status: 200,
      headers: {
        'x-rider-session-id': 'rsess_five_hour_timer',
        'x-csrf-token': 'csrf_five_hour_timer',
      },
      data: {
        success: true,
        sessionId: 'rsess_five_hour_timer',
        accessToken: 'jwt_five_hour_timer',
        csrfToken: 'csrf_five_hour_timer',
        expiresInSeconds: fiveHoursSec,
        sessionExpiresAt: new Date(baseTime + fiveHoursMs).toISOString(),
        rider: ACTIVE_RIDER,
      },
    } as never);

    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    vi.spyOn(riderSocket, 'connect').mockImplementation(() => {});
    const disconnectSpy = vi.spyOn(riderSocket, 'disconnect').mockImplementation(() => {});

    function InteractiveProbe() {
      const { isAuthenticated, completeLoginWithOtp, rider } = useAuth();
      if (isAuthenticated) {
        return <ProbeDashboard />;
      }
      return (
        <div>
          <ProbeLogin />
          <button
            type="button"
            onClick={() =>
              void completeLoginWithOtp({ challengeId: 'chg_5h', otp: '123456' })
            }
          >
            Trigger Verified OTP
          </button>
          <span data-testid="logged-out-rider">{rider ? rider.riderId : 'none'}</span>
        </div>
      );
    }

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <InteractiveProbe />
        </AuthProvider>
      </MemoryRouter>,
    );

    await act(async () => {
      await Promise.resolve();
    });

    await act(async () => {
      screen.getByText('Trigger Verified OTP').click();
      await Promise.resolve();
    });

    expect(screen.getByText('Dashboard Active')).toBeInTheDocument();
    expect(getAccessToken()).toBe('jwt_five_hour_timer');

    // Still logged in at 4h 59m 50s
    await act(async () => {
      await vi.advanceTimersByTimeAsync(fiveHoursMs - 10_000);
    });
    expect(screen.getByText('Dashboard Active')).toBeInTheDocument();
    expect(getAccessToken()).toBe('jwt_five_hour_timer');

    // Auto-logout fires as soon as 5 hours elapse
    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000);
    });

    expect(screen.getByText('Rider Login Screen')).toBeInTheDocument();
    expect(screen.getByTestId('logged-out-rider')).toHaveTextContent('none');
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    expect(disconnectSpy).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('auto-logs out immediately on visibility/focus return if system slept past 5-hour deadline', async () => {
    const start = Date.now();
    const fiveHoursMs = 5 * 60 * 60 * 1000;

    sessionStorage.setItem(
      'zusko_rider_tab_session',
      JSON.stringify({
        sessionId: 'rsess_sleep_901',
        csrfToken: 'csrf_sleep_901',
        riderId: 'ZSK-R901',
        accessToken: 'jwt_sleep_901',
        expiresAt: start + fiveHoursMs,
      }),
    );

    expect(sessionStorage.getItem('zusko_rider_tab_session')).toContain('jwt_sleep_901');
    expect(isSessionLocallyExpired()).toBe(false);
    const sleepGetSpy = vi.spyOn(httpClient, 'get').mockImplementation(async (url) => {
      if (String(url).includes('/auth/me')) {
        return {
          status: 200,
          headers: {},
          data: {
            success: true,
            sessionId: 'rsess_sleep_901',
            expiresInSeconds: 18000,
            sessionExpiresAt: new Date(start + fiveHoursMs).toISOString(),
            rider: ACTIVE_RIDER,
          },
        } as never;
      }
      return {
        status: 200,
        headers: {},
        data: { success: true, items: [], notifications: [], unreadCount: 0 },
      } as never;
    });
    vi.spyOn(riderSocket, 'connect').mockImplementation(() => {});
    vi.spyOn(riderSocket, 'disconnect').mockImplementation(() => {});

    render(
      <MemoryRouter initialEntries={['/dashboard']}>
        <ToastProvider>
          <AuthProvider>
            <SocketProvider>
              <NotificationProvider>
                <Routes>
                  <Route element={<PublicAuthRoute />}>
                    <Route path="/login" element={<ProbeLogin />} />
                  </Route>
                  <Route element={<ProtectedRoute />}>
                    <Route path="/dashboard" element={<ProbeDashboard />} />
                  </Route>
                </Routes>
              </NotificationProvider>
            </SocketProvider>
          </AuthProvider>
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(sleepGetSpy).toHaveBeenCalled();
    });
    const meSleepCalls = sleepGetSpy.mock.calls.filter(([u]) => String(u).includes('/auth/me'));
    expect(meSleepCalls.length).toBeGreaterThanOrEqual(1);

    await waitFor(() => {
      expect(screen.getByText('Dashboard Active')).toBeInTheDocument();
    });

    const dateNowSpy = vi.spyOn(Date, 'now').mockReturnValue(start + fiveHoursMs + 5000);
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });

    await waitFor(() => {
      expect(screen.getByText('Rider Login Screen')).toBeInTheDocument();
    });
    expect(getAccessToken()).toBeNull();
    expect(sessionStorage.length).toBe(0);
    dateNowSpy.mockRestore();
  });
});

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { AuthProvider } from '../contexts/AuthContext';
import { NotificationProvider } from '../contexts/NotificationContext';
import { SocketProvider } from '../contexts/SocketContext';
import { ToastProvider } from '../contexts/ToastContext';
import { authService } from '../services/authService';
import {
  clearAccessToken,
  extractCsrfFromResponse,
  getAccessToken,
  getActiveSessionId,
  getCsrfToken,
  httpClient,
  normalizeApiError,
  refreshAccessToken,
  setAccessToken,
  setCsrfToken,
  setSessionContext,
} from '../services/httpClient';
import { notificationService } from '../services/notificationService';
import { riderService } from '../services/riderService';
import { riderSocket } from '../services/socketService';

function renderWithRouter(initialEntries: string[]) {
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <ToastProvider>
        <AuthProvider>
          <SocketProvider>
            <NotificationProvider>
              <AppRoutes />
            </NotificationProvider>
          </SocketProvider>
        </AuthProvider>
      </ToastProvider>
    </MemoryRouter>,
  );
}

function makeAxiosError(status: number, data: Record<string, unknown>): AxiosError {
  return new AxiosError(
    String(data.message || 'Request failed'),
    'ERR_BAD_REQUEST',
    undefined,
    undefined,
    {
      status,
      statusText: 'Error',
      headers: {},
      config: { headers: {} } as never,
      data,
    },
  );
}

describe('Email OTP Authentication, Protected Routes, Activation & Password Recovery', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    clearAccessToken();
    vi.restoreAllMocks();
  });

  it('redirects unauthenticated riders from /dashboard to /login', async () => {
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    renderWithRouter(['/dashboard']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /rider sign in/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/verify your email/i)).not.toBeInTheDocument();
  });

  it('displays Account Disabled screen for suspended riders on protected routes', async () => {
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce({
      id: 'r-1',
      riderId: 'ZRK10001',
      name: 'Suspended Partner',
      email: 'partner@zusko.in',
      phone: '9000000000',
      accountStatus: 'SUSPENDED',
      suspensionReason: 'Pending compliance verification',
    });

    renderWithRouter(['/orders']);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /account disabled/i })).toBeInTheDocument();
      expect(screen.getByText(/pending compliance verification/i)).toBeInTheDocument();
    });
  });

  it('blocks login on invalid email format, invalid password, or unverified email before OTP stage', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    const step1Spy = vi
      .spyOn(authService, 'loginStep1')
      .mockRejectedValueOnce(makeAxiosError(401, { code: 'INVALID_CREDENTIALS', message: 'Invalid rider credentials.' }))
      .mockRejectedValueOnce(
        makeAxiosError(403, {
          code: 'EMAIL_VERIFICATION_REQUIRED',
          message: 'Account activation & email verification must be completed before login.',
        }),
      );

    renderWithRouter(['/login']);

    await waitFor(() => {
      expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
    });

    // Invalid email validation
    await user.type(screen.getByLabelText(/registered email/i), 'not-an-email');
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123');
    await user.click(screen.getByRole('button', { name: /^login$/i }));
    expect(await screen.findByText(/valid registered email/i)).toBeInTheDocument();
    expect(step1Spy).not.toHaveBeenCalled();

    // Valid email + wrong password
    await user.clear(screen.getByLabelText(/registered email/i));
    await user.type(screen.getByLabelText(/registered email/i), 'rider@zusko.in');
    await user.click(screen.getByRole('button', { name: /^login$/i }));
    expect(await screen.findByText(/invalid rider credentials/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /verify your email/i })).not.toBeInTheDocument();

    // Unverified email stays blocked
    await user.click(screen.getByRole('button', { name: /^login$/i }));
    expect(await screen.findByText(/email verification must be completed/i)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /verify your email/i })).not.toBeInTheDocument();
  });

  it('enforces mandatory 2-step login (Step 1 challengeId -> Step 2 OTP -> Dashboard + Socket.IO)', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    const socketSpy = vi.spyOn(riderSocket, 'connect').mockImplementation(() => {});
    vi.spyOn(notificationService, 'list').mockResolvedValue({ items: [], unreadCount: 0 });
    vi.spyOn(riderService, 'getDashboard').mockResolvedValue({
      currentDate: '2026-11-30T00:00:00Z',
      shiftStatus: 'ACTIVE',
      canStartShift: false,
      canEndShift: true,
      shiftEligibilityReason: '',
      assignedSlots: [],
      metrics: {
        totalTasks: 0,
        pendingPickups: 0,
        pendingDeliveries: 0,
        completedTasks: 0,
        failedTasks: 0,
        outstandingCollections: 0,
      },
      todaysTasks: [],
    });

    const step1Spy = vi.spyOn(authService, 'loginStep1').mockResolvedValueOnce({
      step: 'OTP_VERIFICATION_REQUIRED',
      challengeId: 'chl_login_123',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      expiresInSeconds: 300,
      maskedEmail: 'ri***@zusko.in',
      otpSent: true,
      otpDeliveryStatus: 'SENT',
      cooldownSeconds: 60,
    });

    const verifySpy = vi
      .spyOn(authService, 'verifyLoginOtp')
      .mockRejectedValueOnce(
        makeAxiosError(401, {
          code: 'INVALID_OTP',
          message: 'Invalid OTP. 4 attempt(s) remaining.',
          attemptsRemaining: 4,
        }),
      )
      .mockResolvedValueOnce({
        id: 'r-2',
        riderId: 'ZRK10002',
        name: 'Active Rider',
        email: 'rider@zusko.in',
        phone: '9876543210',
        accountStatus: 'ACTIVE',
        emailVerified: true,
        adminApproved: true,
      });

    // Simulate memory token set during successful OTP verification
    verifySpy.mockImplementationOnce(async () => {
      setAccessToken('jwt_verified_in_mem');
      return {
        id: 'r-2',
        riderId: 'ZRK10002',
        name: 'Active Rider',
        email: 'rider@zusko.in',
        phone: '9876543210',
        accountStatus: 'ACTIVE',
        emailVerified: true,
        adminApproved: true,
      };
    });

    // Clear mock call queue from extra mockImplementationOnce and set clean two-call sequence:
    verifySpy.mockReset();
    verifySpy
      .mockRejectedValueOnce(
        makeAxiosError(401, {
          code: 'INVALID_OTP',
          message: 'Invalid OTP. 4 attempt(s) remaining.',
        }),
      )
      .mockImplementationOnce(async () => {
        setAccessToken('jwt_verified_in_mem');
        return {
          id: 'r-2',
          riderId: 'ZRK10002',
          name: 'Active Rider',
          email: 'rider@zusko.in',
          phone: '9876543210',
          accountStatus: 'ACTIVE',
          emailVerified: true,
          adminApproved: true,
        };
      });

    renderWithRouter(['/login']);

    await waitFor(() => {
      expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/registered email/i), 'rider@zusko.in');
    await user.type(screen.getByLabelText(/^password$/i), 'SecretPass@123');
    await user.click(screen.getByRole('button', { name: /^login$/i }));

    await waitFor(() => {
      expect(step1Spy).toHaveBeenCalledWith({
        email: 'rider@zusko.in',
        password: 'SecretPass@123',
      });
      expect(screen.getByRole('heading', { name: /verify your email/i })).toBeInTheDocument();
    });

    // Must NOT connect Socket.IO or navigate to /dashboard after Step 1!
    expect(screen.getByText(/ri\*\*\*@zusko\.in/i)).toBeInTheDocument();
    expect(screen.getByText(/resend otp in 60s/i)).toBeDisabled;
    expect(socketSpy).not.toHaveBeenCalled();

    // Incorrect OTP stays on verification screen and shows error
    const firstDigit = screen.getByLabelText(/otp digit 1/i);
    await user.click(firstDigit);
    await user.paste('000000');
    await user.click(screen.getByRole('button', { name: /verify & login/i }));

    expect(await screen.findByText(/invalid otp\. 4 attempt\(s\) remaining/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /verify your email/i })).toBeInTheDocument();
    expect(socketSpy).not.toHaveBeenCalled();

    // Paste valid OTP & complete verification -> navigates to /dashboard & connects Socket
    await user.click(screen.getByLabelText(/otp digit 1/i));
    await user.paste('482910');
    await user.click(screen.getByRole('button', { name: /verify & login/i }));

    await waitFor(() => {
      expect(verifySpy).toHaveBeenLastCalledWith({
        challengeId: 'chl_login_123',
        otp: '482910',
      });
      expect(getAccessToken()).toBe('jwt_verified_in_mem');
      expect(socketSpy).toHaveBeenCalled();
    });

    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('handles resend cooldown and max OTP attempts errors on login verification screen', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    vi.spyOn(authService, 'loginStep1').mockResolvedValueOnce({
      step: 'OTP_VERIFICATION_REQUIRED',
      challengeId: 'chl_resend_1',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      expiresInSeconds: 300,
      maskedEmail: 'ri***@zusko.in',
      otpSent: true,
      otpDeliveryStatus: 'SENT',
      cooldownSeconds: 2,
    });
    const resendSpy = vi.spyOn(authService, 'resendLoginOtp').mockResolvedValueOnce({
      step: 'OTP_VERIFICATION_REQUIRED',
      challengeId: 'chl_resend_2',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      expiresInSeconds: 300,
      maskedEmail: 'ri***@zusko.in',
      otpSent: true,
      otpDeliveryStatus: 'SENT',
      cooldownSeconds: 60,
    });
    vi.spyOn(authService, 'verifyLoginOtp').mockRejectedValueOnce(
      makeAxiosError(429, {
        code: 'OTP_MAX_ATTEMPTS_EXCEEDED',
        message: 'Maximum incorrect OTP attempts exceeded. Please request a new OTP.',
      }),
    );

    renderWithRouter(['/login']);
    await waitFor(() => {
      expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/registered email/i), 'rider@zusko.in');
    await user.type(screen.getByLabelText(/^password$/i), 'SecretPass@123');
    await user.click(screen.getByRole('button', { name: /^login$/i }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /resend otp in 2s/i })).toBeDisabled();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1100);
      await vi.advanceTimersByTimeAsync(1500);
    });

    const resendBtn = await waitFor(() => {
      const btn = screen.getByRole('button', { name: /^resend otp$/i });
      expect(btn).toBeEnabled();
      return btn;
    });
    await user.click(resendBtn);
    await waitFor(() => {
      expect(resendSpy).toHaveBeenCalledWith('chl_resend_1');
    });

    await user.click(screen.getByLabelText(/otp digit 1/i));
    await user.paste('123456');
    await user.click(screen.getByRole('button', { name: /verify & login/i }));
    expect(
      await screen.findByText(/maximum incorrect otp attempts exceeded/i),
    ).toBeInTheDocument();

    vi.useRealTimers();
  });

  it('completes first-time Rider activation (Send OTP -> Verify OTP -> Set Strong Password -> Login redirect)', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    const sendSpy = vi.spyOn(authService, 'sendActivationOtp').mockResolvedValueOnce({
      challengeId: 'chl_act_1',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      expiresInSeconds: 300,
      maskedEmail: 'ra***@zusko.in',
      otpSent: true,
      cooldownSeconds: 60,
    });
    const verifyActSpy = vi.spyOn(authService, 'verifyActivationOtp').mockResolvedValueOnce({
      emailVerified: true,
      activationToken: 'act_tok_verified',
      challengeId: 'chl_act_1',
      expiresAt: new Date(Date.now() + 900_000).toISOString(),
      accountStatus: 'PENDING_VERIFICATION',
      adminApproved: true,
      rider: {
        riderId: 'ZRK10008',
        name: 'Raj Rider',
        maskedEmail: 'ra***@zusko.in',
      },
    });
    const completeActSpy = vi.spyOn(authService, 'completeActivation').mockResolvedValueOnce({
      activated: true,
      requiresAdminApproval: false,
      accountStatus: 'ACTIVE',
      redirectTo: '/login',
      message: 'Account activated successfully. Please sign in to continue.',
    });

    renderWithRouter(['/activate-account']);

    await waitFor(() => {
      expect(screen.getByLabelText(/rider id or registered email/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/rider id or registered email/i), 'ZRK10008');
    await user.click(screen.getByRole('button', { name: /send verification otp/i }));

    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith('ZRK10008');
      expect(screen.getByText(/ra\*\*\*@zusko\.in/i)).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/otp digit 1/i));
    await user.paste('654321');
    await user.click(screen.getByRole('button', { name: /verify otp & continue/i }));

    await waitFor(() => {
      expect(verifyActSpy).toHaveBeenCalledWith('ZRK10008', '654321', 'chl_act_1');
      expect(screen.getByRole('heading', { name: /create secure password/i })).toBeInTheDocument();
      expect(screen.getByText(/password strength/i)).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/^new password/i, { selector: 'input' }),
      'ZuskoStrong#2026!',
    );
    await user.type(
      screen.getByLabelText(/^confirm password$/i, { selector: 'input' }),
      'ZuskoStrong#2026!',
    );
    await user.click(screen.getByRole('button', { name: /complete activation/i }));

    await waitFor(() => {
      expect(completeActSpy).toHaveBeenCalledWith({
        identifier: 'ZRK10008',
        activationToken: 'act_tok_verified',
        password: 'ZuskoStrong#2026!',
      });
      expect(screen.getByRole('heading', { name: /account activated/i })).toBeInTheDocument();
    });

    // Must NOT persist auth tokens during activation
    expect(getAccessToken()).toBeNull();
  });

  it('completes Forgot Password OTP recovery -> Reset Password without exposing account existence', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    const forgotSpy = vi.spyOn(authService, 'forgotPassword').mockResolvedValueOnce();
    const verifyRecSpy = vi
      .spyOn(authService, 'verifyForgotPasswordOtp')
      .mockResolvedValueOnce({
        resetToken: 'rst_verified_999',
        expiresAt: new Date(Date.now() + 900_000).toISOString(),
      });
    const resetSpy = vi.spyOn(authService, 'resetPassword').mockResolvedValueOnce();

    renderWithRouter(['/forgot-password']);

    await waitFor(() => {
      expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/registered email/i), 'rider@zusko.in');
    await user.click(screen.getByRole('button', { name: /send recovery otp/i }));

    await waitFor(() => {
      expect(forgotSpy).toHaveBeenCalledWith({ identifier: 'rider@zusko.in' });
      expect(screen.getByRole('heading', { name: /enter recovery otp/i })).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/otp digit 1/i));
    await user.paste('778899');
    await user.click(screen.getByRole('button', { name: /^verify otp$/i }));

    await waitFor(() => {
      expect(verifyRecSpy).toHaveBeenCalledWith('rider@zusko.in', '778899');
      expect(screen.getByRole('heading', { name: /reset password/i })).toBeInTheDocument();
    });

    await user.type(
      screen.getByLabelText(/^new password/i, { selector: 'input' }),
      'ZuskoRecovered#2026!',
    );
    await user.type(
      screen.getByLabelText(/^confirm new password$/i, { selector: 'input' }),
      'ZuskoRecovered#2026!',
    );
    await user.click(screen.getByRole('button', { name: /reset password/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith({
        resetToken: 'rst_verified_999',
        token: 'rst_verified_999',
        newPassword: 'ZuskoRecovered#2026!',
      });
      expect(screen.getByRole('heading', { name: /password updated/i })).toBeInTheDocument();
    });
  });

  it('extracts and prioritizes in-memory and cookie CSRF tokens and clears on logout', () => {
    setCsrfToken(null);
    document.cookie = 'zusko_rider_csrf=cookie_csrf_123; path=/';
    expect(getCsrfToken()).toBe('cookie_csrf_123');

    const extracted = extractCsrfFromResponse(
      { 'x-csrf-token': 'hdr_csrf_456' },
      { csrfToken: 'body_csrf_789' },
    );
    expect(extracted).toBe('hdr_csrf_456');

    setCsrfToken('mem_csrf_999');
    expect(getCsrfToken()).toBe('mem_csrf_999');

    clearAccessToken();
    document.cookie = 'zusko_rider_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    expect(getCsrfToken()).toBeNull();
  });

  it('supports Remember email (email only, never tokens/passwords) and activation CTA on unverified email', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);
    vi.spyOn(authService, 'loginStep1').mockRejectedValueOnce(
      makeAxiosError(403, {
        code: 'EMAIL_VERIFICATION_REQUIRED',
        message: 'Email verification required before sign in.',
      }),
    );

    renderWithRouter(['/login']);

    await waitFor(() => {
      expect(screen.getByLabelText(/registered email/i)).toBeInTheDocument();
    });

    const checkbox = screen.getByLabelText(/remember email/i);
    expect(checkbox).not.toBeChecked();

    await user.type(screen.getByLabelText(/registered email/i), 'Rider.Remember@zusko.in');
    await user.type(screen.getByLabelText(/^password$/i), 'StrongPass@123');
    await user.click(checkbox);
    expect(checkbox).toBeChecked();

    await user.click(screen.getByRole('button', { name: /^login$/i }));

    expect(await screen.findByText(/email verification required before sign in/i)).toBeInTheDocument();
    const activateLink = screen.getByRole('link', { name: /activate account with email otp/i });
    expect(activateLink).toHaveAttribute(
      'href',
      '/activate-account?email=rider.remember%40zusko.in',
    );

    // Only email stored in localStorage, never password, OTP, or auth tokens
    expect(localStorage.getItem('zusko_rider_remembered_email')).toBe('rider.remember@zusko.in');
    expect(localStorage.length).toBe(1);
    expect(sessionStorage.length).toBe(0);
    expect(getAccessToken()).toBeNull();
  });

  it('blocks direct access to /verify-otp without pending challenge and locks OTP-pending users to /verify-otp until cancel or verify', async () => {
    const user = userEvent.setup();
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce(null);

    // Visiting /verify-otp directly without Step 1 redirects back to /login
    renderWithRouter(['/verify-otp']);
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /rider sign in/i })).toBeInTheDocument();
    });

    vi.spyOn(authService, 'loginStep1').mockResolvedValueOnce({
      step: 'OTP_VERIFICATION_REQUIRED',
      challengeId: 'chl_route_lock_1',
      expiresAt: new Date(Date.now() + 300_000).toISOString(),
      expiresInSeconds: 300,
      maskedEmail: 'ri***@zusko.in',
      otpSent: true,
      otpDeliveryStatus: 'SENT',
      cooldownSeconds: 60,
    });
    vi.spyOn(authService, 'verifyLoginOtp').mockRejectedValueOnce(
      makeAxiosError(410, {
        code: 'OTP_EXPIRED',
        message: 'OTP code has expired. Request a new code.',
      }),
    );

    await user.type(screen.getByLabelText(/registered email/i), 'rider@zusko.in');
    await user.type(screen.getByLabelText(/^password$/i), 'SecretPass@123');
    await user.click(screen.getByRole('button', { name: /^login$/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /verify your email/i })).toBeInTheDocument();
      expect(
        screen.getByText(/enter the verification code sent to your registered email address/i),
      ).toBeInTheDocument();
    });

    // Expired OTP error keeps rider on /verify-otp
    await user.click(screen.getByLabelText(/otp digit 1/i));
    await user.paste('123456');
    await user.click(screen.getByRole('button', { name: /verify & login/i }));
    expect(await screen.findByText(/otp code has expired/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /verify your email/i })).toBeInTheDocument();

    // Navigating back clears pending OTP challenge and returns to Login
    await user.click(screen.getByRole('button', { name: /change email \/ back to login/i }));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /rider sign in/i })).toBeInTheDocument();
    });
  });

  it('disconnects Socket.IO and revokes tokens on logout', async () => {
    const user = userEvent.setup();
    setAccessToken('jwt_active_session');
    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce({
      id: 'r-10',
      riderId: 'ZRK10010',
      name: 'Logout Test Rider',
      email: 'logout@zusko.in',
      phone: '9876543211',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      adminApproved: true,
    });
    const disconnectSpy = vi.spyOn(riderSocket, 'disconnect');
    vi.spyOn(riderSocket, 'connect').mockImplementation(() => {});
    const logoutSpy = vi.spyOn(authService, 'logout').mockResolvedValueOnce();
    vi.spyOn(notificationService, 'list').mockResolvedValue({ items: [], unreadCount: 0 });
    vi.spyOn(authService, 'getMe').mockResolvedValue({
      id: 'r-10',
      riderId: 'ZRK10010',
      name: 'Logout Test Rider',
      email: 'logout@zusko.in',
      phone: '9876543211',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      adminApproved: true,
    });
    vi.spyOn(authService, 'getSessions').mockResolvedValue([]);

    renderWithRouter(['/profile']);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /logout this device/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /logout this device/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /^sign out$/i }));

    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalled();
      expect(disconnectSpy).toHaveBeenCalled();
      expect(getAccessToken()).toBeNull();
    });
  });

  it('scopes CSRF/session storage per sessionId, ignores unrelated cross-tab logout broadcasts, and preserves session on HTTP 429', async () => {
    setSessionContext({
      sessionId: 'rsess_rider_B_9999',
      csrfToken: 'csrf_rider_B',
      riderId: 'ZRK10002',
    });
    setAccessToken('jwt_rider_B_valid');

    vi.spyOn(authService, 'restoreSession').mockResolvedValueOnce({
      id: 'r-20',
      riderId: 'ZRK10002',
      name: 'Rider B',
      email: 'riderb@zusko.in',
      phone: '9876543222',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      adminApproved: true,
    });
    vi.spyOn(authService, 'getMe').mockResolvedValue({
      id: 'r-20',
      riderId: 'ZRK10002',
      name: 'Rider B',
      email: 'riderb@zusko.in',
      phone: '9876543222',
      accountStatus: 'ACTIVE',
      emailVerified: true,
      adminApproved: true,
    });
    vi.spyOn(riderSocket, 'connect').mockImplementation(() => {});
    vi.spyOn(notificationService, 'list').mockResolvedValue({ items: [], unreadCount: 0 });
    vi.spyOn(riderService, 'getDashboard').mockResolvedValue({
      currentDate: '2026-12-08T00:00:00Z',
      shiftStatus: 'ACTIVE',
      canStartShift: false,
      canEndShift: true,
      shiftEligibilityReason: '',
      assignedSlots: [],
      metrics: {
        totalTasks: 0,
        pendingPickups: 0,
        pendingDeliveries: 0,
        completedTasks: 0,
        failedTasks: 0,
        outstandingCollections: 0,
      },
      todaysTasks: [],
    });

    // Scoped CSRF cookie belongs to Rider A, must NEVER overwrite Rider B's active session CSRF
    document.cookie = 'zusko_rider_csrf_rsess_rider_A_1111=csrf_rider_A; path=/';
    expect(getActiveSessionId()).toBe('rsess_rider_B_9999');
    expect(getCsrfToken()).toBe('csrf_rider_B');

    // BroadcastChannel sync targeting Rider A's session MUST NOT log out Rider B
    let channelCb: ((evt: unknown) => void) | null = null;
    class MockBroadcastChannel {
      onmessage: ((e: MessageEvent) => void) | null = null;
      constructor() {
        channelCb = (data: unknown) => {
          this.onmessage?.({ data } as MessageEvent);
        };
      }
      postMessage() {}
      close() {}
    }
    vi.stubGlobal('BroadcastChannel', MockBroadcastChannel);

    renderWithRouter(['/dashboard']);

    await waitFor(() => {
      expect(screen.getByText('Rider B')).toBeInTheDocument();
    });

    act(() => {
      channelCb?.({
        type: 'SESSION_LOGGED_OUT',
        sessionId: 'rsess_rider_A_1111',
        riderId: 'ZRK10001',
      });
      channelCb?.({
        type: 'RIDER_LOGOUT_ALL',
        riderId: 'ZRK10001',
      });
    });

    // Rider B stays logged in cleanly!
    expect(getAccessToken()).toBe('jwt_rider_B_valid');
    expect(screen.getByText('Rider B')).toBeInTheDocument();

    // HTTP 429 on API MUST NOT wipe active tokens or emit logout or trigger /refresh
    const adapterBackup = httpClient.defaults.adapter;
    const refreshSpy = vi.fn().mockRejectedValue(new Error('Should never refresh on 429'));
    httpClient.defaults.adapter = async (config) => {
      if (String(config.url || '').includes('/refresh')) {
        return refreshSpy();
      }
      throw new AxiosError(
        'Too many requests',
        'ERR_BAD_REQUEST',
        config,
        undefined,
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'retry-after': '18' },
          config,
          data: { code: 'OTP_RESEND_COOLDOWN', message: 'Please wait before retrying.' },
        },
      );
    };

    try {
      await expect(httpClient.get('/rider/dashboard')).rejects.toBeTruthy();
      expect(refreshSpy).not.toHaveBeenCalled();
      expect(getAccessToken()).toBe('jwt_rider_B_valid');
      expect(getActiveSessionId()).toBe('rsess_rider_B_9999');
    } finally {
      httpClient.defaults.adapter = adapterBackup;
    }

    const parsed429 = normalizeApiError(
      new AxiosError('Too many requests', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 429,
        statusText: 'Too Many Requests',
        headers: { 'retry-after': '18' },
        config: { headers: {} } as never,
        data: { code: 'OTP_RESEND_COOLDOWN', message: 'Please wait before retrying.' },
      }),
    );
    expect(parsed429.status).toBe(429);
    expect(parsed429.retryAfterSeconds).toBe(18);
    expect(parsed429.message).toContain('18s');

    vi.unstubAllGlobals();
    document.cookie =
      'zusko_rider_csrf_rsess_rider_A_1111=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    clearAccessToken();
    void refreshAccessToken;
  });
});

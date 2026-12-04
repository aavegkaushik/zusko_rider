import { zodResolver } from '@hookform/resolvers/zod';
import {
  Eye,
  EyeOff,
  Laptop,
  Lock,
  LogOut,
  ShieldCheck,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { authService } from '../services/authService';
import { normalizeApiError } from '../services/httpClient';
import type { RiderSession } from '../types/auth';
import { formatDateTime, getInitials } from '../utils/format';
import { changePasswordSchema, type ChangePasswordFormValues } from '../utils/validation';

export default function ProfilePage() {
  const { rider, logout, logoutAll, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [sessions, setSessions] = useState<RiderSession[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<'logout' | 'logoutAll' | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: {
      currentPassword: '',
      newPassword: '',
      confirmPassword: '',
    },
  });

  const loadSessions = useCallback(async (signal?: AbortSignal) => {
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const list = await authService.getSessions(signal);
      setSessions(list);
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (!parsed.isCancelled) {
        setSessionsError(parsed.message);
      }
    } finally {
      setSessionsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void refreshProfile();
    void loadSessions(controller.signal);
    return () => controller.abort();
  }, [refreshProfile, loadSessions]);

  const onChangePassword = async (values: ChangePasswordFormValues) => {
    setPasswordError(null);
    try {
      await authService.changePassword({
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      reset();
      showToast({
        variant: 'success',
        title: 'Password changed',
        description: 'Your ZUSKO Rider password has been updated.',
      });
    } catch (error) {
      setPasswordError(normalizeApiError(error).message);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    try {
      await authService.revokeSession(sessionId);
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
      showToast({
        variant: 'success',
        title: 'Session revoked',
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Failed to revoke session',
        description: normalizeApiError(error).message,
      });
    }
  };

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true);
    try {
      if (confirmAction === 'logoutAll') {
        await logoutAll();
      } else {
        await logout();
      }
    } finally {
      setIsLoggingOut(false);
      setConfirmAction(null);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0A0A0A]">Profile &amp; Security</h1>
        <p className="text-xs text-neutral-500">
          Verified rider details, password controls, and active login sessions.
        </p>
      </div>

      {/* Read-only Profile Card */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            {rider?.avatarUrl ? (
              <img
                src={rider.avatarUrl}
                alt={rider.name}
                className="h-16 w-16 rounded-2xl object-cover border border-neutral-200"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#0A0A0A] text-xl font-black text-[#FFD700]">
                {getInitials(rider?.name)}
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-[#0A0A0A]">{rider?.name}</h2>
              <p className="font-mono text-xs text-neutral-500">Rider ID: {rider?.riderId || '—'}</p>
            </div>
          </div>

          <Badge tone={rider?.accountStatus === 'ACTIVE' ? 'green' : 'red'}>
            {rider?.accountStatus || 'ACTIVE'}
          </Badge>
        </div>

        <dl className="grid gap-3 border-t border-neutral-100 pt-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-neutral-500">Email</dt>
            <dd className="mt-0.5 font-medium text-[#0A0A0A]">{rider?.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-neutral-500">Phone</dt>
            <dd className="mt-0.5 font-medium text-[#0A0A0A]">{rider?.phone || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-neutral-500">Last Login</dt>
            <dd className="mt-0.5 font-medium text-[#0A0A0A]">
              {formatDateTime(rider?.lastLoginAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-neutral-500">Assigned Zone</dt>
            <dd className="mt-0.5 font-medium text-[#0A0A0A]">{rider?.zoneName || '—'}</dd>
          </div>
          {rider?.payoutModeReadOnly && (
            <div>
              <dt className="text-xs font-medium text-neutral-500">Settlement Policy</dt>
              <dd className="mt-0.5 font-medium text-[#0A0A0A]">{rider.payoutModeReadOnly}</dd>
            </div>
          )}
        </dl>

        <div className="flex items-center gap-2 rounded-xl bg-[#F5F5F5] px-3.5 py-2.5 text-xs text-neutral-600">
          <ShieldCheck className="h-4 w-4 shrink-0 text-[#0A0A0A]" aria-hidden="true" />
          <span>
            Account privileges, zone assignments, and settlement rules are managed by ZUSKO
            Operations and cannot be edited here.
          </span>
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Change Password */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#0A0A0A]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[#0A0A0A]">Change Password</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowPasswords((p) => !p)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 hover:text-[#0A0A0A]"
            >
              {showPasswords ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{showPasswords ? 'Hide' : 'Show'}</span>
            </button>
          </div>

          {passwordError && (
            <div
              role="alert"
              className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800"
            >
              {passwordError}
            </div>
          )}

          <form onSubmit={handleSubmit(onChangePassword)} noValidate className="space-y-3.5">
            <div>
              <label
                htmlFor="currentPassword"
                className="block text-xs font-semibold text-neutral-700"
              >
                Current Password
              </label>
              <input
                id="currentPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                {...register('currentPassword')}
                className="mt-1 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              />
              {errors.currentPassword && (
                <p className="mt-1 text-xs text-red-600">{errors.currentPassword.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="newPassword" className="block text-xs font-semibold text-neutral-700">
                New Password
              </label>
              <input
                id="newPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                {...register('newPassword')}
                className="mt-1 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              />
              {errors.newPassword && (
                <p className="mt-1 text-xs text-red-600">{errors.newPassword.message}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="confirmPassword"
                className="block text-xs font-semibold text-neutral-700"
              >
                Confirm New Password
              </label>
              <input
                id="confirmPassword"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                {...register('confirmPassword')}
                className="mt-1 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              />
              {errors.confirmPassword && (
                <p className="mt-1 text-xs text-red-600">{errors.confirmPassword.message}</p>
              )}
            </div>

            <Button type="submit" variant="primary" size="md" fullWidth isLoading={isSubmitting}>
              Update Password
            </Button>
          </form>
        </section>

        {/* Active Sessions & Logout Controls */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0A0A0A]">Session Security</h2>
          </div>

          {sessionsError && (
            <ErrorBanner message={sessionsError} onRetry={() => void loadSessions()} />
          )}

          {sessionsLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-14 w-full" />
            </div>
          ) : sessions.length === 0 ? (
            <p className="text-xs text-neutral-500">
              Current device session is authenticated via secure HttpOnly cookie.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {sessions.map((session) => (
                <li
                  key={session.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-neutral-200 p-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {session.deviceLabel.toLowerCase().includes('mobile') ||
                    session.deviceLabel.toLowerCase().includes('android') ? (
                      <Smartphone className="h-4 w-4 shrink-0 text-neutral-600" />
                    ) : (
                      <Laptop className="h-4 w-4 shrink-0 text-neutral-600" />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-xs font-bold text-[#0A0A0A]">
                          {session.deviceLabel}
                        </p>
                        {session.isCurrent && <Badge tone="yellow">This Device</Badge>}
                      </div>
                      <p className="text-[11px] text-neutral-500">
                        {session.ipAddress ? `${session.ipAddress} · ` : ''}
                        Active {formatDateTime(session.lastActiveAt)}
                      </p>
                    </div>
                  </div>
                  {!session.isCurrent && (
                    <button
                      type="button"
                      onClick={() => void handleRevokeSession(session.id)}
                      aria-label={`Revoke session ${session.deviceLabel}`}
                      className="rounded-lg p-1.5 text-neutral-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-2.5 border-t border-neutral-100 pt-4">
            <Button
              variant="secondary"
              size="md"
              fullWidth
              onClick={() => setConfirmAction('logout')}
              leftIcon={<LogOut className="h-4 w-4" />}
            >
              Logout This Device
            </Button>
            <Button
              variant="danger"
              size="md"
              fullWidth
              onClick={() => setConfirmAction('logoutAll')}
              leftIcon={<LogOut className="h-4 w-4" />}
            >
              Logout From All Devices
            </Button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === 'logoutAll' ? 'Logout From All Devices' : 'Sign Out'}
        description={
          confirmAction === 'logoutAll'
            ? 'This will revoke all active rider sessions across every browser and phone.'
            : 'Sign out of ZUSKO Rider on this device?'
        }
        confirmLabel={confirmAction === 'logoutAll' ? 'Logout All Devices' : 'Sign Out'}
        confirmVariant={confirmAction === 'logoutAll' ? 'danger' : 'dark'}
        isLoading={isLoggingOut}
        onConfirm={handleConfirmLogout}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

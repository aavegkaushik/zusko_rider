import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Skeleton } from '../ui/Skeleton';
import { AppShell } from './AppShell';
import { SuspendedScreen } from './SuspendedScreen';

export function ProtectedRoute() {
  const { isBootstrapping, isAuthenticated, isSuspended, hasPendingOtp } = useAuth();
  const location = useLocation();

  if (isBootstrapping) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F5F5F5] p-6">
        <div className="w-full max-w-sm space-y-4 rounded-2xl border border-neutral-200 bg-white p-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#0A0A0A]">
              <span className="text-lg font-black text-[#FFD700]">Z</span>
            </div>
            <div className="space-y-1.5 flex-1">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-3 w-40" />
            </div>
          </div>
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      </div>
    );
  }

  if (isSuspended) {
    return <SuspendedScreen />;
  }

  if (hasPendingOtp) {
    return <Navigate to="/verify-otp" replace state={{ from: location }} />;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return (
    <AppShell>
      <Outlet />
    </AppShell>
  );
}

/**
 * Prevents OTP-pending users from accessing login/activation/recovery until OTP completes
 * or they explicitly return to re-enter credentials. Redirects active riders to /dashboard.
 */
export function PublicAuthRoute() {
  const { isAuthenticated, isSuspended, hasPendingOtp } = useAuth();
  const location = useLocation();

  if (isAuthenticated && !isSuspended) {
    return <Navigate to="/dashboard" replace />;
  }

  if (hasPendingOtp) {
    return <Navigate to="/verify-otp" replace state={location.state} />;
  }

  return <Outlet />;
}

/**
 * Restricts the dedicated /verify-otp route exclusively to riders holding an active
 * in-memory Step 1 login OTP challenge.
 */
export function OtpPendingRoute() {
  const { isAuthenticated, isSuspended, hasPendingOtp } = useAuth();
  const location = useLocation();
  const redirectTo =
    (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  if (isAuthenticated && !isSuspended) {
    return <Navigate to={redirectTo} replace />;
  }

  if (isSuspended) {
    return <Navigate to="/login" replace />;
  }

  if (!hasPendingOtp) {
    return <Navigate to="/login" replace />;
  }

  return <Outlet />;
}

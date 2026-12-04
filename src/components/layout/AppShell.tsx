import {
  Bell,
  CalendarClock,
  CreditCard,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Package,
  UserCircle2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { useSocketStatus } from '../../contexts/SocketContext';
import { getInitials } from '../../utils/format';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { OfflineBanner } from '../ui/OfflineBanner';

const PRIMARY_NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/slots', label: 'Slots', icon: CalendarClock },
  { to: '/orders', label: 'Orders', icon: Package },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/profile', label: 'Profile', icon: UserCircle2 },
];

const SECONDARY_NAV = [
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/support', label: 'Support', icon: LifeBuoy },
];

function ConnectionPill() {
  const { connectionLabel } = useSocketStatus();
  const isOnline = connectionLabel === 'Online';
  const isReconnecting = connectionLabel === 'Reconnecting';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        isOnline
          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
          : isReconnecting
            ? 'bg-amber-50 text-amber-800 border border-amber-200'
            : 'bg-red-50 text-red-700 border border-red-200'
      }`}
    >
      {isOnline ? (
        <Wifi className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
      ) : (
        <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      <span>{connectionLabel}</span>
    </span>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { rider, logout } = useAuth();
  const { unreadCount } = useNotifications();
  const location = useLocation();
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
      setConfirmLogout(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F5F5F5] text-[#0A0A0A] lg:flex">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:flex lg:w-64 lg:flex-col lg:bg-[#0A0A0A] lg:text-white">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#FFD700] text-[#0A0A0A] font-black text-lg">
            Z
          </div>
          <div className="min-w-0">
            <p className="text-sm font-extrabold tracking-wide">ZUSKO RIDER</p>
            <p className="truncate text-[11px] text-neutral-400">Partner Operations</p>
          </div>
        </div>

        <div className="border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-3">
            {rider?.avatarUrl ? (
              <img
                src={rider.avatarUrl}
                alt={rider.name}
                className="h-10 w-10 rounded-full object-cover border border-white/20"
              />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#FFD700]/15 text-xs font-bold text-[#FFD700] border border-[#FFD700]/40">
                {getInitials(rider?.name)}
              </div>
            )}
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-white">{rider?.name}</p>
              <p className="truncate font-mono text-xs text-neutral-400">
                ID: {rider?.riderId || '—'}
              </p>
            </div>
          </div>
        </div>

        <nav aria-label="Primary sidebar navigation" className="flex-1 space-y-1 px-3 py-4 overflow-y-auto">
          {[...PRIMARY_NAV, ...SECONDARY_NAV].map((item) => {
            const Icon = item.icon;
            const isNotifications = item.to === '/notifications';
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-[#FFD700] text-[#0A0A0A] font-semibold'
                      : 'text-neutral-300 hover:bg-white/10 hover:text-white'
                  }`
                }
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {isNotifications && unreadCount > 0 && (
                  <span className="rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => setConfirmLogout(true)}
            className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium text-neutral-300 hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex min-h-dvh flex-1 flex-col lg:pl-64">
        {/* Compact Sticky Top Header */}
        <header className="sticky top-0 z-20 border-b border-neutral-200 bg-white pt-safe">
          <OfflineBanner />
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <div className="flex items-center gap-2.5 lg:hidden">
              <Link to="/dashboard" className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0A0A0A] text-sm font-black text-[#FFD700]">
                  Z
                </span>
                <span className="text-sm font-extrabold tracking-tight text-[#0A0A0A]">
                  ZUSKO
                </span>
              </Link>
            </div>

            <div className="hidden lg:flex lg:items-center lg:gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-neutral-400">
                rider.zusko.in
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <ConnectionPill />

              <Link
                to="/notifications"
                aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ''}`}
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl border transition-colors ${
                  location.pathname === '/notifications'
                    ? 'border-[#0A0A0A] bg-[#FFD700] text-[#0A0A0A]'
                    : 'border-neutral-200 bg-white text-[#0A0A0A] hover:bg-[#F5F5F5]'
                }`}
              >
                <Bell className="h-4 w-4" />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Link>

              <Link
                to="/support"
                aria-label="Rider Support"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-neutral-200 bg-white text-[#0A0A0A] hover:bg-[#F5F5F5] lg:hidden"
              >
                <LifeBuoy className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8">
          {children}
        </main>
      </div>

      {/* Mobile Thumb-Friendly Bottom Navigation */}
      <nav
        aria-label="Mobile bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-neutral-200 bg-white pb-safe lg:hidden"
      >
        <div className="grid grid-cols-5">
          {PRIMARY_NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) =>
                  `flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors ${
                    isActive
                      ? 'text-[#0A0A0A] font-bold bg-[#FFD700]/20 border-t-2 border-[#FFD700]'
                      : 'text-neutral-500 hover:text-[#0A0A0A]'
                  }`
                }
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>

      <ConfirmDialog
        open={confirmLogout}
        title="Sign Out"
        description="Are you sure you want to sign out of ZUSKO Rider on this device?"
        confirmLabel="Sign Out"
        confirmVariant="dark"
        isLoading={isLoggingOut}
        onConfirm={handleLogout}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
}

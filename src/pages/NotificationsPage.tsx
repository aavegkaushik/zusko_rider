import {
  Bell,
  BellOff,
  BellRing,
  CheckCheck,
  CreditCard,
  Package,
  RefreshCw,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { CardSkeleton } from '../components/ui/Skeleton';
import { useNotifications } from '../contexts/NotificationContext';
import { useToast } from '../contexts/ToastContext';
import { notificationService } from '../services/notificationService';
import type { NotificationCategory, RiderNotification } from '../types/rider';
import { formatRelativeTime } from '../utils/format';

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  ASSIGNMENT: 'New Assignment',
  SLOT_CHANGE: 'Slot Update',
  CANCELLATION: 'Cancellation',
  REASSIGNMENT: 'Reassignment',
  PAYMENT: 'Payment',
  SHIFT_REMINDER: 'Shift Reminder',
  GENERAL: 'Update',
};

function getTargetLink(item: RiderNotification): string | null {
  if (item.taskId) return `/tasks/${encodeURIComponent(item.taskId)}`;
  if (item.orderId) return `/orders/${encodeURIComponent(item.orderId)}`;
  if (item.slotId || item.category === 'SLOT_CHANGE') return '/slots';
  if (item.category === 'PAYMENT') return '/payments';
  return null;
}

export default function NotificationsPage() {
  const {
    notifications,
    unreadCount,
    isLoading,
    refreshNotifications,
    markAsRead,
    markAllAsRead,
  } = useNotifications();
  const { showToast } = useToast();
  const [filterUnread, setFilterUnread] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const pushSupported = notificationService.isWebPushSupported();
  const [pushPermission, setPushPermission] = useState<NotificationPermission>(
    pushSupported ? Notification.permission : 'denied',
  );

  const visibleItems = filterUnread
    ? notifications.filter((item) => !item.isRead)
    : notifications;

  const handleEnablePush = async () => {
    setPushBusy(true);
    try {
      await notificationService.enableWebPush();
      setPushPermission(Notification.permission);
      showToast({
        variant: 'success',
        title: 'Push notifications enabled',
        description: 'You will receive alerts for new assignments and slot updates.',
      });
    } catch (error) {
      setPushPermission(pushSupported ? Notification.permission : 'denied');
      showToast({
        variant: 'error',
        title: 'Could not enable push alerts',
        description: error instanceof Error ? error.message : 'Please check browser permissions.',
      });
    } finally {
      setPushBusy(false);
    }
  };

  const handleDisablePush = async () => {
    setPushBusy(true);
    try {
      await notificationService.disableWebPush();
      showToast({
        variant: 'info',
        title: 'Push subscription removed',
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Failed to disable push alerts',
      });
    } finally {
      setPushBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0A0A0A]">Notifications</h1>
          <p className="text-xs text-neutral-500">
            {unreadCount > 0 ? `${unreadCount} unread updates` : 'All caught up'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void refreshNotifications()}
            leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
          >
            Sync
          </Button>
          {unreadCount > 0 && (
            <Button
              variant="dark"
              size="sm"
              onClick={() => void markAllAsRead()}
              leftIcon={<CheckCheck className="h-3.5 w-3.5 text-[#FFD700]" />}
            >
              Mark All Read
            </Button>
          )}
        </div>
      </div>

      {/* Optional Web Push Banner */}
      {pushSupported && (
        <div className="flex flex-col gap-3 rounded-2xl border border-neutral-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFD700]/25 text-[#0A0A0A]">
              {pushPermission === 'granted' ? (
                <BellRing className="h-5 w-5" />
              ) : (
                <BellOff className="h-5 w-5" />
              )}
            </div>
            <div>
              <p className="text-sm font-bold text-[#0A0A0A]">Device Push Alerts</p>
              <p className="text-xs text-neutral-600">
                {pushPermission === 'granted'
                  ? 'Push notifications are active for assignments and slot changes.'
                  : pushPermission === 'denied'
                    ? 'Browser notifications are blocked. Enable them in browser site settings.'
                    : 'Get instant alerts on this device even when the app is minimized.'}
              </p>
            </div>
          </div>

          {pushPermission === 'granted' ? (
            <Button
              variant="secondary"
              size="sm"
              isLoading={pushBusy}
              onClick={handleDisablePush}
            >
              Pause Push
            </Button>
          ) : (
            <Button
              variant="primary"
              size="sm"
              disabled={pushPermission === 'denied'}
              isLoading={pushBusy}
              onClick={handleEnablePush}
            >
              Enable Push Alerts
            </Button>
          )}
        </div>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setFilterUnread(false)}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
            !filterUnread
              ? 'bg-[#0A0A0A] text-[#FFD700]'
              : 'border border-neutral-300 bg-white text-neutral-700'
          }`}
        >
          All ({notifications.length})
        </button>
        <button
          type="button"
          onClick={() => setFilterUnread(true)}
          className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
            filterUnread
              ? 'bg-[#0A0A0A] text-[#FFD700]'
              : 'border border-neutral-300 bg-white text-neutral-700'
          }`}
        >
          Unread ({unreadCount})
        </button>
      </div>

      {isLoading && notifications.length === 0 ? (
        <div className="space-y-3">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : visibleItems.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title={filterUnread ? 'No unread notifications' : 'No notifications yet'}
          description="Assignment alerts, slot updates, cancellations, and payment confirmations appear here."
        />
      ) : (
        <ul className="space-y-2.5">
          {visibleItems.map((item) => {
            const link = getTargetLink(item);
            return (
              <li
                key={item.id}
                className={`rounded-2xl border p-4 transition-colors ${
                  item.isRead
                    ? 'border-neutral-200 bg-white'
                    : 'border-[#0A0A0A] bg-[#FFD700]/10'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#0A0A0A] text-[#FFD700]">
                      {item.category === 'PAYMENT' ? (
                        <CreditCard className="h-4 w-4" />
                      ) : (
                        <Package className="h-4 w-4" />
                      )}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                          {CATEGORY_LABELS[item.category]}
                        </span>
                        {!item.isRead && (
                          <span className="h-2 w-2 rounded-full bg-red-600" aria-label="Unread" />
                        )}
                      </div>
                      <h2 className="mt-0.5 text-sm font-bold text-[#0A0A0A]">{item.title}</h2>
                      <p className="mt-1 text-xs text-neutral-700 leading-relaxed">
                        {item.message}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                        <span className="text-neutral-400">
                          {formatRelativeTime(item.createdAt)}
                        </span>
                        {link && (
                          <Link
                            to={link}
                            onClick={() => {
                              if (!item.isRead) void markAsRead(item.id);
                            }}
                            className="font-semibold text-[#0A0A0A] underline decoration-[#FFD700] decoration-2 underline-offset-2"
                          >
                            View Details
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>

                  {!item.isRead && (
                    <button
                      type="button"
                      onClick={() => void markAsRead(item.id)}
                      className="shrink-0 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#0A0A0A] hover:bg-neutral-100"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

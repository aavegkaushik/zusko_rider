import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { notificationService } from '../services/notificationService';
import type { RiderNotification } from '../types/rider';
import { useAuth } from './AuthContext';
import { useSocketEvent, useSocketReconnect } from './SocketContext';

interface NotificationContextValue {
  notifications: RiderNotification[];
  unreadCount: number;
  isLoading: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const [notifications, setNotifications] = useState<RiderNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);

  const refreshNotifications = useCallback(async () => {
    if (!isAuthenticated) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }
    setIsLoading(true);
    try {
      const result = await notificationService.list();
      setNotifications(result.items);
      setUnreadCount(result.unreadCount);
    } catch {
      // Silently preserve existing items if background sync fails
    } finally {
      setIsLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void refreshNotifications();
  }, [refreshNotifications]);

  useSocketEvent('notification', () => {
    void refreshNotifications();
  });

  useSocketEvent('newAssignment', () => {
    void refreshNotifications();
  });

  useSocketEvent('slotUpdate', () => {
    void refreshNotifications();
  });

  useSocketEvent('taskCancellation', () => {
    void refreshNotifications();
  });

  useSocketEvent('reassignment', () => {
    void refreshNotifications();
  });

  useSocketEvent('paymentVerified', () => {
    void refreshNotifications();
  });

  useSocketReconnect(() => {
    void refreshNotifications();
  });

  const markAsRead = useCallback(async (id: string) => {
    await notificationService.markRead(id);
    setNotifications((prev) =>
      prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllAsRead = useCallback(async () => {
    await notificationService.markAllRead();
    setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })));
    setUnreadCount(0);
  }, []);

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      unreadCount,
      isLoading,
      refreshNotifications,
      markAsRead,
      markAllAsRead,
    }),
    [notifications, unreadCount, isLoading, refreshNotifications, markAsRead, markAllAsRead],
  );

  return (
    <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>
  );
}

export function useNotifications(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotifications must be used within NotificationProvider');
  return ctx;
}

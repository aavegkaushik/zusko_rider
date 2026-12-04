import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  riderSocket,
  type SocketConnectionState,
  type SocketTopic,
} from '../services/socketService';
import { apiMemoryCache } from '../utils/cache';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

interface SocketContextValue {
  isBrowserOnline: boolean;
  socketStatus: SocketConnectionState;
  connectionLabel: 'Online' | 'Reconnecting' | 'Offline';
}

const SocketContext = createContext<SocketContextValue | null>(null);

export function SocketProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  const { showToast } = useToast();
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [socketStatus, setSocketStatus] = useState<SocketConnectionState>(
    riderSocket.getStatus(),
  );

  useEffect(() => {
    const handleOnline = () => {
      setIsBrowserOnline(true);
      if (isAuthenticated) {
        riderSocket.connect();
      }
    };
    const handleOffline = () => {
      setIsBrowserOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    return riderSocket.onStatusChange((next) => {
      setSocketStatus(next);
    });
  }, []);

  // Global realtime cache invalidation and operational toast alerts
  useEffect(() => {
    if (!isAuthenticated) return;

    const unsubs = [
      riderSocket.onTopic('newAssignment', () => {
        apiMemoryCache.invalidatePrefix('dashboard:');
        apiMemoryCache.invalidatePrefix('slots:');
        showToast({
          variant: 'info',
          title: 'New Task Assigned',
          description: 'Your task queue has been updated.',
        });
      }),
      riderSocket.onTopic('slotUpdate', () => {
        apiMemoryCache.invalidatePrefix('dashboard:');
        apiMemoryCache.invalidatePrefix('slots:');
        showToast({
          variant: 'info',
          title: 'Slot Updated',
          description: 'Your assigned slot schedule changed.',
        });
      }),
      riderSocket.onTopic('reassignment', () => {
        apiMemoryCache.invalidatePrefix('dashboard:');
        apiMemoryCache.invalidatePrefix('slots:');
        showToast({
          variant: 'warning',
          title: 'Task Reassigned',
          description: 'An assignment was updated by dispatch.',
        });
      }),
      riderSocket.onTopic('taskCancellation', () => {
        apiMemoryCache.invalidatePrefix('dashboard:');
        apiMemoryCache.invalidatePrefix('slots:');
        showToast({
          variant: 'warning',
          title: 'Task Cancelled',
          description: 'An assigned task has been cancelled.',
        });
      }),
      riderSocket.onTopic('paymentVerified', () => {
        apiMemoryCache.invalidatePrefix('dashboard:');
        showToast({
          variant: 'success',
          title: 'Payment Verified',
          description: 'Customer payment confirmation received.',
        });
      }),
      riderSocket.onTopic('shiftUpdate', () => {
        apiMemoryCache.invalidatePrefix('dashboard:');
      }),
    ];

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [isAuthenticated, showToast]);

  const connectionLabel: SocketContextValue['connectionLabel'] = !isBrowserOnline
    ? 'Offline'
    : socketStatus === 'connected'
      ? 'Online'
      : socketStatus === 'reconnecting' || socketStatus === 'connecting'
        ? 'Reconnecting'
        : 'Offline';

  const value = useMemo<SocketContextValue>(
    () => ({
      isBrowserOnline,
      socketStatus,
      connectionLabel,
    }),
    [isBrowserOnline, socketStatus, connectionLabel],
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocketStatus(): SocketContextValue {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error('useSocketStatus must be used within SocketProvider');
  return ctx;
}

export function useSocketEvent(topic: SocketTopic, handler: (payload: unknown) => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return riderSocket.onTopic(topic, (payload) => {
      handlerRef.current(payload);
    });
  }, [topic]);
}

export function useSocketReconnect(handler: () => void): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    return riderSocket.onReconnect(() => {
      handlerRef.current();
    });
  }, []);
}

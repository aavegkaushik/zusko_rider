import { io, type Socket } from 'socket.io-client';
import { SOCKET_EVENTS } from '../config/apiEndpoints';
import { ENV } from '../config/env';
import {
  clearAccessToken,
  emitAuthEvent,
  getAccessToken,
  getActiveRiderId,
  getActiveSessionId,
  refreshAccessToken,
  subscribeTokenChanges,
} from './httpClient';

export type SocketConnectionState = 'connected' | 'connecting' | 'reconnecting' | 'disconnected';

export type SocketTopic =
  | 'newAssignment'
  | 'slotUpdate'
  | 'reassignment'
  | 'taskCancellation'
  | 'paymentVerified'
  | 'inspectionUpdate'
  | 'notification'
  | 'shiftUpdate';

type TopicHandler = (payload: unknown) => void;
type StatusHandler = (status: SocketConnectionState) => void;
type ReconnectHandler = () => void;

class RiderSocketClient {
  private socket: Socket | null = null;
  private status: SocketConnectionState = 'disconnected';
  private topicHandlers = new Map<SocketTopic, Set<TopicHandler>>();
  private statusHandlers = new Set<StatusHandler>();
  private reconnectHandlers = new Set<ReconnectHandler>();
  private recentEventKeys: string[] = [];
  private recentEventSet = new Set<string>();
  private hasConnectedOnce = false;
  private connectedSessionId: string | null = null;
  private authRefreshInFlight = false;
  private unsubscribeToken: (() => void) | null = null;

  connect(): void {
    const token = getAccessToken();
    const currentSessionId = getActiveSessionId();
    if (!token) {
      this.setStatus('disconnected');
      return;
    }

    if (this.socket) {
      // If session changed within this tab, cleanly replace the socket for the new session
      if (
        this.connectedSessionId &&
        currentSessionId &&
        this.connectedSessionId !== currentSessionId
      ) {
        this.disconnect();
      } else {
        if (!this.socket.connected) {
          this.socket.auth = { token };
          this.socket.connect();
        }
        return;
      }
    }

    this.connectedSessionId = currentSessionId;
    const ns = ENV.socketNamespace === '/' ? '' : ENV.socketNamespace;
    const url = `${ENV.socketUrl}${ns}`;
    this.setStatus('connecting');

    this.socket = io(url, {
      path: ENV.socketPath,
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 2000,
      reconnectionDelayMax: 30_000,
      auth: {
        token: getAccessToken() || undefined,
      },
    });

    this.socket.on('connect', () => {
      const wasReconnect = this.hasConnectedOnce;
      this.hasConnectedOnce = true;
      this.setStatus('connected');
      if (wasReconnect) {
        this.reconnectHandlers.forEach((cb) => cb());
      }
    });

    this.socket.on('disconnect', () => {
      this.setStatus('disconnected');
    });

    // Only react to revocation events targeted at THIS Rider / THIS Session
    this.socket.on('session:revoked', (payload: { sessionId?: string; riderId?: string; reason?: string } | undefined) => {
      const activeSid = getActiveSessionId();
      const activeRid = getActiveRiderId();
      if (payload?.sessionId && activeSid && payload.sessionId !== activeSid) {
        return;
      }
      if (payload?.riderId && activeRid && payload.riderId !== activeRid) {
        return;
      }
      this.disconnect();
      clearAccessToken();
      emitAuthEvent('expired');
    });

    this.socket.on('account:restricted', (payload: { riderId?: string; reason?: string } | undefined) => {
      const activeRid = getActiveRiderId();
      if (payload?.riderId && activeRid && payload.riderId !== activeRid) {
        return;
      }
      this.disconnect();
      clearAccessToken();
      emitAuthEvent('suspended', payload?.reason);
    });

    this.socket.on('connect_error', (err) => {
      const msg = String(err?.message || '');
      if (msg.includes('AUTH_EXPIRED') && !this.authRefreshInFlight) {
        this.authRefreshInFlight = true;
        void refreshAccessToken()
          .then((nextToken) => {
            if (nextToken && this.socket) {
              this.socket.auth = { token: nextToken };
            }
          })
          .catch(() => {
            // HttpClient handles expired auth cleanly without touching 429/network outages
          })
          .finally(() => {
            this.authRefreshInFlight = false;
          });
      } else if (msg.includes('AUTH_REVOKED') || msg.includes('AUTH_FORBIDDEN')) {
        this.disconnect();
        return;
      }
      this.setStatus(this.hasConnectedOnce ? 'reconnecting' : 'disconnected');
    });

    this.socket.io.on('reconnect_attempt', () => {
      this.setStatus('reconnecting');
      if (this.socket) {
        this.socket.auth = { token: getAccessToken() || undefined };
      }
    });

    this.socket.io.on('reconnect', () => {
      this.setStatus('connected');
      this.reconnectHandlers.forEach((cb) => cb());
    });

    (Object.keys(SOCKET_EVENTS) as SocketTopic[]).forEach((topic) => {
      SOCKET_EVENTS[topic].forEach((eventName) => {
        this.socket?.on(eventName, (payload: unknown) => {
          this.dispatchTopic(topic, eventName, payload);
        });
      });
    });

    this.unsubscribeToken = subscribeTokenChanges((nextToken) => {
      if (!this.socket) return;
      this.socket.auth = { token: nextToken || undefined };
      if (!nextToken) {
        this.disconnect();
      } else if (this.socket.connected) {
        this.socket.emit('auth:refresh', { token: nextToken });
      }
    });
  }

  disconnect(): void {
    this.unsubscribeToken?.();
    this.unsubscribeToken = null;
    this.connectedSessionId = null;
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.hasConnectedOnce = false;
    this.recentEventKeys = [];
    this.recentEventSet.clear();
    this.setStatus('disconnected');
  }

  getStatus(): SocketConnectionState {
    return this.status;
  }

  onStatusChange(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    handler(this.status);
    return () => {
      this.statusHandlers.delete(handler);
    };
  }

  onTopic(topic: SocketTopic, handler: TopicHandler): () => void {
    let set = this.topicHandlers.get(topic);
    if (!set) {
      set = new Set();
      this.topicHandlers.set(topic, set);
    }
    set.add(handler);
    return () => {
      set?.delete(handler);
    };
  }

  onReconnect(handler: ReconnectHandler): () => void {
    this.reconnectHandlers.add(handler);
    return () => {
      this.reconnectHandlers.delete(handler);
    };
  }

  private setStatus(next: SocketConnectionState): void {
    if (this.status === next) return;
    this.status = next;
    this.statusHandlers.forEach((handler) => handler(next));
  }

  private isDuplicate(topic: SocketTopic, eventName: string, payload: unknown): boolean {
    const rec =
      payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : null;
    const explicitId = rec?.eventId ?? rec?.idempotencyKey;
    const entityKey =
      rec?.taskId ??
      rec?.slotId ??
      rec?.paymentReference ??
      rec?.notificationId ??
      rec?.id ??
      '';
    const stamp = rec?.updatedAt ?? rec?.timestamp ?? rec?.status ?? '';

    const key = explicitId
      ? `${topic}:id:${String(explicitId)}`
      : entityKey
        ? `${topic}:${eventName}:${String(entityKey)}:${String(stamp)}`
        : `${topic}:${eventName}:${JSON.stringify(payload ?? '')}`;

    if (this.recentEventSet.has(key)) {
      return true;
    }

    this.recentEventSet.add(key);
    this.recentEventKeys.push(key);
    if (this.recentEventKeys.length > 150) {
      const oldest = this.recentEventKeys.shift();
      if (oldest) this.recentEventSet.delete(oldest);
    }
    return false;
  }

  private dispatchTopic(topic: SocketTopic, eventName: string, payload: unknown): void {
    if (this.isDuplicate(topic, eventName, payload)) {
      return;
    }
    const handlers = this.topicHandlers.get(topic);
    if (!handlers) return;
    handlers.forEach((handler) => handler(payload));
  }
}

export const riderSocket = new RiderSocketClient();

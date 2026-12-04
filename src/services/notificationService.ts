import { API_ENDPOINTS } from '../config/apiEndpoints';
import { ENV } from '../config/env';
import type { RiderNotification } from '../types/rider';
import { httpClient } from './httpClient';
import { normalizeNotifications, unwrapData } from './normalizers';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export const notificationService = {
  async list(signal?: AbortSignal): Promise<{ items: RiderNotification[]; unreadCount: number }> {
    const response = await httpClient.get(API_ENDPOINTS.notifications.list, { signal });
    return normalizeNotifications(response.data);
  },

  async markRead(notificationId: string): Promise<void> {
    await httpClient.patch(API_ENDPOINTS.notifications.markRead(notificationId), {});
  },

  async markAllRead(): Promise<void> {
    await httpClient.post(API_ENDPOINTS.notifications.markAllRead, {});
  },

  isWebPushSupported(): boolean {
    return (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      'serviceWorker' in navigator &&
      'PushManager' in window
    );
  },

  async enableWebPush(): Promise<PushSubscription> {
    if (!this.isWebPushSupported()) {
      throw new Error('Push notifications are not supported on this browser.');
    }

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      throw new Error('Notification permission was not granted.');
    }

    let vapidKey = ENV.vapidPublicKey;
    if (!vapidKey) {
      const response = await httpClient.get(API_ENDPOINTS.notifications.vapidKey);
      const data = unwrapData<Record<string, unknown>>(response.data);
      vapidKey = String(data.publicKey || data.vapidPublicKey || '');
    }
    if (!vapidKey) {
      throw new Error('Push notification key is not configured on the server.');
    }

    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    const subscription =
      existing ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapidKey),
      }));

    await httpClient.post(API_ENDPOINTS.notifications.subscribePush, {
      subscription: subscription.toJSON(),
    });
    return subscription;
  },

  async disableWebPush(): Promise<void> {
    if (!this.isWebPushSupported()) return;
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await httpClient.post(API_ENDPOINTS.notifications.unsubscribePush, {
        endpoint: subscription.endpoint,
      });
      await subscription.unsubscribe();
    }
  },
};

import { API_ENDPOINTS } from '../config/apiEndpoints';
import type { PaymentsOverview, RazorpayQrData } from '../types/rider';
import { apiMemoryCache } from '../utils/cache';
import { httpClient } from './httpClient';
import { normalizePaymentsOverview, normalizeRazorpayQr, unwrapData } from './normalizers';

export const paymentService = {
  async getOverview(signal?: AbortSignal): Promise<PaymentsOverview> {
    const response = await httpClient.get(API_ENDPOINTS.payments.summary, { signal });
    return normalizePaymentsOverview(response.data);
  },

  async generateRazorpayQr(taskId: string): Promise<RazorpayQrData> {
    const response = await httpClient.post(API_ENDPOINTS.payments.generateQr(taskId), {});
    return normalizeRazorpayQr(response.data);
  },

  async generateCopQr(taskId: string): Promise<RazorpayQrData> {
    const response = await httpClient.post(API_ENDPOINTS.payments.copCreateQr(taskId), {});
    return normalizeRazorpayQr(response.data);
  },

  async getQrStatus(taskId: string, paymentReference?: string, signal?: AbortSignal): Promise<RazorpayQrData> {
    const response = await httpClient.get(
      API_ENDPOINTS.payments.qrStatus(taskId, paymentReference),
      { signal },
    );
    return normalizeRazorpayQr(response.data);
  },

  async getCopPaymentStatus(taskId: string, paymentReference?: string, signal?: AbortSignal): Promise<RazorpayQrData> {
    const response = await httpClient.get(
      API_ENDPOINTS.payments.copStatus(taskId, paymentReference),
      { signal },
    );
    return normalizeRazorpayQr(response.data);
  },

  async confirmCashCollection(
    taskId: string,
    payload: { amountCollected: number; confirmCashReceived?: boolean; notes?: string },
  ): Promise<{ paymentStatus: string; paymentReference?: string }> {
    const response = await httpClient.post(API_ENDPOINTS.payments.confirmCash(taskId), {
      ...payload,
      confirmCashReceived: payload.confirmCashReceived ?? true,
    });
    apiMemoryCache.invalidatePrefix('dashboard:');
    const data = unwrapData<Record<string, unknown>>(response.data);
    return {
      paymentStatus: String(data.paymentStatus || data.status || 'PAID'),
      paymentReference: typeof data.paymentReference === 'string' ? data.paymentReference : undefined,
    };
  },

  async confirmCopCashCollection(
    taskId: string,
    payload: { amountCollected: number; confirmCashReceived: boolean; notes?: string },
  ): Promise<{ paymentStatus: string; paymentReference?: string }> {
    const response = await httpClient.post(API_ENDPOINTS.payments.copConfirmCash(taskId), payload);
    apiMemoryCache.invalidatePrefix('dashboard:');
    const data = unwrapData<Record<string, unknown>>(response.data);
    return {
      paymentStatus: String(data.paymentStatus || data.status || 'PAID'),
      paymentReference: typeof data.paymentReference === 'string' ? data.paymentReference : undefined,
    };
  },
};

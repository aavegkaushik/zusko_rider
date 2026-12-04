import { API_ENDPOINTS } from '../config/apiEndpoints';
import type { PaginatedResponse } from '../types/api';
import type {
  DashboardSummary,
  OrderDetail,
  RiderTask,
  SlotItem,
  TaskFilterTab,
  TaskStatus,
} from '../types/rider';
import { apiMemoryCache } from '../utils/cache';
import { httpClient } from './httpClient';
import {
  normalizeDashboard,
  normalizeOrderDetail,
  normalizePaginatedTasks,
  normalizeSlot,
  normalizeTask,
  unwrapData,
} from './normalizers';

export interface TaskQueryParams {
  page: number;
  limit: number;
  filter: TaskFilterTab;
  search?: string;
  signal?: AbortSignal;
}

export interface TaskTransitionPayload {
  status: TaskStatus;
  notes?: string;
  customerConfirmed?: boolean;
  proofPhotoUrl?: string;
}

function mapFilterToQuery(filter: TaskFilterTab): Record<string, string> {
  switch (filter) {
    case 'PICKUP':
      return { operationType: 'PICKUP' };
    case 'DELIVERY':
      return { operationType: 'DELIVERY' };
    case 'PENDING':
      return { statusGroup: 'PENDING', status: 'ASSIGNED' };
    case 'IN_PROGRESS':
      return { statusGroup: 'IN_PROGRESS', status: 'ACCEPTED,ON_THE_WAY,ARRIVED' };
    case 'COMPLETED':
      return { statusGroup: 'COMPLETED', status: 'PICKED_UP,DELIVERED' };
    case 'ALL':
    default:
      return {};
  }
}

export const riderService = {
  async getDashboard(options?: { signal?: AbortSignal; bypassCache?: boolean }): Promise<DashboardSummary> {
    const cacheKey = 'dashboard:summary';
    if (!options?.bypassCache) {
      const cached = apiMemoryCache.get<DashboardSummary>(cacheKey);
      if (cached) return cached;
    }
    const response = await httpClient.get(API_ENDPOINTS.dashboard.summary, {
      signal: options?.signal,
    });
    const normalized = normalizeDashboard(response.data);
    apiMemoryCache.set(cacheKey, normalized, 10_000);
    return normalized;
  },

  async startShift(): Promise<DashboardSummary> {
    const response = await httpClient.post(API_ENDPOINTS.dashboard.startShift, {});
    apiMemoryCache.invalidatePrefix('dashboard:');
    apiMemoryCache.invalidatePrefix('slots:');
    return normalizeDashboard(response.data);
  },

  async endShift(): Promise<DashboardSummary> {
    const response = await httpClient.post(API_ENDPOINTS.dashboard.endShift, {});
    apiMemoryCache.invalidatePrefix('dashboard:');
    apiMemoryCache.invalidatePrefix('slots:');
    return normalizeDashboard(response.data);
  },

  async getSlots(options?: { date?: string; signal?: AbortSignal; bypassCache?: boolean }): Promise<SlotItem[]> {
    const cacheKey = `slots:${options?.date || 'all'}`;
    if (!options?.bypassCache) {
      const cached = apiMemoryCache.get<SlotItem[]>(cacheKey);
      if (cached) return cached;
    }
    const response = await httpClient.get(API_ENDPOINTS.slots.list, {
      params: options?.date ? { date: options.date } : undefined,
      signal: options?.signal,
    });
    const unwrapped = unwrapData(response.data);
    const list = Array.isArray(unwrapped)
      ? unwrapped
      : Array.isArray((unwrapped as Record<string, unknown>)?.slots)
        ? ((unwrapped as Record<string, unknown>).slots as unknown[])
        : Array.isArray((unwrapped as Record<string, unknown>)?.items)
          ? ((unwrapped as Record<string, unknown>).items as unknown[])
          : [];
    const normalized = list.map(normalizeSlot);
    apiMemoryCache.set(cacheKey, normalized, 10_000);
    return normalized;
  },

  async getTasks(params: TaskQueryParams): Promise<PaginatedResponse<RiderTask>> {
    const query: Record<string, string | number> = {
      page: params.page,
      limit: params.limit,
      ...mapFilterToQuery(params.filter),
    };
    if (params.search?.trim()) {
      query.search = params.search.trim();
      query.orderId = params.search.trim();
    }

    const response = await httpClient.get(API_ENDPOINTS.tasks.list, {
      params: query,
      signal: params.signal,
    });
    return normalizePaginatedTasks(response.data);
  },

  async getTaskDetail(taskId: string, signal?: AbortSignal): Promise<RiderTask> {
    const response = await httpClient.get(API_ENDPOINTS.tasks.detail(taskId), { signal });
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizeTask(unwrapped.task ?? unwrapped);
  },

  async transitionTaskStatus(taskId: string, payload: TaskTransitionPayload): Promise<RiderTask> {
    const response = await httpClient.patch(API_ENDPOINTS.tasks.transition(taskId), payload);
    apiMemoryCache.invalidatePrefix('dashboard:');
    apiMemoryCache.invalidatePrefix('slots:');
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizeTask(unwrapped.task ?? unwrapped);
  },

  async completePickup(
    taskId: string,
    payload: Omit<TaskTransitionPayload, 'status'>,
  ): Promise<RiderTask> {
    const response = await httpClient.post(API_ENDPOINTS.tasks.completePickup(taskId), payload);
    apiMemoryCache.invalidatePrefix('dashboard:');
    apiMemoryCache.invalidatePrefix('slots:');
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizeTask(unwrapped.task ?? unwrapped);
  },

  async uploadProofPhoto(taskId: string, file: File): Promise<{ proofPhotoUrl: string }> {
    const formData = new FormData();
    formData.append('photo', file);
    const response = await httpClient.post(API_ENDPOINTS.tasks.uploadProof(taskId), formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    const url =
      (typeof unwrapped.proofPhotoUrl === 'string' && unwrapped.proofPhotoUrl) ||
      (typeof unwrapped.url === 'string' && unwrapped.url) ||
      (typeof unwrapped.imageUrl === 'string' && unwrapped.imageUrl) ||
      '';
    return { proofPhotoUrl: url };
  },

  async getOrderDetail(orderId: string, signal?: AbortSignal): Promise<OrderDetail> {
    const response = await httpClient.get(API_ENDPOINTS.orders.detail(orderId), { signal });
    return normalizeOrderDetail(response.data);
  },
};

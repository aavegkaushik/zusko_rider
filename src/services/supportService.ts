import { API_ENDPOINTS } from '../config/apiEndpoints';
import type { SupportInfo, SupportTicket } from '../types/rider';
import type { SupportTicketFormValues } from '../utils/validation';
import { httpClient } from './httpClient';
import { normalizeSupportInfo, normalizeSupportTickets, unwrapData } from './normalizers';

export const supportService = {
  async getSupportInfo(signal?: AbortSignal): Promise<SupportInfo> {
    const response = await httpClient.get(API_ENDPOINTS.support.info, { signal });
    return normalizeSupportInfo(response.data);
  },

  async getTickets(signal?: AbortSignal): Promise<SupportTicket[]> {
    const response = await httpClient.get(API_ENDPOINTS.support.tickets, { signal });
    return normalizeSupportTickets(response.data);
  },

  async createTicket(payload: SupportTicketFormValues): Promise<SupportTicket> {
    const response = await httpClient.post(API_ENDPOINTS.support.tickets, payload);
    const data = unwrapData<Record<string, unknown>>(response.data);
    const normalized = normalizeSupportTickets([data.ticket ?? data]);
    return normalized[0];
  },
};

import { API_ENDPOINTS } from '../config/apiEndpoints';
import type {
  DamageObservationType,
  GarmentInspectionItem,
  PhotoAngleTag,
  PickupInspectionSummary,
} from '../types/rider';
import { httpClient } from './httpClient';
import { normalizePickupInspection, unwrapData } from './normalizers';

export const garmentInspectionService = {
  async getPickupInspection(
    taskId: string,
    signal?: AbortSignal,
  ): Promise<PickupInspectionSummary> {
    const response = await httpClient.get(API_ENDPOINTS.tasks.pickupInspection(taskId), {
      signal,
    });
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizePickupInspection(unwrapped.inspection ?? unwrapped);
  },

  async initializeGarments(
    taskId: string,
    customerConsentConfirmed?: boolean,
  ): Promise<PickupInspectionSummary> {
    const response = await httpClient.post(API_ENDPOINTS.tasks.initializeGarments(taskId), {
      ...(typeof customerConsentConfirmed === 'boolean' ? { customerConsentConfirmed } : {}),
    });
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizePickupInspection(unwrapped.inspection ?? unwrapped);
  },

  async uploadGarmentPhoto(
    taskId: string,
    garmentInstanceId: string,
    params: {
      file: File;
      angleTag?: PhotoAngleTag;
      description?: string;
      clientUploadId: string;
      onUploadProgress?: (pct: number) => void;
    },
  ): Promise<{
    idempotentReplay: boolean;
    inspection: PickupInspectionSummary;
    garment?: GarmentInspectionItem;
  }> {
    const formData = new FormData();
    formData.append('photo', params.file);
    if (params.angleTag) formData.append('angleTag', params.angleTag);
    if (params.description?.trim()) formData.append('description', params.description.trim());
    formData.append('clientUploadId', params.clientUploadId);

    const response = await httpClient.post(
      API_ENDPOINTS.tasks.garmentPhotos(taskId, garmentInstanceId),
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 45_000,
        onUploadProgress: (evt) => {
          if (!params.onUploadProgress) return;
          const total = evt.total || params.file.size || 1;
          const pct = Math.min(99, Math.round((evt.loaded / total) * 100));
          params.onUploadProgress(pct);
        },
      },
    );

    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    const inspection = normalizePickupInspection(unwrapped.inspection ?? unwrapped);
    return {
      idempotentReplay: Boolean(unwrapped.idempotentReplay),
      inspection,
    };
  },

  async updateGarmentNotes(
    taskId: string,
    garmentInstanceId: string,
    payload: {
      damageObservations?: DamageObservationType[];
      conditionNotes?: string;
      customerConsentConfirmed?: boolean;
    },
  ): Promise<PickupInspectionSummary> {
    const response = await httpClient.patch(
      API_ENDPOINTS.tasks.garmentNotes(taskId, garmentInstanceId),
      payload,
    );
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizePickupInspection(unwrapped.inspection ?? unwrapped);
  },

  async deleteGarmentPhoto(
    taskId: string,
    garmentInstanceId: string,
    photoId: string,
    reason = 'Retaken before pickup completion',
  ): Promise<PickupInspectionSummary> {
    const response = await httpClient.delete(
      API_ENDPOINTS.tasks.deleteGarmentPhoto(taskId, garmentInstanceId, photoId),
      {
        data: { reason },
      },
    );
    const unwrapped = unwrapData(response.data) as Record<string, unknown>;
    return normalizePickupInspection(unwrapped.inspection ?? unwrapped);
  },
};

import { ENV } from './env';

const p = (path: string): string => {
  const prefix = ENV.apiPrefix === '/' ? '' : ENV.apiPrefix;
  return `${prefix}${path.startsWith('/') ? path : `/${path}`}`;
};

/**
 * Centralized API endpoint & Socket.IO event contract for https://api.zusko.in.
 * All HTTP calls and realtime listeners flow through this manifest so backend route
 * adjustments require editing only this single module.
 */
export const API_ENDPOINTS = {
  auth: {
    login: p('/rider/auth/login'),
    loginVerifyOtp: p('/rider/auth/login/verify-otp'),
    loginResendOtp: p('/rider/auth/login/resend-otp'),
    refresh: p('/rider/auth/refresh'),
    logout: p('/rider/auth/logout'),
    logoutAll: p('/rider/auth/logout-all'),
    activateSendOtp: p('/rider/auth/activate/send-otp'),
    activateResendOtp: p('/rider/auth/activate/resend-otp'),
    activateVerifyOtp: p('/rider/auth/activate/verify-otp'),
    activateSetPassword: p('/rider/auth/activate/set-password'),
    activate: p('/rider/auth/activate'),
    forgotPassword: p('/rider/auth/forgot-password'),
    forgotPasswordResendOtp: p('/rider/auth/forgot-password/resend-otp'),
    forgotPasswordVerifyOtp: p('/rider/auth/forgot-password/verify-otp'),
    resetPassword: p('/rider/auth/reset-password'),
    changePassword: p('/rider/auth/change-password'),
    me: p('/rider/auth/me'),
    sessions: p('/rider/auth/sessions'),
    revokeSession: (sessionId: string) => p(`/rider/auth/sessions/${encodeURIComponent(sessionId)}`),
  },
  dashboard: {
    summary: p('/rider/dashboard'),
    startShift: p('/rider/shifts/start'),
    endShift: p('/rider/shifts/end'),
  },
  slots: {
    list: p('/rider/slots'),
  },
  tasks: {
    list: p('/rider/tasks'),
    detail: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}`),
    transition: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/status`),
    completePickup: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/complete-pickup`),
    uploadProof: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/proof`),
    pickupInspection: (taskId: string) =>
      p(`/rider/tasks/${encodeURIComponent(taskId)}/pickup-inspection`),
    initializeGarments: (taskId: string) =>
      p(`/rider/tasks/${encodeURIComponent(taskId)}/garments/initialize`),
    garmentPhotos: (taskId: string, garmentInstanceId: string) =>
      p(
        `/rider/tasks/${encodeURIComponent(taskId)}/garments/${encodeURIComponent(garmentInstanceId)}/photos`,
      ),
    garmentNotes: (taskId: string, garmentInstanceId: string) =>
      p(
        `/rider/tasks/${encodeURIComponent(taskId)}/garments/${encodeURIComponent(garmentInstanceId)}/notes`,
      ),
    deleteGarmentPhoto: (taskId: string, garmentInstanceId: string, photoId: string) =>
      p(
        `/rider/tasks/${encodeURIComponent(taskId)}/garments/${encodeURIComponent(garmentInstanceId)}/photos/${encodeURIComponent(photoId)}`,
      ),
  },
  orders: {
    detail: (orderId: string) => p(`/rider/orders/${encodeURIComponent(orderId)}`),
  },
  payments: {
    summary: p('/rider/payments'),
    generateQr: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/payment/qr`),
    qrStatus: (taskId: string, paymentRef?: string) =>
      paymentRef
        ? p(`/rider/tasks/${encodeURIComponent(taskId)}/payment/status?reference=${encodeURIComponent(paymentRef)}`)
        : p(`/rider/tasks/${encodeURIComponent(taskId)}/payment/status`),
    confirmCash: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/payment/cash`),
    copCreateQr: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/cop-payment/create-qr`),
    copStatus: (taskId: string, paymentRef?: string) =>
      paymentRef
        ? p(`/rider/tasks/${encodeURIComponent(taskId)}/cop-payment/status?reference=${encodeURIComponent(paymentRef)}`)
        : p(`/rider/tasks/${encodeURIComponent(taskId)}/cop-payment/status`),
    copConfirmCash: (taskId: string) => p(`/rider/tasks/${encodeURIComponent(taskId)}/cop-payment/confirm-cash`),
  },
  notifications: {
    list: p('/rider/notifications'),
    markRead: (notificationId: string) =>
      p(`/rider/notifications/${encodeURIComponent(notificationId)}/read`),
    markAllRead: p('/rider/notifications/read-all'),
    vapidKey: p('/rider/notifications/push/vapid-key'),
    subscribePush: p('/rider/notifications/push/subscribe'),
    unsubscribePush: p('/rider/notifications/push/unsubscribe'),
  },
  support: {
    info: p('/rider/support'),
    tickets: p('/rider/support/tickets'),
  },
} as const;

export const SOCKET_EVENTS = {
  newAssignment: ['rider:assignment:new', 'assignment:new', 'task:assigned'],
  slotUpdate: ['rider:slot:updated', 'slot:updated', 'slot:assigned'],
  reassignment: ['rider:assignment:reassigned', 'task:reassigned'],
  taskCancellation: ['rider:task:cancelled', 'task:cancelled', 'order:cancelled'],
  paymentVerified: ['rider:payment:verified', 'payment:verified', 'payment:status'],
  inspectionUpdate: [
    'inspection:initialized',
    'inspection:photo-uploaded',
    'inspection:photo-failed',
    'inspection:photo-deleted',
    'inspection:garment-completed',
    'inspection:completed',
    'pickup:inspection-completed',
    'inspection:exception-approved',
  ],
  notification: ['rider:notification', 'notification:new'],
  shiftUpdate: ['rider:shift:updated', 'shift:updated'],
} as const;

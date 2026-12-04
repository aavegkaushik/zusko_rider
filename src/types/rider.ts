export type OperationType = 'PICKUP' | 'DELIVERY' | 'BOTH';

export type TaskStatus =
  | 'ASSIGNED'
  | 'ACCEPTED'
  | 'ON_THE_WAY'
  | 'ARRIVED'
  | 'PICKED_UP'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'FAILED';

export type TaskFilterTab =
  | 'ALL'
  | 'PICKUP'
  | 'DELIVERY'
  | 'PENDING'
  | 'IN_PROGRESS'
  | 'COMPLETED';

export type PaymentStatus =
  | 'PENDING'
  | 'PROCESSING'
  | 'PAID'
  | 'FAILED'
  | 'EXPIRED'
  | 'NOT_REQUIRED';

export type PaymentMethod = 'RAZORPAY_QR' | 'CASH' | 'COP' | 'PREPAID' | 'ONLINE';

export type ShiftStatus = 'ACTIVE' | 'NOT_STARTED' | 'ENDED' | 'UNAVAILABLE';

export type SlotStatus = 'UPCOMING' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export interface SlotItem {
  id: string;
  date: string;
  startTime: string;
  endTime: string;
  timingLabel: string;
  operationType: OperationType;
  totalAssignedTasks: number;
  pendingTasks: number;
  completedTasks: number;
  status: SlotStatus;
  zoneName?: string | null;
}

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface CustomerContact {
  name: string;
  phone: string;
  whatsappAuthorized?: boolean;
  whatsappNumber?: string | null;
}

export interface AddressInfo {
  line1: string;
  line2?: string | null;
  landmark?: string | null;
  city?: string | null;
  pincode?: string | null;
  fullAddress: string;
  coordinates?: Coordinates | null;
}

export interface OrderItemSummary {
  id?: string;
  name: string;
  quantity: number;
  serviceType?: string | null;
  notes?: string | null;
}

export interface PaymentEligibility {
  collectionEligible: boolean;
  qrEligible: boolean;
  cashEligible: boolean;
  paymentMethod?: PaymentMethod | null;
  paymentStatus: PaymentStatus;
  collectionStatus?: string | null;
  verificationStatus?: string | null;
  reconciliationStatus?: string | null;
  paymentPurpose?: string | null;
  orderAmount?: number | null;
  discountAmount?: number | null;
  finalPayableAmount?: number | null;
  amountDue: number;
  authorizedCashAmount?: number | null;
  currency?: string;
  paymentReference?: string | null;
  paidAt?: string | null;
  qrImageUrl?: string | null;
  qrString?: string | null;
  qrExpiresAt?: string | null;
  failureReason?: string | null;
  isCop?: boolean;
  reason?: string | null;
}

export type GarmentInspectionStatus =
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'INCOMPLETE'
  | 'EXCEPTION_REVIEW';

export type PhotoAngleTag = 'FRONT' | 'BACK' | 'CLOSE_UP' | 'ADDITIONAL';

export type DamageObservationType =
  | 'VISIBLE_STAIN'
  | 'TEAR_OR_HOLE'
  | 'COLOR_FADING'
  | 'MISSING_BUTTON'
  | 'EXISTING_DAMAGE'
  | 'OTHER';

export interface GarmentInspectionPhoto {
  photoId: string;
  cloudinaryPublicId: string;
  secureUrl: string;
  thumbnailUrl?: string;
  previewUrl?: string;
  resourceType?: string;
  angleTag: PhotoAngleTag;
  description?: string;
  uploadedAt: string;
  uploadedByRiderId?: string;
  uploadedByRiderCode?: string;
  uploadedByRiderName?: string;
  photoSequence: number;
}

export interface GarmentInspectionItem {
  id: string;
  garmentInstanceId: string;
  orderId: string;
  orderNumber?: string;
  taskId?: string | null;
  orderItemId: string;
  garmentName: string;
  category: string;
  serviceType?: string;
  careLevel?: 'regular' | 'premium';
  sequenceNumber: number;
  minimumRequiredPhotos: number;
  uploadedPhotoCount: number;
  remainingPhotos: number;
  isComplete: boolean;
  uploadedPhotos: GarmentInspectionPhoto[];
  damageObservations: DamageObservationType[];
  conditionNotes: string;
  inspectionStatus: GarmentInspectionStatus;
  exceptionDetails?: {
    isException: boolean;
    reason?: string;
    approvedByAdminName?: string;
    approvedAt?: string | null;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface IncompleteGarmentSummary {
  garmentInstanceId: string;
  garmentName: string;
  sequenceNumber: number;
  uploadedPhotoCount: number;
  minimumRequiredPhotos: number;
  remainingPhotos: number;
}

export interface PickupInspectionSummary {
  status: GarmentInspectionStatus;
  totalGarments: number;
  initializedGarments?: number;
  completedGarments: number;
  incompleteCount: number;
  totalUploadedPhotos: number;
  minimumTotalPhotos: number;
  isReadyForPickupCompletion: boolean;
  customerConsentConfirmed: boolean;
  customerConsentAt?: string | null;
  exceptionApproved?: boolean;
  exceptionReason?: string;
  incompleteGarments: IncompleteGarmentSummary[];
  garments: GarmentInspectionItem[];
}

export interface TaskCapabilities {
  supportsProofPhoto: boolean;
  requiresProofPhoto?: boolean;
  requiresGarmentInspection?: boolean;
  supportsCustomerConfirmation: boolean;
  customerConfirmationLabel?: string | null;
  allowedActions?: string[];
}

export interface RiderTask {
  id: string;
  orderId: string;
  orderCode: string;
  /** Operational phase of this specific task (PICKUP or DELIVERY). Never mixes actions. */
  operationType: 'PICKUP' | 'DELIVERY';
  orderOperationScope?: OperationType;
  status: TaskStatus;
  scheduledDate: string;
  scheduledSlot: string;
  slotId?: string | null;
  customer: CustomerContact;
  address: AddressInfo;
  instructions?: string | null;
  itemsSummary: string;
  items: OrderItemSummary[];
  itemCount: number;
  payment: PaymentEligibility;
  capabilities: TaskCapabilities;
  pickupInspection?: PickupInspectionSummary | null;
  proofPhotoUrl?: string | null;
  customerConfirmed?: boolean;
  updatedAt: string;
  createdAt?: string | null;
}

export interface OrderDetail {
  id: string;
  orderCode: string;
  operationType: OperationType;
  status: string;
  customer: CustomerContact;
  pickupAddress?: AddressInfo | null;
  deliveryAddress?: AddressInfo | null;
  pickupInstructions?: string | null;
  deliveryInstructions?: string | null;
  scheduledSlot?: string | null;
  items: OrderItemSummary[];
  itemsSummary: string;
  totalAmount: number;
  amountDue: number;
  payment: PaymentEligibility;
  tasks: RiderTask[];
  createdAt?: string | null;
}

export interface DashboardSummary {
  currentDate: string;
  shiftStatus: ShiftStatus;
  shiftStartedAt?: string | null;
  shiftEndedAt?: string | null;
  canStartShift: boolean;
  canEndShift: boolean;
  shiftEligibilityReason?: string | null;
  assignedSlots: SlotItem[];
  metrics: {
    totalTasks: number;
    pendingPickups: number;
    pendingDeliveries: number;
    completedTasks: number;
    failedTasks: number;
    outstandingCollections: number;
  };
  todaysTasks: RiderTask[];
}

export interface RazorpayQrData {
  orderId: string;
  taskId: string;
  paymentReference: string;
  amountDue: number;
  currency: string;
  status: PaymentStatus;
  collectionStatus?: string | null;
  verificationStatus?: string | null;
  reusedExisting?: boolean;
  qrImageUrl?: string | null;
  qrString?: string | null;
  expiresAt?: string | null;
  paidAt?: string | null;
  failureReason?: string | null;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  orderCode: string;
  taskId: string;
  paymentReference: string;
  method: PaymentMethod;
  amount: number;
  status: PaymentStatus;
  paymentPurpose?: string | null;
  verificationStatus?: string | null;
  reconciliationStatus?: string | null;
  collectedAt?: string | null;
  customerName?: string | null;
}

export interface PaymentsOverview {
  outstandingTotal: number;
  collectedTodayTotal: number;
  eligibleTasks: RiderTask[];
  transactions: PaymentRecord[];
}

export type NotificationCategory =
  | 'ASSIGNMENT'
  | 'SLOT_CHANGE'
  | 'CANCELLATION'
  | 'REASSIGNMENT'
  | 'PAYMENT'
  | 'SHIFT_REMINDER'
  | 'GENERAL';

export interface RiderNotification {
  id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  isRead: boolean;
  createdAt: string;
  taskId?: string | null;
  orderId?: string | null;
  slotId?: string | null;
}

export interface SupportInfo {
  dispatchPhone?: string | null;
  supportEmail?: string | null;
  whatsappSupportUrl?: string | null;
  operatingHours?: string | null;
}

export interface SupportTicket {
  id: string;
  subject: string;
  category: string;
  orderId?: string | null;
  message: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  createdAt: string;
}

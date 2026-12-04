import type { AccountStatus, RiderProfile, RiderSession } from '../types/auth';
import type { PaginatedResponse } from '../types/api';
import type {
  AddressInfo,
  DashboardSummary,
  GarmentInspectionItem,
  NotificationCategory,
  OperationType,
  OrderDetail,
  OrderItemSummary,
  PaymentEligibility,
  PaymentMethod,
  PaymentRecord,
  PaymentsOverview,
  PaymentStatus,
  PickupInspectionSummary,
  RazorpayQrData,
  RiderNotification,
  RiderTask,
  ShiftStatus,
  SlotItem,
  SlotStatus,
  SupportInfo,
  SupportTicket,
  TaskStatus,
} from '../types/rider';

type UnknownRecord = Record<string, unknown>;

function asRecord(val: unknown): UnknownRecord {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as UnknownRecord) : {};
}

export function unwrapData<T = UnknownRecord>(payload: unknown): T {
  const root = asRecord(payload);
  if ('data' in root && root.data !== undefined && root.data !== null) {
    return root.data as T;
  }
  return payload as T;
}

function pickStr(obj: UnknownRecord, keys: string[], fallback = ''): string {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    if (typeof val === 'number' && Number.isFinite(val)) return String(val);
  }
  return fallback;
}

function pickNum(obj: UnknownRecord, keys: string[], fallback = 0): number {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return fallback;
}

function pickBool(obj: UnknownRecord, keys: string[], fallback = false): boolean {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === 'boolean') return val;
  }
  return fallback;
}

function normalizeAccountStatus(raw: string, suspendedFlag: boolean): AccountStatus {
  if (suspendedFlag) return 'SUSPENDED';
  const upper = raw.toUpperCase();
  if (upper.includes('SUSPEND')) return 'SUSPENDED';
  if (upper.includes('DEACTIVAT') || upper.includes('DISABLE') || upper.includes('INACTIVE') || upper.includes('BLOCK')) {
    return 'DISABLED';
  }
  if (upper === 'PENDING_VERIFICATION') return 'PENDING_VERIFICATION';
  if (upper === 'PENDING_APPROVAL') return 'PENDING_APPROVAL';
  if (upper.includes('PENDING')) return 'PENDING_ACTIVATION';
  return 'ACTIVE';
}

export function normalizeRiderProfile(rawPayload: unknown): RiderProfile {
  const root = asRecord(unwrapData(rawPayload));
  const obj = asRecord(root.rider ?? root.user ?? root.profile ?? root);
  const suspendedFlag = pickBool(obj, ['isSuspended', 'suspended', 'isDisabled'], false);
  const statusStr = pickStr(obj, ['accountStatus', 'status', 'state'], 'ACTIVE');

  return {
    id: pickStr(obj, ['id', '_id']),
    riderId: pickStr(obj, ['riderId', 'riderCode', 'code', 'employeeId', 'id', '_id']),
    name: pickStr(obj, ['name', 'fullName', 'username'], 'Rider'),
    email: pickStr(obj, ['email']),
    phone: pickStr(obj, ['phone', 'mobile', 'phoneNumber']),
    avatarUrl: pickStr(obj, ['avatarUrl', 'avatar', 'profilePicture', 'photoUrl']) || null,
    accountStatus: normalizeAccountStatus(statusStr, suspendedFlag),
    emailVerified: obj.emailVerified !== undefined ? Boolean(obj.emailVerified) : true,
    adminApproved: obj.adminApproved !== undefined ? Boolean(obj.adminApproved) : true,
    mustChangePassword: Boolean(obj.mustChangePassword),
    suspensionReason: pickStr(obj, ['suspensionReason', 'disabledReason', 'reason']) || null,
    lastLoginAt: pickStr(obj, ['lastLoginAt', 'lastLogin']) || null,
    vehicleInfo: pickStr(obj, ['vehicleInfo', 'vehicleNumber']) || null,
    zoneName: pickStr(obj, ['zoneName', 'zone', 'hubName']) || null,
    payoutModeReadOnly: pickStr(obj, ['payoutMode', 'settlementMode']) || null,
  };
}

export function normalizeSessions(rawPayload: unknown): RiderSession[] {
  const unwrapped = unwrapData(rawPayload);
  const list = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(asRecord(unwrapped).sessions)
      ? (asRecord(unwrapped).sessions as unknown[])
      : [];

  return list.map((entry, idx) => {
    const obj = asRecord(entry);
    return {
      id: pickStr(obj, ['id', '_id', 'sessionId'], `session-${idx}`),
      deviceLabel: pickStr(obj, ['deviceLabel', 'deviceName', 'device', 'browser'], 'Web Browser'),
      ipAddress: pickStr(obj, ['ipAddress', 'ip']) || null,
      userAgent: pickStr(obj, ['userAgent']) || null,
      lastActiveAt: pickStr(obj, ['lastActiveAt', 'updatedAt', 'lastUsedAt']),
      createdAt: pickStr(obj, ['createdAt']) || null,
      isCurrent: pickBool(obj, ['isCurrent', 'current'], false),
    };
  });
}

function normalizeOperationType(raw: string): OperationType {
  const upper = raw.toUpperCase();
  if (upper.includes('PICKUP') && upper.includes('DELIVER')) return 'BOTH';
  if (upper === 'BOTH') return 'BOTH';
  if (upper.includes('DELIVER') || upper === 'DROP') return 'DELIVERY';
  return 'PICKUP';
}

function normalizeTaskOperation(raw: string): 'PICKUP' | 'DELIVERY' {
  const upper = raw.toUpperCase();
  if (upper.includes('DELIVER') || upper === 'DROP') return 'DELIVERY';
  return 'PICKUP';
}

function normalizeTaskStatus(raw: string): TaskStatus {
  const upper = raw.toUpperCase().replace(/[\s-]+/g, '_');
  if (upper === 'ASSIGNED' || upper === 'PENDING') return 'ASSIGNED';
  if (upper === 'ACCEPTED') return 'ACCEPTED';
  if (upper === 'ON_THE_WAY' || upper === 'EN_ROUTE' || upper === 'STARTED' || upper === 'IN_TRANSIT') {
    return 'ON_THE_WAY';
  }
  if (upper === 'ARRIVED' || upper === 'REACHED') return 'ARRIVED';
  if (upper === 'PICKED_UP' || upper === 'PICKUP_COMPLETED') return 'PICKED_UP';
  if (upper === 'DELIVERED' || upper === 'DELIVERY_COMPLETED' || upper === 'COMPLETED') {
    return 'DELIVERED';
  }
  if (upper === 'CANCELLED' || upper === 'CANCELED') return 'CANCELLED';
  if (upper === 'FAILED') return 'FAILED';
  return 'ASSIGNED';
}

function normalizePaymentStatus(raw: string, amountDue: number): PaymentStatus {
  const upper = raw.toUpperCase();
  if (upper === 'PAID' || upper === 'CAPTURED' || upper === 'SUCCESS' || upper === 'COMPLETED') {
    return 'PAID';
  }
  if (upper === 'PROCESSING' || upper === 'INITIATED') return 'PROCESSING';
  if (upper === 'FAILED') return 'FAILED';
  if (upper === 'EXPIRED') return 'EXPIRED';
  if (upper === 'NOT_REQUIRED' || (upper === '' && amountDue <= 0)) return 'NOT_REQUIRED';
  return 'PENDING';
}

function normalizePaymentMethod(raw: string): PaymentMethod | undefined {
  if (!raw) return undefined;
  const upper = raw.toUpperCase();
  if (upper.includes('QR') || upper.includes('RAZORPAY') || upper.includes('UPI')) return 'RAZORPAY_QR';
  if (upper === 'COP') return 'COP';
  if (upper.includes('CASH') || upper === 'COD') return 'CASH';
  if (upper.includes('PREPAID')) return 'PREPAID';
  if (upper.includes('ONLINE')) return 'ONLINE';
  return undefined;
}

export function normalizeAddress(raw: unknown): AddressInfo {
  if (typeof raw === 'string') {
    return { line1: raw, fullAddress: raw, coordinates: null };
  }
  const obj = asRecord(raw);
  const line1 = pickStr(obj, ['line1', 'addressLine1', 'street', 'formattedAddress', 'address']);
  const line2 = pickStr(obj, ['line2', 'addressLine2', 'area', 'locality']) || null;
  const landmark = pickStr(obj, ['landmark']) || null;
  const city = pickStr(obj, ['city']) || null;
  const pincode = pickStr(obj, ['pincode', 'postalCode', 'zip']) || null;
  const assembled = [line1, line2, landmark, city, pincode].filter(Boolean).join(', ');
  const fullAddress = pickStr(obj, ['fullAddress', 'formattedAddress'], assembled);

  const coordsObj = asRecord(obj.coordinates ?? obj.location);
  const lat = pickNum(coordsObj, ['lat', 'latitude'], NaN);
  const lng = pickNum(coordsObj, ['lng', 'lon', 'longitude'], NaN);

  return {
    line1: line1 || fullAddress,
    line2,
    landmark,
    city,
    pincode,
    fullAddress,
    coordinates:
      Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null,
  };
}

function normalizeItems(rawItems: unknown): OrderItemSummary[] {
  if (!Array.isArray(rawItems)) return [];
  return rawItems.map((item) => {
    const obj = asRecord(item);
    return {
      id: pickStr(obj, ['id', '_id']) || undefined,
      name: pickStr(obj, ['name', 'title', 'itemName', 'serviceName'], 'Laundry Item'),
      quantity: pickNum(obj, ['quantity', 'qty', 'count'], 1),
      serviceType: pickStr(obj, ['serviceType', 'service', 'category']) || null,
      notes: pickStr(obj, ['notes', 'specialInstructions']) || null,
    };
  });
}

function normalizePaymentEligibility(
  rawTaskOrOrder: UnknownRecord,
  operationType: 'PICKUP' | 'DELIVERY' | 'BOTH',
): PaymentEligibility {
  const payObj = asRecord(rawTaskOrOrder.payment ?? rawTaskOrOrder.paymentInfo ?? rawTaskOrOrder);
  const amountDue = pickNum(
    payObj,
    ['amountDue', 'dueAmount', 'balanceDue', 'outstandingAmount', 'payableAmount'],
    pickNum(rawTaskOrOrder, ['amountDue', 'dueAmount', 'balanceDue'], 0),
  );
  const rawStatus = pickStr(
    payObj,
    ['paymentStatus', 'status'],
    pickStr(rawTaskOrOrder, ['paymentStatus']),
  );
  const paymentStatus = normalizePaymentStatus(rawStatus, amountDue);
  const rawMethod = pickStr(
    payObj,
    ['paymentMethod', 'method', 'paymentMode'],
    pickStr(rawTaskOrOrder, ['paymentMethod', 'paymentMode']),
  );
  const paymentMethod = normalizePaymentMethod(rawMethod);
  const isCop = pickBool(
    payObj,
    ['isCop', 'cop', 'cashOnPickup'],
    paymentMethod === 'COP',
  );

  // Only enable QR / Cash when backend explicitly confirms eligibility.
  // Never guess QR eligibility on the frontend.
  const qrEligible =
    amountDue > 0 &&
    paymentStatus !== 'PAID' &&
    pickBool(
      payObj,
      ['qrEligible', 'isQrEligible', 'canGenerateQr', 'razorpayQrEligible'],
      false,
    );

  const cashEligible =
    amountDue > 0 &&
    paymentStatus !== 'PAID' &&
    pickBool(
      payObj,
      ['cashEligible', 'isCashEligible', 'canCollectCash', 'allowCashCollection'],
      false,
    );

  const collectionEligible =
    amountDue > 0 &&
    paymentStatus !== 'PAID' &&
    pickBool(
      payObj,
      ['collectionEligible', 'isCollectionEligible', 'riderCollectionEligible'],
      qrEligible || cashEligible,
    );

  const authorizedCashAmount = pickNum(
    payObj,
    ['authorizedCashAmount', 'cashAmountAuthorized', 'amountDue'],
    amountDue,
  );
  const finalPayableAmount = pickNum(payObj, ['finalPayableAmount', 'amountDue'], amountDue);
  const discountAmount = pickNum(payObj, ['discountAmount'], 0);
  const orderAmount = pickNum(
    payObj,
    ['orderAmount', 'originalTotal'],
    Number((finalPayableAmount + discountAmount).toFixed(2)),
  );

  void operationType;

  return {
    collectionEligible,
    qrEligible,
    cashEligible,
    paymentMethod: paymentMethod ?? null,
    paymentStatus,
    collectionStatus: pickStr(payObj, ['collectionStatus']) || null,
    verificationStatus: pickStr(payObj, ['verificationStatus']) || null,
    reconciliationStatus: pickStr(payObj, ['reconciliationStatus']) || null,
    paymentPurpose: pickStr(payObj, ['paymentPurpose']) || null,
    orderAmount,
    discountAmount,
    finalPayableAmount,
    amountDue,
    authorizedCashAmount: cashEligible ? authorizedCashAmount : null,
    currency: pickStr(payObj, ['currency'], 'INR'),
    paymentReference: pickStr(payObj, ['paymentReference', 'reference', 'qrReference']) || null,
    paidAt: pickStr(payObj, ['paidAt']) || null,
    qrImageUrl: pickStr(payObj, ['qrImageUrl', 'imageUrl']) || null,
    qrString: pickStr(payObj, ['qrString', 'shortUrl']) || null,
    qrExpiresAt: pickStr(payObj, ['qrExpiresAt', 'expiresAt']) || null,
    failureReason: pickStr(payObj, ['failureReason']) || null,
    isCop,
    reason: pickStr(payObj, ['eligibilityReason', 'reason']) || null,
  };
}

export function normalizePickupInspection(raw: unknown): PickupInspectionSummary {
  const obj = asRecord(raw);
  const rawGarments = Array.isArray(obj.garments) ? obj.garments : [];
  const rawIncomplete = Array.isArray(obj.incompleteGarments) ? obj.incompleteGarments : [];

  const garments: GarmentInspectionItem[] = rawGarments.map((entry, idx) => {
    const g = asRecord(entry);
    const photosRaw = Array.isArray(g.uploadedPhotos) ? g.uploadedPhotos : [];
    const uploadedPhotos = photosRaw.map((pRaw, pIdx) => {
      const p = asRecord(pRaw);
      const secureUrl = pickStr(p, ['secureUrl', 'secure_url', 'url']);
      return {
        photoId: pickStr(p, ['photoId', 'id'], `photo-${pIdx + 1}`),
        cloudinaryPublicId: pickStr(p, ['cloudinaryPublicId', 'public_id']),
        secureUrl,
        thumbnailUrl: pickStr(p, ['thumbnailUrl']) || secureUrl,
        previewUrl: pickStr(p, ['previewUrl']) || secureUrl,
        resourceType: pickStr(p, ['resourceType'], 'image'),
        angleTag: (pickStr(p, ['angleTag'], 'ADDITIONAL').toUpperCase() as GarmentInspectionItem['uploadedPhotos'][number]['angleTag']),
        description: pickStr(p, ['description']) || undefined,
        uploadedAt: pickStr(p, ['uploadedAt'], new Date().toISOString()),
        uploadedByRiderId: pickStr(p, ['uploadedByRiderId']) || undefined,
        uploadedByRiderCode: pickStr(p, ['uploadedByRiderCode']) || undefined,
        uploadedByRiderName: pickStr(p, ['uploadedByRiderName']) || undefined,
        photoSequence: pickNum(p, ['photoSequence'], pIdx + 1),
      };
    });

    const minReq = pickNum(g, ['minimumRequiredPhotos'], 3);
    const uploadedPhotoCount = pickNum(g, ['uploadedPhotoCount'], uploadedPhotos.length);
    const remainingPhotos = pickNum(g, ['remainingPhotos'], Math.max(0, minReq - uploadedPhotoCount));

    return {
      id: pickStr(g, ['id', '_id'], `g-${idx}`),
      garmentInstanceId: pickStr(g, ['garmentInstanceId']),
      orderId: pickStr(g, ['orderId']),
      orderNumber: pickStr(g, ['orderNumber']),
      taskId: pickStr(g, ['taskId']) || null,
      orderItemId: pickStr(g, ['orderItemId']),
      garmentName: pickStr(g, ['garmentName'], 'Garment'),
      category: pickStr(g, ['category'], 'General'),
      serviceType: pickStr(g, ['serviceType']),
      careLevel: g.careLevel === 'premium' ? 'premium' : 'regular',
      sequenceNumber: pickNum(g, ['sequenceNumber'], idx + 1),
      minimumRequiredPhotos: minReq,
      uploadedPhotoCount,
      remainingPhotos,
      isComplete: pickBool(g, ['isComplete'], uploadedPhotoCount >= minReq),
      uploadedPhotos,
      damageObservations: Array.isArray(g.damageObservations)
        ? (g.damageObservations.map(String) as GarmentInspectionItem['damageObservations'])
        : [],
      conditionNotes: pickStr(g, ['conditionNotes']),
      inspectionStatus: (pickStr(g, ['inspectionStatus'], 'NOT_STARTED').toUpperCase() as GarmentInspectionItem['inspectionStatus']),
      exceptionDetails: g.exceptionDetails
        ? {
            isException: pickBool(asRecord(g.exceptionDetails), ['isException'], false),
            reason: pickStr(asRecord(g.exceptionDetails), ['reason']),
            approvedByAdminName: pickStr(asRecord(g.exceptionDetails), ['approvedByAdminName']),
            approvedAt: pickStr(asRecord(g.exceptionDetails), ['approvedAt']) || null,
          }
        : undefined,
      createdAt: pickStr(g, ['createdAt']) || undefined,
      updatedAt: pickStr(g, ['updatedAt']) || undefined,
    };
  });

  return {
    status: (pickStr(obj, ['status'], 'NOT_STARTED').toUpperCase() as PickupInspectionSummary['status']),
    totalGarments: pickNum(obj, ['totalGarments'], garments.length),
    initializedGarments: pickNum(obj, ['initializedGarments'], garments.length),
    completedGarments: pickNum(
      obj,
      ['completedGarments'],
      garments.filter((g) => g.isComplete).length,
    ),
    incompleteCount: pickNum(obj, ['incompleteCount'], rawIncomplete.length),
    totalUploadedPhotos: pickNum(
      obj,
      ['totalUploadedPhotos', 'totalPhotos'],
      garments.reduce((s, g) => s + g.uploadedPhotoCount, 0),
    ),
    minimumTotalPhotos: pickNum(obj, ['minimumTotalPhotos'], garments.length * 3),
    isReadyForPickupCompletion: pickBool(obj, ['isReadyForPickupCompletion'], false),
    customerConsentConfirmed: pickBool(obj, ['customerConsentConfirmed'], false),
    customerConsentAt: pickStr(obj, ['customerConsentAt']) || null,
    exceptionApproved: pickBool(obj, ['exceptionApproved'], false),
    exceptionReason: pickStr(obj, ['exceptionReason']),
    incompleteGarments: rawIncomplete.map((entry) => {
      const inc = asRecord(entry);
      return {
        garmentInstanceId: pickStr(inc, ['garmentInstanceId']),
        garmentName: pickStr(inc, ['garmentName'], 'Garment'),
        sequenceNumber: pickNum(inc, ['sequenceNumber'], 1),
        uploadedPhotoCount: pickNum(inc, ['uploadedPhotoCount'], 0),
        minimumRequiredPhotos: pickNum(inc, ['minimumRequiredPhotos'], 3),
        remainingPhotos: pickNum(inc, ['remainingPhotos'], 3),
      };
    }),
    garments,
  };
}

export function normalizeTask(raw: unknown): RiderTask {
  const obj = asRecord(raw);
  const orderObj = asRecord(obj.order);
  const customerObj = asRecord(obj.customer ?? orderObj.customer);
  const capsObj = asRecord(obj.capabilities ?? obj.permissions);

  const operationType = normalizeTaskOperation(
    pickStr(obj, ['operationType', 'taskType', 'type', 'actionType'], 'PICKUP'),
  );
  const items = normalizeItems(obj.items ?? orderObj.items);
  const itemCount =
    pickNum(obj, ['itemCount', 'totalItems'], 0) ||
    items.reduce((sum, item) => sum + item.quantity, 0);

  const derivedSummary =
    items.length > 0
      ? items.map((i) => `${i.quantity}x ${i.name}`).join(', ')
      : itemCount > 0
        ? `${itemCount} item(s)`
        : '';

  const address = normalizeAddress(
    obj.address ??
      (operationType === 'PICKUP'
        ? orderObj.pickupAddress ?? obj.pickupAddress
        : orderObj.deliveryAddress ?? obj.deliveryAddress),
  );

  return {
    id: pickStr(obj, ['id', '_id', 'taskId']),
    orderId: pickStr(obj, ['orderId', 'order_id'], pickStr(orderObj, ['id', '_id'])),
    orderCode: pickStr(
      obj,
      ['orderCode', 'orderNumber', 'displayOrderId', 'orderId'],
      pickStr(orderObj, ['orderCode', 'orderNumber', 'id']),
    ),
    operationType,
    orderOperationScope: obj.orderOperationScope
      ? normalizeOperationType(String(obj.orderOperationScope))
      : undefined,
    status: normalizeTaskStatus(pickStr(obj, ['status', 'taskStatus'], 'ASSIGNED')),
    scheduledDate: pickStr(obj, ['scheduledDate', 'date', 'slotDate']),
    scheduledSlot: pickStr(obj, ['scheduledSlot', 'slotTiming', 'slotLabel', 'timeSlot'], '—'),
    slotId: pickStr(obj, ['slotId']) || null,
    customer: {
      name: pickStr(customerObj, ['name', 'fullName'], pickStr(obj, ['customerName'], 'Customer')),
      phone: pickStr(customerObj, ['phone', 'mobile'], pickStr(obj, ['customerPhone'])),
      whatsappAuthorized: pickBool(
        customerObj,
        ['whatsappAuthorized', 'allowWhatsapp', 'canWhatsapp'],
        pickBool(obj, ['whatsappAuthorized', 'allowWhatsapp'], false),
      ),
      whatsappNumber:
        pickStr(customerObj, ['whatsappNumber', 'whatsappPhone']) ||
        pickStr(obj, ['whatsappNumber']) ||
        null,
    },
    address,
    instructions:
      pickStr(
        obj,
        [
          'instructions',
          operationType === 'PICKUP' ? 'pickupInstructions' : 'deliveryInstructions',
          'notes',
        ],
      ) || null,
    itemsSummary: pickStr(obj, ['itemsSummary', 'orderSummary', 'summary'], derivedSummary),
    items,
    itemCount,
    payment: normalizePaymentEligibility(obj, operationType),
    capabilities: {
      supportsProofPhoto: pickBool(
        capsObj,
        ['supportsProofPhoto', 'allowProofPhoto', 'canUploadProof'],
        pickBool(obj, ['supportsProofPhoto', 'allowProofPhoto'], false),
      ),
      requiresProofPhoto: pickBool(capsObj, ['requiresProofPhoto'], false),
      requiresGarmentInspection: pickBool(capsObj, ['requiresGarmentInspection'], false),
      supportsCustomerConfirmation: pickBool(
        capsObj,
        ['supportsCustomerConfirmation', 'allowCustomerConfirmation'],
        pickBool(obj, ['supportsCustomerConfirmation'], false),
      ),
      customerConfirmationLabel:
        pickStr(capsObj, ['customerConfirmationLabel']) || null,
      allowedActions: Array.isArray(capsObj.allowedActions)
        ? capsObj.allowedActions.map(String)
        : undefined,
    },
    pickupInspection: obj.pickupInspection
      ? normalizePickupInspection(obj.pickupInspection)
      : null,
    proofPhotoUrl: pickStr(obj, ['proofPhotoUrl', 'proofImageUrl']) || null,
    customerConfirmed: pickBool(obj, ['customerConfirmed'], false),
    updatedAt: pickStr(obj, ['updatedAt', 'modifiedAt', 'createdAt']),
    createdAt: pickStr(obj, ['createdAt']) || null,
  };
}

export function normalizeSlot(raw: unknown): SlotItem {
  const obj = asRecord(raw);
  const startTime = pickStr(obj, ['startTime', 'from']);
  const endTime = pickStr(obj, ['endTime', 'to']);
  const timingLabel = pickStr(
    obj,
    ['timingLabel', 'slotTiming', 'timeRange', 'label'],
    startTime && endTime ? `${startTime} - ${endTime}` : '—',
  );
  const rawStatus = pickStr(obj, ['status', 'slotStatus'], 'UPCOMING').toUpperCase();
  const status: SlotStatus =
    rawStatus === 'ACTIVE' || rawStatus === 'ONGOING' || rawStatus === 'IN_PROGRESS'
      ? 'ACTIVE'
      : rawStatus === 'COMPLETED' || rawStatus === 'DONE'
        ? 'COMPLETED'
        : rawStatus === 'CANCELLED' || rawStatus === 'CANCELED'
          ? 'CANCELLED'
          : 'UPCOMING';

  const totalAssignedTasks = pickNum(obj, ['totalAssignedTasks', 'totalTasks', 'assignedCount'], 0);
  const completedTasks = pickNum(obj, ['completedTasks', 'completedCount'], 0);
  const pendingTasks = pickNum(
    obj,
    ['pendingTasks', 'pendingCount'],
    Math.max(0, totalAssignedTasks - completedTasks),
  );

  return {
    id: pickStr(obj, ['id', '_id', 'slotId']),
    date: pickStr(obj, ['date', 'slotDate']),
    startTime,
    endTime,
    timingLabel,
    operationType: normalizeOperationType(
      pickStr(obj, ['operationType', 'type'], 'PICKUP'),
    ),
    totalAssignedTasks,
    pendingTasks,
    completedTasks,
    status,
    zoneName: pickStr(obj, ['zoneName', 'zone']) || null,
  };
}

export function normalizeDashboard(rawPayload: unknown): DashboardSummary {
  const root = asRecord(unwrapData(rawPayload));
  const shiftObj = asRecord(root.shift ?? root.currentShift);
  const metricsObj = asRecord(root.metrics ?? root.stats ?? root.summary ?? root);
  const rawShiftStatus = pickStr(
    shiftObj,
    ['status', 'shiftStatus'],
    pickStr(root, ['shiftStatus'], 'NOT_STARTED'),
  ).toUpperCase();

  const shiftStatus: ShiftStatus =
    rawShiftStatus === 'ACTIVE' || rawShiftStatus === 'STARTED' || rawShiftStatus === 'ON_SHIFT'
      ? 'ACTIVE'
      : rawShiftStatus === 'ENDED' || rawShiftStatus === 'COMPLETED'
        ? 'ENDED'
        : rawShiftStatus === 'UNAVAILABLE'
          ? 'UNAVAILABLE'
          : 'NOT_STARTED';

  const assignedSlotsRaw = Array.isArray(root.assignedSlots)
    ? root.assignedSlots
    : Array.isArray(root.slots)
      ? root.slots
      : [];

  const todaysTasksRaw = Array.isArray(root.todaysTasks)
    ? root.todaysTasks
    : Array.isArray(root.tasks)
      ? root.tasks
      : [];

  const assignedSlots = assignedSlotsRaw.map(normalizeSlot);
  const todaysTasks = todaysTasksRaw.map(normalizeTask);

  // Enforce backend eligibility rule: do not permit Start Shift without an eligible assignment unless backend allows it
  const backendCanStart = shiftObj.canStartShift ?? root.canStartShift;
  const hasActiveOrUpcomingSlot = assignedSlots.some((s) => s.status !== 'CANCELLED');
  const canStartShift =
    typeof backendCanStart === 'boolean'
      ? backendCanStart
      : shiftStatus !== 'ACTIVE' && (hasActiveOrUpcomingSlot || todaysTasks.length > 0);

  const backendCanEnd = shiftObj.canEndShift ?? root.canEndShift;
  const canEndShift =
    typeof backendCanEnd === 'boolean' ? backendCanEnd : shiftStatus === 'ACTIVE';

  return {
    currentDate: pickStr(root, ['currentDate', 'date'], new Date().toISOString()),
    shiftStatus,
    shiftStartedAt: pickStr(shiftObj, ['startedAt', 'shiftStartedAt']) || null,
    shiftEndedAt: pickStr(shiftObj, ['endedAt', 'shiftEndedAt']) || null,
    canStartShift,
    canEndShift,
    shiftEligibilityReason:
      pickStr(shiftObj, ['eligibilityReason', 'reason']) ||
      pickStr(root, ['shiftEligibilityReason']) ||
      (!canStartShift && shiftStatus !== 'ACTIVE'
        ? 'Shift can only be started when you have an eligible slot or task assignment.'
        : null),
    assignedSlots,
    metrics: {
      totalTasks: pickNum(metricsObj, ['totalTasks', 'total']),
      pendingPickups: pickNum(metricsObj, ['pendingPickups']),
      pendingDeliveries: pickNum(metricsObj, ['pendingDeliveries']),
      completedTasks: pickNum(metricsObj, ['completedTasks', 'completed']),
      failedTasks: pickNum(metricsObj, ['failedTasks', 'failed']),
      outstandingCollections: pickNum(metricsObj, ['outstandingCollections', 'outstandingAmount']),
    },
    todaysTasks,
  };
}

export function normalizePaginatedTasks(rawPayload: unknown): PaginatedResponse<RiderTask> {
  const unwrapped = unwrapData(rawPayload);
  const root = asRecord(unwrapped);
  const rawList = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(root.items)
      ? root.items
      : Array.isArray(root.tasks)
        ? root.tasks
        : Array.isArray(root.orders)
          ? root.orders
          : [];

  const metaObj = asRecord(root.pagination ?? root.meta ?? root);
  const page = pickNum(metaObj, ['page', 'currentPage'], 1);
  const limit = pickNum(metaObj, ['limit', 'pageSize', 'perPage'], 10);
  const totalItems = pickNum(metaObj, ['totalItems', 'total', 'totalCount'], rawList.length);
  const totalPages = Math.max(
    1,
    pickNum(metaObj, ['totalPages', 'pages'], Math.ceil(totalItems / Math.max(1, limit))),
  );

  return {
    items: rawList.map(normalizeTask),
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: pickBool(metaObj, ['hasNextPage', 'hasNext'], page < totalPages),
      hasPrevPage: pickBool(metaObj, ['hasPrevPage', 'hasPrev'], page > 1),
    },
  };
}

export function normalizeOrderDetail(rawPayload: unknown): OrderDetail {
  const root = asRecord(unwrapData(rawPayload));
  const obj = asRecord(root.order ?? root);
  const customerObj = asRecord(obj.customer);
  const operationType = normalizeOperationType(
    pickStr(obj, ['operationType', 'type'], 'PICKUP'),
  );
  const items = normalizeItems(obj.items);
  const tasksRaw = Array.isArray(obj.tasks)
    ? obj.tasks
    : Array.isArray(root.tasks)
      ? root.tasks
      : [];

  const totalAmount = pickNum(obj, ['totalAmount', 'amount', 'orderTotal'], 0);
  const payment = normalizePaymentEligibility(obj, operationType);

  return {
    id: pickStr(obj, ['id', '_id', 'orderId']),
    orderCode: pickStr(obj, ['orderCode', 'orderNumber', 'displayOrderId', 'id']),
    operationType,
    status: pickStr(obj, ['status', 'orderStatus'], 'ASSIGNED'),
    customer: {
      name: pickStr(customerObj, ['name', 'fullName'], pickStr(obj, ['customerName'], 'Customer')),
      phone: pickStr(customerObj, ['phone', 'mobile'], pickStr(obj, ['customerPhone'])),
      whatsappAuthorized: pickBool(customerObj, ['whatsappAuthorized', 'allowWhatsapp'], false),
      whatsappNumber: pickStr(customerObj, ['whatsappNumber']) || null,
    },
    pickupAddress: obj.pickupAddress ? normalizeAddress(obj.pickupAddress) : null,
    deliveryAddress: obj.deliveryAddress ? normalizeAddress(obj.deliveryAddress) : null,
    pickupInstructions: pickStr(obj, ['pickupInstructions']) || null,
    deliveryInstructions: pickStr(obj, ['deliveryInstructions']) || null,
    scheduledSlot: pickStr(obj, ['scheduledSlot', 'slotTiming']) || null,
    items,
    itemsSummary: pickStr(
      obj,
      ['itemsSummary', 'summary'],
      items.map((i) => `${i.quantity}x ${i.name}`).join(', '),
    ),
    totalAmount,
    amountDue: payment.amountDue,
    payment,
    tasks: tasksRaw.map(normalizeTask),
    createdAt: pickStr(obj, ['createdAt']) || null,
  };
}

export function normalizeRazorpayQr(rawPayload: unknown): RazorpayQrData {
  const root = asRecord(rawPayload);
  const obj = asRecord(unwrapData(rawPayload));
  const col = asRecord(obj.collection);
  const amountDue = pickNum(obj, ['amountDue', 'amount', 'payableAmount'], 0);
  const rawColStatus = pickStr(obj, ['collectionStatus'], pickStr(col, ['collectionStatus']));
  const rawStatus = pickStr(obj, ['status', 'paymentStatus'], rawColStatus || 'PENDING');

  return {
    orderId: pickStr(obj, ['orderId', 'orderCode']),
    taskId: pickStr(obj, ['taskId']),
    paymentReference: pickStr(obj, ['paymentReference', 'reference', 'qrId', 'id']),
    amountDue,
    currency: pickStr(obj, ['currency'], 'INR'),
    status: normalizePaymentStatus(rawStatus, amountDue),
    collectionStatus: rawColStatus || null,
    verificationStatus:
      pickStr(obj, ['verificationStatus'], pickStr(col, ['verificationStatus'])) || null,
    reusedExisting: pickBool(root, ['reusedExisting'], pickBool(obj, ['reusedExisting'], false)),
    qrImageUrl: pickStr(obj, ['qrImageUrl', 'imageUrl', 'qrCodeUrl']) || null,
    qrString: pickStr(obj, ['qrString', 'qrPayload', 'shortUrl', 'upiUri']) || null,
    expiresAt: pickStr(obj, ['expiresAt', 'closeBy', 'expiryTime']) || null,
    paidAt: pickStr(obj, ['paidAt']) || null,
    failureReason: pickStr(obj, ['failureReason', 'reason']) || null,
  };
}

export function normalizePaymentsOverview(rawPayload: unknown): PaymentsOverview {
  const obj = asRecord(unwrapData(rawPayload));
  const eligibleRaw = Array.isArray(obj.eligibleTasks) ? obj.eligibleTasks : [];
  const txRaw = Array.isArray(obj.transactions)
    ? obj.transactions
    : Array.isArray(obj.records)
      ? obj.records
      : [];

  const transactions: PaymentRecord[] = txRaw.map((entry, idx) => {
    const rec = asRecord(entry);
    const amount = pickNum(rec, ['amount', 'amountPaid'], 0);
    return {
      id: pickStr(rec, ['id', '_id'], `tx-${idx}`),
      orderId: pickStr(rec, ['orderId']),
      orderCode: pickStr(rec, ['orderCode', 'orderId']),
      taskId: pickStr(rec, ['taskId']),
      paymentReference: pickStr(rec, ['paymentReference', 'reference', 'transactionId'], '—'),
      method: normalizePaymentMethod(pickStr(rec, ['method', 'paymentMethod'], 'RAZORPAY_QR')) ?? 'RAZORPAY_QR',
      amount,
      status: normalizePaymentStatus(pickStr(rec, ['status'], 'PAID'), amount),
      paymentPurpose: pickStr(rec, ['paymentPurpose']) || null,
      verificationStatus: pickStr(rec, ['verificationStatus']) || null,
      reconciliationStatus: pickStr(rec, ['reconciliationStatus']) || null,
      collectedAt: pickStr(rec, ['collectedAt', 'paidAt', 'createdAt']) || null,
      customerName: pickStr(rec, ['customerName']) || null,
    };
  });

  return {
    outstandingTotal: pickNum(obj, ['outstandingTotal', 'outstandingCollections'], 0),
    collectedTodayTotal: pickNum(obj, ['collectedTodayTotal', 'collectedToday'], 0),
    eligibleTasks: eligibleRaw.map(normalizeTask),
    transactions,
  };
}

export function normalizeNotifications(rawPayload: unknown): {
  items: RiderNotification[];
  unreadCount: number;
} {
  const unwrapped = unwrapData(rawPayload);
  const root = asRecord(unwrapped);
  const list = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(root.items)
      ? root.items
      : Array.isArray(root.notifications)
        ? root.notifications
        : [];

  const items: RiderNotification[] = list.map((entry, idx) => {
    const obj = asRecord(entry);
    const rawCat = pickStr(obj, ['category', 'type'], 'GENERAL').toUpperCase();
    const category: NotificationCategory =
      rawCat.includes('ASSIGN') && !rawCat.includes('RE')
        ? 'ASSIGNMENT'
        : rawCat.includes('REASSIGN')
          ? 'REASSIGNMENT'
          : rawCat.includes('SLOT')
            ? 'SLOT_CHANGE'
            : rawCat.includes('CANCEL')
              ? 'CANCELLATION'
              : rawCat.includes('PAY')
                ? 'PAYMENT'
                : rawCat.includes('SHIFT')
                  ? 'SHIFT_REMINDER'
                  : 'GENERAL';

    return {
      id: pickStr(obj, ['id', '_id'], `notif-${idx}`),
      title: pickStr(obj, ['title'], 'Notification'),
      message: pickStr(obj, ['message', 'body', 'description']),
      category,
      isRead: pickBool(obj, ['isRead', 'read'], false),
      createdAt: pickStr(obj, ['createdAt', 'timestamp'], new Date().toISOString()),
      taskId: pickStr(obj, ['taskId']) || null,
      orderId: pickStr(obj, ['orderId']) || null,
      slotId: pickStr(obj, ['slotId']) || null,
    };
  });

  const unreadCount = pickNum(
    root,
    ['unreadCount'],
    items.filter((n) => !n.isRead).length,
  );

  return { items, unreadCount };
}

export function normalizeSupportInfo(rawPayload: unknown): SupportInfo {
  const obj = asRecord(unwrapData(rawPayload));
  return {
    dispatchPhone: pickStr(obj, ['dispatchPhone', 'phone', 'helpline']) || null,
    supportEmail: pickStr(obj, ['supportEmail', 'email']) || null,
    whatsappSupportUrl: pickStr(obj, ['whatsappSupportUrl', 'whatsappUrl']) || null,
    operatingHours: pickStr(obj, ['operatingHours', 'hours']) || null,
  };
}

export function normalizeSupportTickets(rawPayload: unknown): SupportTicket[] {
  const unwrapped = unwrapData(rawPayload);
  const root = asRecord(unwrapped);
  const list = Array.isArray(unwrapped)
    ? unwrapped
    : Array.isArray(root.tickets)
      ? root.tickets
      : Array.isArray(root.items)
        ? root.items
        : [];

  return list.map((entry, idx) => {
    const obj = asRecord(entry);
    const rawStatus = pickStr(obj, ['status'], 'OPEN').toUpperCase();
    const status: SupportTicket['status'] =
      rawStatus === 'IN_PROGRESS'
        ? 'IN_PROGRESS'
        : rawStatus === 'RESOLVED'
          ? 'RESOLVED'
          : rawStatus === 'CLOSED'
            ? 'CLOSED'
            : 'OPEN';

    return {
      id: pickStr(obj, ['id', '_id', 'ticketId'], `ticket-${idx}`),
      subject: pickStr(obj, ['subject'], 'Support Request'),
      category: pickStr(obj, ['category'], 'OTHER'),
      orderId: pickStr(obj, ['orderId']) || null,
      message: pickStr(obj, ['message', 'description']),
      status,
      createdAt: pickStr(obj, ['createdAt'], new Date().toISOString()),
    };
  });
}

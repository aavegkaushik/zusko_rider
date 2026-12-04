import type { TaskStatus } from '../../types/rider';

export interface WorkflowStepMeta {
  status: TaskStatus;
  label: string;
}

export interface NextTaskAction {
  targetStatus: TaskStatus;
  label: string;
  requiresConfirm: boolean;
  confirmTitle?: string;
  confirmDescription?: string;
}

const PICKUP_STEPS: WorkflowStepMeta[] = [
  { status: 'ASSIGNED', label: 'Assigned' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'ON_THE_WAY', label: 'On the Way' },
  { status: 'ARRIVED', label: 'Arrived' },
  { status: 'PICKED_UP', label: 'Picked Up' },
];

const DELIVERY_STEPS: WorkflowStepMeta[] = [
  { status: 'ASSIGNED', label: 'Assigned' },
  { status: 'ACCEPTED', label: 'Accepted' },
  { status: 'ON_THE_WAY', label: 'On the Way' },
  { status: 'ARRIVED', label: 'Arrived' },
  { status: 'DELIVERED', label: 'Delivered' },
];

const PICKUP_NEXT_ACTION: Partial<Record<TaskStatus, NextTaskAction>> = {
  ASSIGNED: {
    targetStatus: 'ACCEPTED',
    label: 'Accept Pickup',
    requiresConfirm: false,
  },
  ACCEPTED: {
    targetStatus: 'ON_THE_WAY',
    label: 'Start Pickup',
    requiresConfirm: false,
  },
  ON_THE_WAY: {
    targetStatus: 'ARRIVED',
    label: 'Arrived',
    requiresConfirm: false,
  },
  ARRIVED: {
    targetStatus: 'PICKED_UP',
    label: 'Confirm Pickup',
    requiresConfirm: true,
    confirmTitle: 'Confirm Order Pickup',
    confirmDescription:
      'Confirm that all garments/items have been verified and collected from the customer.',
  },
};

const DELIVERY_NEXT_ACTION: Partial<Record<TaskStatus, NextTaskAction>> = {
  ASSIGNED: {
    targetStatus: 'ACCEPTED',
    label: 'Accept Delivery',
    requiresConfirm: false,
  },
  ACCEPTED: {
    targetStatus: 'ON_THE_WAY',
    label: 'Start Delivery',
    requiresConfirm: false,
  },
  ON_THE_WAY: {
    targetStatus: 'ARRIVED',
    label: 'Arrived',
    requiresConfirm: false,
  },
  ARRIVED: {
    targetStatus: 'DELIVERED',
    label: 'Confirm Delivery',
    requiresConfirm: true,
    confirmTitle: 'Confirm Order Delivery',
    confirmDescription:
      'Confirm that this order has been handed over to the customer and any due payment is settled.',
  },
};

export function getWorkflowSteps(operationType: 'PICKUP' | 'DELIVERY'): WorkflowStepMeta[] {
  return operationType === 'PICKUP' ? PICKUP_STEPS : DELIVERY_STEPS;
}

export function getNextTaskAction(
  operationType: 'PICKUP' | 'DELIVERY',
  currentStatus: TaskStatus,
  allowedActions?: string[],
): NextTaskAction | null {
  const map = operationType === 'PICKUP' ? PICKUP_NEXT_ACTION : DELIVERY_NEXT_ACTION;
  const candidate = map[currentStatus] || null;
  if (!candidate) return null;

  if (allowedActions && allowedActions.length > 0) {
    const allowedUpper = allowedActions.map((a) => a.toUpperCase());
    const matchesStatus = allowedUpper.includes(candidate.targetStatus);
    const matchesLabel = allowedUpper.includes(candidate.label.toUpperCase());
    if (!matchesStatus && !matchesLabel) {
      return null;
    }
  }

  return candidate;
}

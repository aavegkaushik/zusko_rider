import type {
  OperationType,
  PaymentStatus,
  ShiftStatus,
  SlotStatus,
  TaskStatus,
} from '../../types/rider';

type BadgeTone = 'yellow' | 'black' | 'green' | 'blue' | 'amber' | 'red' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  yellow: 'bg-[#FFD700] text-[#0A0A0A] border-[#EBC600]',
  black: 'bg-[#0A0A0A] text-white border-[#0A0A0A]',
  green: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  blue: 'bg-sky-50 text-sky-800 border-sky-200',
  amber: 'bg-amber-50 text-amber-800 border-amber-200',
  red: 'bg-red-50 text-red-700 border-red-200',
  neutral: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: string;
  tone?: BadgeTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-semibold tracking-wide whitespace-nowrap ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

const OPERATION_TONES: Record<OperationType, { label: string; tone: BadgeTone }> = {
  PICKUP: { label: 'Pickup', tone: 'yellow' },
  DELIVERY: { label: 'Delivery', tone: 'black' },
  BOTH: { label: 'Pickup & Delivery', tone: 'blue' },
};

export function OperationBadge({ type }: { type: OperationType }) {
  const cfg = OPERATION_TONES[type] || OPERATION_TONES.PICKUP;
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>;
}

const TASK_STATUS_META: Record<TaskStatus, { label: string; tone: BadgeTone }> = {
  ASSIGNED: { label: 'Assigned', tone: 'neutral' },
  ACCEPTED: { label: 'Accepted', tone: 'blue' },
  ON_THE_WAY: { label: 'On the Way', tone: 'amber' },
  ARRIVED: { label: 'Arrived', tone: 'yellow' },
  PICKED_UP: { label: 'Picked Up', tone: 'green' },
  DELIVERED: { label: 'Delivered', tone: 'green' },
  CANCELLED: { label: 'Cancelled', tone: 'red' },
  FAILED: { label: 'Failed', tone: 'red' },
};

export function TaskStatusBadge({ status }: { status: TaskStatus }) {
  const meta = TASK_STATUS_META[status] || TASK_STATUS_META.ASSIGNED;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: 'Payment Pending', tone: 'amber' },
  PROCESSING: { label: 'Processing', tone: 'blue' },
  PAID: { label: 'Paid', tone: 'green' },
  FAILED: { label: 'Payment Failed', tone: 'red' },
  EXPIRED: { label: 'QR Expired', tone: 'red' },
  NOT_REQUIRED: { label: 'Prepaid / Settled', tone: 'neutral' },
};

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const meta = PAYMENT_STATUS_META[status] || PAYMENT_STATUS_META.PENDING;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

const SHIFT_STATUS_META: Record<ShiftStatus, { label: string; tone: BadgeTone }> = {
  ACTIVE: { label: 'Shift Active', tone: 'green' },
  NOT_STARTED: { label: 'Not Started', tone: 'amber' },
  ENDED: { label: 'Shift Ended', tone: 'neutral' },
  UNAVAILABLE: { label: 'Unavailable', tone: 'red' },
};

export function ShiftStatusBadge({ status }: { status: ShiftStatus }) {
  const meta = SHIFT_STATUS_META[status] || SHIFT_STATUS_META.NOT_STARTED;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

const SLOT_STATUS_META: Record<SlotStatus, { label: string; tone: BadgeTone }> = {
  UPCOMING: { label: 'Upcoming', tone: 'blue' },
  ACTIVE: { label: 'Active', tone: 'green' },
  COMPLETED: { label: 'Completed', tone: 'neutral' },
  CANCELLED: { label: 'Cancelled', tone: 'red' },
};

export function SlotStatusBadge({ status }: { status: SlotStatus }) {
  const meta = SLOT_STATUS_META[status] || SLOT_STATUS_META.UPCOMING;
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

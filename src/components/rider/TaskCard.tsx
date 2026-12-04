import { ArrowRight, Clock, MapPin, Phone, User } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { RiderTask } from '../../types/rider';
import { formatCurrency } from '../../utils/format';
import { buildTelUrl } from '../../utils/navigation';
import { OperationBadge, PaymentStatusBadge, TaskStatusBadge } from '../ui/Badge';

interface TaskCardProps {
  task: RiderTask;
  compact?: boolean;
}

export function TaskCard({ task, compact = false }: TaskCardProps) {
  const telUrl = buildTelUrl(task.customer.phone);

  return (
    <article className="rounded-2xl border border-neutral-200 bg-white p-4 shadow-xs transition-colors hover:border-neutral-300">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm font-bold text-[#0A0A0A]">
            #{task.orderCode}
          </span>
          <OperationBadge type={task.operationType} />
          <TaskStatusBadge status={task.status} />
        </div>
        <PaymentStatusBadge status={task.payment.paymentStatus} />
      </div>

      <div className="mt-3 space-y-2 text-sm text-neutral-700">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-medium text-[#0A0A0A]">
            <User className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
            <span>{task.customer.name}</span>
          </div>
          {task.customer.phone && (
            <div className="flex items-center gap-1.5 text-xs">
              <Phone className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
              {telUrl ? (
                <a
                  href={telUrl}
                  className="font-semibold text-[#0A0A0A] underline decoration-[#FFD700] decoration-2 underline-offset-2"
                >
                  {task.customer.phone}
                </a>
              ) : (
                <span>{task.customer.phone}</span>
              )}
            </div>
          )}
        </div>

        <div className="flex items-start gap-2 text-xs text-neutral-600 sm:text-sm">
          <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
          <span className={compact ? 'line-clamp-2' : ''}>
            {task.address.fullAddress || 'Address pending'}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-neutral-600">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
            <span>Slot: {task.scheduledSlot}</span>
          </span>

          {task.payment.amountDue > 0 && task.payment.paymentStatus !== 'PAID' && (
            <span className="rounded-lg bg-[#FFD700]/25 px-2.5 py-1 font-bold text-[#0A0A0A]">
              Due: {formatCurrency(task.payment.amountDue, task.payment.currency)}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-neutral-100 pt-3">
        <Link
          to={`/orders/${encodeURIComponent(task.orderId)}`}
          className="text-xs font-semibold text-neutral-600 hover:text-[#0A0A0A]"
        >
          Order Details
        </Link>
        <Link
          to={`/tasks/${encodeURIComponent(task.id)}`}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#0A0A0A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
        >
          <span>Open {task.operationType === 'PICKUP' ? 'Pickup' : 'Delivery'}</span>
          <ArrowRight className="h-3.5 w-3.5 text-[#FFD700]" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

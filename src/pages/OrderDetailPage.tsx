import { ArrowLeft, ArrowRight, Clock, FileText, MapPin, Package } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CustomerActionsBar } from '../components/rider/CustomerActionsBar';
import { PaymentSection } from '../components/rider/PaymentSection';
import { OperationBadge, PaymentStatusBadge, TaskStatusBadge } from '../components/ui/Badge';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';
import { useSocketEvent, useSocketReconnect } from '../contexts/SocketContext';
import { normalizeApiError } from '../services/httpClient';
import { riderService } from '../services/riderService';
import type { OrderDetail } from '../types/rider';
import { formatCurrency } from '../utils/format';

export default function OrderDetailPage() {
  const { orderId = '' } = useParams();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadOrder = useCallback(
    async (opts?: { signal?: AbortSignal; silent?: boolean }) => {
      if (!orderId) return;
      if (!opts?.silent) setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await riderService.getOrderDetail(orderId, opts?.signal);
        setOrder(res);
      } catch (error) {
        const parsed = normalizeApiError(error);
        if (!parsed.isCancelled) {
          setErrorMsg(parsed.message);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [orderId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadOrder({ signal: controller.signal });
    return () => controller.abort();
  }, [loadOrder]);

  const silentRefresh = useCallback(() => {
    void loadOrder({ silent: true });
  }, [loadOrder]);

  useSocketEvent('reassignment', silentRefresh);
  useSocketEvent('taskCancellation', silentRefresh);
  useSocketEvent('paymentVerified', silentRefresh);
  useSocketReconnect(silentRefresh);

  if (isLoading && !order) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-44 w-full rounded-2xl" />
        <Skeleton className="h-36 w-full rounded-2xl" />
      </div>
    );
  }

  if (errorMsg && !order) {
    return (
      <div className="space-y-4">
        <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold">
          <ArrowLeft className="h-4 w-4" />
          Back to Orders
        </Link>
        <ErrorBanner message={errorMsg} onRetry={() => void loadOrder()} />
      </div>
    );
  }

  if (!order) return null;

  const primaryAddress =
    order.operationType === 'DELIVERY'
      ? order.deliveryAddress || order.pickupAddress
      : order.pickupAddress || order.deliveryAddress;

  const primaryTaskId = order.tasks[0]?.id || order.id;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0A0A0A] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Orders</span>
        </Link>
        <OperationBadge type={order.operationType} />
      </div>

      <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-neutral-500">
              Order ID
            </p>
            <h1 className="font-mono text-2xl font-extrabold text-[#0A0A0A]">
              #{order.orderCode}
            </h1>
          </div>
          <div className="text-right">
            <PaymentStatusBadge status={order.payment.paymentStatus} />
            <p className="mt-1 text-xs text-neutral-500">
              Order Total: {formatCurrency(order.totalAmount, order.payment.currency)}
            </p>
          </div>
        </div>

        <div className="grid gap-3 border-t border-neutral-100 pt-3 sm:grid-cols-2">
          <div>
            <p className="text-xs font-bold uppercase text-neutral-500">Customer</p>
            <p className="mt-1 text-sm font-bold text-[#0A0A0A]">{order.customer.name}</p>
            <p className="text-xs text-neutral-600">{order.customer.phone || '—'}</p>
          </div>
          {order.scheduledSlot && (
            <div>
              <p className="text-xs font-bold uppercase text-neutral-500">Scheduled Slot</p>
              <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-[#0A0A0A]">
                <Clock className="h-4 w-4 text-neutral-500" />
                <span>{order.scheduledSlot}</span>
              </p>
            </div>
          )}
        </div>

        {primaryAddress && (
          <div className="space-y-3 border-t border-neutral-100 pt-3">
            <div className="flex items-start gap-2 text-sm text-neutral-700">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" />
              <span>{primaryAddress.fullAddress}</span>
            </div>
            <CustomerActionsBar
              customer={order.customer}
              address={primaryAddress}
              orderCode={order.orderCode}
            />
          </div>
        )}
      </section>

      {/* Instructions & Items */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-[#0A0A0A]" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            Order Summary
          </h2>
        </div>

        {order.items.length > 0 ? (
          <ul className="divide-y divide-neutral-100 text-sm">
            {order.items.map((item, idx) => (
              <li key={item.id || idx} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-medium text-[#0A0A0A]">{item.name}</p>
                  {item.serviceType && (
                    <p className="text-xs text-neutral-500">{item.serviceType}</p>
                  )}
                </div>
                <span className="rounded-lg bg-[#F5F5F5] px-2.5 py-1 font-mono text-xs font-bold text-[#0A0A0A]">
                  x{item.quantity}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-neutral-700">{order.itemsSummary || 'No item details provided.'}</p>
        )}

        {(order.pickupInstructions || order.deliveryInstructions) && (
          <div className="space-y-2 border-t border-neutral-100 pt-3 text-xs">
            {order.pickupInstructions && (
              <div className="flex items-start gap-2 rounded-xl bg-[#F5F5F5] p-3">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600" />
                <div>
                  <span className="font-bold text-[#0A0A0A]">Pickup Note: </span>
                  <span className="text-neutral-700">{order.pickupInstructions}</span>
                </div>
              </div>
            )}
            {order.deliveryInstructions && (
              <div className="flex items-start gap-2 rounded-xl bg-[#F5F5F5] p-3">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-neutral-600" />
                <div>
                  <span className="font-bold text-[#0A0A0A]">Delivery Note: </span>
                  <span className="text-neutral-700">{order.deliveryInstructions}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Payment & Eligibility */}
      <PaymentSection
        taskId={primaryTaskId}
        orderId={order.id}
        orderCode={order.orderCode}
        payment={order.payment}
        onPaymentUpdated={silentRefresh}
      />

      {/* Individual Operational Tasks (Strict Separation for Pickup vs Delivery) */}
      {order.tasks.length > 0 && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            Assigned Operational Tasks
          </h2>
          <div className="space-y-2.5">
            {order.tasks.map((task) => (
              <div
                key={task.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 p-3.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <OperationBadge type={task.operationType} />
                  <TaskStatusBadge status={task.status} />
                  <span className="text-xs text-neutral-500">{task.scheduledSlot}</span>
                </div>
                <Link
                  to={`/tasks/${encodeURIComponent(task.id)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0A0A0A] px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
                >
                  <span>
                    Open {task.operationType === 'PICKUP' ? 'Pickup' : 'Delivery'} Task
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-[#FFD700]" />
                </Link>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

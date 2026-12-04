import { ArrowLeft, CheckCircle2, Clock, FileText, MapPin, Package } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CustomerActionsBar } from '../components/rider/CustomerActionsBar';
import { GarmentInspectionSection } from '../components/rider/GarmentInspectionSection';
import { PaymentSection } from '../components/rider/PaymentSection';
import { ProofUploadPanel } from '../components/rider/ProofUploadPanel';
import { TaskWorkflowStepper } from '../components/rider/TaskWorkflowStepper';
import { getNextTaskAction, type NextTaskAction } from '../components/rider/taskWorkflowConfig';
import { OperationBadge, TaskStatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';
import { useSocketEvent, useSocketReconnect } from '../contexts/SocketContext';
import { useToast } from '../contexts/ToastContext';
import { normalizeApiError } from '../services/httpClient';
import { riderService } from '../services/riderService';
import type { RiderTask } from '../types/rider';

export default function TaskDetailPage() {
  const { taskId = '' } = useParams();
  const { showToast } = useToast();
  const [task, setTask] = useState<RiderTask | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [customerConfirmed, setCustomerConfirmed] = useState(false);
  const [pendingConfirmAction, setPendingConfirmAction] = useState<NextTaskAction | null>(null);

  const loadTask = useCallback(
    async (opts?: { signal?: AbortSignal; silent?: boolean }) => {
      if (!taskId) return;
      if (!opts?.silent) setIsLoading(true);
      setErrorMsg(null);
      try {
        const fetched = await riderService.getTaskDetail(taskId, opts?.signal);
        setTask(fetched);
        setCustomerConfirmed(Boolean(fetched.customerConfirmed));
      } catch (error) {
        const parsed = normalizeApiError(error);
        if (!parsed.isCancelled) {
          setErrorMsg(parsed.message);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [taskId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadTask({ signal: controller.signal });
    return () => controller.abort();
  }, [loadTask]);

  const silentRefresh = useCallback(() => {
    void loadTask({ silent: true });
  }, [loadTask]);

  useSocketEvent('reassignment', silentRefresh);
  useSocketEvent('taskCancellation', silentRefresh);
  useSocketEvent('paymentVerified', silentRefresh);
  useSocketEvent('inspectionUpdate', silentRefresh);
  useSocketReconnect(silentRefresh);

  const executeTransition = async (action: NextTaskAction) => {
    if (!task) return;
    setIsMutating(true);
    try {
      const updated =
        action.targetStatus === 'PICKED_UP'
          ? await riderService.completePickup(task.id, {
              customerConfirmed: task.capabilities.supportsCustomerConfirmation
                ? customerConfirmed
                : undefined,
              proofPhotoUrl: task.proofPhotoUrl || undefined,
            })
          : await riderService.transitionTaskStatus(task.id, {
              status: action.targetStatus,
              customerConfirmed: task.capabilities.supportsCustomerConfirmation
                ? customerConfirmed
                : undefined,
              proofPhotoUrl: task.proofPhotoUrl || undefined,
            });
      setTask(updated);
      setPendingConfirmAction(null);
      showToast({
        variant: 'success',
        title: `${action.label} completed`,
        description: `Order #${updated.orderCode} updated.`,
      });
    } catch (error) {
      setPendingConfirmAction(null);
      void silentRefresh();
      showToast({
        variant: 'error',
        title: 'Status update failed',
        description: normalizeApiError(error).message,
      });
    } finally {
      setIsMutating(false);
    }
  };

  if (isLoading && !task) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-36" />
        <Skeleton className="h-24 w-full rounded-2xl" />
        <Skeleton className="h-44 w-full rounded-2xl" />
      </div>
    );
  }

  if (errorMsg && !task) {
    return (
      <div className="space-y-4">
        <Link to="/orders" className="inline-flex items-center gap-1.5 text-sm font-semibold">
          <ArrowLeft className="h-4 w-4" />
          Back to Orders
        </Link>
        <ErrorBanner message={errorMsg} onRetry={() => void loadTask()} />
      </div>
    );
  }

  if (!task) return null;

  const isPickup = task.operationType === 'PICKUP';
  const nextAction = getNextTaskAction(
    task.operationType,
    task.status,
    task.capabilities.allowedActions,
  );
  const isCompleted = task.status === 'PICKED_UP' || task.status === 'DELIVERED';
  const isProofMissingForCompletion =
    nextAction &&
    (nextAction.targetStatus === 'PICKED_UP' || nextAction.targetStatus === 'DELIVERED') &&
    task.capabilities.requiresProofPhoto &&
    !task.proofPhotoUrl;
  const requiresGarmentInspection =
    isPickup &&
    (Boolean(task.capabilities.requiresGarmentInspection) || Boolean(task.pickupInspection));
  const isGarmentInspectionLocked = Boolean(
    requiresGarmentInspection &&
      nextAction?.targetStatus === 'PICKED_UP' &&
      !task.pickupInspection?.isReadyForPickupCompletion,
  );
  const isPaymentSettled =
    task.payment.paymentStatus === 'PAID' || task.payment.paymentStatus === 'NOT_REQUIRED';
  const isCopPaymentLocked = Boolean(
    isPickup &&
      task.payment.isCop &&
      nextAction?.targetStatus === 'PICKED_UP' &&
      !isPaymentSettled &&
      (task.payment.amountDue > 0 || task.payment.collectionEligible),
  );

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/orders"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0A0A0A] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>All Tasks</span>
        </Link>

        <div className="flex items-center gap-2">
          <OperationBadge type={task.operationType} />
          <TaskStatusBadge status={task.status} />
        </div>
      </div>

      {/* Stepper strictly scoped to PICKUP or DELIVERY */}
      <TaskWorkflowStepper operationType={task.operationType} currentStatus={task.status} />

      {/* Customer & Address */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-neutral-500">
              {isPickup ? 'Pickup Task' : 'Delivery Task'}
            </p>
            <h1 className="font-mono text-2xl font-extrabold text-[#0A0A0A]">
              #{task.orderCode}
            </h1>
          </div>
          <div className="inline-flex items-center gap-1.5 rounded-xl bg-[#F5F5F5] px-3 py-1.5 text-xs font-semibold text-[#0A0A0A]">
            <Clock className="h-3.5 w-3.5 text-neutral-600" aria-hidden="true" />
            <span>{task.scheduledSlot}</span>
          </div>
        </div>

        <div className="border-t border-neutral-100 pt-3 space-y-2">
          <p className="text-sm font-bold text-[#0A0A0A]">{task.customer.name}</p>
          <div className="flex items-start gap-2 text-sm text-neutral-700">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
            <span>{task.address.fullAddress || 'Address pending'}</span>
          </div>
        </div>

        <CustomerActionsBar
          customer={task.customer}
          address={task.address}
          orderCode={task.orderCode}
        />
      </section>

      {/* Item Summary & Operational Instructions */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Package className="h-4 w-4 text-[#0A0A0A]" aria-hidden="true" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            {isPickup ? 'Item Summary' : 'Order Summary'}
          </h2>
        </div>

        {task.items.length > 0 ? (
          <ul className="divide-y divide-neutral-100 text-sm">
            {task.items.map((item, idx) => (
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
          <p className="text-sm text-neutral-700">
            {task.itemsSummary || 'Garments / order details synced from dispatch.'}
          </p>
        )}

        {task.instructions && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <FileText className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div>
              <span className="font-bold">
                {isPickup ? 'Pickup Instructions: ' : 'Delivery Instructions: '}
              </span>
              <span>{task.instructions}</span>
            </div>
          </div>
        )}
      </section>

      {/* Mandatory Garment-Wise Pickup Photography & Inspection */}
      {isPickup && task.pickupInspection && (
        <GarmentInspectionSection
          taskId={task.id}
          inspection={task.pickupInspection}
          locked={isCompleted || task.status === 'CANCELLED' || task.status === 'FAILED'}
          onInspectionUpdated={(nextInspection) =>
            setTask((prev) => (prev ? { ...prev, pickupInspection: nextInspection } : prev))
          }
        />
      )}

      {/* Payment & COP / Razorpay QR Section */}
      <PaymentSection
        taskId={task.id}
        orderId={task.orderId}
        orderCode={task.orderCode}
        operationType={task.operationType}
        customerName={task.customer.name}
        customerPhone={task.customer.phone}
        pickupAddress={task.address.fullAddress}
        payment={task.payment}
        onPaymentUpdated={silentRefresh}
      />

      {/* Proof Photo & Customer Confirmation (only rendered when backend supports) */}
      <ProofUploadPanel
        taskId={task.id}
        capabilities={task.capabilities}
        existingProofUrl={task.proofPhotoUrl}
        customerConfirmed={customerConfirmed}
        onCustomerConfirmedChange={setCustomerConfirmed}
        onProofUploaded={(url) =>
          setTask((prev) => (prev ? { ...prev, proofPhotoUrl: url } : prev))
        }
        disabled={isCompleted || task.status === 'CANCELLED' || task.status === 'FAILED'}
      />

      {/* Sticky One-Handed Primary Operational Action Bar */}
      {nextAction && (
        <div className="fixed inset-x-0 bottom-14 z-20 border-t border-neutral-200 bg-white/95 p-3 backdrop-blur-xs lg:static lg:rounded-2xl lg:border lg:p-4">
          {isGarmentInspectionLocked && (
            <p className="mb-2 text-center text-xs font-semibold text-red-700">
              Upload the required photos for every garment before completing pickup. (
              {task.pickupInspection?.completedGarments || 0}/
              {task.pickupInspection?.totalGarments || 0} garments ready)
            </p>
          )}
          {!isGarmentInspectionLocked && isCopPaymentLocked && (
            <p className="mb-2 text-center text-xs font-semibold text-amber-800">
              Collect Payment to Continue — Verify Razorpay QR or Cash collection above before confirming pickup.
            </p>
          )}
          {!isGarmentInspectionLocked && !isCopPaymentLocked && isProofMissingForCompletion && (
            <p className="mb-2 text-center text-xs font-medium text-red-600">
              Upload a required proof photo above before completing this task.
            </p>
          )}
          <Button
            variant="primary"
            size="lg"
            fullWidth
            isLoading={isMutating}
            disabled={Boolean(
              isGarmentInspectionLocked || isCopPaymentLocked || isProofMissingForCompletion,
            )}
            onClick={() => {
              if (nextAction.requiresConfirm) {
                setPendingConfirmAction(nextAction);
              } else {
                void executeTransition(nextAction);
              }
            }}
          >
            {isGarmentInspectionLocked
              ? 'Upload Garment Photos to Continue'
              : isCopPaymentLocked
                ? 'Collect Payment to Continue'
                : nextAction.label}
          </Button>
        </div>
      )}

      {isCompleted && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>
            {isPickup ? 'Pickup completed.' : 'Delivery completed.'} Great work!
          </span>
        </div>
      )}

      <ConfirmDialog
        open={pendingConfirmAction !== null}
        title={pendingConfirmAction?.confirmTitle || 'Confirm Action'}
        description={pendingConfirmAction?.confirmDescription || ''}
        confirmLabel={pendingConfirmAction?.label || 'Confirm'}
        confirmVariant="primary"
        isLoading={isMutating}
        onConfirm={() => {
          if (pendingConfirmAction) {
            void executeTransition(pendingConfirmAction);
          }
        }}
        onCancel={() => setPendingConfirmAction(null)}
      />
    </div>
  );
}

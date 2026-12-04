import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  PackageCheck,
  Play,
  RefreshCw,
  Square,
  Truck,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { TaskCard } from '../components/rider/TaskCard';
import { OperationBadge, ShiftStatusBadge, SlotStatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { CardSkeleton, Skeleton } from '../components/ui/Skeleton';
import { useAuth } from '../contexts/AuthContext';
import { useSocketEvent, useSocketReconnect } from '../contexts/SocketContext';
import { useToast } from '../contexts/ToastContext';
import { normalizeApiError } from '../services/httpClient';
import { riderService } from '../services/riderService';
import type { DashboardSummary } from '../types/rider';
import { formatCurrency, formatDate, getInitials } from '../utils/format';

export default function DashboardPage() {
  const navigate = useNavigate();
  const { rider } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shiftDialog, setShiftDialog] = useState<'start' | 'end' | null>(null);
  const [isShiftSubmitting, setIsShiftSubmitting] = useState(false);

  const loadDashboard = useCallback(async (opts?: { silent?: boolean; signal?: AbortSignal }) => {
    if (!opts?.silent) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMsg(null);

    try {
      const summary = await riderService.getDashboard({
        signal: opts?.signal,
        bypassCache: Boolean(opts?.silent),
      });
      setData(summary);
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (!parsed.isCancelled) {
        setErrorMsg(parsed.message);
      }
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadDashboard({ signal: controller.signal });
    return () => controller.abort();
  }, [loadDashboard]);

  const silentRefresh = useCallback(() => {
    void loadDashboard({ silent: true });
  }, [loadDashboard]);

  useSocketEvent('newAssignment', silentRefresh);
  useSocketEvent('slotUpdate', silentRefresh);
  useSocketEvent('reassignment', silentRefresh);
  useSocketEvent('taskCancellation', silentRefresh);
  useSocketEvent('paymentVerified', silentRefresh);
  useSocketEvent('shiftUpdate', silentRefresh);
  useSocketReconnect(silentRefresh);

  const handleShiftConfirm = async () => {
    if (!shiftDialog) return;
    setIsShiftSubmitting(true);
    try {
      const updated =
        shiftDialog === 'start'
          ? await riderService.startShift()
          : await riderService.endShift();
      setData(updated);
      showToast({
        variant: 'success',
        title: shiftDialog === 'start' ? 'Shift started' : 'Shift ended',
        description:
          shiftDialog === 'start'
            ? 'You are now live for assigned pickup and delivery tasks.'
            : 'Your shift summary has been recorded.',
      });
      setShiftDialog(null);
    } catch (error) {
      showToast({
        variant: 'error',
        title: shiftDialog === 'start' ? 'Cannot start shift' : 'Cannot end shift',
        description: normalizeApiError(error).message,
      });
    } finally {
      setIsShiftSubmitting(false);
    }
  };

  if (isLoading && !data) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-28 w-full rounded-2xl" />
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Rider Identity & Shift Control Header */}
      <section className="rounded-2xl bg-[#0A0A0A] p-4 text-white shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3.5">
            {rider?.avatarUrl ? (
              <img
                src={rider.avatarUrl}
                alt={rider.name}
                className="h-14 w-14 rounded-2xl object-cover border-2 border-[#FFD700]"
              />
            ) : (
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#FFD700] text-lg font-black text-[#0A0A0A]">
                {getInitials(rider?.name)}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold sm:text-xl">{rider?.name}</h1>
                {data && <ShiftStatusBadge status={data.shiftStatus} />}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-300">
                <span className="font-mono">ID: {rider?.riderId || '—'}</span>
                <span>&middot;</span>
                <span>{formatDate(data?.currentDate || new Date())}</span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              variant="secondary"
              size="sm"
              isLoading={isRefreshing}
              onClick={silentRefresh}
              leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
            >
              Sync
            </Button>

            {data?.shiftStatus === 'ACTIVE' ? (
              <Button
                variant="danger"
                size="md"
                disabled={!data.canEndShift}
                onClick={() => setShiftDialog('end')}
                leftIcon={<Square className="h-4 w-4 fill-current" />}
              >
                End Shift
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                disabled={!data?.canStartShift}
                onClick={() => setShiftDialog('start')}
                leftIcon={<Play className="h-4 w-4 fill-current" />}
              >
                Start Shift
              </Button>
            )}
          </div>
        </div>

        {data && data.shiftStatus !== 'ACTIVE' && !data.canStartShift && data.shiftEligibilityReason && (
          <p className="mt-3 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs text-amber-200">
            {data.shiftEligibilityReason}
          </p>
        )}
      </section>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => void loadDashboard()} />}

      {/* Metrics Grid */}
      {data && (
        <section aria-label="Shift operational metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <MetricCard
            label="Total Tasks"
            value={String(data.metrics.totalTasks)}
            icon={<ClipboardList className="h-4 w-4 text-[#0A0A0A]" />}
          />
          <MetricCard
            label="Pending Pickups"
            value={String(data.metrics.pendingPickups)}
            icon={<Truck className="h-4 w-4 text-amber-700" />}
            accent="bg-amber-50"
          />
          <MetricCard
            label="Pending Deliveries"
            value={String(data.metrics.pendingDeliveries)}
            icon={<PackageCheck className="h-4 w-4 text-sky-700" />}
            accent="bg-sky-50"
          />
          <MetricCard
            label="Completed"
            value={String(data.metrics.completedTasks)}
            icon={<CheckCircle2 className="h-4 w-4 text-emerald-700" />}
            accent="bg-emerald-50"
          />
          <MetricCard
            label="Failed"
            value={String(data.metrics.failedTasks)}
            icon={<XCircle className="h-4 w-4 text-red-700" />}
            accent="bg-red-50"
          />
          <MetricCard
            label="Outstanding"
            value={formatCurrency(data.metrics.outstandingCollections)}
            icon={<IndianRupee className="h-4 w-4 text-[#0A0A0A]" />}
            accent="bg-[#FFD700]/30"
          />
        </section>
      )}

      {/* Assigned Slots Summary */}
      {data && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0A0A0A]">Assigned Slots</h2>
            <Link
              to="/slots"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A0A0A] hover:underline"
            >
              <span>View all slots</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {data.assignedSlots.length === 0 ? (
            <EmptyState
              icon={<CalendarClock className="h-6 w-6" />}
              title="No slots assigned yet"
              description="New slot assignments from ZUSKO dispatch will appear here automatically."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.assignedSlots.map((slot) => (
                <div
                  key={slot.id}
                  className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <OperationBadge type={slot.operationType} />
                    <SlotStatusBadge status={slot.status} />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#0A0A0A]">{slot.timingLabel}</p>
                    <p className="text-xs text-neutral-500">{formatDate(slot.date)}</p>
                  </div>
                  <div className="flex items-center justify-between border-t border-neutral-100 pt-2 text-xs text-neutral-600">
                    <span>Total: {slot.totalAssignedTasks}</span>
                    <span>Pending: {slot.pendingTasks}</span>
                    <span>Done: {slot.completedTasks}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Prominent Today's Tasks Section */}
      {data && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#0A0A0A]">Today&apos;s Tasks</h2>
              <p className="text-xs text-neutral-500">
                Active pickups and deliveries scheduled for today
              </p>
            </div>
            <Link
              to="/orders"
              className="inline-flex items-center gap-1 rounded-xl bg-white border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-[#0A0A0A] hover:bg-neutral-100"
            >
              <span>All Orders</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {data.todaysTasks.length === 0 ? (
            <EmptyState
              icon={<ClipboardList className="h-6 w-6" />}
              title="No tasks scheduled for today"
              description="Check your upcoming slots or refresh once dispatch assigns new orders."
              actionLabel="Browse Orders"
              onAction={() => navigate('/orders')}
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {data.todaysTasks.map((task) => (
                <TaskCard key={task.id} task={task} compact />
              ))}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={shiftDialog !== null}
        title={shiftDialog === 'start' ? 'Start Rider Shift' : 'End Rider Shift'}
        description={
          shiftDialog === 'start'
            ? 'Confirm you are ready to begin today’s assigned slot operations.'
            : 'Confirm you want to end your active shift. Ensure pending handovers are updated.'
        }
        confirmLabel={shiftDialog === 'start' ? 'Start Shift' : 'End Shift'}
        confirmVariant={shiftDialog === 'end' ? 'danger' : 'primary'}
        isLoading={isShiftSubmitting}
        onConfirm={handleShiftConfirm}
        onCancel={() => setShiftDialog(null)}
      />
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon,
  accent = 'bg-[#F5F5F5]',
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  accent?: string;
}) {
  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-neutral-500">{label}</span>
        <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${accent}`}>
          {icon}
        </span>
      </div>
      <p className="mt-2 text-lg font-extrabold tracking-tight text-[#0A0A0A] sm:text-xl">
        {value}
      </p>
    </div>
  );
}

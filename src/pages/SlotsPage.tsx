import { CalendarClock, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { OperationBadge, SlotStatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { CardSkeleton } from '../components/ui/Skeleton';
import { useSocketEvent, useSocketReconnect } from '../contexts/SocketContext';
import { normalizeApiError } from '../services/httpClient';
import { normalizeSlot } from '../services/normalizers';
import { riderService } from '../services/riderService';
import type { SlotItem } from '../types/rider';
import { formatDate } from '../utils/format';

export default function SlotsPage() {
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSlots = useCallback(async (opts?: { silent?: boolean; signal?: AbortSignal }) => {
    if (!opts?.silent) setIsLoading(true);
    else setIsRefreshing(true);
    setErrorMsg(null);

    try {
      const result = await riderService.getSlots({
        signal: opts?.signal,
        bypassCache: Boolean(opts?.silent),
      });
      setSlots(result);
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
    void loadSlots({ signal: controller.signal });
    return () => controller.abort();
  }, [loadSlots]);

  // Automatic real-time merge when a slot assignment/update arrives over Socket.IO
  useSocketEvent('slotUpdate', (payload) => {
    const rawSlot =
      payload && typeof payload === 'object' && 'slot' in payload
        ? (payload as Record<string, unknown>).slot
        : payload;
    const incoming = normalizeSlot(rawSlot);
    if (incoming.id) {
      setSlots((prev) => {
        const exists = prev.some((s) => s.id === incoming.id);
        if (exists) {
          return prev.map((s) => (s.id === incoming.id ? incoming : s));
        }
        return [incoming, ...prev];
      });
    } else {
      void loadSlots({ silent: true });
    }
  });

  const silentSync = useCallback(() => {
    void loadSlots({ silent: true });
  }, [loadSlots]);

  useSocketEvent('newAssignment', silentSync);
  useSocketEvent('reassignment', silentSync);
  useSocketEvent('taskCancellation', silentSync);
  useSocketReconnect(silentSync);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0A0A0A]">Assigned Slots</h1>
          <p className="text-xs text-neutral-500">
            Slot assignments update live from dispatch without refreshing.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          isLoading={isRefreshing}
          onClick={silentSync}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => void loadSlots()} />}

      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : slots.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title="No slots assigned"
          description="When ZUSKO dispatch assigns a pickup or delivery slot to you, it will appear here automatically."
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="grid gap-3 md:hidden">
            {slots.map((slot) => (
              <article
                key={slot.id}
                className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <OperationBadge type={slot.operationType} />
                  <SlotStatusBadge status={slot.status} />
                </div>
                <div>
                  <p className="text-base font-bold text-[#0A0A0A]">{slot.timingLabel}</p>
                  <p className="text-xs text-neutral-500">{formatDate(slot.date)}</p>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#F5F5F5] p-2.5 text-center">
                  <div>
                    <p className="text-[11px] text-neutral-500">Assigned</p>
                    <p className="text-sm font-bold text-[#0A0A0A]">
                      {slot.totalAssignedTasks}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-500">Pending</p>
                    <p className="text-sm font-bold text-amber-700">{slot.pendingTasks}</p>
                  </div>
                  <div>
                    <p className="text-[11px] text-neutral-500">Completed</p>
                    <p className="text-sm font-bold text-emerald-700">{slot.completedTasks}</p>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {/* Desktop Responsive Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-[#F5F5F5] text-xs font-bold uppercase tracking-wider text-neutral-600">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Slot Timing</th>
                  <th className="px-4 py-3">Operation</th>
                  <th className="px-4 py-3 text-right">Assigned</th>
                  <th className="px-4 py-3 text-right">Pending</th>
                  <th className="px-4 py-3 text-right">Completed</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {slots.map((slot) => (
                  <tr key={slot.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3.5 font-medium text-[#0A0A0A]">
                      {formatDate(slot.date)}
                    </td>
                    <td className="px-4 py-3.5 font-semibold text-[#0A0A0A]">
                      {slot.timingLabel}
                    </td>
                    <td className="px-4 py-3.5">
                      <OperationBadge type={slot.operationType} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold">
                      {slot.totalAssignedTasks}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-amber-700">
                      {slot.pendingTasks}
                    </td>
                    <td className="px-4 py-3.5 text-right font-semibold text-emerald-700">
                      {slot.completedTasks}
                    </td>
                    <td className="px-4 py-3.5">
                      <SlotStatusBadge status={slot.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

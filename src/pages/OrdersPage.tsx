import { Package, RefreshCw, Search, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { TaskCard } from '../components/rider/TaskCard';
import { OperationBadge, PaymentStatusBadge, TaskStatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Pagination } from '../components/ui/Pagination';
import { CardSkeleton } from '../components/ui/Skeleton';
import { useSocketEvent, useSocketReconnect } from '../contexts/SocketContext';
import { normalizeApiError } from '../services/httpClient';
import { riderService } from '../services/riderService';
import type { PaginationMeta } from '../types/api';
import type { RiderTask, TaskFilterTab } from '../types/rider';
import { formatCurrency } from '../utils/format';

const FILTER_TABS: { key: TaskFilterTab; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'PICKUP', label: 'Pickup' },
  { key: 'DELIVERY', label: 'Delivery' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'IN_PROGRESS', label: 'In Progress' },
  { key: 'COMPLETED', label: 'Completed' },
];

const DEFAULT_PAGINATION: PaginationMeta = {
  page: 1,
  limit: 12,
  totalItems: 0,
  totalPages: 1,
  hasNextPage: false,
  hasPrevPage: false,
};

export default function OrdersPage() {
  const [filter, setFilter] = useState<TaskFilterTab>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);

  const [tasks, setTasks] = useState<RiderTask[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(DEFAULT_PAGINATION);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchTasks = useCallback(
    async (opts?: { signal?: AbortSignal; silent?: boolean }) => {
      if (!opts?.silent) setIsLoading(true);
      setErrorMsg(null);
      try {
        const res = await riderService.getTasks({
          page,
          limit: DEFAULT_PAGINATION.limit,
          filter,
          search: debouncedSearch || undefined,
          signal: opts?.signal,
        });
        setTasks(res.items);
        setPagination(res.pagination);
      } catch (error) {
        const parsed = normalizeApiError(error);
        if (!parsed.isCancelled) {
          setErrorMsg(parsed.message);
        }
      } finally {
        setIsLoading(false);
      }
    },
    [page, filter, debouncedSearch],
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchTasks({ signal: controller.signal });
    return () => controller.abort();
  }, [fetchTasks]);

  const silentRefresh = useCallback(() => {
    void fetchTasks({ silent: true });
  }, [fetchTasks]);

  useSocketEvent('newAssignment', silentRefresh);
  useSocketEvent('reassignment', silentRefresh);
  useSocketEvent('taskCancellation', silentRefresh);
  useSocketEvent('paymentVerified', silentRefresh);
  useSocketReconnect(silentRefresh);

  const handleFilterChange = (nextFilter: TaskFilterTab) => {
    setFilter(nextFilter);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0A0A0A]">Orders &amp; Tasks</h1>
          <p className="text-xs text-neutral-500">
            Filter pickups and deliveries or search by Order ID.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void fetchTasks()}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {/* Search by Order ID */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search by Order ID (e.g., ZSK-1042)"
          aria-label="Search by Order ID"
          className="w-full rounded-xl border border-neutral-300 bg-white py-3 pl-10 pr-10 text-sm text-[#0A0A0A] placeholder:text-neutral-400 focus:border-[#0A0A0A] focus:outline-none"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput('')}
            aria-label="Clear search"
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-[#0A0A0A]"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Filter Pills */}
      <div
        role="tablist"
        aria-label="Filter tasks"
        className="flex gap-2 overflow-x-auto pb-1 no-scrollbar"
      >
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleFilterChange(tab.key)}
              className={`shrink-0 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-[#0A0A0A] text-[#FFD700]'
                  : 'border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => void fetchTasks()} />}

      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<Package className="h-6 w-6" />}
          title="No matching tasks found"
          description={
            debouncedSearch
              ? `No tasks found matching Order ID "${debouncedSearch}".`
              : 'No tasks match the selected filter right now.'
          }
          actionLabel={filter !== 'ALL' || debouncedSearch ? 'Reset Filters' : undefined}
          onAction={
            filter !== 'ALL' || debouncedSearch
              ? () => {
                  setFilter('ALL');
                  setSearchInput('');
                }
              : undefined
          }
        />
      ) : (
        <>
          {/* Mobile & Tablet Task Cards */}
          <div className="grid gap-3 lg:hidden">
            {tasks.map((task) => (
              <TaskCard key={task.id} task={task} />
            ))}
          </div>

          {/* Desktop Responsive Table */}
          <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-neutral-200 bg-[#F5F5F5] text-xs font-bold uppercase tracking-wider text-neutral-600">
                <tr>
                  <th className="px-4 py-3">Order ID</th>
                  <th className="px-4 py-3">Operation</th>
                  <th className="px-4 py-3">Customer</th>
                  <th className="px-4 py-3">Address</th>
                  <th className="px-4 py-3">Slot</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Payment</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {tasks.map((task) => (
                  <tr key={task.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3.5 font-mono font-bold text-[#0A0A0A]">
                      <Link
                        to={`/orders/${encodeURIComponent(task.orderId)}`}
                        className="hover:underline"
                      >
                        #{task.orderCode}
                      </Link>
                    </td>
                    <td className="px-4 py-3.5">
                      <OperationBadge type={task.operationType} />
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#0A0A0A]">{task.customer.name}</p>
                      <p className="text-xs text-neutral-500">{task.customer.phone || '—'}</p>
                    </td>
                    <td className="px-4 py-3.5 max-w-xs">
                      <p className="line-clamp-2 text-xs text-neutral-700">
                        {task.address.fullAddress || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-neutral-700 whitespace-nowrap">
                      {task.scheduledSlot}
                    </td>
                    <td className="px-4 py-3.5">
                      <TaskStatusBadge status={task.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="space-y-1">
                        <PaymentStatusBadge status={task.payment.paymentStatus} />
                        {task.payment.amountDue > 0 && task.payment.paymentStatus !== 'PAID' && (
                          <p className="text-xs font-bold text-[#0A0A0A]">
                            {formatCurrency(task.payment.amountDue, task.payment.currency)}
                          </p>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right">
                      <Link
                        to={`/tasks/${encodeURIComponent(task.id)}`}
                        className="inline-flex items-center rounded-xl bg-[#0A0A0A] px-3 py-1.5 text-xs font-semibold text-white hover:bg-neutral-800"
                      >
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            meta={pagination}
            isLoading={isLoading}
            onPageChange={(nextPage) => setPage(nextPage)}
          />
        </>
      )}
    </div>
  );
}

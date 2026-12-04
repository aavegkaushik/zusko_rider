import { Banknote, CheckCircle2, CreditCard, QrCode, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CashCollectionModal } from '../components/rider/CashCollectionModal';
import { RazorpayQrModal } from '../components/rider/RazorpayQrModal';
import { OperationBadge, PaymentStatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { CardSkeleton, Skeleton } from '../components/ui/Skeleton';
import { useSocketEvent, useSocketReconnect } from '../contexts/SocketContext';
import { normalizeApiError } from '../services/httpClient';
import { paymentService } from '../services/paymentService';
import type { PaymentsOverview, RiderTask } from '../types/rider';
import { formatCurrency, formatDateTime } from '../utils/format';

export default function PaymentsPage() {
  const [overview, setOverview] = useState<PaymentsOverview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [qrTarget, setQrTarget] = useState<RiderTask | null>(null);
  const [cashTarget, setCashTarget] = useState<RiderTask | null>(null);

  const loadPayments = useCallback(
    async (opts?: { silent?: boolean; signal?: AbortSignal }) => {
      if (!opts?.silent) setIsLoading(true);
      else setIsRefreshing(true);
      setErrorMsg(null);
      try {
        const res = await paymentService.getOverview(opts?.signal);
        setOverview(res);
      } catch (error) {
        const parsed = normalizeApiError(error);
        if (!parsed.isCancelled) {
          setErrorMsg(parsed.message);
        }
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadPayments({ signal: controller.signal });
    return () => controller.abort();
  }, [loadPayments]);

  const silentRefresh = useCallback(() => {
    void loadPayments({ silent: true });
  }, [loadPayments]);

  useSocketEvent('paymentVerified', silentRefresh);
  useSocketEvent('newAssignment', silentRefresh);
  useSocketEvent('taskCancellation', silentRefresh);
  useSocketReconnect(silentRefresh);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#0A0A0A]">Payments &amp; Collections</h1>
          <p className="text-xs text-neutral-500">
            Generate Razorpay QR codes or confirm authorized cash collections.
          </p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          isLoading={isRefreshing}
          onClick={silentRefresh}
          leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
        >
          Refresh
        </Button>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => void loadPayments()} />}

      {isLoading && !overview ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : (
        overview && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#0A0A0A] p-4 text-white">
                <p className="text-xs text-neutral-400">Outstanding Collections</p>
                <p className="mt-1 text-2xl font-extrabold text-[#FFD700]">
                  {formatCurrency(overview.outstandingTotal)}
                </p>
              </div>
              <div className="rounded-2xl border border-neutral-200 bg-white p-4">
                <p className="text-xs text-neutral-500">Collected Today</p>
                <p className="mt-1 text-2xl font-extrabold text-emerald-700">
                  {formatCurrency(overview.collectedTodayTotal)}
                </p>
              </div>
            </div>

            {/* Eligible Rider-Side Collections */}
            <section className="space-y-3">
              <h2 className="text-base font-bold text-[#0A0A0A]">
                Pending Eligible Collections
              </h2>
              {overview.eligibleTasks.length === 0 ? (
                <EmptyState
                  icon={<CheckCircle2 className="h-6 w-6 text-emerald-600" />}
                  title="No outstanding collections"
                  description="All eligible rider-side payment collections are settled."
                />
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {overview.eligibleTasks.map((task) => (
                    <article
                      key={task.id}
                      className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`/tasks/${encodeURIComponent(task.id)}`}
                            className="font-mono text-sm font-bold text-[#0A0A0A] hover:underline"
                          >
                            #{task.orderCode}
                          </Link>
                          <OperationBadge type={task.operationType} />
                        </div>
                        <PaymentStatusBadge status={task.payment.paymentStatus} />
                      </div>

                      <div className="flex items-center justify-between text-sm">
                        <div>
                          <p className="font-semibold text-[#0A0A0A]">{task.customer.name}</p>
                          <p className="text-xs text-neutral-500">{task.scheduledSlot}</p>
                        </div>
                        <p className="text-lg font-extrabold text-[#0A0A0A]">
                          {formatCurrency(task.payment.amountDue, task.payment.currency)}
                        </p>
                      </div>

                      <div className="flex flex-col gap-2 pt-1 sm:flex-row">
                        {task.payment.qrEligible && (
                          <Button
                            variant="primary"
                            size="md"
                            fullWidth
                            onClick={() => setQrTarget(task)}
                            leftIcon={<QrCode className="h-4 w-4" />}
                          >
                            Generate Payment QR
                          </Button>
                        )}
                        {task.payment.cashEligible && (
                          <Button
                            variant="dark"
                            size="md"
                            fullWidth
                            onClick={() => setCashTarget(task)}
                            leftIcon={<Banknote className="h-4 w-4 text-[#FFD700]" />}
                          >
                            Collect Cash
                          </Button>
                        )}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Transaction Ledger */}
            <section className="space-y-3">
              <h2 className="text-base font-bold text-[#0A0A0A]">Recent Transactions</h2>
              {overview.transactions.length === 0 ? (
                <EmptyState
                  icon={<CreditCard className="h-6 w-6" />}
                  title="No transactions recorded"
                  description="Verified Razorpay QR and authorized cash collections will appear here."
                />
              ) : (
                <>
                  <div className="space-y-2.5 md:hidden">
                    {overview.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-sm font-bold text-[#0A0A0A]">
                            #{tx.orderCode}
                          </span>
                          <PaymentStatusBadge status={tx.status} />
                        </div>
                        <div className="flex items-center justify-between text-xs text-neutral-600">
                          <span>Ref: {tx.paymentReference}</span>
                          <span className="font-bold text-sm text-[#0A0A0A]">
                            {formatCurrency(tx.amount)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-neutral-500">
                          <span>{tx.method}</span>
                          <span>{formatDateTime(tx.collectedAt)}</span>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden overflow-hidden rounded-2xl border border-neutral-200 bg-white md:block">
                    <table className="w-full text-left text-sm">
                      <thead className="border-b border-neutral-200 bg-[#F5F5F5] text-xs font-bold uppercase tracking-wider text-neutral-600">
                        <tr>
                          <th className="px-4 py-3">Order ID</th>
                          <th className="px-4 py-3">Reference</th>
                          <th className="px-4 py-3">Method</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Time</th>
                          <th className="px-4 py-3 text-right">Amount</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {overview.transactions.map((tx) => (
                          <tr key={tx.id}>
                            <td className="px-4 py-3 font-mono font-bold text-[#0A0A0A]">
                              #{tx.orderCode}
                            </td>
                            <td className="px-4 py-3 font-mono text-xs text-neutral-600">
                              {tx.paymentReference}
                            </td>
                            <td className="px-4 py-3 text-xs font-medium">{tx.method}</td>
                            <td className="px-4 py-3">
                              <PaymentStatusBadge status={tx.status} />
                            </td>
                            <td className="px-4 py-3 text-xs text-neutral-500">
                              {formatDateTime(tx.collectedAt)}
                            </td>
                            <td className="px-4 py-3 text-right font-bold text-[#0A0A0A]">
                              {formatCurrency(tx.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          </>
        )
      )}

      {qrTarget && (
        <RazorpayQrModal
          open={true}
          taskId={qrTarget.id}
          orderId={qrTarget.orderId}
          orderCode={qrTarget.orderCode}
          amountDue={qrTarget.payment.amountDue}
          currency={qrTarget.payment.currency}
          initialReference={qrTarget.payment.paymentReference}
          onClose={() => setQrTarget(null)}
          onPaymentVerified={silentRefresh}
        />
      )}

      {cashTarget && (
        <CashCollectionModal
          open={true}
          taskId={cashTarget.id}
          orderCode={cashTarget.orderCode}
          authorizedAmount={
            cashTarget.payment.authorizedCashAmount ?? cashTarget.payment.amountDue
          }
          currency={cashTarget.payment.currency}
          onClose={() => setCashTarget(null)}
          onSuccess={silentRefresh}
        />
      )}
    </div>
  );
}

import { AlertTriangle, Banknote, CheckCircle2, Clock, QrCode, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import type { OperationType, PaymentEligibility } from '../../types/rider';
import { formatCurrency, formatDateTime } from '../../utils/format';
import { PaymentStatusBadge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { CashCollectionModal } from './CashCollectionModal';
import { RazorpayQrModal } from './RazorpayQrModal';

interface PaymentSectionProps {
  taskId: string;
  orderId: string;
  orderCode: string;
  operationType?: OperationType;
  customerName?: string;
  customerPhone?: string;
  pickupAddress?: string;
  payment: PaymentEligibility;
  onPaymentUpdated: () => void;
}

function formatCollectionLabel(payment: PaymentEligibility): string {
  const cs = String(payment.collectionStatus || '').toUpperCase();
  const vs = String(payment.verificationStatus || '').toUpperCase();
  const rs = String(payment.reconciliationStatus || '').toUpperCase();

  if (cs === 'REFUND_REQUIRED') return 'Refund Required (Late/Post-Cancel Gateway Capture)';
  if (vs === 'WEBHOOK_VERIFIED') return 'Razorpay Payment Verified';
  if (vs === 'CASH_RECORDED') {
    return rs === 'RECONCILED' ? 'Cash Collected (Reconciled)' : 'Cash Collected (Reconciliation Pending)';
  }
  if (cs === 'QR_CREATED') return 'QR Generated — Waiting for Customer Payment';
  if (cs === 'EXPIRED') return 'QR Expired';
  if (cs === 'FAILED') return 'Collection Failed';
  if (payment.paymentStatus === 'PAID') return 'Payment Verified';
  if (payment.paymentStatus === 'NOT_REQUIRED') return 'Prepaid';
  return 'Payment Required';
}

export function PaymentSection({
  taskId,
  orderId,
  orderCode,
  operationType,
  customerName,
  customerPhone,
  pickupAddress,
  payment,
  onPaymentUpdated,
}: PaymentSectionProps) {
  const [qrOpen, setQrOpen] = useState(false);
  const [cashOpen, setCashOpen] = useState(false);

  const isPaid = payment.paymentStatus === 'PAID' || payment.paymentStatus === 'NOT_REQUIRED';
  const showCollectionActions =
    payment.collectionEligible && payment.amountDue > 0 && !isPaid;
  const isMandatoryCopPickup = Boolean(payment.isCop && (operationType === 'PICKUP' || !operationType));
  const orderAmount = payment.orderAmount ?? payment.finalPayableAmount ?? payment.amountDue;
  const discountAmount = payment.discountAmount ?? 0;
  const finalPayable = payment.finalPayableAmount ?? payment.amountDue;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
            {payment.isCop ? 'Cash on Pickup (COP)' : 'Payment & Collection'}
          </h2>
          {payment.isCop && (
            <span className="rounded bg-[#FFD700] px-2 py-0.5 text-[11px] font-bold text-[#0A0A0A]">
              COP
            </span>
          )}
        </div>
        <PaymentStatusBadge status={payment.paymentStatus} />
      </div>

      {isMandatoryCopPickup && !isPaid && payment.amountDue > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>
            Mandatory COP Collection: Collect full payment via Razorpay Dynamic QR or verified Cash before completing pickup.
          </span>
        </div>
      )}

      {payment.isCop && (customerName || customerPhone || pickupAddress) && (
        <div className="rounded-xl border border-neutral-100 bg-neutral-50 p-3 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-neutral-500">Order ID</span>
            <span className="font-mono font-bold text-[#0A0A0A]">#{orderCode}</span>
          </div>
          {customerName && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-neutral-500">Customer</span>
              <span className="font-semibold text-[#0A0A0A]">
                {customerName}
                {customerPhone ? ` (${customerPhone})` : ''}
              </span>
            </div>
          )}
          {pickupAddress && (
            <div className="flex items-start justify-between gap-3">
              <span className="text-neutral-500 shrink-0">Pickup Address</span>
              <span className="text-right text-neutral-700 line-clamp-2">{pickupAddress}</span>
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl bg-[#F5F5F5] px-4 py-3 space-y-2">
        {payment.isCop && (
          <div className="space-y-1 border-b border-neutral-200/80 pb-2 text-xs">
            <div className="flex items-center justify-between text-neutral-600">
              <span>Order Amount</span>
              <span className="font-medium text-[#0A0A0A]">
                {formatCurrency(orderAmount, payment.currency)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div className="flex items-center justify-between text-emerald-700">
                <span>Discount</span>
                <span className="font-medium">-{formatCurrency(discountAmount, payment.currency)}</span>
              </div>
            )}
          </div>
        )}

        <div className="flex items-baseline justify-between gap-3">
          <div>
            <p className="text-xs text-neutral-500">
              {isPaid ? 'Final Order Total' : payment.isCop ? 'Final Payable Amount' : 'Amount Due'}
            </p>
            <p className="text-xl font-extrabold text-[#0A0A0A]">
              {formatCurrency(isPaid ? finalPayable : payment.amountDue, payment.currency)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-neutral-500">Collection Status</p>
            <p className="text-xs font-semibold text-[#0A0A0A]">
              {formatCollectionLabel(payment)}
            </p>
            {payment.paymentReference && (
              <p className="mt-0.5 font-mono text-[11px] text-neutral-600">
                Ref: {payment.paymentReference}
              </p>
            )}
          </div>
        </div>
      </div>

      {payment.collectionStatus === 'REFUND_REQUIRED' && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
        >
          Gateway alert: {payment.failureReason || 'Late or duplicate capture flagged for refund/reconciliation.'}
        </div>
      )}

      {payment.paymentStatus === 'PAID' && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <div className="space-y-0.5">
            <p>
              Payment settled ({payment.paymentMethod === 'RAZORPAY_QR'
                ? 'Razorpay Dynamic QR Verified'
                : payment.paymentMethod === 'CASH'
                  ? 'Cash Collected'
                  : 'Verified'}) — {formatCurrency(finalPayable, payment.currency)}
            </p>
            <p className="font-normal text-emerald-800">
              {payment.paymentReference ? `Ref: ${payment.paymentReference}` : 'Verified by ZUSKO backend'}
              {payment.paidAt ? ` • ${formatDateTime(payment.paidAt)}` : ''}
            </p>
          </div>
        </div>
      )}

      {payment.collectionStatus === 'QR_CREATED' && !isPaid && payment.qrExpiresAt && (
        <div className="flex items-center gap-1.5 text-xs font-medium text-amber-800">
          <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
          <span>Active Razorpay QR pending customer payment.</span>
        </div>
      )}

      {showCollectionActions && (
        <div className="space-y-2.5 pt-1">
          <div className="flex flex-col gap-2.5 sm:flex-row">
            {payment.qrEligible && (
              <Button
                variant="primary"
                size="lg"
                fullWidth
                onClick={() => setQrOpen(true)}
                leftIcon={<QrCode className="h-4 w-4" />}
              >
                {payment.collectionStatus === 'QR_CREATED' ? 'Show Payment QR' : 'Generate Payment QR'}
              </Button>
            )}

            {payment.cashEligible && (
              <Button
                variant="dark"
                size="lg"
                fullWidth
                onClick={() => setCashOpen(true)}
                leftIcon={<Banknote className="h-4 w-4 text-[#FFD700]" />}
              >
                Collect Cash ({formatCurrency(payment.authorizedCashAmount ?? payment.amountDue, payment.currency)})
              </Button>
            )}
          </div>

          {!payment.qrEligible && !payment.cashEligible && payment.reason && (
            <p className="flex items-center gap-1.5 text-xs text-neutral-600">
              <ShieldCheck className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
              <span>{payment.reason}</span>
            </p>
          )}
        </div>
      )}

      {!showCollectionActions && payment.amountDue > 0 && !isPaid && payment.reason && (
        <p className="text-xs text-neutral-600">{payment.reason}</p>
      )}

      <RazorpayQrModal
        open={qrOpen}
        taskId={taskId}
        orderId={orderId}
        orderCode={orderCode}
        amountDue={payment.amountDue}
        currency={payment.currency}
        isCop={Boolean(payment.isCop)}
        initialReference={payment.paymentReference}
        onClose={() => setQrOpen(false)}
        onPaymentVerified={onPaymentUpdated}
      />

      {payment.cashEligible && (
        <CashCollectionModal
          open={cashOpen}
          taskId={taskId}
          orderCode={orderCode}
          authorizedAmount={payment.authorizedCashAmount ?? payment.amountDue}
          currency={payment.currency}
          isCop={Boolean(payment.isCop)}
          onClose={() => setCashOpen(false)}
          onSuccess={onPaymentUpdated}
        />
      )}
    </section>
  );
}

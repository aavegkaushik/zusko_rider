import { CheckCircle2, Clock, Loader2, QrCode, RefreshCw, X, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSocketEvent, useSocketReconnect } from '../../contexts/SocketContext';
import { useToast } from '../../contexts/ToastContext';
import { normalizeApiError } from '../../services/httpClient';
import { paymentService } from '../../services/paymentService';
import type { PaymentStatus, RazorpayQrData } from '../../types/rider';
import { formatCountdown, formatCurrency } from '../../utils/format';
import { PaymentStatusBadge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface RazorpayQrModalProps {
  open: boolean;
  taskId: string;
  orderId: string;
  orderCode: string;
  amountDue: number;
  currency?: string;
  isCop?: boolean;
  initialReference?: string | null;
  onClose: () => void;
  onPaymentVerified: () => void;
}

type QrUiStage =
  | 'Generate QR'
  | 'QR Generated'
  | 'Waiting for Payment'
  | 'Payment Verifying'
  | 'Payment Successful'
  | 'Payment Failed'
  | 'QR Expired';

function resolveQrUiStage({
  qrData,
  isRefreshing,
  justGenerated,
}: {
  qrData: RazorpayQrData | null;
  isRefreshing: boolean;
  justGenerated: boolean;
}): QrUiStage {
  if (!qrData) return 'Generate QR';
  if (qrData.status === 'PAID') return 'Payment Successful';
  if (qrData.status === 'EXPIRED') return 'QR Expired';
  if (qrData.status === 'FAILED') return 'Payment Failed';
  if (isRefreshing || qrData.status === 'PROCESSING') return 'Payment Verifying';
  if (justGenerated) return 'QR Generated';
  return 'Waiting for Payment';
}

export function RazorpayQrModal({
  open,
  taskId,
  orderId,
  orderCode,
  amountDue,
  currency = 'INR',
  isCop = false,
  initialReference,
  onClose,
  onPaymentVerified,
}: RazorpayQrModalProps) {
  const { showToast } = useToast();
  const [qrData, setQrData] = useState<RazorpayQrData | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [justGenerated, setJustGenerated] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const notifiedPaidRef = useRef(false);
  const [countdown, setCountdown] = useState<{ label: string; isExpired: boolean }>({
    label: '',
    isExpired: false,
  });

  useEffect(() => {
    setQrData(null);
    setJustGenerated(false);
    notifiedPaidRef.current = false;
  }, [taskId]);

  useEffect(() => {
    if (!open) {
      setErrorMsg(null);
      return;
    }
    if (initialReference && !qrData) {
      setIsRefreshing(true);
      const fetcher = isCop
        ? paymentService.getCopPaymentStatus(taskId, initialReference)
        : paymentService.getQrStatus(taskId, initialReference);
      fetcher
        .then((data) => {
          if (data.paymentReference || data.qrImageUrl || data.qrString) {
            setQrData(data);
          }
          if (data.status === 'PAID' && !notifiedPaidRef.current) {
            notifiedPaidRef.current = true;
            onPaymentVerified();
          }
        })
        .catch(() => {
          // Rider can click Generate Payment QR cleanly
        })
        .finally(() => setIsRefreshing(false));
    }
  }, [open, initialReference, taskId, isCop, qrData, onPaymentVerified]);

  // Live expiration timer when backend supplies expiresAt
  useEffect(() => {
    if (!open || !qrData?.expiresAt || qrData.status === 'PAID') {
      setCountdown({ label: '', isExpired: false });
      return;
    }
    const update = () => {
      const next = formatCountdown(qrData.expiresAt);
      setCountdown(next);
      if (next.isExpired && qrData.status === 'PENDING') {
        setQrData((prev) => (prev ? { ...prev, status: 'EXPIRED' } : prev));
      }
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [open, qrData?.expiresAt, qrData?.status]);

  const handleGenerateQr = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const generated = isCop
        ? await paymentService.generateCopQr(taskId)
        : await paymentService.generateRazorpayQr(taskId);
      setQrData(generated);
      setJustGenerated(!generated.reusedExisting);
      if (generated.status === 'PAID' && !notifiedPaidRef.current) {
        notifiedPaidRef.current = true;
        onPaymentVerified();
      }
    } catch (error) {
      setErrorMsg(normalizeApiError(error).message);
    } finally {
      setIsGenerating(false);
    }
  };

  const refreshStatus = useCallback(
    async (silent = false) => {
      if (!silent) setIsRefreshing(true);
      setErrorMsg(null);
      try {
        const latest = isCop
          ? await paymentService.getCopPaymentStatus(taskId, qrData?.paymentReference)
          : await paymentService.getQrStatus(taskId, qrData?.paymentReference);
        setJustGenerated(false);
        setQrData(latest);
        if (latest.status === 'PAID' && !notifiedPaidRef.current) {
          notifiedPaidRef.current = true;
          showToast({
            variant: 'success',
            title: 'Payment Verified',
            description: `Order #${orderCode} payment received.`,
          });
          onPaymentVerified();
        }
      } catch (error) {
        if (!silent) {
          setErrorMsg(normalizeApiError(error).message);
        }
      } finally {
        if (!silent) setIsRefreshing(false);
      }
    },
    [taskId, isCop, qrData?.paymentReference, orderCode, showToast, onPaymentVerified],
  );

  // Automatic polling while modal is open and QR is awaiting payment confirmation
  useEffect(() => {
    if (
      !open ||
      !qrData ||
      qrData.status === 'PAID' ||
      qrData.status === 'FAILED' ||
      qrData.status === 'EXPIRED' ||
      countdown.isExpired
    ) {
      return;
    }
    const interval = window.setInterval(() => {
      void refreshStatus(true);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [open, qrData, countdown.isExpired, refreshStatus]);

  // Live Socket.IO payment verification listener
  useSocketEvent('paymentVerified', (payload) => {
    if (!open || !payload || typeof payload !== 'object') return;
    const obj = payload as Record<string, unknown>;
    const evtTaskId = String(obj.taskId || '');
    const evtOrderId = String(obj.orderId || '');
    const evtRef = String(obj.paymentReference || obj.reference || '');

    const matches =
      (evtTaskId && evtTaskId === taskId) ||
      (evtOrderId && evtOrderId === orderId) ||
      (evtRef && qrData?.paymentReference && evtRef === qrData.paymentReference);

    if (!matches) return;

    const rawStatus = String(obj.status || obj.paymentStatus || 'PAID').toUpperCase();
    const nextStatus: PaymentStatus =
      rawStatus === 'FAILED' || rawStatus === 'REFUND_REQUIRED'
        ? 'FAILED'
        : rawStatus === 'EXPIRED'
          ? 'EXPIRED'
          : rawStatus === 'PROCESSING'
            ? 'PROCESSING'
            : 'PAID';

    setJustGenerated(false);
    setQrData((prev) =>
      prev
        ? {
            ...prev,
            status: nextStatus,
            paidAt: typeof obj.paidAt === 'string' ? obj.paidAt : prev.paidAt,
          }
        : {
            orderId,
            taskId,
            paymentReference: evtRef || initialReference || 'VERIFIED',
            amountDue,
            currency,
            status: nextStatus,
          },
    );

    if (nextStatus === 'PAID' && !notifiedPaidRef.current) {
      notifiedPaidRef.current = true;
      onPaymentVerified();
    }
  });

  useSocketReconnect(() => {
    if (open && qrData && qrData.status !== 'PAID') {
      void refreshStatus(false);
    }
  });

  if (!open) return null;

  const currentStatus: PaymentStatus = qrData?.status || 'PENDING';
  const isPaid = currentStatus === 'PAID';
  const isFailedOrExpired = currentStatus === 'FAILED' || currentStatus === 'EXPIRED';
  const uiStage = resolveQrUiStage({ qrData, isRefreshing, justGenerated });

  const isActiveQrView = Boolean(qrData && !isPaid && !isFailedOrExpired);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
    >
      <div
        className={`w-full rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl max-h-[96dvh] flex flex-col overflow-hidden ${
          isActiveQrView ? 'max-w-lg' : 'max-w-md p-5 sm:p-6 overflow-y-auto'
        }`}
      >
        {/* Modal Header */}
        <div
          className={`flex items-center justify-between gap-2 border-b border-neutral-100 shrink-0 ${
            isActiveQrView ? 'px-4 py-2.5' : 'pb-3'
          }`}
        >
          <div className="min-w-0">
            <h2 id="qr-modal-title" className="text-base sm:text-lg font-bold text-[#0A0A0A] truncate">
              Razorpay Payment QR
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-neutral-500">
              <span className="font-mono">Order #{orderCode}</span>
              {qrData?.paymentReference && (
                <>
                  <span aria-hidden="true">•</span>
                  <span className="font-mono text-[11px] text-neutral-600 truncate max-w-[180px]">
                    {qrData.paymentReference}
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isActiveQrView && (
              <span className="rounded-lg bg-[#0A0A0A] px-2.5 py-1 text-xs font-extrabold text-[#FFD700]">
                {formatCurrency(qrData?.amountDue ?? amountDue, qrData?.currency ?? currency)}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close payment QR modal"
              className="rounded-xl p-1.5 text-neutral-500 hover:bg-[#F5F5F5] hover:text-[#0A0A0A]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Amount & Status Banner (shown when generating, failed/expired, or paid — hidden in active QR view so the section has only the QR) */}
        {!isActiveQrView && (
          <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#0A0A0A] p-4 text-white">
            <div>
              <p className="text-[11px] uppercase tracking-wider text-neutral-400">Amount Due</p>
              <p className="mt-0.5 text-2xl font-extrabold text-[#FFD700]">
                {formatCurrency(qrData?.amountDue ?? amountDue, qrData?.currency ?? currency)}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1">
              <PaymentStatusBadge status={currentStatus} />
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-neutral-300">
                {uiStage === 'Payment Verifying' && (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                )}
                {uiStage}
              </span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className={`${isActiveQrView ? 'mx-4 mt-3' : 'mt-4'} rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800`}
          >
            {errorMsg}
          </div>
        )}

        {/* Paid Success State */}
        {isPaid ? (
          <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center">
            <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-600" aria-hidden="true" />
            <h3 className="mt-3 text-lg font-bold text-emerald-950">Payment Verified</h3>
            <p className="mt-1 text-xs text-emerald-800">
              Razorpay confirmed payment for Order #{orderCode}.
            </p>
            {qrData?.paymentReference && (
              <p className="mt-3 rounded-lg bg-white px-3 py-2 font-mono text-xs text-neutral-700 border border-emerald-200">
                Ref: {qrData.paymentReference}
              </p>
            )}
            <div className="mt-5">
              <Button variant="primary" size="lg" fullWidth onClick={onClose}>
                Continue Task
              </Button>
            </div>
          </div>
        ) : qrData ? (
          isFailedOrExpired ? (
            <div className="mt-5 space-y-4">
              <div className="flex flex-col items-center justify-center rounded-2xl border border-neutral-200 bg-[#F5F5F5] p-6 text-center">
                <XCircle className="mx-auto h-10 w-10 text-red-600" aria-hidden="true" />
                <p className="mt-2 text-sm font-bold text-[#0A0A0A]">
                  {currentStatus === 'EXPIRED' ? 'Payment QR Expired' : 'Payment Failed'}
                </p>
                <p className="mt-1 text-xs text-neutral-600">
                  {qrData.failureReason || 'Generate a fresh QR code for the customer to scan.'}
                </p>
              </div>
              <Button
                variant="primary"
                size="lg"
                fullWidth
                isLoading={isGenerating}
                onClick={handleGenerateQr}
                leftIcon={<QrCode className="h-4 w-4" />}
              >
                Generate New QR
              </Button>
            </div>
          ) : (
            <>
              {/* Dedicated Full-Size QR Section: ONLY the QR code, nothing else inside */}
              <div
                data-testid="qr-display-section"
                className="flex-1 w-full bg-white flex items-center justify-center overflow-hidden p-0 min-h-[340px] sm:min-h-[420px]"
              >
                {qrData.qrImageUrl ? (
                  <img
                    src={qrData.qrImageUrl}
                    alt={`Razorpay QR code for order ${orderCode}`}
                    className="block w-full h-auto max-h-[74dvh] object-contain"
                  />
                ) : qrData.qrString ? (
                  <QRCodeSVG
                    value={qrData.qrString}
                    size={360}
                    level="M"
                    className="block w-full h-auto max-w-[380px] max-h-[68dvh] p-3"
                  />
                ) : (
                  <Loader2 className="h-10 w-10 animate-spin text-neutral-400" aria-hidden="true" />
                )}
              </div>

              {/* Slim Footer Controls */}
              <div className="border-t border-neutral-100 px-4 py-2.5 flex items-center justify-between gap-3 bg-white shrink-0">
                <div className="flex items-center gap-2 min-w-0 text-xs text-neutral-600">
                  {countdown.label ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0A0A0A]">
                      <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" aria-hidden="true" />
                      <span>{countdown.label}</span>
                    </span>
                  ) : (
                    <span className="truncate font-medium">
                      {uiStage}
                    </span>
                  )}
                </div>

                <Button
                  variant="secondary"
                  size="sm"
                  isLoading={isRefreshing}
                  onClick={() => void refreshStatus(false)}
                  leftIcon={<RefreshCw className="h-3.5 w-3.5" />}
                >
                  Refresh Status
                </Button>
              </div>
            </>
          )
        ) : (
          <div className="mt-5 space-y-4 text-center">
            <div className="rounded-2xl border border-dashed border-neutral-300 bg-[#F5F5F5] p-6">
              <QrCode className="mx-auto h-10 w-10 text-[#0A0A0A]" aria-hidden="true" />
              <p className="mt-2 text-sm font-semibold text-[#0A0A0A]">
                Ready to collect via Razorpay UPI QR
              </p>
              <p className="mt-1 text-xs text-neutral-600">
                Ask the customer to scan the QR once generated. Verification updates live automatically.
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isGenerating || isRefreshing}
              onClick={handleGenerateQr}
              leftIcon={<QrCode className="h-4 w-4" />}
            >
              Generate Payment QR
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

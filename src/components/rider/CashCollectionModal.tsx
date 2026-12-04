import { AlertTriangle, Banknote, X } from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { normalizeApiError } from '../../services/httpClient';
import { paymentService } from '../../services/paymentService';
import { formatCurrency } from '../../utils/format';
import { Button } from '../ui/Button';

interface CashCollectionModalProps {
  open: boolean;
  taskId: string;
  orderCode: string;
  authorizedAmount: number;
  currency?: string;
  isCop?: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function CashCollectionModal({
  open,
  taskId,
  orderCode,
  authorizedAmount,
  currency = 'INR',
  isCop = false,
  onClose,
  onSuccess,
}: CashCollectionModalProps) {
  const { showToast } = useToast();
  const [notes, setNotes] = useState('');
  const [confirmedAmount, setConfirmedAmount] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleConfirmCash = async () => {
    if (!confirmedAmount) return;
    setIsSubmitting(true);
    setErrorMsg(null);
    try {
      const payload = {
        amountCollected: authorizedAmount,
        confirmCashReceived: true,
        notes: notes.trim() || undefined,
      };
      if (isCop) {
        await paymentService.confirmCopCashCollection(taskId, payload);
      } else {
        await paymentService.confirmCashCollection(taskId, payload);
      }
      showToast({
        variant: 'success',
        title: 'Cash collection recorded',
        description: `${formatCurrency(authorizedAmount, currency)} recorded for Order #${orderCode}.`,
      });
      onSuccess();
      onClose();
    } catch (error) {
      setErrorMsg(normalizeApiError(error).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cash-modal-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/65 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
        <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-3">
          <div className="flex items-center gap-2">
            <Banknote className="h-5 w-5 text-[#0A0A0A]" aria-hidden="true" />
            <h2 id="cash-modal-title" className="text-lg font-bold text-[#0A0A0A]">
              Cash Collection
            </h2>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close cash confirmation modal"
            className="rounded-xl p-2 text-neutral-500 hover:bg-[#F5F5F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-2xl border border-neutral-200 bg-[#F5F5F5] p-4">
          <p className="text-xs font-medium text-neutral-500">Full Cash Payable Amount</p>
          <p className="mt-1 text-2xl font-extrabold text-[#0A0A0A]">
            {formatCurrency(authorizedAmount, currency)}
          </p>
          <p className="mt-1 font-mono text-xs text-neutral-600">Order #{orderCode}</p>
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          <span>Confirm only after physically receiving the full amount from the customer.</span>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
          >
            {errorMsg}
          </div>
        )}

        <div className="mt-4 space-y-4">
          <div>
            <label htmlFor="cash-notes" className="block text-xs font-semibold text-neutral-700">
              Collection Note (Optional)
            </label>
            <input
              id="cash-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Exact cash received from customer"
              className="mt-1.5 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-neutral-200 p-3 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={confirmedAmount}
              onChange={(e) => setConfirmedAmount(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#0A0A0A]"
            />
            <span className="text-xs font-medium text-[#0A0A0A] leading-relaxed">
              I confirm that I have physically received the full payment in cash from the customer.{' '}
              <strong>({formatCurrency(authorizedAmount, currency)})</strong>
            </span>
          </label>

          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              disabled={isSubmitting}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={!confirmedAmount}
              isLoading={isSubmitting}
              onClick={handleConfirmCash}
            >
              Confirm Cash Received
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

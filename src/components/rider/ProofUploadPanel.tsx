import { Camera, CheckCircle2, Upload } from 'lucide-react';
import { useState, type ChangeEvent } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { normalizeApiError } from '../../services/httpClient';
import { riderService } from '../../services/riderService';
import type { TaskCapabilities } from '../../types/rider';
import { compressImageFile } from '../../utils/image';
import { Button } from '../ui/Button';

interface ProofUploadPanelProps {
  taskId: string;
  capabilities: TaskCapabilities;
  existingProofUrl?: string | null;
  customerConfirmed: boolean;
  onCustomerConfirmedChange: (checked: boolean) => void;
  onProofUploaded: (url: string) => void;
  disabled?: boolean;
}

export function ProofUploadPanel({
  taskId,
  capabilities,
  existingProofUrl,
  customerConfirmed,
  onCustomerConfirmedChange,
  onProofUploaded,
  disabled = false,
}: ProofUploadPanelProps) {
  const { showToast } = useToast();
  const [isUploading, setIsUploading] = useState(false);

  if (!capabilities.supportsProofPhoto && !capabilities.supportsCustomerConfirmation) {
    return null;
  }

  const handleFileSelect = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploading(true);
    try {
      const optimized = await compressImageFile(file);
      const { proofPhotoUrl } = await riderService.uploadProofPhoto(taskId, optimized);
      onProofUploaded(proofPhotoUrl);
      showToast({
        variant: 'success',
        title: 'Proof photo uploaded',
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Upload failed',
        description: normalizeApiError(error).message,
      });
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-4">
      <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-500">
        Verification & Handover
      </h2>

      {capabilities.supportsProofPhoto && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#0A0A0A]">
                Proof Photo{' '}
                {capabilities.requiresProofPhoto ? (
                  <span className="text-xs font-medium text-red-600">(Required)</span>
                ) : (
                  <span className="text-xs font-normal text-neutral-500">(Optional)</span>
                )}
              </p>
              <p className="text-xs text-neutral-500">
                Capture bag or doorstep confirmation photo.
              </p>
            </div>
            <label className="cursor-pointer">
              <input
                type="file"
                accept="image/*"
                capture="environment"
                disabled={disabled || isUploading}
                onChange={handleFileSelect}
                className="sr-only"
              />
              <Button
                variant="secondary"
                size="sm"
                isLoading={isUploading}
                disabled={disabled}
                leftIcon={
                  existingProofUrl ? (
                    <Upload className="h-3.5 w-3.5" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )
                }
                onClick={(e) => {
                  const input = e.currentTarget.parentElement?.querySelector('input');
                  input?.click();
                }}
              >
                {existingProofUrl ? 'Replace Photo' : 'Add Photo'}
              </Button>
            </label>
          </div>

          {existingProofUrl && (
            <div className="flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
              <img
                src={existingProofUrl}
                alt="Proof of task"
                loading="lazy"
                className="h-14 w-14 rounded-lg object-cover border border-emerald-200"
              />
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Proof photo attached</span>
              </div>
            </div>
          )}
        </div>
      )}

      {capabilities.supportsCustomerConfirmation && (
        <label className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-[#F5F5F5] p-3 cursor-pointer">
          <input
            type="checkbox"
            checked={customerConfirmed}
            disabled={disabled}
            onChange={(e) => onCustomerConfirmedChange(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-neutral-300 accent-[#0A0A0A]"
          />
          <span className="text-sm font-medium text-[#0A0A0A]">
            {capabilities.customerConfirmationLabel ||
              'Customer verified item count and condition at handover'}
          </span>
        </label>
      )}
    </section>
  );
}

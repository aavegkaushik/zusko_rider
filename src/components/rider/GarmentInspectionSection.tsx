import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useToast } from '../../contexts/ToastContext';
import { garmentInspectionService } from '../../services/garmentInspectionService';
import { normalizeApiError } from '../../services/httpClient';
import type {
  DamageObservationType,
  GarmentInspectionItem,
  PhotoAngleTag,
  PickupInspectionSummary,
} from '../../types/rider';
import { formatDateTime } from '../../utils/format';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { GarmentCameraModal } from './GarmentCameraModal';

interface GarmentInspectionSectionProps {
  taskId: string;
  inspection: PickupInspectionSummary | null;
  locked: boolean;
  onInspectionUpdated: (next: PickupInspectionSummary) => void;
}

const OBSERVATION_OPTIONS: Array<{ value: DamageObservationType; label: string }> = [
  { value: 'VISIBLE_STAIN', label: 'Visible stain' },
  { value: 'TEAR_OR_HOLE', label: 'Tear / hole' },
  { value: 'COLOR_FADING', label: 'Color fading' },
  { value: 'MISSING_BUTTON', label: 'Missing button' },
  { value: 'EXISTING_DAMAGE', label: 'Existing damage' },
  { value: 'OTHER', label: 'Other observation' },
];

const RECOMMENDED_SLOTS: Array<{ tag: PhotoAngleTag; label: string }> = [
  { tag: 'FRONT', label: 'Front' },
  { tag: 'BACK', label: 'Back' },
  { tag: 'CLOSE_UP', label: 'Close-up' },
];

export function GarmentInspectionSection({
  taskId,
  inspection,
  locked,
  onInspectionUpdated,
}: GarmentInspectionSectionProps) {
  const { showToast } = useToast();
  const [cameraState, setCameraState] = useState<{
    garment: GarmentInspectionItem;
    angle: PhotoAngleTag;
  } | null>(null);
  const [lightboxPhotoUrl, setLightboxPhotoUrl] = useState<string | null>(null);
  const [expandedNotesId, setExpandedNotesId] = useState<string | null>(null);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [consentSaving, setConsentSaving] = useState(false);

  if (!inspection) return null;

  const handleToggleConsent = async (checked: boolean) => {
    setConsentSaving(true);
    try {
      const next = await garmentInspectionService.initializeGarments(taskId, checked);
      onInspectionUpdated(next);
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Could not save customer notice',
        description: normalizeApiError(error).message,
      });
    } finally {
      setConsentSaving(false);
    }
  };

  const handleToggleObservation = async (
    garment: GarmentInspectionItem,
    obs: DamageObservationType,
  ) => {
    if (locked) return;
    setSavingId(garment.garmentInstanceId);
    const exists = garment.damageObservations.includes(obs);
    const nextObs = exists
      ? garment.damageObservations.filter((x) => x !== obs)
      : [...garment.damageObservations, obs];

    try {
      const next = await garmentInspectionService.updateGarmentNotes(
        taskId,
        garment.garmentInstanceId,
        { damageObservations: nextObs },
      );
      onInspectionUpdated(next);
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Update failed',
        description: normalizeApiError(error).message,
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveConditionNote = async (garment: GarmentInspectionItem) => {
    if (locked) return;
    setSavingId(garment.garmentInstanceId);
    try {
      const note = noteDrafts[garment.garmentInstanceId] ?? garment.conditionNotes;
      const next = await garmentInspectionService.updateGarmentNotes(
        taskId,
        garment.garmentInstanceId,
        { conditionNotes: note },
      );
      onInspectionUpdated(next);
      showToast({
        variant: 'success',
        title: 'Observation note saved',
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Could not save note',
        description: normalizeApiError(error).message,
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleDeletePhoto = async (garment: GarmentInspectionItem, photoId: string) => {
    if (locked) return;
    setSavingId(garment.garmentInstanceId);
    try {
      const next = await garmentInspectionService.deleteGarmentPhoto(
        taskId,
        garment.garmentInstanceId,
        photoId,
      );
      onInspectionUpdated(next);
      showToast({
        variant: 'info',
        title: 'Photo removed',
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Could not delete photo',
        description: normalizeApiError(error).message,
      });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section
      aria-labelledby="garment-inspection-heading"
      className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-4"
    >
      {/* Header + Progress Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2
            id="garment-inspection-heading"
            className="text-xs font-bold uppercase tracking-wider text-neutral-500"
          >
            Garment Inspection &amp; Photos
          </h2>
          <p className="mt-0.5 text-sm font-bold text-[#0A0A0A]">
            Pickup Inspection Progress: {inspection.completedGarments}/{inspection.totalGarments}{' '}
            Garments Completed
          </p>
        </div>
        <Badge
          tone={
            inspection.isReadyForPickupCompletion
              ? 'green'
              : inspection.totalUploadedPhotos > 0
                ? 'amber'
                : 'neutral'
          }
        >
          {`${inspection.totalUploadedPhotos}/${inspection.minimumTotalPhotos} Photos`}
        </Badge>
      </div>

      {/* Customer Photography Notice & Privacy Guard */}
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2 text-xs text-amber-950">
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <strong>Privacy Notice:</strong> Inform customer before photographing. Capture garments
            only — avoid faces, documents, screens, or household interiors.
          </p>
        </div>
        {!locked && (
          <label className="flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              disabled={consentSaving}
              checked={inspection.customerConsentConfirmed}
              onChange={(e) => void handleToggleConsent(e.target.checked)}
              className="h-4 w-4 accent-[#0A0A0A]"
            />
            <span>Customer notified of garment inspection photography</span>
          </label>
        )}
      </div>

      {/* Mandatory Validation Warning when incomplete */}
      {!inspection.isReadyForPickupCompletion ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 space-y-1.5 text-xs text-red-900">
          <div className="flex items-center gap-1.5 font-bold">
            <AlertTriangle className="h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
            <span>Upload the required photos for every garment before completing pickup.</span>
          </div>
          {inspection.incompleteGarments.length > 0 && (
            <ul className="pl-5 list-disc space-y-0.5 text-[11px]">
              {inspection.incompleteGarments.map((inc) => (
                <li key={inc.garmentInstanceId}>
                  <span className="font-semibold">
                    {inc.garmentName} #{inc.sequenceNumber}
                  </span>
                  : {inc.uploadedPhotoCount}/{inc.minimumRequiredPhotos} Photos —{' '}
                  <strong>{inc.remainingPhotos} Remaining</strong>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
          <span>
            {inspection.exceptionApproved
              ? `Inspection Exception Approved (${inspection.exceptionReason || 'Admin Override'})`
              : `All ${inspection.totalGarments} physical garment(s) have required inspection photos.`}
          </span>
        </div>
      )}

      {/* Individual Garment Cards */}
      <div className="space-y-3">
        {inspection.garments.map((garment, idx) => {
          const isNotesOpen = expandedNotesId === garment.garmentInstanceId;
          const uploadedAngles = new Set(garment.uploadedPhotos.map((p) => p.angleTag));

          return (
            <div
              key={garment.garmentInstanceId}
              data-testid={`garment-card-${garment.garmentInstanceId}`}
              className={`rounded-2xl border p-3.5 space-y-3 ${
                garment.isComplete
                  ? 'border-emerald-200 bg-emerald-50/25'
                  : 'border-neutral-200 bg-[#FAFAFA]'
              }`}
            >
              {/* Card Header */}
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-extrabold text-[#0A0A0A]">
                      Garment {idx + 1} – {garment.garmentName}
                    </span>
                    {garment.careLevel === 'premium' && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[#FFD700] px-1.5 py-0.5 text-[10px] font-bold text-[#0A0A0A]">
                        <Sparkles className="h-3 w-3" /> Premium
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[11px] text-neutral-500">
                    {garment.garmentInstanceId}
                    {garment.category ? ` • ${garment.category}` : ''}
                    {garment.serviceType ? ` • ${garment.serviceType}` : ''}
                  </p>
                </div>

                <Badge tone={garment.isComplete ? 'green' : 'amber'}>
                  {garment.isComplete
                    ? `${garment.uploadedPhotoCount}/${garment.minimumRequiredPhotos} Photos – Complete`
                    : `${garment.uploadedPhotoCount}/${garment.minimumRequiredPhotos} Photos – ${garment.remainingPhotos} Remaining`}
                </Badge>
              </div>

              {/* Photo Slots & Thumbnails */}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                {garment.uploadedPhotos.map((photo) => (
                  <div
                    key={photo.photoId}
                    className="relative group rounded-xl overflow-hidden border border-neutral-200 bg-white aspect-square"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxPhotoUrl(photo.previewUrl || photo.secureUrl)}
                      className="block h-full w-full"
                    >
                      <img
                        src={photo.thumbnailUrl || photo.secureUrl}
                        alt={`${garment.garmentInstanceId} photo ${photo.photoSequence}`}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      {photo.angleTag} #{photo.photoSequence}
                    </span>
                    <button
                      type="button"
                      aria-label={`Inspect photo ${photo.photoSequence}`}
                      onClick={() => setLightboxPhotoUrl(photo.previewUrl || photo.secureUrl)}
                      className="absolute top-1 left-1 rounded-md bg-black/60 p-1 text-white"
                    >
                      <Eye className="h-3 w-3" />
                    </button>
                    {!locked && (
                      <button
                        type="button"
                        disabled={savingId === garment.garmentInstanceId}
                        aria-label={`Delete photo ${photo.photoSequence}`}
                        onClick={() => void handleDeletePhoto(garment, photo.photoId)}
                        className="absolute top-1 right-1 rounded-md bg-red-600/90 p-1 text-white hover:bg-red-700"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Recommended Missing Angle Slots */}
                {!locked &&
                  RECOMMENDED_SLOTS.filter((slot) => !uploadedAngles.has(slot.tag)).map((slot) => (
                    <button
                      key={slot.tag}
                      type="button"
                      onClick={() => setCameraState({ garment, angle: slot.tag })}
                      className="flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-white p-2 text-center aspect-square hover:border-[#0A0A0A] hover:bg-[#FFD700]/10 transition-colors"
                    >
                      <Camera className="h-5 w-5 text-[#0A0A0A]" aria-hidden="true" />
                      <span className="mt-1 text-[11px] font-bold text-[#0A0A0A]">
                        {slot.label}
                      </span>
                      <span className="text-[10px] text-neutral-500">Capture</span>
                    </button>
                  ))}
              </div>

              {/* Action Row: Capture More + Optional Condition Notes Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {!locked && (
                  <Button
                    variant={garment.isComplete ? 'secondary' : 'primary'}
                    size="sm"
                    onClick={() =>
                      setCameraState({
                        garment,
                        angle: garment.uploadedPhotoCount === 0
                          ? 'FRONT'
                          : garment.uploadedPhotoCount === 1
                            ? 'BACK'
                            : garment.uploadedPhotoCount === 2
                              ? 'CLOSE_UP'
                              : 'ADDITIONAL',
                      })
                    }
                    leftIcon={<Camera className="h-3.5 w-3.5" />}
                  >
                    {garment.isComplete ? 'Add Extra Photo' : `Capture Photo (${garment.remainingPhotos} left)`}
                  </Button>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setExpandedNotesId(isNotesOpen ? null : garment.garmentInstanceId)
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-neutral-600 hover:text-[#0A0A0A]"
                >
                  <span>Condition Notes (Optional)</span>
                  {isNotesOpen ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {/* Optional Damage / Condition Notes Panel */}
              {isNotesOpen && (
                <div className="rounded-xl border border-neutral-200 bg-white p-3 space-y-2.5">
                  <p className="text-[11px] text-neutral-500">
                    Optional observations only (never changes pricing or bills automatically):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {OBSERVATION_OPTIONS.map((opt) => {
                      const active = garment.damageObservations.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          disabled={locked || savingId === garment.garmentInstanceId}
                          onClick={() => void handleToggleObservation(garment, opt.value)}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                            active
                              ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFD700]'
                              : 'border-neutral-200 bg-neutral-50 text-neutral-700'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={500}
                      disabled={locked}
                      value={
                        noteDrafts[garment.garmentInstanceId] ?? garment.conditionNotes ?? ''
                      }
                      onChange={(e) =>
                        setNoteDrafts((prev) => ({
                          ...prev,
                          [garment.garmentInstanceId]: e.target.value,
                        }))
                      }
                      placeholder="Short note (optional)..."
                      className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs focus:border-[#0A0A0A] focus:outline-none"
                    />
                    {!locked && (
                      <Button
                        variant="secondary"
                        size="sm"
                        isLoading={savingId === garment.garmentInstanceId}
                        onClick={() => void handleSaveConditionNote(garment)}
                      >
                        Save
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {garment.uploadedPhotos.length > 0 && (
                <p className="text-[10px] text-neutral-400">
                  Last uploaded: {formatDateTime(garment.uploadedPhotos[garment.uploadedPhotos.length - 1]?.uploadedAt)}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Camera Modal */}
      <GarmentCameraModal
        open={cameraState !== null}
        taskId={taskId}
        garment={cameraState?.garment || null}
        initialAngle={cameraState?.angle || 'FRONT'}
        onClose={() => setCameraState(null)}
        onUploaded={(nextInspection) => onInspectionUpdated(nextInspection)}
      />

      {/* Photo Preview Lightbox */}
      {lightboxPhotoUrl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setLightboxPhotoUrl(null)}
        >
          <button
            type="button"
            aria-label="Close lightbox"
            onClick={() => setLightboxPhotoUrl(null)}
            className="absolute top-4 right-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-6 w-6" />
          </button>
          <img
            src={lightboxPhotoUrl}
            alt="Full resolution inspection preview"
            className="max-h-[88dvh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </section>
  );
}

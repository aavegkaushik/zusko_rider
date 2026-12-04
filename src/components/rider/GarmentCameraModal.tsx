import {
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { garmentInspectionService } from '../../services/garmentInspectionService';
import { normalizeApiError } from '../../services/httpClient';
import type {
  GarmentInspectionItem,
  PhotoAngleTag,
  PickupInspectionSummary,
} from '../../types/rider';
import { compressImageFile } from '../../utils/image';
import { Button } from '../ui/Button';

interface GarmentCameraModalProps {
  open: boolean;
  taskId: string;
  garment: GarmentInspectionItem | null;
  initialAngle?: PhotoAngleTag;
  onClose: () => void;
  onUploaded: (inspection: PickupInspectionSummary) => void;
}

const ANGLE_OPTIONS: Array<{ tag: PhotoAngleTag; label: string; hint: string }> = [
  { tag: 'FRONT', label: '1. Front Side', hint: 'Full front view of the garment' },
  { tag: 'BACK', label: '2. Back Side', hint: 'Full back view of the garment' },
  {
    tag: 'CLOSE_UP',
    label: '3. Close-up Detail',
    hint: 'Fabric texture, stain, collar, cuffs, or identifying details (optional finding)',
  },
  { tag: 'ADDITIONAL', label: 'Extra Photo', hint: 'Additional evidence or label photo' },
];

function createClientUploadId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `zup_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function GarmentCameraModal({
  open,
  taskId,
  garment,
  initialAngle = 'FRONT',
  onClose,
  onUploaded,
}: GarmentCameraModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const [angleTag, setAngleTag] = useState<PhotoAngleTag>(initialAngle);
  const [description, setDescription] = useState('');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [clientUploadId, setClientUploadId] = useState<string>(() => createClientUploadId());

  const [uploadState, setUploadState] = useState<'IDLE' | 'UPLOADING' | 'SUCCESS' | 'FAILED'>('IDLE');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  }, []);

  const startLiveCamera = useCallback(async () => {
    stopCamera();
    setCameraError(null);
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError('Live browser camera stream is unavailable on this device. Use Device Camera or Gallery below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraReady(true);
    } catch {
      setCameraError('Camera permission denied or unavailable. Use Device Camera / Gallery fallback below.');
    }
  }, [stopCamera]);

  useEffect(() => {
    if (!open || !garment) {
      stopCamera();
      return;
    }
    setAngleTag(initialAngle);
    setDescription('');
    setSelectedFile(null);
    setUploadState('IDLE');
    setUploadProgress(0);
    setUploadError(null);
    setClientUploadId(createClientUploadId());
    void startLiveCamera();

    return () => {
      stopCamera();
    };
  }, [open, garment?.garmentInstanceId, initialAngle, startLiveCamera, stopCamera]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setNewPreviewFile = async (rawFile: File) => {
    setUploadError(null);
    setUploadState('IDLE');
    setUploadProgress(0);
    setClientUploadId(createClientUploadId());

    const compressed = await compressImageFile(rawFile, 1600, 0.82);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const nextUrl = URL.createObjectURL(compressed);
    setSelectedFile(compressed);
    setPreviewUrl(nextUrl);
    stopCamera();
  };

  const handleCaptureFrame = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88),
    );
    if (!blob) return;

    const file = new File(
      [blob],
      `${garment?.garmentInstanceId || 'garment'}-${Date.now()}.jpg`,
      { type: 'image/jpeg', lastModified: Date.now() },
    );
    await setNewPreviewFile(file);
  };

  const handleFileInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await setNewPreviewFile(file);
  };

  const handleRetake = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setSelectedFile(null);
    setUploadState('IDLE');
    setUploadProgress(0);
    setUploadError(null);
    setClientUploadId(createClientUploadId());
    void startLiveCamera();
  };

  const handleUpload = async () => {
    if (!garment || !selectedFile || uploadState === 'UPLOADING') return;
    setUploadState('UPLOADING');
    setUploadProgress(5);
    setUploadError(null);

    try {
      const result = await garmentInspectionService.uploadGarmentPhoto(
        taskId,
        garment.garmentInstanceId,
        {
          file: selectedFile,
          angleTag,
          description: description.trim() || undefined,
          clientUploadId,
          onUploadProgress: (pct) => setUploadProgress(pct),
        },
      );
      setUploadProgress(100);
      setUploadState('SUCCESS');
      onUploaded(result.inspection);
    } catch (error) {
      setUploadState('FAILED');
      setUploadError(normalizeApiError(error).message);
    }
  };

  if (!open || !garment) return null;

  const activeHint = ANGLE_OPTIONS.find((a) => a.tag === angleTag)?.hint || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="garment-camera-title"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-4"
    >
      <div className="w-full max-w-lg rounded-t-3xl bg-white shadow-2xl sm:rounded-2xl max-h-[95dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-neutral-100 px-4 py-3 shrink-0">
          <div className="min-w-0">
            <h2 id="garment-camera-title" className="text-base font-bold text-[#0A0A0A] truncate">
              {garment.garmentName} #{garment.sequenceNumber} — Photo {garment.uploadedPhotoCount + 1}
            </h2>
            <p className="font-mono text-[11px] text-neutral-500">
              {garment.garmentInstanceId} • {garment.uploadedPhotoCount}/{garment.minimumRequiredPhotos} uploaded
            </p>
          </div>
          <button
            type="button"
            disabled={uploadState === 'UPLOADING'}
            onClick={onClose}
            aria-label="Close garment camera"
            className="rounded-xl p-1.5 text-neutral-500 hover:bg-[#F5F5F5]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {/* Privacy Reminder */}
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              Garment only: Do not capture faces, personal IDs, phone screens, or unrelated home areas.
            </span>
          </div>

          {/* Angle Selector */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              Recommended Angle
            </p>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {ANGLE_OPTIONS.map((opt) => (
                <button
                  key={opt.tag}
                  type="button"
                  disabled={uploadState === 'UPLOADING'}
                  onClick={() => setAngleTag(opt.tag)}
                  className={`rounded-xl border px-2.5 py-2 text-xs font-semibold text-left transition-colors ${
                    angleTag === opt.tag
                      ? 'border-[#0A0A0A] bg-[#0A0A0A] text-[#FFD700]'
                      : 'border-neutral-200 bg-neutral-50 text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-neutral-500">{activeHint}</p>
          </div>

          {/* Preview OR Live Camera */}
          {previewUrl ? (
            <div className="space-y-2">
              <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-black flex items-center justify-center max-h-[45dvh]">
                <img
                  src={previewUrl}
                  alt={`Preview for ${garment.garmentInstanceId}`}
                  className="max-h-[44dvh] w-full object-contain"
                />
              </div>

              <div>
                <label
                  htmlFor="photo-desc"
                  className="block text-xs font-semibold text-neutral-700 mb-1"
                >
                  Optional Photo Note (e.g., fabric label or cuff detail)
                </label>
                <input
                  id="photo-desc"
                  type="text"
                  maxLength={300}
                  disabled={uploadState === 'UPLOADING' || uploadState === 'SUCCESS'}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional observation (no damage finding required)"
                  className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs focus:border-[#0A0A0A] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {cameraReady ? (
                <div className="relative overflow-hidden rounded-2xl bg-black border border-neutral-800">
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    autoPlay
                    className="w-full max-h-[42dvh] object-cover"
                  />
                  <div className="p-3 bg-black/80 flex justify-center">
                    <Button
                      variant="primary"
                      size="lg"
                      onClick={handleCaptureFrame}
                      leftIcon={<Camera className="h-4 w-4" />}
                    >
                      Capture Photo
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-neutral-300 bg-[#F5F5F5] p-5 text-center space-y-2">
                  <Camera className="mx-auto h-9 w-9 text-[#0A0A0A]" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[#0A0A0A]">
                    {cameraError || 'Starting smartphone camera...'}
                  </p>
                </div>
              )}

              {/* Direct Camera Input + Gallery Fallback */}
              <div className="grid grid-cols-2 gap-2">
                <input
                  ref={nativeCameraInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/*"
                  capture="environment"
                  onChange={handleFileInputChange}
                  className="sr-only"
                  data-testid="garment-camera-input"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleFileInputChange}
                  className="sr-only"
                  data-testid="garment-gallery-input"
                />
                <Button
                  variant="dark"
                  size="md"
                  fullWidth
                  onClick={() => nativeCameraInputRef.current?.click()}
                  leftIcon={<Camera className="h-4 w-4 text-[#FFD700]" />}
                >
                  Open Camera
                </Button>
                <Button
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => galleryInputRef.current?.click()}
                  leftIcon={<ImageIcon className="h-4 w-4" />}
                >
                  From Gallery
                </Button>
              </div>
            </div>
          )}

          {/* Upload Progress / Success / Failure */}
          {uploadState === 'UPLOADING' && (
            <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 space-y-1.5">
              <div className="flex justify-between text-xs font-bold text-sky-900">
                <span>Uploading securely to Cloudinary...</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="h-2 w-full rounded-full bg-sky-200 overflow-hidden">
                <div
                  className="h-full bg-[#0A0A0A] transition-all duration-200"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {uploadState === 'SUCCESS' && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" aria-hidden="true" />
                Photo uploaded and saved to {garment.garmentInstanceId}.
              </span>
            </div>
          )}

          {uploadState === 'FAILED' && uploadError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800"
            >
              <XCircle className="mt-0.5 h-4 w-4 text-red-600 shrink-0" aria-hidden="true" />
              <span>{uploadError}</span>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        {previewUrl && (
          <div className="border-t border-neutral-100 p-4 flex flex-col-reverse gap-2 sm:flex-row shrink-0">
            {uploadState === 'SUCCESS' ? (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  fullWidth
                  onClick={handleRetake}
                  leftIcon={<Camera className="h-4 w-4" />}
                >
                  Take Another Photo
                </Button>
                <Button variant="primary" size="lg" fullWidth onClick={onClose}>
                  Done
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant="secondary"
                  size="lg"
                  fullWidth
                  disabled={uploadState === 'UPLOADING'}
                  onClick={handleRetake}
                  leftIcon={<RotateCcw className="h-4 w-4" />}
                >
                  Retake
                </Button>
                <Button
                  variant="primary"
                  size="lg"
                  fullWidth
                  isLoading={uploadState === 'UPLOADING'}
                  onClick={handleUpload}
                  leftIcon={
                    uploadState === 'FAILED' ? (
                      <RefreshCw className="h-4 w-4" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )
                  }
                >
                  {uploadState === 'FAILED' ? 'Retry Upload' : 'Upload Photo'}
                </Button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

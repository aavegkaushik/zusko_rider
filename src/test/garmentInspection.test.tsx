import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GarmentCameraModal } from '../components/rider/GarmentCameraModal';
import { GarmentInspectionSection } from '../components/rider/GarmentInspectionSection';
import { ToastProvider } from '../contexts/ToastContext';
import TaskDetailPage from '../pages/TaskDetailPage';
import { garmentInspectionService } from '../services/garmentInspectionService';
import { riderService } from '../services/riderService';
import type {
  GarmentInspectionItem,
  PickupInspectionSummary,
  RiderTask,
} from '../types/rider';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock('../utils/image', () => ({
  compressImageFile: async (file: File) => file,
}));

function makeGarment(
  id: string,
  name: string,
  seq: number,
  uploadedCount = 0,
): GarmentInspectionItem {
  const photos = Array.from({ length: uploadedCount }, (_, i) => ({
    photoId: `ZPHO_${id}_${i + 1}`,
    clientUploadId: `cid_${id}_${i + 1}`,
    cloudinaryPublicId: `zusko/pickup-inspections/ZSK_INSP_1/${id}/photo-${i + 1}`,
    secureUrl: `https://res.cloudinary.com/zusko-test/image/upload/${id}-${i + 1}.jpg`,
    thumbnailUrl: `https://res.cloudinary.com/zusko-test/image/upload/c_fill,w_320,h_320/${id}-${i + 1}.jpg`,
    previewUrl: `https://res.cloudinary.com/zusko-test/image/upload/c_limit,w_1280/${id}-${i + 1}.jpg`,
    angleTag: (['FRONT', 'BACK', 'CLOSE_UP'][i] || 'ADDITIONAL') as GarmentInspectionItem['uploadedPhotos'][number]['angleTag'],
    description: `${name} photo ${i + 1}`,
    uploadedAt: '2026-12-01T10:00:00.000Z',
    uploadedByRiderName: 'Arjun',
    photoSequence: i + 1,
  }));

  return {
    id,
    garmentInstanceId: id,
    orderId: 'ord-insp-1',
    orderItemId: `item-${name}`,
    garmentName: name,
    category: 'Apparel',
    serviceType: 'Wash & Iron',
    careLevel: 'regular',
    sequenceNumber: seq,
    minimumRequiredPhotos: 3,
    uploadedPhotoCount: uploadedCount,
    remainingPhotos: Math.max(0, 3 - uploadedCount),
    isComplete: uploadedCount >= 3,
    inspectionStatus:
      uploadedCount >= 3 ? 'COMPLETED' : uploadedCount > 0 ? 'IN_PROGRESS' : 'NOT_STARTED',
    damageObservations: [],
    conditionNotes: '',
    uploadedPhotos: photos,
    exceptionDetails: { isException: false, reason: '' },
  };
}

function makeInspection(garments: GarmentInspectionItem[]): PickupInspectionSummary {
  const completedGarments = garments.filter((g) => g.isComplete).length;
  const totalUploadedPhotos = garments.reduce((acc, g) => acc + g.uploadedPhotoCount, 0);
  const incompleteGarments = garments
    .filter((g) => !g.isComplete)
    .map((g) => ({
      garmentInstanceId: g.garmentInstanceId,
      garmentName: g.garmentName,
      sequenceNumber: g.sequenceNumber,
      uploadedPhotoCount: g.uploadedPhotoCount,
      minimumRequiredPhotos: g.minimumRequiredPhotos,
      remainingPhotos: g.remainingPhotos,
    }));

  return {
    status: incompleteGarments.length === 0 ? 'COMPLETED' : 'IN_PROGRESS',
    totalGarments: garments.length,
    initializedGarments: garments.length,
    completedGarments,
    incompleteCount: incompleteGarments.length,
    totalUploadedPhotos,
    minimumTotalPhotos: garments.length * 3,
    isReadyForPickupCompletion: incompleteGarments.length === 0,
    customerConsentConfirmed: false,
    exceptionApproved: false,
    exceptionReason: '',
    incompleteGarments,
    garments,
  };
}

describe('Mandatory Garment-Wise Pickup Photography workflow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    if (!globalThis.URL.createObjectURL) {
      globalThis.URL.createObjectURL = vi.fn(() => 'blob:mock-preview');
    } else {
      vi.spyOn(globalThis.URL, 'createObjectURL').mockReturnValue('blob:mock-preview');
    }
    if (!globalThis.URL.revokeObjectURL) {
      globalThis.URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(globalThis.URL, 'revokeObjectURL').mockImplementation(() => {});
    }
  });

  it('renders separate physical cards per quantity, toggles privacy notice, saves optional notes, and deletes pre-pickup photo', async () => {
    const user = userEvent.setup();
    const shirt1 = makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 2);
    const shirt2 = makeGarment('ZSK1-SHIRT-002', 'Formal Shirt', 2, 0);
    const jeans1 = makeGarment('ZSK1-JEANS-001', 'Denim Jeans', 1, 3);
    const initial = makeInspection([shirt1, shirt2, jeans1]);

    const onUpdated = vi.fn();
    const initSpy = vi
      .spyOn(garmentInspectionService, 'initializeGarments')
      .mockResolvedValue({ ...initial, customerConsentConfirmed: true });
    const notesSpy = vi
      .spyOn(garmentInspectionService, 'updateGarmentNotes')
      .mockResolvedValue(initial);
    const delSpy = vi
      .spyOn(garmentInspectionService, 'deleteGarmentPhoto')
      .mockResolvedValue(
        makeInspection([makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 1), shirt2, jeans1]),
      );

    render(
      <ToastProvider>
        <GarmentInspectionSection
          taskId="task-insp-1"
          inspection={initial}
          locked={false}
          onInspectionUpdated={onUpdated}
        />
      </ToastProvider>,
    );

    expect(screen.getByTestId('garment-card-ZSK1-SHIRT-001')).toBeInTheDocument();
    expect(screen.getByTestId('garment-card-ZSK1-SHIRT-002')).toBeInTheDocument();
    expect(screen.getByTestId('garment-card-ZSK1-JEANS-001')).toBeInTheDocument();
    expect(
      screen.getByText(/Pickup Inspection Progress: 1\/3 Garments Completed/i),
    ).toBeInTheDocument();
    expect(screen.getByText('5/9 Photos')).toBeInTheDocument();
    expect(screen.getByText('2/3 Photos – 1 Remaining')).toBeInTheDocument();
    expect(screen.getByText('0/3 Photos – 3 Remaining')).toBeInTheDocument();
    expect(screen.getByText('3/3 Photos – Complete')).toBeInTheDocument();

    // Consent notice toggle
    await user.click(
      screen.getByLabelText(/Customer notified of garment inspection photography/i),
    );
    await waitFor(() => {
      expect(initSpy).toHaveBeenCalledWith('task-insp-1', true);
    });

    // Optional condition note save on Garment 1
    const notesToggles = screen.getAllByText('Condition Notes (Optional)');
    await user.click(notesToggles[0]);
    const noteInput = screen.getByPlaceholderText(/Short note \(optional\)/i);
    await user.type(noteInput, 'Minor ink spot on cuff');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(notesSpy).toHaveBeenCalledWith('task-insp-1', 'ZSK1-SHIRT-001', {
        conditionNotes: 'Minor ink spot on cuff',
      });
    });

    // Delete pre-pickup photo
    await user.click(screen.getAllByLabelText('Delete photo 1')[0]);
    await waitFor(() => {
      expect(delSpy).toHaveBeenCalledWith('task-insp-1', 'ZSK1-SHIRT-001', 'ZPHO_ZSK1-SHIRT-001_1');
    });
  });

  it('supports gallery upload preview, retry with stable clientUploadId on failure, and retake', async () => {
    const user = userEvent.setup();
    const garment = makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 1);
    const completedInspection = makeInspection([
      makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 2),
    ]);

    const capturedClientIds: string[] = [];
    const uploadSpy = vi
      .spyOn(garmentInspectionService, 'uploadGarmentPhoto')
      .mockImplementationOnce(async (_t, _g, opts) => {
        capturedClientIds.push(opts.clientUploadId || '');
        opts.onUploadProgress?.(40);
        throw new Error('Network connection lost');
      })
      .mockImplementationOnce(async (_t, _g, opts) => {
        capturedClientIds.push(opts.clientUploadId || '');
        opts.onUploadProgress?.(100);
        return {
          idempotentReplay: false,
          photo: garment.uploadedPhotos[0],
          garment,
          inspection: completedInspection,
        };
      });

    const onUploaded = vi.fn();

    render(
      <ToastProvider>
        <GarmentCameraModal
          open
          taskId="task-cam-1"
          garment={garment}
          initialAngle="BACK"
          onClose={vi.fn()}
          onUploaded={onUploaded}
        />
      </ToastProvider>,
    );

    const galleryInput = screen.getByTestId('garment-gallery-input') as HTMLInputElement;
    const mockFile = new File(['jpegbytes'], 'shirt-back.jpg', { type: 'image/jpeg' });
    fireEvent.change(galleryInput, { target: { files: [mockFile] } });

    const uploadBtn = await screen.findByRole('button', { name: /Upload Photo/i });
    await user.click(uploadBtn);

    const retryBtn = await screen.findByRole('button', { name: /Retry Upload/i });
    expect(screen.getByRole('alert')).toHaveTextContent(/Network connection lost/i);

    await user.click(retryBtn);
    await waitFor(() => {
      expect(uploadSpy).toHaveBeenCalledTimes(2);
      expect(onUploaded).toHaveBeenCalledWith(completedInspection);
    });

    expect(capturedClientIds).toHaveLength(2);
    expect(capturedClientIds[0]).toBeTruthy();
    expect(capturedClientIds[0]).toBe(capturedClientIds[1]);
  });

  it('locks pickup completion button until every garment has >=3 photos and transitions to COP lock cleanly', async () => {
    const partialInspection = makeInspection([
      makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 3),
      makeGarment('ZSK1-SHIRT-002', 'Formal Shirt', 2, 1),
    ]);
    const fullInspection = makeInspection([
      makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 3),
      makeGarment('ZSK1-SHIRT-002', 'Formal Shirt', 2, 3),
    ]);

    const baseCopTask: RiderTask = {
      id: 'task-cop-insp',
      orderId: 'ord-cop-insp',
      orderCode: 'ZSK-901',
      operationType: 'PICKUP',
      status: 'ARRIVED',
      scheduledDate: '2026-12-07',
      scheduledSlot: '09:00 AM - 12:00 PM',
      customer: { name: 'Riya', phone: '9888877777' },
      address: { line1: '100ft Rd', fullAddress: 'Indiranagar, Bengaluru' },
      items: [{ id: '1', name: 'Formal Shirt', quantity: 2 }],
      itemsSummary: 'Formal Shirt x2',
      itemCount: 2,
      payment: {
        isCop: true,
        collectionEligible: true,
        qrEligible: true,
        cashEligible: true,
        paymentMethod: 'COP',
        amountDue: 500,
        orderAmount: 500,
        discountAmount: 0,
        finalPayableAmount: 500,
        paymentStatus: 'PENDING',
        paymentPurpose: 'COP',
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: false,
        requiresGarmentInspection: true,
        allowedActions: ['PICKED_UP'],
      },
      pickupInspection: partialInspection,
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    vi.spyOn(riderService, 'getTaskDetail').mockResolvedValue(baseCopTask);
    vi.spyOn(garmentInspectionService, 'initializeGarments').mockResolvedValue({
      ...fullInspection,
      customerConsentConfirmed: true,
    });

    const user = userEvent.setup();
    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/tasks/task-cop-insp']}>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const lockedPhotoBtn = await screen.findByRole('button', {
      name: /Upload Garment Photos to Continue/i,
    });
    expect(lockedPhotoBtn).toBeDisabled();

    // Live transition when inspection becomes ready -> shifts lock cleanly to COP payment!
    await user.click(
      screen.getByLabelText(/Customer notified of garment inspection photography/i),
    );
    const shiftedToCopBtn = await screen.findByRole('button', {
      name: /Collect Payment to Continue/i,
    });
    expect(shiftedToCopBtn).toBeDisabled();
  });

  it('locks Confirm Pickup for COP payment once garment photos are complete', async () => {
    const completeInspection = makeInspection([
      makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 3),
    ]);

    const taskPendingCop: RiderTask = {
      id: 'task-cop-ready',
      orderId: 'ord-cop-ready',
      orderCode: 'ZSK-902',
      operationType: 'PICKUP',
      status: 'ARRIVED',
      scheduledDate: '2026-12-07',
      scheduledSlot: '09:00 AM - 12:00 PM',
      customer: { name: 'Riya', phone: '9888877777' },
      address: { line1: '80ft Rd', fullAddress: 'Koramangala, Bengaluru' },
      items: [{ id: '1', name: 'Formal Shirt', quantity: 1 }],
      itemsSummary: 'Formal Shirt x1',
      itemCount: 1,
      payment: {
        isCop: true,
        collectionEligible: true,
        qrEligible: true,
        cashEligible: true,
        paymentMethod: 'COP',
        amountDue: 500,
        orderAmount: 500,
        discountAmount: 0,
        finalPayableAmount: 500,
        paymentStatus: 'PENDING',
        paymentPurpose: 'COP',
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: false,
        requiresGarmentInspection: true,
        allowedActions: ['PICKED_UP'],
      },
      pickupInspection: completeInspection,
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    vi.spyOn(riderService, 'getTaskDetail').mockResolvedValue(taskPendingCop);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/tasks/task-cop-ready']}>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const lockedCopBtn = await screen.findByRole('button', {
      name: /Collect Payment to Continue/i,
    });
    expect(lockedCopBtn).toBeDisabled();
  });

  it('unlocks Confirm Pickup on Prepaid pickup when all garments have >=3 photos', async () => {
    const completeInspection = makeInspection([
      makeGarment('ZSK1-SHIRT-001', 'Formal Shirt', 1, 3),
    ]);

    const prepaidReady: RiderTask = {
      id: 'task-prepaid-ready',
      orderId: 'ord-prepaid-ready',
      orderCode: 'ZSK-903',
      operationType: 'PICKUP',
      status: 'ARRIVED',
      scheduledDate: '2026-12-07',
      scheduledSlot: '09:00 AM - 12:00 PM',
      customer: { name: 'Kabir', phone: '9888877778' },
      address: { line1: 'Church St', fullAddress: 'MG Road, Bengaluru' },
      items: [{ id: '1', name: 'Formal Shirt', quantity: 1 }],
      itemsSummary: 'Formal Shirt x1',
      itemCount: 1,
      payment: {
        isCop: false,
        collectionEligible: false,
        qrEligible: false,
        cashEligible: false,
        paymentMethod: 'PREPAID',
        amountDue: 0,
        orderAmount: 300,
        discountAmount: 0,
        finalPayableAmount: 300,
        paymentStatus: 'PAID',
        paymentPurpose: 'NONE',
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: false,
        requiresGarmentInspection: true,
        allowedActions: ['PICKED_UP'],
      },
      pickupInspection: completeInspection,
      updatedAt: '2026-12-01T10:00:00.000Z',
    };

    vi.spyOn(riderService, 'getTaskDetail').mockResolvedValue(prepaidReady);

    render(
      <ToastProvider>
        <MemoryRouter initialEntries={['/tasks/task-prepaid-ready']}>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>,
    );

    const confirmBtn = await screen.findByRole('button', { name: 'Confirm Pickup' });
    expect(confirmBtn).toBeEnabled();
  });
});

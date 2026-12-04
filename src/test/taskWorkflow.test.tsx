import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { getNextTaskAction, getWorkflowSteps } from '../components/rider/taskWorkflowConfig';
import { ToastProvider } from '../contexts/ToastContext';
import TaskDetailPage from '../pages/TaskDetailPage';
import { riderService } from '../services/riderService';
import type { RiderTask } from '../types/rider';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

describe('Task workflow strict operational isolation', () => {
  it('exposes only pickup steps and actions for PICKUP tasks', () => {
    const steps = getWorkflowSteps('PICKUP');
    expect(steps.map((s) => s.label)).toEqual([
      'Assigned',
      'Accepted',
      'On the Way',
      'Arrived',
      'Picked Up',
    ]);

    expect(getNextTaskAction('PICKUP', 'ASSIGNED')?.label).toBe('Accept Pickup');
    expect(getNextTaskAction('PICKUP', 'ACCEPTED')?.label).toBe('Start Pickup');
    expect(getNextTaskAction('PICKUP', 'ON_THE_WAY')?.label).toBe('Arrived');
    expect(getNextTaskAction('PICKUP', 'ARRIVED')?.label).toBe('Confirm Pickup');
    expect(getNextTaskAction('PICKUP', 'PICKED_UP')).toBeNull();
    expect(getNextTaskAction('PICKUP', 'DELIVERED')).toBeNull();
  });

  it('exposes only delivery steps and actions for DELIVERY tasks', () => {
    const steps = getWorkflowSteps('DELIVERY');
    expect(steps.map((s) => s.label)).toEqual([
      'Assigned',
      'Accepted',
      'On the Way',
      'Arrived',
      'Delivered',
    ]);

    expect(getNextTaskAction('DELIVERY', 'ASSIGNED')?.label).toBe('Accept Delivery');
    expect(getNextTaskAction('DELIVERY', 'ACCEPTED')?.label).toBe('Start Delivery');
    expect(getNextTaskAction('DELIVERY', 'ON_THE_WAY')?.label).toBe('Arrived');
    expect(getNextTaskAction('DELIVERY', 'ARRIVED')?.label).toBe('Confirm Delivery');
    expect(getNextTaskAction('DELIVERY', 'DELIVERED')).toBeNull();
    expect(getNextTaskAction('DELIVERY', 'PICKED_UP')).toBeNull();
  });

  it('respects backend allowedActions constraints', () => {
    expect(getNextTaskAction('DELIVERY', 'ASSIGNED', ['ACCEPTED'])?.label).toBe('Accept Delivery');
    expect(getNextTaskAction('DELIVERY', 'ASSIGNED', ['ON_THE_WAY'])).toBeNull();
  });

  it('renders only pickup action buttons on TaskDetailPage for a PICKUP task', async () => {
    const pickupTask: RiderTask = {
      id: 'task-p-1',
      orderId: 'ord-1',
      orderCode: 'ZSK-501',
      operationType: 'PICKUP',
      status: 'ASSIGNED',
      scheduledDate: '2026-11-29',
      scheduledSlot: '10:00 AM - 12:00 PM',
      customer: { name: 'Riya Sharma', phone: '9876543210', whatsappAuthorized: false },
      address: { line1: '42 Civil Lines', fullAddress: '42 Civil Lines, Jhansi', coordinates: null },
      instructions: 'Call on arrival',
      itemsSummary: '4x Shirts, 2x Trousers',
      items: [{ name: 'Shirts', quantity: 4 }],
      itemCount: 4,
      payment: {
        collectionEligible: false,
        qrEligible: false,
        cashEligible: false,
        paymentStatus: 'NOT_REQUIRED',
        amountDue: 0,
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: false,
      },
      updatedAt: '2026-11-29T10:00:00Z',
    };

    vi.spyOn(riderService, 'getTaskDetail').mockResolvedValueOnce(pickupTask);

    render(
      <MemoryRouter initialEntries={['/tasks/task-p-1']}>
        <ToastProvider>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'Accept Pickup' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /deliver/i })).not.toBeInTheDocument();
  });

  it('renders only delivery action buttons on TaskDetailPage for a DELIVERY task', async () => {
    const deliveryTask: RiderTask = {
      id: 'task-d-1',
      orderId: 'ord-2',
      orderCode: 'ZSK-502',
      operationType: 'DELIVERY',
      status: 'ARRIVED',
      scheduledDate: '2026-11-29',
      scheduledSlot: '02:00 PM - 04:00 PM',
      customer: { name: 'Karan Verma', phone: '9876543211', whatsappAuthorized: true },
      address: { line1: '18 Sipri Bazar', fullAddress: '18 Sipri Bazar, Jhansi', coordinates: null },
      instructions: 'Hand over to security if unavailable',
      itemsSummary: '2x Dry Clean Suits',
      items: [{ name: 'Suit', quantity: 2 }],
      itemCount: 2,
      payment: {
        collectionEligible: false,
        qrEligible: false,
        cashEligible: false,
        paymentStatus: 'PAID',
        amountDue: 0,
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: false,
      },
      updatedAt: '2026-11-29T10:00:00Z',
    };

    vi.spyOn(riderService, 'getTaskDetail').mockResolvedValueOnce(deliveryTask);

    render(
      <MemoryRouter initialEntries={['/tasks/task-d-1']}>
        <ToastProvider>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('button', { name: 'Confirm Delivery' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /pickup/i })).not.toBeInTheDocument();
  });

  it('locks COP pickup completion at ARRIVED until paid and leaves prepaid pickup unlocked', async () => {
    const user = userEvent.setup();

    const unpaidCopTask: RiderTask = {
      id: 'task-cop-unpaid',
      orderId: 'ord-cop-1',
      orderCode: 'ZSK-COP-10',
      operationType: 'PICKUP',
      status: 'ARRIVED',
      scheduledDate: '2026-11-30',
      scheduledSlot: '09:00 AM - 12:00 PM',
      customer: { name: 'Sonia Kapoor', phone: '9876500001', whatsappAuthorized: false },
      address: { line1: '99 Park St', fullAddress: '99 Park St, Delhi', coordinates: null },
      itemsSummary: '3x Dresses',
      items: [{ name: 'Dresses', quantity: 3 }],
      itemCount: 3,
      payment: {
        collectionEligible: true,
        qrEligible: true,
        cashEligible: true,
        paymentMethod: 'COP',
        paymentStatus: 'PENDING',
        collectionStatus: 'PENDING',
        orderAmount: 700,
        discountAmount: 100,
        finalPayableAmount: 600,
        amountDue: 600,
        authorizedCashAmount: 600,
        currency: 'INR',
        isCop: true,
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: true,
      },
      updatedAt: '2026-11-30T10:00:00Z',
    };

    const getSpy = vi.spyOn(riderService, 'getTaskDetail').mockResolvedValueOnce(unpaidCopTask);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/tasks/task-cop-unpaid']}>
        <ToastProvider>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    const lockedBtn = await screen.findByRole('button', { name: 'Collect Payment to Continue' });
    expect(lockedBtn).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Confirm Pickup' })).not.toBeInTheDocument();

    unmount();

    const paidCopTask: RiderTask = {
      ...unpaidCopTask,
      id: 'task-cop-paid',
      payment: {
        collectionEligible: false,
        qrEligible: false,
        cashEligible: false,
        paymentMethod: 'RAZORPAY_QR',
        paymentStatus: 'PAID',
        collectionStatus: 'COLLECTED',
        verificationStatus: 'WEBHOOK_VERIFIED',
        orderAmount: 700,
        discountAmount: 100,
        finalPayableAmount: 600,
        amountDue: 0,
        currency: 'INR',
        paymentReference: 'pay_rzp_cop_123',
        isCop: true,
      },
    };

    getSpy.mockResolvedValueOnce(paidCopTask);
    const completeSpy = vi
      .spyOn(riderService, 'completePickup')
      .mockResolvedValueOnce({ ...paidCopTask, status: 'PICKED_UP' });

    render(
      <MemoryRouter initialEntries={['/tasks/task-cop-paid']}>
        <ToastProvider>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    const unlockedBtn = await screen.findByRole('button', { name: 'Confirm Pickup' });
    expect(unlockedBtn).toBeEnabled();
    await user.click(unlockedBtn);

    const confirmBtns = await screen.findAllByRole('button', { name: 'Confirm Pickup' });
    await user.click(confirmBtns[confirmBtns.length - 1]);

    await waitFor(() => {
      expect(completeSpy).toHaveBeenCalledWith('task-cop-paid', {
        customerConfirmed: false,
        proofPhotoUrl: undefined,
      });
    });

    getSpy.mockRestore();
    completeSpy.mockRestore();
  });

  it('keeps prepaid pickup tasks unlocked without COP payment prompts', async () => {
    const prepaidTask: RiderTask = {
      id: 'task-prepaid-1',
      orderId: 'ord-prepaid-1',
      orderCode: 'ZSK-PRE-1',
      operationType: 'PICKUP',
      status: 'ARRIVED',
      scheduledDate: '2026-11-30',
      scheduledSlot: '09:00 AM - 12:00 PM',
      customer: { name: 'Rohan Mehta', phone: '9811122233', whatsappAuthorized: false },
      address: { line1: '10 Lajpat Nagar', fullAddress: '10 Lajpat Nagar', coordinates: null },
      itemsSummary: '1x Coat',
      items: [{ name: 'Coat', quantity: 1 }],
      itemCount: 1,
      payment: {
        collectionEligible: false,
        qrEligible: false,
        cashEligible: false,
        paymentMethod: 'PREPAID',
        paymentStatus: 'NOT_REQUIRED',
        amountDue: 0,
        isCop: false,
      },
      capabilities: {
        supportsProofPhoto: false,
        supportsCustomerConfirmation: false,
      },
      updatedAt: '2026-11-30T10:00:00Z',
    };

    const spy = vi.spyOn(riderService, 'getTaskDetail').mockResolvedValueOnce(prepaidTask);

    render(
      <MemoryRouter initialEntries={['/tasks/task-prepaid-1']}>
        <ToastProvider>
          <Routes>
            <Route path="/tasks/:taskId" element={<TaskDetailPage />} />
          </Routes>
        </ToastProvider>
      </MemoryRouter>,
    );

    const confirmBtn = await screen.findByRole('button', { name: 'Confirm Pickup' });
    expect(confirmBtn).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Collect Payment to Continue' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /generate payment qr/i })).not.toBeInTheDocument();

    spy.mockRestore();
  });
});

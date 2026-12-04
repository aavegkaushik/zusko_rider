import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../contexts/ToastContext';
import DashboardPage from '../pages/DashboardPage';
import SlotsPage from '../pages/SlotsPage';
import { riderService } from '../services/riderService';
import { riderSocket } from '../services/socketService';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: true,
    rider: {
      id: 'r-1',
      riderId: 'ZSK-R01',
      name: 'Aarav Rider',
      email: 'aarav@zusko.in',
      phone: '9999999999',
      accountStatus: 'ACTIVE',
    },
  }),
}));

describe('Dashboard shift eligibility and Slots realtime Socket.IO updates', () => {
  it('prevents starting shift when backend reports no eligible assignment', async () => {
    vi.spyOn(riderService, 'getDashboard').mockResolvedValueOnce({
      currentDate: '2026-11-29T00:00:00Z',
      shiftStatus: 'NOT_STARTED',
      canStartShift: false,
      canEndShift: false,
      shiftEligibilityReason: 'No eligible slot assigned for this shift.',
      assignedSlots: [],
      metrics: {
        totalTasks: 0,
        pendingPickups: 0,
        pendingDeliveries: 0,
        completedTasks: 0,
        failedTasks: 0,
        outstandingCollections: 0,
      },
      todaysTasks: [],
    });

    render(
      <MemoryRouter>
        <ToastProvider>
          <DashboardPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    const startBtn = await screen.findByRole('button', { name: /start shift/i });
    expect(startBtn).toBeDisabled();
    expect(screen.getByText(/no eligible slot assigned/i)).toBeInTheDocument();
  });

  it('automatically appends a new slot received via Socket.IO without page refresh', async () => {
    vi.spyOn(riderService, 'getSlots').mockResolvedValueOnce([]);

    render(
      <MemoryRouter>
        <ToastProvider>
          <SlotsPage />
        </ToastProvider>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/no slots assigned/i)).toBeInTheDocument();
    });

    const internalDispatcher = riderSocket as unknown as {
      dispatchTopic: (topic: string, event: string, payload: unknown) => void;
    };
    act(() => {
      internalDispatcher.dispatchTopic('slotUpdate', 'slot:assigned', {
        id: 'slot-live-1',
        date: '2026-11-29',
        timingLabel: '04:00 PM - 06:00 PM',
        operationType: 'DELIVERY',
        totalAssignedTasks: 6,
        pendingTasks: 6,
        completedTasks: 0,
        status: 'UPCOMING',
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText('04:00 PM - 06:00 PM').length).toBeGreaterThan(0);
    });
  });
});

import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PaymentSection } from '../components/rider/PaymentSection';
import { ToastProvider } from '../contexts/ToastContext';
import { paymentService } from '../services/paymentService';
import { riderSocket } from '../services/socketService';
import type { PaymentEligibility } from '../types/rider';
import { buildGoogleMapsUrl, buildTelUrl, buildWhatsAppUrl } from '../utils/navigation';

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));

vi.mock('../contexts/SocketContext', async () => {
  const actual = await vi.importActual<typeof import('../contexts/SocketContext')>(
    '../contexts/SocketContext',
  );
  return actual;
});

describe('Navigation utilities & safe contact rules', () => {
  it('builds Google Maps link from coordinates when available, else address', () => {
    expect(
      buildGoogleMapsUrl({
        line1: '12 MG Road',
        fullAddress: '12 MG Road, Jhansi',
        coordinates: { lat: 25.4484, lng: 78.5685 },
      }),
    ).toBe('https://www.google.com/maps/dir/?api=1&destination=25.4484%2C78.5685');

    expect(
      buildGoogleMapsUrl({
        line1: '12 MG Road',
        fullAddress: '12 MG Road, Jhansi',
        coordinates: null,
      }),
    ).toBe('https://www.google.com/maps/dir/?api=1&destination=12%20MG%20Road%2C%20Jhansi');
  });

  it('sanitizes tel URLs and restricts WhatsApp strictly to authorized contacts', () => {
    expect(buildTelUrl('+91 98765-43210')).toBe('tel:+919876543210');

    expect(
      buildWhatsAppUrl({ name: 'Test', phone: '9876543210', whatsappAuthorized: false }),
    ).toBeNull();

    expect(
      buildWhatsAppUrl({ name: 'Test', phone: '9876543210', whatsappAuthorized: true }),
    ).toBe('https://wa.me/919876543210');
  });
});

describe('Payment eligibility, COP logic, and Razorpay QR modal', () => {
  it('hides Razorpay QR when backend marks qrEligible false and separates cash flow', () => {
    const copCashOnly: PaymentEligibility = {
      collectionEligible: true,
      qrEligible: false,
      cashEligible: true,
      paymentStatus: 'PENDING',
      amountDue: 450,
      authorizedCashAmount: 450,
      currency: 'INR',
      isCop: true,
    };

    render(
      <ToastProvider>
        <PaymentSection
          taskId="t-1"
          orderId="o-1"
          orderCode="ZSK-901"
          payment={copCashOnly}
          onPaymentUpdated={() => {}}
        />
      </ToastProvider>,
    );

    expect(screen.queryByRole('button', { name: /generate payment qr/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /collect cash/i })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /mark.*paid/i })).not.toBeInTheDocument();
  });

  it('generates backend QR and updates live on Socket.IO paymentVerified without manual mark-paid button', async () => {
    const user = userEvent.setup();
    const generateSpy = vi
      .spyOn(paymentService, 'generateRazorpayQr')
      .mockResolvedValueOnce({
        orderId: 'o-2',
        taskId: 't-2',
        paymentReference: 'qr_test_ref_123',
        amountDue: 650,
        currency: 'INR',
        status: 'PENDING',
        qrString: 'upi://pay?pa=zusko@razorpay&am=650',
        expiresAt: new Date(Date.now() + 300_000).toISOString(),
      });

    const onPaymentUpdated = vi.fn();

    const qrPayment: PaymentEligibility = {
      collectionEligible: true,
      qrEligible: true,
      cashEligible: false,
      paymentStatus: 'PENDING',
      amountDue: 650,
      currency: 'INR',
    };

    render(
      <ToastProvider>
        <PaymentSection
          taskId="t-2"
          orderId="o-2"
          orderCode="ZSK-902"
          payment={qrPayment}
          onPaymentUpdated={onPaymentUpdated}
        />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: /generate payment qr/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /generate payment qr/i }));

    await waitFor(() => {
      expect(generateSpy).toHaveBeenCalledWith('t-2');
      expect(within(dialog).getByText('qr_test_ref_123')).toBeInTheDocument();
      const qrSection = within(dialog).getByTestId('qr-display-section');
      expect(qrSection).toBeInTheDocument();
      expect(qrSection.textContent?.trim()).toBe('');
    });

    // Verify no frontend button exists to manually mark a Razorpay QR paid
    expect(screen.queryByRole('button', { name: /mark.*paid/i })).not.toBeInTheDocument();

    // Simulate backend Socket.IO payment verification event
    const internalDispatcher = riderSocket as unknown as {
      dispatchTopic: (topic: string, event: string, payload: unknown) => void;
    };
    act(() => {
      internalDispatcher.dispatchTopic('paymentVerified', 'payment:verified', {
        taskId: 't-2',
        orderId: 'o-2',
        paymentReference: 'qr_test_ref_123',
        status: 'PAID',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('Payment Verified')).toBeInTheDocument();
      expect(onPaymentUpdated).toHaveBeenCalled();
    });

    generateSpy.mockRestore();
  });

  it('requires explicit physical cash checkbox and warning text in COP CashCollectionModal', async () => {
    const user = userEvent.setup();
    const cashSpy = vi
      .spyOn(paymentService, 'confirmCopCashCollection')
      .mockResolvedValueOnce({ paymentStatus: 'PAID', paymentReference: 'ZCOL9001' });
    const onPaymentUpdated = vi.fn();

    const copPayment: PaymentEligibility = {
      collectionEligible: true,
      qrEligible: true,
      cashEligible: true,
      paymentMethod: 'COP',
      paymentStatus: 'PENDING',
      collectionStatus: 'PENDING',
      orderAmount: 550,
      discountAmount: 50,
      finalPayableAmount: 500,
      amountDue: 500,
      authorizedCashAmount: 500,
      currency: 'INR',
      isCop: true,
    };

    render(
      <ToastProvider>
        <PaymentSection
          taskId="t-cop-cash"
          orderId="o-cop-cash"
          orderCode="ZSK-COP-1"
          operationType="PICKUP"
          customerName="Amit Verma"
          customerPhone="9898989898"
          pickupAddress="42 Residency Road"
          payment={copPayment}
          onPaymentUpdated={onPaymentUpdated}
        />
      </ToastProvider>,
    );

    expect(screen.getByText(/Order Amount/i)).toBeInTheDocument();
    expect(screen.getByText(/Final Payable Amount/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /collect cash/i }));
    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        'Confirm only after physically receiving the full amount from the customer.',
      ),
    ).toBeInTheDocument();

    const confirmBtn = within(dialog).getByRole('button', {
      name: /confirm cash received/i,
    });
    expect(confirmBtn).toBeDisabled();

    const checkbox = within(dialog).getByRole('checkbox');
    expect(dialog).toHaveTextContent(
      'I confirm that I have physically received the full payment in cash from the customer.',
    );
    await user.click(checkbox);
    expect(confirmBtn).toBeEnabled();

    await user.click(confirmBtn);

    await waitFor(() => {
      expect(cashSpy).toHaveBeenCalledWith('t-cop-cash', {
        amountCollected: 500,
        confirmCashReceived: true,
        notes: undefined,
      });
      expect(onPaymentUpdated).toHaveBeenCalled();
    });

    cashSpy.mockRestore();
  });

  it('calls generateCopQr for COP tasks and allows regenerating only after QR expiry', async () => {
    const user = userEvent.setup();
    const copQrSpy = vi
      .spyOn(paymentService, 'generateCopQr')
      .mockResolvedValueOnce({
        orderId: 'o-cop-qr',
        taskId: 't-cop-qr',
        paymentReference: 'ZCOL_QR_1',
        amountDue: 400,
        currency: 'INR',
        status: 'EXPIRED',
        failureReason: 'QR expired on gateway',
      });

    const copPayment: PaymentEligibility = {
      collectionEligible: true,
      qrEligible: true,
      cashEligible: true,
      paymentMethod: 'COP',
      paymentStatus: 'PENDING',
      amountDue: 400,
      authorizedCashAmount: 400,
      currency: 'INR',
      isCop: true,
    };

    render(
      <ToastProvider>
        <PaymentSection
          taskId="t-cop-qr"
          orderId="o-cop-qr"
          orderCode="ZSK-COP-2"
          operationType="PICKUP"
          payment={copPayment}
          onPaymentUpdated={() => {}}
        />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: /generate payment qr/i }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /generate payment qr/i }));

    await waitFor(() => {
      expect(copQrSpy).toHaveBeenCalledWith('t-cop-qr');
      expect(within(dialog).getByText('Payment QR Expired')).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: /generate new qr/i })).toBeInTheDocument();
    });

    copQrSpy.mockRestore();
  });
});

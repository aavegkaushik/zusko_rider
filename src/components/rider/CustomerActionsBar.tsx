import { Copy, MessageCircle, Navigation, Phone } from 'lucide-react';
import { useToast } from '../../contexts/ToastContext';
import type { AddressInfo, CustomerContact } from '../../types/rider';
import {
  buildGoogleMapsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  copyTextToClipboard,
} from '../../utils/navigation';

interface CustomerActionsBarProps {
  customer: CustomerContact;
  address: AddressInfo;
  orderCode: string;
}

export function CustomerActionsBar({
  customer,
  address,
  orderCode,
}: CustomerActionsBarProps) {
  const { showToast } = useToast();
  const telUrl = buildTelUrl(customer.phone);
  const mapsUrl = buildGoogleMapsUrl(address);
  const whatsappUrl = buildWhatsAppUrl(
    customer,
    `Hello ${customer.name}, I am your ZUSKO rider for Order #${orderCode}.`,
  );

  const handleCopyAddress = async () => {
    const text = address.fullAddress || address.line1;
    if (!text) return;
    const copied = await copyTextToClipboard(text);
    showToast({
      variant: copied ? 'success' : 'error',
      title: copied ? 'Address copied' : 'Could not copy address',
    });
  };

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
      {telUrl ? (
        <a
          href={telUrl}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0A0A0A] hover:bg-[#F5F5F5]"
        >
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Call Customer</span>
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-neutral-100 px-3.5 py-2.5 text-sm font-medium text-neutral-400"
        >
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Phone Unavailable</span>
        </button>
      )}

      {mapsUrl ? (
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[#0A0A0A] bg-[#0A0A0A] px-3.5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800"
        >
          <Navigation className="h-4 w-4 shrink-0 text-[#FFD700]" aria-hidden="true" />
          <span>Navigate</span>
        </a>
      ) : (
        <button
          type="button"
          disabled
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-neutral-100 px-3.5 py-2.5 text-sm font-medium text-neutral-400"
        >
          <Navigation className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Open Maps</span>
        </button>
      )}

      <button
        type="button"
        onClick={handleCopyAddress}
        disabled={!address.fullAddress && !address.line1}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm font-medium text-[#0A0A0A] hover:bg-[#F5F5F5] disabled:opacity-50"
      >
        <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Copy Address</span>
      </button>

      {whatsappUrl && (
        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-emerald-600 bg-emerald-50 px-3.5 py-2.5 text-sm font-semibold text-emerald-800 hover:bg-emerald-100"
        >
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>WhatsApp</span>
        </a>
      )}
    </div>
  );
}

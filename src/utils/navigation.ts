import type { AddressInfo, CustomerContact } from '../types/rider';

/**
 * Sanitizes a phone number into digits (optionally preserving leading +) for safe tel: links.
 */
export function sanitizePhoneForDial(phone: string | null | undefined): string {
  if (!phone) return '';
  const cleaned = phone.trim().replace(/[^\d+]/g, '');
  return cleaned;
}

export function buildTelUrl(phone: string | null | undefined): string | null {
  const sanitized = sanitizePhoneForDial(phone);
  return sanitized ? `tel:${sanitized}` : null;
}

/**
 * Builds a Google Maps navigation link from validated coordinates or a formatted address.
 */
export function buildGoogleMapsUrl(address: AddressInfo | null | undefined): string | null {
  if (!address) return null;
  const coords = address.coordinates;
  if (
    coords &&
    typeof coords.lat === 'number' &&
    typeof coords.lng === 'number' &&
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    Math.abs(coords.lat) <= 90 &&
    Math.abs(coords.lng) <= 180
  ) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
      `${coords.lat},${coords.lng}`,
    )}`;
  }

  const destination = (address.fullAddress || address.line1 || '').trim();
  if (!destination) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

/**
 * Builds a WhatsApp link strictly when the backend authorizes WhatsApp contact.
 */
export function buildWhatsAppUrl(
  contact: CustomerContact | null | undefined,
  contextText?: string,
): string | null {
  if (!contact?.whatsappAuthorized) return null;
  const raw = (contact.whatsappNumber || contact.phone || '').replace(/\D/g, '');
  if (!raw) return null;
  // Normalize 10-digit Indian numbers to include 91 country code if missing
  const normalized = raw.length === 10 ? `91${raw}` : raw;
  const base = `https://wa.me/${normalized}`;
  if (!contextText) return base;
  return `${base}?text=${encodeURIComponent(contextText)}`;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (!text.trim()) return false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

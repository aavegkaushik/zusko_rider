import { zodResolver } from '@hookform/resolvers/zod';
import { Clock, LifeBuoy, Mail, MessageCircle, Phone, Send } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Skeleton } from '../components/ui/Skeleton';
import { useToast } from '../contexts/ToastContext';
import { normalizeApiError } from '../services/httpClient';
import { supportService } from '../services/supportService';
import type { SupportInfo, SupportTicket } from '../types/rider';
import { formatDateTime } from '../utils/format';
import { buildTelUrl } from '../utils/navigation';
import { supportTicketSchema, type SupportTicketFormValues } from '../utils/validation';

export default function SupportPage() {
  const { showToast } = useToast();
  const [info, setInfo] = useState<SupportInfo | null>(null);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<SupportTicketFormValues>({
    resolver: zodResolver(supportTicketSchema),
    defaultValues: {
      category: 'ORDER_ISSUE',
      orderId: '',
      subject: '',
      message: '',
    },
  });

  const loadSupportData = useCallback(async (signal?: AbortSignal) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [infoRes, ticketsRes] = await Promise.all([
        supportService.getSupportInfo(signal),
        supportService.getTickets(signal),
      ]);
      setInfo(infoRes);
      setTickets(ticketsRes);
    } catch (error) {
      const parsed = normalizeApiError(error);
      if (!parsed.isCancelled) {
        setErrorMsg(parsed.message);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadSupportData(controller.signal);
    return () => controller.abort();
  }, [loadSupportData]);

  const onSubmitTicket = async (values: SupportTicketFormValues) => {
    try {
      const created = await supportService.createTicket(values);
      setTickets((prev) => [created, ...prev]);
      reset();
      showToast({
        variant: 'success',
        title: 'Support ticket submitted',
        description: 'ZUSKO dispatch support has received your request.',
      });
    } catch (error) {
      showToast({
        variant: 'error',
        title: 'Could not submit ticket',
        description: normalizeApiError(error).message,
      });
    }
  };

  const dispatchTel = buildTelUrl(info?.dispatchPhone);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0A0A0A]">Rider Support</h1>
        <p className="text-xs text-neutral-500">
          Contact ZUSKO dispatch or report an operational issue.
        </p>
      </div>

      {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => void loadSupportData()} />}

      {/* Dispatch Contact Cards */}
      {isLoading && !info ? (
        <Skeleton className="h-28 w-full rounded-2xl" />
      ) : (
        <section className="rounded-2xl bg-[#0A0A0A] p-5 text-white">
          <h2 className="text-sm font-bold text-[#FFD700]">Dispatch Operations Desk</h2>
          <div className="mt-3 flex flex-wrap gap-3">
            {dispatchTel && (
              <a
                href={dispatchTel}
                className="inline-flex items-center gap-2 rounded-xl bg-[#FFD700] px-4 py-2.5 text-sm font-bold text-[#0A0A0A]"
              >
                <Phone className="h-4 w-4" />
                <span>Call Dispatch ({info?.dispatchPhone})</span>
              </a>
            )}
            {info?.whatsappSupportUrl && (
              <a
                href={info.whatsappSupportUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
              >
                <MessageCircle className="h-4 w-4 text-[#FFD700]" />
                <span>WhatsApp Support</span>
              </a>
            )}
            {info?.supportEmail && (
              <a
                href={`mailto:${info.supportEmail}`}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/15"
              >
                <Mail className="h-4 w-4 text-[#FFD700]" />
                <span>{info.supportEmail}</span>
              </a>
            )}
          </div>
          {info?.operatingHours && (
            <p className="mt-3 inline-flex items-center gap-1.5 text-xs text-neutral-300">
              <Clock className="h-3.5 w-3.5 text-[#FFD700]" />
              <span>Hours: {info.operatingHours}</span>
            </p>
          )}
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-2">
        {/* Raise Ticket Form */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-5">
          <h2 className="text-base font-bold text-[#0A0A0A]">Report an Issue</h2>
          <form onSubmit={handleSubmit(onSubmitTicket)} noValidate className="mt-4 space-y-3.5">
            <div>
              <label htmlFor="category" className="block text-xs font-semibold text-neutral-700">
                Issue Category
              </label>
              <select
                id="category"
                {...register('category')}
                className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              >
                <option value="ORDER_ISSUE">Order / Garment Issue</option>
                <option value="PAYMENT_QR">Razorpay QR / Payment Issue</option>
                <option value="SHIFT_SLOT">Shift or Slot Assignment</option>
                <option value="CUSTOMER_UNREACHABLE">Customer Unreachable</option>
                <option value="APP_TECHNICAL">App / Technical Issue</option>
                <option value="OTHER">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="orderId" className="block text-xs font-semibold text-neutral-700">
                Related Order ID (Optional)
              </label>
              <input
                id="orderId"
                type="text"
                placeholder="e.g., ZSK-1042"
                {...register('orderId')}
                className="mt-1 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="subject" className="block text-xs font-semibold text-neutral-700">
                Subject
              </label>
              <input
                id="subject"
                type="text"
                placeholder="Brief summary of the issue"
                {...register('subject')}
                className="mt-1 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              />
              {errors.subject && (
                <p className="mt-1 text-xs text-red-600">{errors.subject.message}</p>
              )}
            </div>

            <div>
              <label htmlFor="message" className="block text-xs font-semibold text-neutral-700">
                Details
              </label>
              <textarea
                id="message"
                rows={4}
                placeholder="Provide full details so dispatch can assist quickly..."
                {...register('message')}
                className="mt-1 w-full rounded-xl border border-neutral-300 px-3.5 py-2.5 text-sm focus:border-[#0A0A0A] focus:outline-none"
              />
              {errors.message && (
                <p className="mt-1 text-xs text-red-600">{errors.message.message}</p>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              isLoading={isSubmitting}
              leftIcon={<Send className="h-4 w-4" />}
            >
              Submit Support Ticket
            </Button>
          </form>
        </section>

        {/* Recent Tickets */}
        <section className="space-y-3">
          <h2 className="text-base font-bold text-[#0A0A0A]">Your Support Tickets</h2>
          {isLoading ? (
            <Skeleton className="h-32 w-full rounded-2xl" />
          ) : tickets.length === 0 ? (
            <EmptyState
              icon={<LifeBuoy className="h-6 w-6" />}
              title="No support tickets"
              description="Any support issues you report to ZUSKO dispatch will be tracked here."
            />
          ) : (
            <div className="space-y-3">
              {tickets.map((ticket) => (
                <article
                  key={ticket.id}
                  className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#0A0A0A]">{ticket.subject}</h3>
                    <Badge
                      tone={
                        ticket.status === 'RESOLVED' || ticket.status === 'CLOSED'
                          ? 'green'
                          : ticket.status === 'IN_PROGRESS'
                            ? 'blue'
                            : 'amber'
                      }
                    >
                      {ticket.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-neutral-700">{ticket.message}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-neutral-500">
                    <span>
                      {ticket.category}
                      {ticket.orderId ? ` · Order #${ticket.orderId}` : ''}
                    </span>
                    <span>{formatDateTime(ticket.createdAt)}</span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

import {
  Booking,
  CancellationStatus,
  PaymentMethodId,
  PaymentStatus,
  RefundStatus,
} from '../types/marketplace';
import { isOnlinePaymentMethod, PAYMENT_METHODS } from './config';
import { getAuthHeaders } from './apiClient';
import { loadSnapshot, saveSnapshot } from './storageEngine';

export interface GatewayCheckoutSession {
  intentId: string;
  bookingId: string;
  referenceCode: string;
  gateway: Exclude<PaymentMethodId, 'cash_pickup'>;
  gatewayName: string;
  configured: boolean;
  rentalChargesNPR: number;
  securityDepositNPR: number;
  totalPayableNPR: number;
  currency: 'NPR';
  callbackUrl: string;
  webhookUrl: string;
  verifiedByGateway: false;
  message: string;
}

export interface InitiateGatewayResult {
  booking?: Booking;
  session?: GatewayCheckoutSession;
  error?: string;
}

export const paymentService = {
  getMethodMeta(method: PaymentMethodId) {
    return (
      PAYMENT_METHODS.find((m) => m.id === method) ?? {
        id: method,
        name: method,
        subtitle: '',
        region: 'Nepal',
        isOnlineGateway: method !== 'cash_pickup',
      }
    );
  },

  canInitiateOnlinePayment(booking: Booking): boolean {
    return (
      booking.status === 'confirmed' &&
      isOnlinePaymentMethod(booking.paymentMethod) &&
      !booking.paymentVerified
    );
  },

  getPaymentStatusMeta(status: PaymentStatus, verified: boolean): {
    label: string;
    toneClass: string;
  } {
    if (verified || status === 'confirmed_by_gateway') {
      return {
        label: 'Verified by gateway',
        toneClass: 'text-emerald-700',
      };
    }
    switch (status) {
      case 'awaiting_owner_approval':
        return {
          label: 'Locked until owner accepts',
          toneClass: 'text-amber-700',
        };
      case 'ready_for_gateway':
        return {
          label: 'Ready for online payment (Unpaid)',
          toneClass: 'text-rose-700',
        };
      case 'gateway_confirmation_pending':
        return {
          label: 'Gateway confirmation pending (Unpaid)',
          toneClass: 'text-amber-700',
        };
      case 'pay_on_pickup':
        return {
          label: 'Pay on Pickup (Unpaid until handover)',
          toneClass: 'text-slate-700',
        };
      case 'cancelled_no_charge':
        return {
          label: 'Cancelled · No payment charged',
          toneClass: 'text-slate-500',
        };
      default:
        return {
          label: 'Unpaid',
          toneClass: 'text-slate-600',
        };
    }
  },

  getCancellationStatusLabel(status: CancellationStatus): string {
    switch (status) {
      case 'cancelled_by_renter':
        return 'Cancelled by customer';
      case 'declined_by_owner':
        return 'Declined by owner';
      default:
        return 'Active (Not cancelled)';
    }
  },

  getRefundStatusMeta(status: RefundStatus): {
    label: string;
    toneClass: string;
  } {
    switch (status) {
      case 'no_payment_collected':
        return {
          label: 'No refund needed (No payment collected)',
          toneClass: 'text-slate-600',
        };
      case 'deposit_refund_pending':
        return {
          label: 'Security deposit refund pending',
          toneClass: 'text-amber-700',
        };
      case 'deposit_refunded':
        return {
          label: 'Security deposit refunded',
          toneClass: 'text-emerald-700',
        };
      case 'rental_refund_pending':
        return {
          label: 'Rental refund pending via gateway',
          toneClass: 'text-amber-700',
        };
      case 'refund_completed':
        return {
          label: 'Refund completed',
          toneClass: 'text-emerald-700',
        };
      default:
        return {
          label: 'Not applicable',
          toneClass: 'text-slate-500',
        };
    }
  },

  async initiateOfficialGateway(
    bookingId: string,
    paymentMethod?: Exclude<PaymentMethodId, 'cash_pickup'>
  ): Promise<InitiateGatewayResult> {
    try {
      const res = await fetch('/api/payments/initiate', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ bookingId, paymentMethod }),
      });
      const data = (await res.json()) as {
        booking?: Booking;
        session?: GatewayCheckoutSession;
        error?: string;
      };
      if (!res.ok || !data.booking || !data.session) {
        return { error: data.error ?? 'Unable to prepare payment gateway session.' };
      }

      const snap = loadSnapshot();
      const idx = snap.bookings.findIndex((b) => b.id === bookingId);
      if (idx !== -1) {
        snap.bookings[idx] = data.booking;
        saveSnapshot(snap);
      }

      return {
        booking: data.booking,
        session: data.session,
      };
    } catch {
      return {
        error:
          'Unable to reach the payment server to prepare an official gateway handoff.',
      };
    }
  },

  async switchBookingPaymentMethod(
    bookingId: string,
    paymentMethod: PaymentMethodId
  ): Promise<{ booking?: Booking; error?: string }> {
    try {
      const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}/payment-method`, {
        method: 'PATCH',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ paymentMethod }),
      });
      const data = (await res.json()) as { booking?: Booking; error?: string };
      if (!res.ok || !data.booking) {
        return { error: data.error ?? 'Unable to update payment method.' };
      }

      const snap = loadSnapshot();
      const idx = snap.bookings.findIndex((b) => b.id === bookingId);
      if (idx !== -1) {
        snap.bookings[idx] = data.booking;
        saveSnapshot(snap);
      }
      return { booking: data.booking };
    } catch {
      const snap = loadSnapshot();
      const idx = snap.bookings.findIndex((b) => b.id === bookingId);
      if (idx === -1) return { error: 'Booking not found.' };

      const current = snap.bookings[idx];
      if (current.paymentVerified) {
        return { error: 'Cannot switch payment method after verified gateway payment.' };
      }
      if (current.status !== 'pending' && current.status !== 'confirmed') {
        return { error: 'Payment method can only be changed on active bookings.' };
      }

      const nextPaymentStatus: PaymentStatus =
        paymentMethod === 'cash_pickup'
          ? 'pay_on_pickup'
          : current.status === 'confirmed'
          ? 'ready_for_gateway'
          : 'awaiting_owner_approval';

      const updated: Booking = {
        ...current,
        paymentMethod,
        paymentStatus: nextPaymentStatus,
      };
      snap.bookings[idx] = updated;
      saveSnapshot(snap);
      return { booking: updated };
    }
  },
};

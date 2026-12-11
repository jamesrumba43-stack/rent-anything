import {
  Booking,
  BookingStatus,
  PaymentMethodId,
  RefundStatus,
  Review,
} from '../types/marketplace';
import { getAuthHeaders, parseJsonResponse } from './apiClient';
import { loadSnapshot, saveSnapshot } from './storageEngine';

export interface CreateBookingInput {
  listingId: string;
  renterId: string;
  startDate: string;
  endDate: string;
  paymentMethod: PaymentMethodId;
  notes?: string;
}

export const bookingService = {
  getAllBookings(): Booking[] {
    return loadSnapshot().bookings;
  },

  hasDateConflict(listingId: string, startDate: string, endDate: string): boolean {
    const snap = loadSnapshot();
    const active = snap.bookings.filter(
      (b) =>
        b.listingId === listingId &&
        (b.status === 'confirmed' || b.status === 'pending')
    );
    return active.some((b) => !(endDate < b.startDate || startDate > b.endDate));
  },

  async getListingBlockedRanges(
    listingId: string
  ): Promise<Array<{ startDate: string; endDate: string; status: string }>> {
    try {
      const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}/calendar`);
      if (!res.ok) return [];
      const data = (await res.json()) as {
        blockedRanges?: Array<{ startDate: string; endDate: string; status: string }>;
      };
      return data.blockedRanges ?? [];
    } catch {
      return [];
    }
  },

  async createBooking(
    input: CreateBookingInput
  ): Promise<{ booking?: Booking; error?: string }> {
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(input),
      });
      const parsed = await parseJsonResponse<{ booking?: Booking; error?: string }>(
        res,
        '/api/bookings'
      );
      if (!res.ok || !parsed.data?.booking) {
        return {
          error: parsed.data?.error ?? parsed.errorMessage ?? 'Unable to create booking.',
        };
      }
      const snap = loadSnapshot();
      snap.bookings.unshift(parsed.data.booking);
      const lIdx = snap.listings.findIndex((l) => l.id === input.listingId);
      if (lIdx !== -1) snap.listings[lIdx].bookingCount += 1;
      saveSnapshot(snap);
      return { booking: parsed.data.booking };
    } catch {
      return { error: 'Unable to reach booking server. Please check your connection.' };
    }
  },

  async updateBookingStatus(
    bookingId: string,
    status: BookingStatus,
    options?: { cancellationReason?: string; refundStatus?: RefundStatus }
  ): Promise<Booking | null> {
    const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({
        status,
        cancellationReason: options?.cancellationReason,
        refundStatus: options?.refundStatus,
      }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? 'Unable to update booking status.');
    }
    const data = (await res.json()) as { booking?: Booking };
    if (data.booking) {
      const fresh = loadSnapshot();
      const fIdx = fresh.bookings.findIndex((b) => b.id === bookingId);
      if (fIdx !== -1) {
        fresh.bookings[fIdx] = data.booking;
        saveSnapshot(fresh);
        return data.booking;
      }
    }
    return null;
  },

  async cancelBooking(bookingId: string, reason?: string): Promise<Booking | null> {
    return this.updateBookingStatus(bookingId, 'cancelled', {
      cancellationReason: reason,
    });
  },

  async updateRefundStatus(
    bookingId: string,
    refundStatus: RefundStatus
  ): Promise<Booking | null> {
    const res = await fetch(`/api/bookings/${encodeURIComponent(bookingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ refundStatus }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { booking?: Booking };
    if (data.booking) {
      const fresh = loadSnapshot();
      const fIdx = fresh.bookings.findIndex((b) => b.id === bookingId);
      if (fIdx !== -1) {
        fresh.bookings[fIdx] = data.booking;
        saveSnapshot(fresh);
        return data.booking;
      }
    }
    return null;
  },

  async submitCommissionPayment(
    bookingId: string,
    payload: { paymentRef: string; paymentMethod: string; receiptUrl?: string }
  ): Promise<Booking> {
    const res = await fetch(
      `/api/bookings/${encodeURIComponent(bookingId)}/commission/submit`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    const parsed = await parseJsonResponse<{ booking?: Booking; error?: string }>(
      res,
      '/api/bookings/commission/submit'
    );
    if (!res.ok || !parsed.data?.booking) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to submit commission reference.'
      );
    }
    const fresh = loadSnapshot();
    const idx = fresh.bookings.findIndex((b) => b.id === bookingId);
    if (idx !== -1) {
      fresh.bookings[idx] = parsed.data.booking;
      saveSnapshot(fresh);
    }
    return parsed.data.booking;
  },

  async addReview(input: {
    listingId: string;
    authorId: string;
    authorName: string;
    rating: number;
    comment: string;
  }): Promise<Review> {
    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(input),
    });
    const parsed = await parseJsonResponse<{ review?: Review; error?: string }>(
      res,
      '/api/reviews'
    );
    if (!res.ok || !parsed.data?.review) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to submit verified review.'
      );
    }

    const snap = loadSnapshot();
    snap.reviews.unshift(parsed.data.review);
    const listingReviews = snap.reviews.filter(
      (r) => r.listingId === input.listingId && r.moderationStatus !== 'hidden'
    );
    const avg =
      listingReviews.reduce((sum, r) => sum + r.rating, 0) / listingReviews.length;
    const lIdx = snap.listings.findIndex((l) => l.id === input.listingId);
    if (lIdx !== -1) {
      snap.listings[lIdx].rating = Number(avg.toFixed(2));
      snap.listings[lIdx].reviewCount = listingReviews.length;
    }
    saveSnapshot(snap);
    return parsed.data.review;
  },
};

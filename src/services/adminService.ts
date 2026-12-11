import {
  Booking,
  CategoryMeta,
  CommissionConfig,
  Complaint,
  ComplaintStatus,
  ListingApprovalStatus,
  PlatformAnalytics,
  StaffPermissions,
  User,
} from '../types/marketplace';
import { getAuthHeaders, parseJsonResponse } from './apiClient';
import { loadSnapshot, saveSnapshot } from './storageEngine';

export const adminService = {
  async reviewOwnerVerification(
    userId: string,
    status: 'approved' | 'rejected',
    rejectionReason?: string
  ): Promise<User> {
    const res = await fetch(
      `/api/admin/owners/${encodeURIComponent(userId)}/verification`,
      {
        method: 'PATCH',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ status, rejectionReason }),
      }
    );
    const parsed = await parseJsonResponse<{ user?: User; error?: string }>(
      res,
      '/api/admin/owners/verification'
    );
    if (!res.ok || !parsed.data?.user) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to update owner verification.'
      );
    }

    const snap = loadSnapshot();
    const idx = snap.users.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      snap.users[idx] = parsed.data.user;
      saveSnapshot(snap);
    }
    return parsed.data.user;
  },

  async toggleVerifyOwner(userId: string, verified: boolean): Promise<User | null> {
    return this.reviewOwnerVerification(
      userId,
      verified ? 'approved' : 'rejected',
      verified ? undefined : 'Verification revoked by administrator.'
    );
  },

  async toggleSuspendUser(userId: string, suspended: boolean): Promise<User | null> {
    const res = await fetch(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ suspended }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user?: User };
    if (!data.user) return null;
    const snap = loadSnapshot();
    const idx = snap.users.findIndex((u) => u.id === userId);
    if (idx !== -1) {
      snap.users[idx] = data.user;
      saveSnapshot(snap);
    }
    return data.user;
  },

  async moderateListing(
    listingId: string,
    approvalStatus: ListingApprovalStatus,
    flaggedReason?: string
  ): Promise<boolean> {
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({
        approvalStatus,
        flaggedReason: approvalStatus === 'approved' ? '' : flaggedReason,
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { listing?: import('../types/marketplace').RentalItem };
    const snap = loadSnapshot();
    const idx = snap.listings.findIndex((l) => l.id === listingId);
    if (idx !== -1 && data.listing) {
      snap.listings[idx] = data.listing;
      saveSnapshot(snap);
    }
    return true;
  },

  async moderateSaleListing(
    saleListingId: string,
    approvalStatus: ListingApprovalStatus,
    flaggedReason?: string
  ): Promise<boolean> {
    const res = await fetch(`/api/sale-listings/${encodeURIComponent(saleListingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({
        approvalStatus,
        flaggedReason: approvalStatus === 'approved' ? '' : flaggedReason,
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { saleListing?: import('../types/marketplace').SaleListing };
    const snap = loadSnapshot();
    const idx = snap.saleListings.findIndex((s) => s.id === saleListingId);
    if (idx !== -1 && data.saleListing) {
      snap.saleListings[idx] = data.saleListing;
      saveSnapshot(snap);
    }
    return true;
  },

  async deleteSaleListingPermanent(saleListingId: string): Promise<void> {
    const res = await fetch(`/api/sale-listings/${encodeURIComponent(saleListingId)}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(false),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? 'Unable to delete sale listing.');
    }
    const snap = loadSnapshot();
    snap.saleListings = snap.saleListings.filter((s) => s.id !== saleListingId);
    saveSnapshot(snap);
  },

  async verifyCommissionPayment(
    bookingId: string,
    action: 'mark_paid' | 'reject_submission' | 'waive',
    options?: { adminNote?: string; paymentRef?: string }
  ): Promise<Booking> {
    const res = await fetch(
      `/api/admin/commissions/${encodeURIComponent(bookingId)}/verify`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify({ action, ...options }),
      }
    );
    const parsed = await parseJsonResponse<{ booking?: Booking; error?: string }>(
      res,
      '/api/admin/commissions/verify'
    );
    if (!res.ok || !parsed.data?.booking) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to verify commission.'
      );
    }
    const snap = loadSnapshot();
    const idx = snap.bookings.findIndex((b) => b.id === bookingId);
    if (idx !== -1) {
      snap.bookings[idx] = parsed.data.booking;
      saveSnapshot(snap);
    }
    return parsed.data.booking;
  },

  async updateCommissionConfig(defaultRatePercent: number): Promise<CommissionConfig> {
    const res = await fetch('/api/admin/commission-config', {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ defaultRatePercent }),
    });
    const parsed = await parseJsonResponse<{
      commissionConfig?: CommissionConfig;
      error?: string;
    }>(res, '/api/admin/commission-config');
    if (!res.ok || !parsed.data?.commissionConfig) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to save commission rate.'
      );
    }
    const snap = loadSnapshot();
    snap.commissionConfig = parsed.data.commissionConfig;
    saveSnapshot(snap);
    return parsed.data.commissionConfig;
  },

  async createCategory(input: {
    label: string;
    shortLabel?: string;
    description?: string;
    commissionRatePercent?: number;
  }): Promise<CategoryMeta[]> {
    const res = await fetch('/api/admin/categories', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(input),
    });
    const parsed = await parseJsonResponse<{
      categories?: CategoryMeta[];
      error?: string;
    }>(res, '/api/admin/categories');
    if (!res.ok || !parsed.data?.categories) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to create category.');
    }
    const snap = loadSnapshot();
    snap.categories = parsed.data.categories;
    saveSnapshot(snap);
    return parsed.data.categories;
  },

  async updateCategory(
    categoryId: string,
    updates: Partial<Pick<CategoryMeta, 'label' | 'shortLabel' | 'description' | 'commissionRatePercent' | 'active'>>
  ): Promise<CategoryMeta[]> {
    const res = await fetch(`/api/admin/categories/${encodeURIComponent(categoryId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify(updates),
    });
    const parsed = await parseJsonResponse<{
      categories?: CategoryMeta[];
      error?: string;
    }>(res, '/api/admin/categories');
    if (!res.ok || !parsed.data?.categories) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to update category.');
    }
    const snap = loadSnapshot();
    snap.categories = parsed.data.categories;
    saveSnapshot(snap);
    return parsed.data.categories;
  },

  async moderateReview(
    reviewId: string,
    options: { moderationStatus?: 'visible' | 'hidden'; delete?: boolean }
  ): Promise<void> {
    const res = await fetch(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify(options),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? 'Unable to moderate review.');
    }
  },

  async assignStaffMember(input: {
    email?: string;
    userId?: string;
    permissions: StaffPermissions;
    assignedOwnerIds?: string[];
  }): Promise<User> {
    const res = await fetch('/api/admin/staff', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(input),
    });
    const parsed = await parseJsonResponse<{ staffUser?: User; error?: string }>(
      res,
      '/api/admin/staff'
    );
    if (!res.ok || !parsed.data?.staffUser) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to assign staff.');
    }
    return parsed.data.staffUser;
  },

  async updateStaffMember(
    userId: string,
    updates: {
      permissions?: StaffPermissions;
      assignedOwnerIds?: string[];
      revokeStaff?: boolean;
    }
  ): Promise<User> {
    const res = await fetch(`/api/admin/staff/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify(updates),
    });
    const parsed = await parseJsonResponse<{ staffUser?: User; error?: string }>(
      res,
      '/api/admin/staff'
    );
    if (!res.ok || !parsed.data?.staffUser) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to update staff.');
    }
    return parsed.data.staffUser;
  },

  async fetchAnalytics(): Promise<PlatformAnalytics | null> {
    const res = await fetch('/api/admin/analytics', {
      headers: await getAuthHeaders(false),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { analytics?: PlatformAnalytics };
    return data.analytics ?? null;
  },

  async downloadCommissionCsv(): Promise<void> {
    const res = await fetch('/api/admin/reports/commissions.csv', {
      headers: await getAuthHeaders(false),
    });
    if (!res.ok) {
      throw new Error('Unable to export commission report.');
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rentanything-commission-report-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  },

  async submitComplaint(input: {
    bookingId?: string;
    bookingReference?: string;
    reporterId: string;
    reporterName: string;
    listingId?: string;
    listingType?: 'rental' | 'sale';
    listingTitle?: string;
    targetUserId?: string;
    targetUserName?: string;
    reason: string;
    details: string;
    evidenceUrls?: string[];
  }): Promise<Complaint> {
    const res = await fetch('/api/complaints', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(input),
    });
    const parsed = await parseJsonResponse<{ complaint?: Complaint; error?: string }>(
      res,
      '/api/complaints'
    );
    if (!res.ok || !parsed.data?.complaint) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to submit dispute.');
    }
    const snap = loadSnapshot();
    snap.complaints.unshift(parsed.data.complaint);
    saveSnapshot(snap);
    return parsed.data.complaint;
  },

  async respondToDispute(
    complaintId: string,
    payload: { response: string; evidenceUrls?: string[] }
  ): Promise<Complaint> {
    const res = await fetch(
      `/api/complaints/${encodeURIComponent(complaintId)}/respond`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    const parsed = await parseJsonResponse<{ complaint?: Complaint; error?: string }>(
      res,
      '/api/complaints/respond'
    );
    if (!res.ok || !parsed.data?.complaint) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to post dispute response.'
      );
    }
    const snap = loadSnapshot();
    const idx = snap.complaints.findIndex((c) => c.id === complaintId);
    if (idx !== -1) {
      snap.complaints[idx] = parsed.data.complaint;
      saveSnapshot(snap);
    }
    return parsed.data.complaint;
  },

  async updateComplaintStatus(
    complaintId: string,
    status: ComplaintStatus,
    resolutionNote?: string
  ): Promise<void> {
    const res = await fetch(`/api/complaints/${encodeURIComponent(complaintId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ status, resolutionNote }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? 'Unable to update dispute.');
    }
    const data = (await res.json()) as { complaint?: Complaint };
    if (data.complaint) {
      const snap = loadSnapshot();
      const idx = snap.complaints.findIndex((c) => c.id === complaintId);
      if (idx !== -1) {
        snap.complaints[idx] = data.complaint;
        saveSnapshot(snap);
      }
    }
  },
};

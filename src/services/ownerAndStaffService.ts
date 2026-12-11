import { User } from '../types/marketplace';
import { getAuthHeaders, parseJsonResponse } from './apiClient';
import { loadSnapshot, saveSnapshot } from './storageEngine';

export interface OwnerVerificationSubmitPayload {
  accountType: 'individual' | 'business';
  businessName?: string;
  registrationNumber?: string;
  idType?: string;
  idNumber: string;
  idDocumentUrl?: string;
  businessDocumentUrl?: string;
  businessPhone: string;
  businessAddress: string;
  province: string;
  district: string;
  city: string;
}

export interface StaffRegisterBusinessPayload {
  ownerName: string;
  email: string;
  phone: string;
  accountType: 'individual' | 'business';
  businessName?: string;
  registrationNumber?: string;
  idType?: string;
  idNumber?: string;
  idDocumentUrl?: string;
  businessDocumentUrl?: string;
  businessAddress: string;
  province: string;
  district: string;
  city: string;
  ownerPermissionConfirmed: boolean;
}

export const ownerAndStaffService = {
  async submitOwnerVerification(payload: OwnerVerificationSubmitPayload): Promise<User> {
    const res = await fetch('/api/owners/verification', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonResponse<{ user?: User; error?: string }>(
      res,
      '/api/owners/verification'
    );
    if (!res.ok || !parsed.data?.user) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to submit verification.'
      );
    }

    const snap = loadSnapshot();
    const idx = snap.users.findIndex((u) => u.id === parsed.data!.user!.id);
    if (idx !== -1) {
      snap.users[idx] = parsed.data.user;
      saveSnapshot(snap);
    }
    return parsed.data.user;
  },

  async registerBusinessAsStaff(payload: StaffRegisterBusinessPayload): Promise<User> {
    const res = await fetch('/api/staff/businesses', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonResponse<{ owner?: User; error?: string }>(
      res,
      '/api/staff/businesses'
    );
    if (!res.ok || !parsed.data?.owner) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to register rental business.'
      );
    }
    return parsed.data.owner;
  },
};

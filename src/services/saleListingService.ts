import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  CategoryId,
  SaleCondition,
  SaleContactOption,
  SaleInquiry,
  SaleListing,
  SaleListingStatus,
} from '../types/marketplace';
import { getAuthHeaders, parseJsonResponse } from './apiClient';
import { loadSnapshot, saveSnapshot } from './storageEngine';

export interface CreateSaleListingInput {
  title: string;
  category: CategoryId;
  condition: SaleCondition;
  price: number;
  negotiable?: boolean;
  province?: string;
  district?: string;
  city: string;
  neighborhood: string;
  description: string;
  images: string[];
  contactOption: SaleContactOption;
  contactPhone?: string;
  contactEmail?: string;
  contactNote?: string;
}

export interface UpdateSaleListingInput {
  title?: string;
  category?: CategoryId;
  condition?: SaleCondition;
  price?: number;
  negotiable?: boolean;
  province?: string;
  district?: string;
  city?: string;
  neighborhood?: string;
  description?: string;
  images?: string[];
  contactOption?: SaleContactOption;
  contactPhone?: string;
  contactEmail?: string;
  contactNote?: string;
  status?: SaleListingStatus;
}

async function mirrorSaleListingToFirestore(item: SaleListing, isCreate: boolean): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  try {
    const ref = doc(db, 'sale_listings', item.id);
    if (isCreate) {
      await setDoc(ref, {
        sellerId: item.sellerId,
        title: item.title,
        category: item.category,
        condition: item.condition,
        price: item.price,
        city: item.city,
        neighborhood: item.neighborhood || '',
        description: item.description,
        contactOption: item.contactOption,
        ...(item.contactNote ? { contactNote: item.contactNote } : {}),
        status: item.status,
        approvalStatus: item.approvalStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: item.title,
        category: item.category,
        condition: item.condition,
        price: item.price,
        city: item.city,
        neighborhood: item.neighborhood || '',
        description: item.description,
        contactOption: item.contactOption,
        ...(item.contactNote ? { contactNote: item.contactNote } : {}),
        status: item.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking Firebase mirror when using custom Resend OTP verification
  }
}

export const saleListingService = {
  getAllSaleListings(): SaleListing[] {
    return loadSnapshot().saleListings;
  },

  getApprovedSaleListings(): SaleListing[] {
    return loadSnapshot().saleListings.filter((item) => item.approvalStatus === 'approved');
  },

  getSaleListingsBySeller(sellerId: string): SaleListing[] {
    return loadSnapshot().saleListings.filter(
      (item) => item.sellerId === sellerId && item.approvalStatus !== 'removed'
    );
  },

  async createSaleListing(input: CreateSaleListingInput): Promise<SaleListing> {
    const res = await fetch('/api/sale-listings', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(input),
    });
    const parsed = await parseJsonResponse<{ saleListing?: SaleListing; error?: string }>(
      res,
      '/api/sale-listings'
    );
    if (!res.ok || !parsed.data?.saleListing) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to publish product for sale.'
      );
    }

    const snap = loadSnapshot();
    snap.saleListings.unshift(parsed.data.saleListing);
    saveSnapshot(snap);
    void mirrorSaleListingToFirestore(parsed.data.saleListing, true);
    return parsed.data.saleListing;
  },

  async updateSaleListing(
    saleListingId: string,
    updates: UpdateSaleListingInput
  ): Promise<SaleListing> {
    const res = await fetch(`/api/sale-listings/${encodeURIComponent(saleListingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify(updates),
    });
    const parsed = await parseJsonResponse<{ saleListing?: SaleListing; error?: string }>(
      res,
      `/api/sale-listings/${saleListingId}`
    );
    if (!res.ok || !parsed.data?.saleListing) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to update sale listing.'
      );
    }

    const fresh = loadSnapshot();
    const idx = fresh.saleListings.findIndex((item) => item.id === saleListingId);
    if (idx !== -1) {
      fresh.saleListings[idx] = parsed.data.saleListing;
      saveSnapshot(fresh);
    }
    void mirrorSaleListingToFirestore(parsed.data.saleListing, false);
    return parsed.data.saleListing;
  },

  async deleteSaleListing(saleListingId: string): Promise<void> {
    const res = await fetch(`/api/sale-listings/${encodeURIComponent(saleListingId)}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(false),
    });
    const parsed = await parseJsonResponse<{ ok?: boolean; error?: string }>(
      res,
      `/api/sale-listings/${saleListingId}`
    );
    if (!res.ok) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to delete sale listing.'
      );
    }

    const snap = loadSnapshot();
    snap.saleListings = snap.saleListings.filter((item) => item.id !== saleListingId);
    saveSnapshot(snap);

    if (auth.currentUser && auth.currentUser.emailVerified) {
      try {
        await deleteDoc(doc(db, 'sale_listings', saleListingId));
      } catch {
        // Non-blocking mirror cleanup
      }
    }
  },

  async sendInquiry(
    saleListingId: string,
    payload: { message: string; buyerPhone?: string }
  ): Promise<SaleInquiry> {
    const res = await fetch(
      `/api/sale-listings/${encodeURIComponent(saleListingId)}/inquire`,
      {
        method: 'POST',
        headers: await getAuthHeaders(),
        body: JSON.stringify(payload),
      }
    );
    const parsed = await parseJsonResponse<{ inquiry?: SaleInquiry; error?: string }>(
      res,
      `/api/sale-listings/${saleListingId}/inquire`
    );
    if (!res.ok || !parsed.data?.inquiry) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to send message to seller.'
      );
    }

    const snap = loadSnapshot();
    snap.saleInquiries.unshift(parsed.data.inquiry);
    saveSnapshot(snap);
    return parsed.data.inquiry;
  },

  async replyInquiry(inquiryId: string, sellerReply: string): Promise<SaleInquiry> {
    const res = await fetch(`/api/sale-inquiries/${encodeURIComponent(inquiryId)}/reply`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ sellerReply }),
    });
    const parsed = await parseJsonResponse<{ inquiry?: SaleInquiry; error?: string }>(
      res,
      `/api/sale-inquiries/${inquiryId}/reply`
    );
    if (!res.ok || !parsed.data?.inquiry) {
      throw new Error(
        parsed.data?.error ?? parsed.errorMessage ?? 'Unable to send reply.'
      );
    }

    const snap = loadSnapshot();
    const idx = snap.saleInquiries.findIndex((inq) => inq.id === inquiryId);
    if (idx !== -1) {
      snap.saleInquiries[idx] = parsed.data.inquiry;
      saveSnapshot(snap);
    }
    return parsed.data.inquiry;
  },
};

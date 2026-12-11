import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  AvailabilityStatus,
  CategoryId,
  PricingTiers,
  RentalItem,
} from '../types/marketplace';
import { getAuthHeaders, parseJsonResponse } from './apiClient';
import { loadSnapshot, saveSnapshot } from './storageEngine';

export interface CreateListingInput {
  ownerId: string;
  ownerPermissionConfirmed?: boolean;
  title: string;
  category: CategoryId;
  country?: string;
  province?: string;
  district?: string;
  city: string;
  neighborhood: string;
  area?: string;
  latitude?: number;
  longitude?: number;
  isApproximateLocation?: boolean;
  pickupAreaLabel?: string;
  description: string;
  specs: string[];
  includedItems: string[];
  images: string[];
  pricing: PricingTiers;
}

export interface UpdateListingInput {
  title: string;
  category: CategoryId;
  country?: string;
  province?: string;
  district?: string;
  city: string;
  neighborhood: string;
  area?: string;
  latitude?: number;
  longitude?: number;
  isApproximateLocation?: boolean;
  pickupAreaLabel?: string;
  description: string;
  specs: string[];
  includedItems: string[];
  images: string[];
  pricing: PricingTiers;
  availability: AvailabilityStatus;
}

async function mirrorListingToFirestore(item: RentalItem, isCreate: boolean): Promise<void> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) return;
  try {
    const ref = doc(db, 'listings', item.id);
    const hasCoords =
      typeof item.latitude === 'number' &&
      Number.isFinite(item.latitude) &&
      typeof item.longitude === 'number' &&
      Number.isFinite(item.longitude);

    const locationFields = {
      country: item.country || 'Nepal',
      ...(item.province ? { province: item.province } : {}),
      ...(item.district ? { district: item.district } : {}),
      city: item.city,
      neighborhood: item.neighborhood || '',
      area: item.area || item.neighborhood || '',
      ...(hasCoords ? { latitude: item.latitude, longitude: item.longitude } : {}),
      ...(typeof item.isApproximateLocation === 'boolean'
        ? { isApproximateLocation: item.isApproximateLocation }
        : {}),
      ...(item.pickupAreaLabel ? { pickupAreaLabel: item.pickupAreaLabel } : {}),
    };

    if (isCreate) {
      await setDoc(ref, {
        ownerId: item.ownerId,
        title: item.title,
        category: item.category,
        ...locationFields,
        description: item.description,
        dailyPrice: item.pricing.daily,
        securityDeposit: item.pricing.securityDeposit,
        availability: item.availability,
        approvalStatus: item.approvalStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        title: item.title,
        category: item.category,
        ...locationFields,
        description: item.description,
        dailyPrice: item.pricing.daily,
        securityDeposit: item.pricing.securityDeposit,
        availability: item.availability,
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-blocking Firebase mirror when using custom Resend OTP verification or local fallback
  }
}

export const listingService = {
  getAllListings(): RentalItem[] {
    return loadSnapshot().listings;
  },

  getApprovedListings(): RentalItem[] {
    return loadSnapshot().listings.filter((item) => item.approvalStatus === 'approved');
  },

  getListingsByOwner(ownerId: string): RentalItem[] {
    return loadSnapshot().listings.filter(
      (item) => item.ownerId === ownerId && item.approvalStatus !== 'removed'
    );
  },

  async createListing(input: CreateListingInput): Promise<RentalItem> {
    const res = await fetch('/api/listings', {
      method: 'POST',
      headers: await getAuthHeaders(),
      body: JSON.stringify(input),
    });
    const parsed = await parseJsonResponse<{ listing?: RentalItem; error?: string }>(
      res,
      '/api/listings'
    );
    if (!res.ok || !parsed.data?.listing) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to publish listing.');
    }

    const snap = loadSnapshot();
    snap.listings.unshift(parsed.data.listing);
    saveSnapshot(snap);
    void mirrorListingToFirestore(parsed.data.listing, true);
    return parsed.data.listing;
  },

  async updateListing(listingId: string, updates: UpdateListingInput): Promise<RentalItem | null> {
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify(updates),
    });
    const parsed = await parseJsonResponse<{ listing?: RentalItem; error?: string }>(
      res,
      `/api/listings/${listingId}`
    );
    if (!res.ok || !parsed.data?.listing) {
      throw new Error(parsed.data?.error ?? parsed.errorMessage ?? 'Unable to update listing.');
    }

    const fresh = loadSnapshot();
    const fIdx = fresh.listings.findIndex((item) => item.id === listingId);
    if (fIdx !== -1) {
      fresh.listings[fIdx] = parsed.data.listing;
      saveSnapshot(fresh);
    }
    void mirrorListingToFirestore(parsed.data.listing, false);
    return parsed.data.listing;
  },

  async updateAvailability(
    listingId: string,
    availability: AvailabilityStatus
  ): Promise<RentalItem | null> {
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}`, {
      method: 'PATCH',
      headers: await getAuthHeaders(),
      body: JSON.stringify({ availability }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { listing: RentalItem };
    const fresh = loadSnapshot();
    const fIdx = fresh.listings.findIndex((item) => item.id === listingId);
    if (fIdx !== -1) {
      fresh.listings[fIdx] = data.listing;
      saveSnapshot(fresh);
    }
    void mirrorListingToFirestore(data.listing, false);
    return data.listing;
  },

  async deleteListing(listingId: string): Promise<void> {
    const res = await fetch(`/api/listings/${encodeURIComponent(listingId)}`, {
      method: 'DELETE',
      headers: await getAuthHeaders(false),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? 'Unable to delete listing.');
    }
    const snap = loadSnapshot();
    snap.listings = snap.listings.filter((item) => item.id !== listingId);
    saveSnapshot(snap);

    if (auth.currentUser && auth.currentUser.emailVerified) {
      try {
        await deleteDoc(doc(db, 'listings', listingId));
      } catch {
        // Non-blocking mirror cleanup
      }
    }
  },

  toggleFavorite(userId: string, listingId: string): string[] {
    const snap = loadSnapshot();
    const current = snap.favorites[userId] ?? [];
    const exists = current.includes(listingId);
    const updated = exists
      ? current.filter((id) => id !== listingId)
      : [...current, listingId];
    snap.favorites[userId] = updated;
    saveSnapshot(snap);
    return updated;
  },

  getFavorites(userId: string | null): string[] {
    if (!userId) return [];
    const snap = loadSnapshot();
    return snap.favorites[userId] ?? [];
  },
};

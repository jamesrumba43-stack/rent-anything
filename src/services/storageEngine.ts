import { auth } from '../firebase';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_COMMISSION_CONFIG,
} from './defaultCatalog';
import {
  Booking,
  CategoryMeta,
  CommissionConfig,
  Complaint,
  PlatformAnalytics,
  RentalItem,
  Review,
  SaleInquiry,
  SaleListing,
  StaffActivityLog,
  User,
} from '../types/marketplace';
import { getAuthHeaders } from './apiClient';
import { normalizeBookingRecord } from './config';

export interface MarketplaceSnapshot {
  users: User[];
  listings: RentalItem[];
  bookings: Booking[];
  reviews: Review[];
  complaints: Complaint[];
  saleListings: SaleListing[];
  saleInquiries: SaleInquiry[];
  categories: CategoryMeta[];
  commissionConfig: CommissionConfig;
  staffActivityLogs: StaffActivityLog[];
  analytics?: PlatformAnalytics | null;
  favorites: Record<string, string[]>;
  currentUserId: string | null;
  requiresOtpVerification?: boolean;
  emailProviderConfigured?: boolean;
  otpStatus?: {
    hasPendingChallenge: boolean;
    expiresAt: number | null;
    cooldownRemainingSeconds: number;
    attemptsRemaining: number;
  } | null;
}

// Bumped storage key so legacy cached seed listings are never resurrected
const STORAGE_KEY = 'rentanything_nepal_store_v6';
const CACHED_PROFILE_KEY = 'rentanything_cached_profile_v1';

export function saveCachedUserProfile(user: User | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!user) {
      window.localStorage.removeItem(CACHED_PROFILE_KEY);
      return;
    }
    const safeProfile: User = {
      id: user.id,
      firebaseUid: user.firebaseUid,
      name: user.name,
      email: user.email,
      phone: user.phone || '',
      province: user.province,
      district: user.district,
      city: user.city,
      country: user.country || 'Nepal',
      role: user.role,
      verifiedOwner: Boolean(user.verifiedOwner),
      emailVerified: Boolean(user.emailVerified),
      firebaseEmailVerified: Boolean(user.firebaseEmailVerified),
      verificationPending: Boolean(user.verificationPending),
      avatarUrl: user.avatarUrl,
      bio: user.bio,
      joinedAt: user.joinedAt,
      responseRate: user.responseRate,
      ownerRating: user.ownerRating,
      ownerReviewCount: user.ownerReviewCount,
      suspended: Boolean(user.suspended),
    };
    window.localStorage.setItem(CACHED_PROFILE_KEY, JSON.stringify(safeProfile));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadCachedUserProfile(identity?: {
  uid?: string;
  email?: string | null;
}): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CACHED_PROFILE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as User;
    if (!parsed || !parsed.id) return null;
    if (identity?.uid || identity?.email) {
      const uidMatch =
        Boolean(identity.uid) &&
        (parsed.firebaseUid === identity.uid || parsed.id === identity.uid);
      const emailMatch =
        Boolean(identity.email) &&
        Boolean(parsed.email) &&
        parsed.email.toLowerCase() === identity.email!.toLowerCase();
      if (!uidMatch && !emailMatch) {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearCachedUserProfile(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CACHED_PROFILE_KEY);
  } catch {
    // Ignore storage issues
  }
}

function createInitialSnapshot(): MarketplaceSnapshot {
  return {
    users: [],
    listings: [],
    bookings: [],
    reviews: [],
    complaints: [],
    saleListings: [],
    saleInquiries: [],
    categories: structuredClone(DEFAULT_CATEGORIES),
    commissionConfig: structuredClone(DEFAULT_COMMISSION_CONFIG),
    staffActivityLogs: [],
    analytics: null,
    favorites: {},
    currentUserId: null,
    requiresOtpVerification: false,
  };
}

export function loadSnapshot(): MarketplaceSnapshot {
  try {
    // Clean up legacy v5 cached sample data if present
    window.localStorage.removeItem('rentanything_nepal_store_v5');
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialSnapshot();
      saveSnapshot(initial);
      return initial;
    }
    const parsed = JSON.parse(raw) as Partial<MarketplaceSnapshot>;
    if (!parsed.users || !parsed.listings || !parsed.bookings) {
      const initial = createInitialSnapshot();
      saveSnapshot(initial);
      return initial;
    }
    return {
      users: parsed.users,
      listings: parsed.listings,
      bookings: parsed.bookings.map((b) => normalizeBookingRecord(b)),
      reviews: parsed.reviews ?? [],
      complaints: parsed.complaints ?? [],
      saleListings: Array.isArray(parsed.saleListings) ? parsed.saleListings : [],
      saleInquiries: Array.isArray(parsed.saleInquiries) ? parsed.saleInquiries : [],
      categories:
        Array.isArray(parsed.categories) && parsed.categories.length > 0
          ? parsed.categories
          : structuredClone(DEFAULT_CATEGORIES),
      commissionConfig:
        parsed.commissionConfig ?? structuredClone(DEFAULT_COMMISSION_CONFIG),
      staffActivityLogs: parsed.staffActivityLogs ?? [],
      analytics: parsed.analytics ?? null,
      favorites: parsed.favorites ?? {},
      currentUserId: parsed.currentUserId ?? null,
      requiresOtpVerification: Boolean(parsed.requiresOtpVerification),
      emailProviderConfigured: parsed.emailProviderConfigured,
      otpStatus: parsed.otpStatus ?? null,
    };
  } catch {
    return createInitialSnapshot();
  }
}

export function saveSnapshot(snapshot: MarketplaceSnapshot): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota issues
  }
}

type ServerStateResponse = {
  currentUser?: User | null;
  requiresOtpVerification?: boolean;
  emailProviderConfigured?: boolean;
  otpStatus?: MarketplaceSnapshot['otpStatus'];
  users: User[];
  listings: RentalItem[];
  bookings: Booking[];
  reviews: Review[];
  complaints: Complaint[];
  saleListings?: SaleListing[];
  saleInquiries?: SaleInquiry[];
  categories?: CategoryMeta[];
  commissionConfig?: CommissionConfig;
  staffActivityLogs?: StaffActivityLog[];
  analytics?: PlatformAnalytics | null;
};

export async function syncSnapshotFromServer(): Promise<{
  snapshot: MarketplaceSnapshot;
  pendingUser: User | null;
} | null> {
  try {
    const fetchState = async (forceRefreshToken: boolean): Promise<ServerStateResponse | null> => {
      const headers = await getAuthHeaders(false, forceRefreshToken);
      const res = await fetch('/api/state', { headers });
      if (!res.ok) return null;
      return (await res.json()) as ServerStateResponse;
    };

    let serverData = await fetchState(false);
    if (!serverData) return null;

    // If Firebase still has an authenticated user locally but /api/state returned null
    // (for instance because a cached 1-hour ID token just expired while app was closed),
    // force-refresh the Firebase ID token once and retry before treating as signed out.
    if (!serverData.currentUser && auth.currentUser) {
      const retried = await fetchState(true);
      if (retried) {
        serverData = retried;
      }
    }

    const local = loadSnapshot();
    const isVerifiedSession =
      Boolean(serverData.currentUser) && !serverData.requiresOtpVerification;

    if (serverData.currentUser) {
      saveCachedUserProfile(serverData.currentUser);
    } else if (!auth.currentUser) {
      clearCachedUserProfile();
    }

    const merged: MarketplaceSnapshot = {
      users: serverData.users ?? [],
      listings: serverData.listings ?? [],
      bookings: (serverData.bookings ?? []).map((b) => normalizeBookingRecord(b)),
      reviews: serverData.reviews ?? [],
      complaints: serverData.complaints ?? [],
      saleListings: serverData.saleListings ?? [],
      saleInquiries: serverData.saleInquiries ?? [],
      categories:
        Array.isArray(serverData.categories) && serverData.categories.length > 0
          ? serverData.categories
          : structuredClone(DEFAULT_CATEGORIES),
      commissionConfig:
        serverData.commissionConfig ?? structuredClone(DEFAULT_COMMISSION_CONFIG),
      staffActivityLogs: serverData.staffActivityLogs ?? [],
      analytics: serverData.analytics ?? null,
      favorites: local.favorites,
      currentUserId: isVerifiedSession ? serverData.currentUser!.id : null,
      requiresOtpVerification: Boolean(serverData.requiresOtpVerification),
      emailProviderConfigured: serverData.emailProviderConfigured,
      otpStatus: serverData.otpStatus ?? null,
    };
    saveSnapshot(merged);
    return {
      snapshot: merged,
      pendingUser: serverData.requiresOtpVerification
        ? serverData.currentUser ?? null
        : null,
    };
  } catch {
    return null;
  }
}

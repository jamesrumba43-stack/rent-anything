import 'dotenv/config';
import express from 'express';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { findProvinceForDistrict } from './src/data/nepalGeography.ts';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_COMMISSION_CONFIG,
} from './src/services/defaultCatalog.ts';
import {
  EmailProviderNotConfiguredError,
  getEmailProviderStatus,
  ResendDeliveryError,
  sendOtpVerificationEmail,
} from './src/server/emailService.ts';
import { verifyFirebaseBearerToken } from './src/server/firebaseTokenVerifier.ts';
import type { VerifiedFirebaseCaller } from './src/server/firebaseTokenVerifier.ts';
import {
  clearOtpChallenge,
  createOtpChallenge,
  getChallengeStatus,
  verifyOtpChallenge,
} from './src/server/otpService.ts';
import {
  calculateRentalCost,
  computeCommissionBreakdown,
  isOnlinePaymentMethod,
  normalizeBookingRecord,
  PAYMENT_METHODS,
  resolveCommissionRatePercent,
} from './src/services/config.ts';
import type {
  AvailabilityStatus,
  Booking,
  BookingStatus,
  CategoryMeta,
  CommissionConfig,
  Complaint,
  ComplaintStatus,
  DisputeEvidence,
  ListingApprovalStatus,
  OwnerVerificationProfile,
  PaymentMethodId,
  PaymentStatus,
  PlatformAnalytics,
  RefundStatus,
  RentalItem,
  Review,
  SaleCondition,
  SaleContactOption,
  SaleInquiry,
  SaleListing,
  SaleListingStatus,
  StaffActivityLog,
  StaffPermissions,
  User,
} from './src/types/marketplace.ts';

interface PersistedDatabase {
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
}

const BOOTSTRAP_ADMIN_EMAIL = 'jamesrumba43@gmail.com';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'marketplace.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

function ensureDataDirs(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

function createInitialDb(): PersistedDatabase {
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
  };
}

function readDb(): PersistedDatabase {
  ensureDataDirs();
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.listings) || !Array.isArray(parsed.bookings)) {
      const initial = createInitialDb();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
      return initial;
    }
    return {
      users: parsed.users.map((u) => ({
        ...u,
        emailVerified: u.emailVerified ?? true,
      })),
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
    };
  } catch {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

function writeDb(db: PersistedDatabase): void {
  ensureDataDirs();
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

function getExtFromMime(mimeType: string): string {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('gif')) return 'gif';
  return 'jpg';
}

function isValidSafeAvatarUrl(url: unknown, callerUid?: string): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (trimmed === '') return true;
  if (trimmed.length > 1000) return false;
  if (trimmed.startsWith('https://')) return true;
  if (trimmed.startsWith('/api/uploads/')) {
    const base = path.basename(trimmed);
    if (base.startsWith('avatar_') && callerUid) {
      const safeUid = callerUid.replace(/[^a-zA-Z0-9_-]/g, '');
      return base.startsWith(`avatar_${safeUid}_`);
    }
    return true;
  }
  return false;
}

function isValidAvatarBinary(buf: Buffer, ext: 'jpg' | 'png'): boolean {
  if (buf.length < 12 || buf.length > 3 * 1024 * 1024) return false;
  if (ext === 'png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function sanitizePublicUser(u: User, includeAssignedContact = false): User {
  const publicVerification: OwnerVerificationProfile | undefined = u.ownerVerification
    ? {
        accountType: u.ownerVerification.accountType,
        businessName: u.ownerVerification.businessName,
        businessPhone: includeAssignedContact ? u.ownerVerification.businessPhone : '',
        businessAddress: includeAssignedContact ? u.ownerVerification.businessAddress : '',
        province: u.ownerVerification.province,
        district: u.ownerVerification.district,
        city: u.ownerVerification.city,
        status: u.ownerVerification.status,
      }
    : undefined;

  return {
    id: u.id,
    name: u.name,
    email: includeAssignedContact ? u.email : '',
    phone: includeAssignedContact ? u.phone : '',
    province: u.province,
    district: u.district,
    city: u.city,
    country: u.country,
    role: u.role === 'admin' ? 'owner' : u.role,
    verifiedOwner: u.verifiedOwner,
    emailVerified: u.emailVerified,
    ownerVerification: publicVerification,
    bio: u.bio,
    avatarUrl: u.avatarUrl,
    joinedAt: u.joinedAt,
    responseRate: u.responseRate,
    ownerRating: u.ownerRating,
    ownerReviewCount: u.ownerReviewCount,
  };
}

function sanitizeSaleListingForViewer(item: SaleListing, viewer: User | null): SaleListing {
  const isOwnerOrAdmin =
    Boolean(viewer) && (viewer!.id === item.sellerId || viewer!.role === 'admin');
  if (isOwnerOrAdmin) return item;

  if (!viewer) {
    return {
      ...item,
      contactPhone: undefined,
      contactEmail: undefined,
    };
  }

  const allowPhone =
    item.contactOption === 'phone_message' || item.contactOption === 'phone_only';
  const allowEmail = item.contactOption === 'email_message';
  return {
    ...item,
    contactPhone: allowPhone ? item.contactPhone : undefined,
    contactEmail: allowEmail ? item.contactEmail : undefined,
  };
}

function findUserForCaller(db: PersistedDatabase, caller: VerifiedFirebaseCaller): User | undefined {
  return db.users.find(
    (u) =>
      u.firebaseUid === caller.uid ||
      u.id === caller.uid ||
      (u.email && u.email.toLowerCase() === caller.email.toLowerCase())
  );
}

function recomputeRatings(db: PersistedDatabase, listingId: string): void {
  const listing = db.listings.find((l) => l.id === listingId);
  if (!listing) return;

  const visibleListingReviews = db.reviews.filter(
    (r) => r.listingId === listingId && r.moderationStatus !== 'hidden'
  );
  if (visibleListingReviews.length === 0) {
    listing.rating = 0;
    listing.reviewCount = 0;
  } else {
    const avg =
      visibleListingReviews.reduce((sum, r) => sum + r.rating, 0) /
      visibleListingReviews.length;
    listing.rating = Number(avg.toFixed(2));
    listing.reviewCount = visibleListingReviews.length;
  }

  const ownerListingIds = new Set(
    db.listings.filter((l) => l.ownerId === listing.ownerId).map((l) => l.id)
  );
  const ownerReviews = db.reviews.filter(
    (r) => ownerListingIds.has(r.listingId) && r.moderationStatus !== 'hidden'
  );
  const owner = db.users.find((u) => u.id === listing.ownerId);
  if (owner) {
    if (ownerReviews.length === 0) {
      owner.ownerRating = 0;
      owner.ownerReviewCount = 0;
    } else {
      const ownerAvg =
        ownerReviews.reduce((sum, r) => sum + r.rating, 0) / ownerReviews.length;
      owner.ownerRating = Number(ownerAvg.toFixed(2));
      owner.ownerReviewCount = ownerReviews.length;
    }
  }
}

function computePlatformAnalytics(db: PersistedDatabase): PlatformAnalytics {
  const activeUsers = db.users.filter((u) => !u.suspended);
  const totalCustomers = activeUsers.filter((u) => u.role === 'customer').length;
  const totalOwners = activeUsers.filter((u) => u.role === 'owner').length;
  const totalVerifiedOwners = activeUsers.filter((u) => u.verifiedOwner).length;
  const totalRentalBusinesses = activeUsers.filter(
    (u) =>
      u.ownerVerification?.accountType === 'business' &&
      u.ownerVerification?.status === 'approved'
  ).length;

  const liveListings = db.listings.filter((l) => l.approvalStatus !== 'removed');
  const approvedListings = liveListings.filter((l) => l.approvalStatus === 'approved').length;
  const pendingListings = liveListings.filter((l) => l.approvalStatus === 'pending').length;

  const totalBookings = db.bookings.length;
  const completedBookings = db.bookings.filter((b) => b.status === 'completed');

  let totalRentalTransactionValue = 0;
  let totalCommissionEarned = 0;
  let outstandingCommission = 0;
  let paidCommission = 0;

  const monthlyMap = new Map<
    string,
    {
      month: string;
      bookings: number;
      completedRentals: number;
      rentalValue: number;
      commissionEarned: number;
    }
  >();

  for (const b of db.bookings) {
    const month = (b.createdAt || new Date().toISOString().slice(0, 10)).slice(0, 7);
    const entry = monthlyMap.get(month) ?? {
      month,
      bookings: 0,
      completedRentals: 0,
      rentalValue: 0,
      commissionEarned: 0,
    };
    entry.bookings += 1;

    if (b.status === 'completed') {
      const rate =
        b.commission?.ratePercent ??
        resolveCommissionRatePercent(
          b.listingCategory,
          db.categories,
          db.commissionConfig
        );
      const calc =
        b.commission ??
        computeCommissionBreakdown(b.breakdown.baseRentalCost, rate);

      totalRentalTransactionValue += calc.totalRentalAmount;
      totalCommissionEarned += calc.commissionAmount;
      if (b.commission?.status === 'paid') {
        paidCommission += calc.commissionAmount;
      } else if (b.commission?.status !== 'waived') {
        outstandingCommission += calc.commissionAmount;
      }

      entry.completedRentals += 1;
      entry.rentalValue += calc.totalRentalAmount;
      entry.commissionEarned += calc.commissionAmount;
    }
    monthlyMap.set(month, entry);
  }

  const monthlyGrowth = Array.from(monthlyMap.values()).sort((a, b) =>
    a.month.localeCompare(b.month)
  );

  return {
    totalCustomers,
    totalOwners,
    totalVerifiedOwners,
    totalRentalBusinesses,
    totalListings: liveListings.length,
    approvedListings,
    pendingListings,
    totalBookings,
    completedRentals: completedBookings.length,
    totalRentalTransactionValue,
    totalCommissionEarned,
    outstandingCommission,
    paidCommission,
    monthlyGrowth,
  };
}

async function requireFirebaseCaller(
  req: Request,
  res: Response
): Promise<VerifiedFirebaseCaller | null> {
  const caller = await verifyFirebaseBearerToken(req.headers.authorization);
  if (!caller) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return null;
  }
  return caller;
}

async function requireVerifiedActor(
  req: Request,
  res: Response,
  db: PersistedDatabase
): Promise<{ caller: VerifiedFirebaseCaller; user: User } | null> {
  const caller = await requireFirebaseCaller(req, res);
  if (!caller) return null;

  const user = findUserForCaller(db, caller);
  if (!user) {
    res.status(401).json({
      error: 'Account setup is incomplete. Please register and verify your email OTP.',
      requiresOtpVerification: true,
    });
    return null;
  }

  if (user.suspended) {
    res.status(401).json({ error: 'This account has been suspended by marketplace safety.' });
    return null;
  }

  if (user.emailVerified !== true) {
    res.status(401).json({
      error: 'Email OTP verification is required before accessing this feature.',
      requiresOtpVerification: true,
    });
    return null;
  }

  return { caller, user };
}

function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Public real listings query endpoint for Explore
  app.get('/api/listings', (req, res) => {
    const db = readDb();
    const { category, city, district, province, q } = req.query;
    const queryText = typeof q === 'string' ? q.trim().toLowerCase() : '';

    const approved = db.listings.filter((item) => {
      if (item.approvalStatus !== 'approved') return false;
      if (typeof category === 'string' && category !== 'all' && item.category !== category) {
        return false;
      }
      if (
        typeof province === 'string' &&
        province &&
        province !== 'all' &&
        (item.province ?? findProvinceForDistrict(item.district ?? '')).toLowerCase() !==
          province.toLowerCase()
      ) {
        return false;
      }
      if (
        typeof district === 'string' &&
        district &&
        district !== 'all' &&
        (item.district ?? '').toLowerCase() !== district.toLowerCase()
      ) {
        return false;
      }
      if (
        typeof city === 'string' &&
        city &&
        city !== 'all' &&
        item.city.toLowerCase() !== city.toLowerCase()
      ) {
        return false;
      }
      if (queryText) {
        const hay = `${item.title} ${item.description} ${item.city} ${item.district ?? ''} ${item.neighborhood} ${item.category}`.toLowerCase();
        if (!hay.includes(queryText)) return false;
      }
      return true;
    });

    res.json({ listings: approved });
  });

  // Listing calendar blocked ranges (non-PII dates only)
  app.get('/api/listings/:id/calendar', (req, res) => {
    const db = readDb();
    const listing = db.listings.find((l) => l.id === req.params.id);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const blockedRanges = db.bookings
      .filter(
        (b) =>
          b.listingId === listing.id &&
          (b.status === 'pending' || b.status === 'confirmed')
      )
      .map((b) => ({
        startDate: b.startDate,
        endDate: b.endDate,
        status: b.status,
      }));
    res.json({ listingId: listing.id, blockedRanges });
  });

  // Public real BUY/SELL listings query endpoint (strictly separate from rental listings)
  app.get('/api/sale-listings', (req, res) => {
    const db = readDb();
    const { category, condition, city, district, province, q } = req.query;
    const queryText = typeof q === 'string' ? q.trim().toLowerCase() : '';

    const approved = db.saleListings
      .filter((item) => {
        if (item.approvalStatus !== 'approved') return false;
        if (typeof category === 'string' && category !== 'all' && item.category !== category) {
          return false;
        }
        if (typeof condition === 'string' && condition !== 'all' && item.condition !== condition) {
          return false;
        }
        if (
          typeof province === 'string' &&
          province &&
          province !== 'all' &&
          (item.province ?? findProvinceForDistrict(item.district ?? '')).toLowerCase() !==
            province.toLowerCase()
        ) {
          return false;
        }
        if (
          typeof district === 'string' &&
          district &&
          district !== 'all' &&
          (item.district ?? '').toLowerCase() !== district.toLowerCase()
        ) {
          return false;
        }
        if (
          typeof city === 'string' &&
          city &&
          city !== 'all' &&
          item.city.toLowerCase() !== city.toLowerCase()
        ) {
          return false;
        }
        if (queryText) {
          const hay = `${item.title} ${item.description} ${item.city} ${item.district ?? ''} ${item.neighborhood} ${item.category} ${item.condition}`.toLowerCase();
          if (!hay.includes(queryText)) return false;
        }
        return true;
      })
      .map((item) => sanitizeSaleListingForViewer(item, null));

    res.json({ saleListings: approved });
  });

  // Serve uploaded real product/document/evidence images safely confined to UPLOADS_DIR
  app.get('/api/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename);
    const filePath = path.resolve(UPLOADS_DIR, safeName);
    if (!filePath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid image path' });
      return;
    }
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }
    res.sendFile(filePath);
  });

  // Upload one or multiple base64 images (verified users only)
  app.post('/api/uploads', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    ensureDataDirs();
    const files = req.body?.files as Array<{ dataUrl: string; mimeType?: string }> | undefined;
    if (!Array.isArray(files) || files.length === 0 || files.length > 10) {
      res.status(400).json({ error: 'Provide between 1 and 10 image files.' });
      return;
    }

    const urls: string[] = [];
    for (const file of files) {
      if (!file?.dataUrl || typeof file.dataUrl !== 'string') continue;
      const match = file.dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp|gif));base64,(.+)$/i);
      if (!match) continue;
      const mimeType = file.mimeType || match[1];
      const base64Data = match[2];
      const ext = getExtFromMime(mimeType);
      const filename = `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) continue;
      fs.writeFileSync(targetPath, Buffer.from(base64Data, 'base64'));
      urls.push(`/api/uploads/${filename}`);
    }

    if (urls.length === 0) {
      res.status(400).json({ error: 'Invalid image data' });
      return;
    }

    res.status(201).json({ urls });
  }));

  // Upload authenticated user's own profile picture (JPG, JPEG, PNG only; works during Sign-Up & Profile Edit)
  app.post('/api/uploads/avatar', asyncHandler(async (req, res) => {
    const caller = await requireFirebaseCaller(req, res);
    if (!caller) return;

    const dataUrl = req.body?.dataUrl;
    const requestedMime = typeof req.body?.mimeType === 'string' ? req.body.mimeType.toLowerCase() : '';
    if (typeof dataUrl !== 'string') {
      res.status(400).json({ error: 'Profile image payload is required.' });
      return;
    }

    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) {
      res.status(400).json({
        error: 'Unsupported file format. Only JPG, JPEG, and PNG images are allowed.',
      });
      return;
    }

    const mimeType = (requestedMime || match[1]).toLowerCase();
    if (!['image/jpeg', 'image/jpg', 'image/png'].includes(mimeType)) {
      res.status(400).json({
        error: 'Unsupported file format. Only JPG, JPEG, and PNG images are allowed.',
      });
      return;
    }

    const ext: 'jpg' | 'png' = mimeType.includes('png') ? 'png' : 'jpg';
    const buffer = Buffer.from(match[2], 'base64');
    if (!isValidAvatarBinary(buffer, ext)) {
      res.status(400).json({
        error: 'Invalid or oversized JPG/PNG image (maximum 3 MB after optimization).',
      });
      return;
    }

    ensureDataDirs();
    const safeUid = caller.uid.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!safeUid) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }

    // Clean up older local avatar files belonging strictly to this same user
    try {
      for (const existingFile of fs.readdirSync(UPLOADS_DIR)) {
        if (existingFile.startsWith(`avatar_${safeUid}_`)) {
          fs.unlinkSync(path.resolve(UPLOADS_DIR, existingFile));
        }
      }
    } catch {
      // Non-fatal cleanup error
    }

    const filename = `avatar_${safeUid}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid avatar path.' });
      return;
    }

    fs.writeFileSync(targetPath, buffer);
    const url = `/api/uploads/${filename}`;

    // If user record already exists, persist immediately on their account
    const db = readDb();
    const userIdx = db.users.findIndex(
      (u) => u.firebaseUid === caller.uid || u.id === caller.uid || u.email.toLowerCase() === caller.email
    );
    if (userIdx !== -1) {
      db.users[userIdx] = {
        ...db.users[userIdx],
        avatarUrl: url,
      };
      writeDb(db);
    }

    res.status(201).json({ url });
  }));

  // Email provider status & duplicate email availability check
  app.post('/api/auth/check-email', (req, res) => {
    const rawEmail = String(req.body?.email ?? '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const db = readDb();
    const existing = db.users.find((u) => u.email.toLowerCase() === rawEmail);
    const provider = getEmailProviderStatus();

    if (existing) {
      if (existing.emailVerified === false) {
        res.status(409).json({
          available: false,
          reason: 'pending_verification',
          emailProviderConfigured: provider.configured,
          error:
            'This email is already registered and awaiting OTP verification. Sign in with your password to verify your code.',
        });
        return;
      }
      res.status(409).json({
        available: false,
        reason: 'already_registered',
        emailProviderConfigured: provider.configured,
        error: 'An account with this email already exists. Please sign in instead.',
      });
      return;
    }

    res.json({
      available: true,
      emailProviderConfigured: provider.configured,
    });
  });

  // Auth: Complete registration after Firebase createUserWithEmailAndPassword and send mandatory 6-digit OTP
  app.post('/api/auth/register', asyncHandler(async (req, res) => {
    const caller = await requireFirebaseCaller(req, res);
    if (!caller) return;

    const db = readDb();
    const { name, phone, city, district, province, role, avatarUrl } = req.body ?? {};
    const trimmedName = String(name ?? caller.name ?? '').trim();
    if (!trimmedName || trimmedName.length < 2) {
      res.status(400).json({ error: 'Full name is required (minimum 2 characters).' });
      return;
    }

    const existing = findUserForCaller(db, caller);
    if (existing && existing.emailVerified === true) {
      res.status(409).json({
        error: 'An account with this email is already verified and active. Please sign in.',
      });
      return;
    }

    let safeAvatarUrl: string | undefined;
    if (avatarUrl !== undefined && avatarUrl !== null) {
      if (!isValidSafeAvatarUrl(avatarUrl, caller.uid)) {
        res.status(400).json({ error: 'Invalid profile picture URL.' });
        return;
      }
      safeAvatarUrl = avatarUrl.trim() || undefined;
    } else if (caller.picture && isValidSafeAvatarUrl(caller.picture, caller.uid)) {
      safeAvatarUrl = caller.picture.trim();
    }

    const safeRole = role === 'owner' ? 'owner' : 'customer';
    const cleanCity = String(city || existing?.city || 'Birgunj').trim();
    const cleanDistrict = String(
      district || existing?.district || (cleanCity === 'Birgunj' ? 'Parsa' : cleanCity)
    ).trim();
    const cleanProvince = String(
      province || existing?.province || findProvinceForDistrict(cleanDistrict)
    ).trim();

    let targetUser: User;

    if (existing && existing.emailVerified === false) {
      targetUser = {
        ...existing,
        firebaseUid: caller.uid,
        name: trimmedName,
        phone: String(phone || existing.phone || '').trim(),
        province: cleanProvince,
        district: cleanDistrict,
        city: cleanCity,
        role: safeRole,
        avatarUrl: safeAvatarUrl !== undefined ? safeAvatarUrl : existing.avatarUrl,
        emailVerified: false,
      };
      const idx = db.users.findIndex((u) => u.id === existing.id);
      db.users[idx] = targetUser;
    } else {
      targetUser = {
        id: caller.uid,
        firebaseUid: caller.uid,
        name: trimmedName,
        email: caller.email,
        phone: String(phone || '').trim(),
        province: cleanProvince,
        district: cleanDistrict,
        city: cleanCity,
        country: 'Nepal',
        role: safeRole,
        verifiedOwner: false,
        emailVerified: false,
        verificationPending: false,
        avatarUrl: safeAvatarUrl,
        bio:
          safeRole === 'owner'
            ? 'Equipment & property owner on RentAnything.'
            : 'Community member renting across Nepal.',
        joinedAt: new Date().toISOString().slice(0, 10),
        responseRate: 100,
        ownerRating: 0,
        ownerReviewCount: 0,
      };
      db.users.unshift(targetUser);
    }

    writeDb(db);

    const providerConfigured = getEmailProviderStatus().configured;
    if (!providerConfigured) {
      res.status(201).json({
        user: {
          ...targetUser,
          firebaseEmailVerified: caller.emailVerifiedByProvider,
        },
        requiresOtpVerification: true,
        emailProviderConfigured: false,
        firebaseVerificationRequired: true,
        expiresAt: null,
        cooldownSeconds: 60,
        attemptsRemaining: 5,
      });
      return;
    }

    const challenge = createOtpChallenge(caller.uid, caller.email);
    if (challenge.ok === false) {
      res.status(201).json({
        user: {
          ...targetUser,
          firebaseEmailVerified: caller.emailVerifiedByProvider,
        },
        requiresOtpVerification: true,
        emailProviderConfigured: true,
        firebaseVerificationRequired: true,
        retryAfterSeconds: challenge.retryAfterSeconds,
        error: challenge.error,
      });
      return;
    }

    try {
      await sendOtpVerificationEmail({
        toEmail: caller.email,
        recipientName: targetUser.name,
        otpCode: challenge.otpCode,
        expiresInMinutes: 5,
      });
    } catch (err) {
      clearOtpChallenge(caller.uid);
      const isConfigErr = err instanceof EmailProviderNotConfiguredError;
      res.status(201).json({
        user: {
          ...targetUser,
          firebaseEmailVerified: caller.emailVerifiedByProvider,
        },
        requiresOtpVerification: true,
        emailProviderConfigured: !isConfigErr,
        firebaseVerificationRequired: true,
        expiresAt: null,
        cooldownSeconds: 60,
        attemptsRemaining: 5,
        error: isConfigErr
          ? undefined
          : err instanceof Error
          ? err.message
          : 'Unable to send OTP verification email.',
      });
      return;
    }

    res.status(201).json({
      user: {
        ...targetUser,
        firebaseEmailVerified: caller.emailVerifiedByProvider,
      },
      requiresOtpVerification: true,
      emailProviderConfigured: true,
      firebaseVerificationRequired: true,
      expiresAt: challenge.expiresAt,
      cooldownSeconds: challenge.cooldownSeconds,
      attemptsRemaining: 5,
    });
  }));

  // Auth: Resend 6-digit OTP with 60-second cooldown
  app.post('/api/auth/otp/send', asyncHandler(async (req, res) => {
    const caller = await requireFirebaseCaller(req, res);
    if (!caller) return;

    const db = readDb();
    let user = findUserForCaller(db, caller);

    if (user && user.emailVerified === true) {
      res.json({ alreadyVerified: true, user });
      return;
    }

    if (!user) {
      user = {
        id: caller.uid,
        firebaseUid: caller.uid,
        name: caller.name || caller.email.split('@')[0],
        email: caller.email,
        phone: '',
        province: 'Madhesh Province',
        district: 'Parsa',
        city: 'Birgunj',
        country: 'Nepal',
        role: 'customer',
        verifiedOwner: false,
        emailVerified: false,
        joinedAt: new Date().toISOString().slice(0, 10),
        responseRate: 100,
        ownerRating: 0,
        ownerReviewCount: 0,
      };
      db.users.unshift(user);
      writeDb(db);
    }

    const challenge = createOtpChallenge(caller.uid, caller.email);
    if (challenge.ok === false) {
      res.status(429).json({
        error: challenge.error,
        retryAfterSeconds: challenge.retryAfterSeconds,
      });
      return;
    }

    try {
      await sendOtpVerificationEmail({
        toEmail: caller.email,
        recipientName: user.name,
        otpCode: challenge.otpCode,
        expiresInMinutes: 5,
      });
    } catch (err) {
      clearOtpChallenge(caller.uid);
      const isConfigErr = err instanceof EmailProviderNotConfiguredError;
      const isDeliveryErr = err instanceof ResendDeliveryError;
      res.status(isConfigErr || isDeliveryErr ? 422 : 500).json({
        emailProviderConfigured: !isConfigErr,
        error:
          err instanceof Error
            ? err.message
            : 'Unable to deliver verification email.',
      });
      return;
    }

    res.json({
      sent: true,
      expiresAt: challenge.expiresAt,
      cooldownSeconds: challenge.cooldownSeconds,
      attemptsRemaining: 5,
    });
  }));

  // Auth: Verify 6-digit OTP and activate account
  app.post('/api/auth/otp/verify', asyncHandler(async (req, res) => {
    const caller = await requireFirebaseCaller(req, res);
    if (!caller) return;

    const db = readDb();
    const userIdx = db.users.findIndex(
      (u) =>
        u.firebaseUid === caller.uid ||
        u.id === caller.uid ||
        u.email.toLowerCase() === caller.email.toLowerCase()
    );
    if (userIdx === -1) {
      res.status(404).json({ error: 'Account record not found. Please register first.' });
      return;
    }

    const user = db.users[userIdx];
    if (user.suspended) {
      res.status(401).json({ error: 'This account has been suspended.' });
      return;
    }

    if (user.emailVerified === true) {
      res.json({ verified: true, user });
      return;
    }

    const code = String(req.body?.code ?? '');
    const verification = verifyOtpChallenge(caller.uid, caller.email, code);
    if (verification.ok === false) {
      res.status(verification.locked ? 429 : 400).json({
        verified: false,
        error: verification.error,
        attemptsRemaining: verification.attemptsRemaining,
        locked: Boolean(verification.locked),
      });
      return;
    }

    const isBootstrapAdmin = caller.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
    const activated: User = {
      ...user,
      firebaseUid: caller.uid,
      emailVerified: true,
      role: isBootstrapAdmin ? 'admin' : user.role,
    };
    db.users[userIdx] = activated;
    writeDb(db);

    res.json({
      verified: true,
      user: activated,
    });
  }));

  // Auth: Establish/check verified session from Firebase ID token
  app.post('/api/auth/session', asyncHandler(async (req, res) => {
    const caller = await requireFirebaseCaller(req, res);
    if (!caller) return;

    const db = readDb();
    let user = findUserForCaller(db, caller);

    const isVerifiedByFirebaseEmail = Boolean(caller.emailVerifiedByProvider);

    if (!user) {
      const isBootstrapAdmin =
        isVerifiedByFirebaseEmail && caller.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
      user = {
        id: caller.uid,
        firebaseUid: caller.uid,
        name: caller.name || caller.email.split('@')[0],
        email: caller.email,
        phone: '',
        province: 'Madhesh Province',
        district: 'Parsa',
        city: 'Birgunj',
        country: 'Nepal',
        role: isBootstrapAdmin ? 'admin' : 'customer',
        verifiedOwner: false,
        emailVerified: isVerifiedByFirebaseEmail,
        firebaseEmailVerified: isVerifiedByFirebaseEmail,
        avatarUrl:
          caller.picture && isValidSafeAvatarUrl(caller.picture, caller.uid)
            ? caller.picture
            : undefined,
        joinedAt: new Date().toISOString().slice(0, 10),
        responseRate: 100,
        ownerRating: 0,
        ownerReviewCount: 0,
      };
      db.users.unshift(user);
      writeDb(db);
    } else {
      let dirty = false;
      if (!user.firebaseUid) {
        user = { ...user, firebaseUid: caller.uid };
        dirty = true;
      }
      if (!user.avatarUrl && caller.picture && isValidSafeAvatarUrl(caller.picture, caller.uid)) {
        user = { ...user, avatarUrl: caller.picture };
        dirty = true;
      }
      if (isVerifiedByFirebaseEmail && !user.emailVerified) {
        user = { ...user, emailVerified: true };
        dirty = true;
      }
      if (
        user.emailVerified &&
        caller.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL &&
        user.role !== 'admin'
      ) {
        user = { ...user, role: 'admin' };
        dirty = true;
      }
      if (dirty) {
        const idx = db.users.findIndex((u) => u.id === user!.id);
        if (idx !== -1) {
          db.users[idx] = user;
          writeDb(db);
        }
      }
    }

    if (user.suspended) {
      res.status(401).json({ error: 'This account has been suspended by marketplace safety.' });
      return;
    }

    const hydratedUser: User = {
      ...user,
      firebaseEmailVerified: isVerifiedByFirebaseEmail,
    };

    const requiresOtp = hydratedUser.emailVerified !== true;
    res.json({
      user: hydratedUser,
      requiresOtpVerification: requiresOtp,
      otpStatus: requiresOtp ? getChallengeStatus(caller.uid) : null,
      emailProviderConfigured: getEmailProviderStatus().configured,
    });
  }));

  // Scoped marketplace state (strictly gates unverified authenticated users & protects PII)
  app.get('/api/state', asyncHandler(async (req, res) => {
    const db = readDb();
    const caller = req.headers.authorization
      ? await verifyFirebaseBearerToken(req.headers.authorization)
      : null;

    if (caller) {
      let currentUser = findUserForCaller(db, caller);
      if (currentUser && caller.emailVerifiedByProvider && !currentUser.emailVerified) {
        const isBootstrapAdmin = caller.email.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;
        currentUser = {
          ...currentUser,
          firebaseUid: currentUser.firebaseUid || caller.uid,
          emailVerified: true,
          role: isBootstrapAdmin ? 'admin' : currentUser.role,
        };
        const idx = db.users.findIndex((u) => u.id === currentUser!.id);
        if (idx !== -1) {
          db.users[idx] = currentUser;
          writeDb(db);
        }
      }

      if (!currentUser || currentUser.emailVerified !== true) {
        res.json({
          currentUser: currentUser
            ? {
                ...currentUser,
                firebaseEmailVerified: caller.emailVerifiedByProvider,
              }
            : null,
          requiresOtpVerification: true,
          otpStatus: getChallengeStatus(caller.uid),
          emailProviderConfigured: getEmailProviderStatus().configured,
          users: [],
          listings: [],
          bookings: [],
          reviews: [],
          complaints: [],
          saleListings: [],
          saleInquiries: [],
          categories: db.categories,
          commissionConfig: db.commissionConfig,
          staffActivityLogs: [],
          analytics: null,
        });
        return;
      }

      if (currentUser.suspended) {
        res.status(401).json({ error: 'This account has been suspended.' });
        return;
      }

      const exposedCurrentUser: User = {
        ...currentUser,
        firebaseEmailVerified: caller.emailVerifiedByProvider,
      };

      const isAdmin = currentUser.role === 'admin';
      const isStaff = currentUser.role === 'staff';
      const assignedOwnerSet = new Set(currentUser.assignedOwnerIds ?? []);

      const users = isAdmin
        ? db.users
        : db.users.map((u) => {
            if (u.id === currentUser.id) return currentUser;
            const canSeeContact =
              isStaff &&
              Boolean(currentUser.staffPermissions?.canViewAssignedContacts) &&
              (assignedOwnerSet.has(u.id) || u.assignedByStaffId === currentUser.id);
            return sanitizePublicUser(u, canSeeContact);
          });

      const listings = isAdmin
        ? db.listings
        : db.listings.filter(
            (l) =>
              l.approvalStatus === 'approved' ||
              l.ownerId === currentUser.id ||
              (isStaff &&
                (l.createdByUserId === currentUser.id || assignedOwnerSet.has(l.ownerId)))
          );

      const saleListings = (
        isAdmin
          ? db.saleListings.filter((s) => s.approvalStatus !== 'removed')
          : db.saleListings.filter(
              (s) => s.approvalStatus === 'approved' || s.sellerId === currentUser.id
            )
      ).map((item) => sanitizeSaleListingForViewer(item, currentUser));

      const saleInquiries = isAdmin
        ? db.saleInquiries
        : db.saleInquiries.filter(
            (inq) => inq.buyerId === currentUser.id || inq.sellerId === currentUser.id
          );

      const bookings = isAdmin
        ? db.bookings
        : db.bookings.filter(
            (b) => b.renterId === currentUser.id || b.ownerId === currentUser.id
          );

      const reviews = isAdmin
        ? db.reviews
        : db.reviews.filter((r) => r.moderationStatus !== 'hidden');

      const complaints = isAdmin
        ? db.complaints
        : db.complaints.filter(
            (c) => c.reporterId === currentUser.id || c.targetUserId === currentUser.id
          );

      const staffActivityLogs = isAdmin
        ? db.staffActivityLogs
        : isStaff
        ? db.staffActivityLogs.filter((log) => log.staffId === currentUser.id)
        : [];

      const analytics = isAdmin ? computePlatformAnalytics(db) : null;

      res.json({
        currentUser: exposedCurrentUser,
        requiresOtpVerification: false,
        users,
        listings,
        bookings,
        reviews,
        complaints,
        saleListings,
        saleInquiries,
        categories: db.categories,
        commissionConfig: db.commissionConfig,
        staffActivityLogs,
        analytics,
      });
      return;
    }

    // Signed-out public catalog view: ONLY genuine approved listings, visible reviews, and non-PII host profiles
    res.json({
      currentUser: null,
      requiresOtpVerification: false,
      users: db.users.map((u) => sanitizePublicUser(u, false)),
      listings: db.listings.filter((l) => l.approvalStatus === 'approved'),
      bookings: [],
      reviews: db.reviews.filter((r) => r.moderationStatus !== 'hidden'),
      complaints: [],
      saleListings: db.saleListings
        .filter((s) => s.approvalStatus === 'approved')
        .map((s) => sanitizeSaleListingForViewer(s, null)),
      saleInquiries: [],
      categories: db.categories,
      commissionConfig: db.commissionConfig,
      staffActivityLogs: [],
      analytics: null,
    });
  }));

  // Users: Update profile / admin user moderation
  app.patch('/api/users/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const adminOnlyFields = ['verifiedOwner', 'suspended', 'staffPermissions', 'assignedOwnerIds'] as const;
    const touchesAdminField = adminOnlyFields.some((f) => req.body?.[f] !== undefined);
    if (touchesAdminField && actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    if (actor.user.role !== 'admin' && actor.user.id !== req.params.id) {
      res.status(401).json({ error: 'You can only update your own profile.' });
      return;
    }

    const allowedFields = [
      'name',
      'phone',
      'province',
      'district',
      'city',
      'bio',
      'avatarUrl',
      'verificationPending',
    ] as const;

    if (req.body?.avatarUrl !== undefined) {
      const targetUid = db.users[idx].firebaseUid || db.users[idx].id;
      if (!isValidSafeAvatarUrl(req.body.avatarUrl, targetUid)) {
        res.status(400).json({ error: 'Invalid profile picture URL.' });
        return;
      }
    }

    const updated = { ...db.users[idx] };
    for (const key of allowedFields) {
      if (req.body[key] !== undefined) {
        (updated as Record<string, unknown>)[key] =
          key === 'avatarUrl' ? String(req.body[key]).trim() || undefined : req.body[key];
      }
    }
    if (req.body.district && !req.body.province) {
      updated.province = findProvinceForDistrict(String(req.body.district));
    }
    if (req.body.role === 'customer' || req.body.role === 'owner') {
      if (updated.role !== 'admin' && updated.role !== 'staff') {
        updated.role = req.body.role;
      }
    }
    if (actor.user.role === 'admin') {
      if (req.body.role && ['customer', 'owner', 'staff', 'admin'].includes(req.body.role)) {
        updated.role = req.body.role;
      }
      if (req.body.verifiedOwner !== undefined) updated.verifiedOwner = Boolean(req.body.verifiedOwner);
      if (req.body.suspended !== undefined) updated.suspended = Boolean(req.body.suspended);
      if (req.body.staffPermissions !== undefined) updated.staffPermissions = req.body.staffPermissions;
      if (Array.isArray(req.body.assignedOwnerIds)) updated.assignedOwnerIds = req.body.assignedOwnerIds;
    }

    db.users[idx] = updated;
    writeDb(db);
    res.json({ user: updated });
  }));

  // Owner Verification: Submit Individual or Business/Rental Shop Verification
  app.post('/api/owners/verification', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const body = req.body ?? {};
    const accountType = body.accountType === 'business' ? 'business' : 'individual';
    const businessPhone = String(body.businessPhone ?? actor.user.phone ?? '').trim();
    const businessAddress = String(body.businessAddress ?? '').trim();
    const district = String(body.district ?? actor.user.district ?? 'Parsa').trim();
    const province = String(body.province ?? findProvinceForDistrict(district)).trim();
    const city = String(body.city ?? actor.user.city ?? 'Birgunj').trim();

    if (!businessPhone || !businessAddress) {
      res.status(400).json({ error: 'Contact phone and address are required for verification.' });
      return;
    }
    if (accountType === 'business' && !String(body.businessName ?? '').trim()) {
      res.status(400).json({ error: 'Business / rental shop name is required.' });
      return;
    }
    if (!String(body.idNumber ?? '').trim()) {
      res.status(400).json({ error: 'Citizenship or National ID number is required.' });
      return;
    }

    const idx = db.users.findIndex((u) => u.id === actor.user.id);
    if (idx === -1) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const profile: OwnerVerificationProfile = {
      accountType,
      businessName: body.businessName ? String(body.businessName).trim() : undefined,
      registrationNumber: body.registrationNumber
        ? String(body.registrationNumber).trim()
        : undefined,
      idType: body.idType ? String(body.idType).trim() : 'Citizenship / National ID',
      idNumber: String(body.idNumber).trim(),
      idDocumentUrl: body.idDocumentUrl ? String(body.idDocumentUrl) : undefined,
      businessDocumentUrl: body.businessDocumentUrl
        ? String(body.businessDocumentUrl)
        : undefined,
      businessPhone,
      businessAddress,
      province,
      district,
      city,
      status: 'pending',
      submittedAt: new Date().toISOString().slice(0, 10),
    };

    const current = db.users[idx];
    db.users[idx] = {
      ...current,
      role: current.role === 'customer' ? 'owner' : current.role,
      phone: current.phone || businessPhone,
      province,
      district,
      city,
      verificationPending: true,
      verifiedOwner: false,
      ownerVerification: profile,
    };

    writeDb(db);
    res.json({ user: db.users[idx] });
  }));

  // Admin: Approve or Reject Owner / Business Verification
  app.patch('/api/admin/owners/:id/verification', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Owner not found.' });
      return;
    }

    const status = req.body?.status === 'approved' ? 'approved' : req.body?.status === 'rejected' ? 'rejected' : null;
    if (!status) {
      res.status(400).json({ error: 'Verification status must be approved or rejected.' });
      return;
    }

    const rejectionReason = String(req.body?.rejectionReason ?? '').trim();
    if (status === 'rejected' && !rejectionReason) {
      res.status(400).json({ error: 'Please provide a rejection reason.' });
      return;
    }

    const user = db.users[idx];
    const nowDate = new Date().toISOString().slice(0, 10);
    const existingProfile: OwnerVerificationProfile = user.ownerVerification ?? {
      accountType: 'individual',
      businessPhone: user.phone || '',
      businessAddress: user.city || 'Birgunj',
      province: user.province || 'Madhesh Province',
      district: user.district || 'Parsa',
      city: user.city || 'Birgunj',
      status: 'pending',
    };

    db.users[idx] = {
      ...user,
      role: status === 'approved' && user.role === 'customer' ? 'owner' : user.role,
      verifiedOwner: status === 'approved',
      verificationPending: false,
      ownerVerification: {
        ...existingProfile,
        status,
        reviewedAt: nowDate,
        reviewedByAdminId: actor.user.id,
        rejectionReason: status === 'rejected' ? rejectionReason : undefined,
      },
    };

    writeDb(db);
    res.json({ user: db.users[idx] });
  }));

  // Listings: Create (verified users only; staff may upload on behalf of a registered owner with permission)
  app.post('/api/listings', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const input = req.body ?? {};
    const title = String(input.title ?? '').trim();
    const description = String(input.description ?? '').trim();
    const category = String(input.category ?? '').trim();

    if (!title || !category || !description) {
      res.status(400).json({ error: 'Title, category, and description are required.' });
      return;
    }

    const images = Array.isArray(input.images)
      ? input.images.filter((img: unknown) => typeof img === 'string' && img.length > 0)
      : [];
    if (images.length === 0) {
      res.status(400).json({ error: 'At least one real product photo is required.' });
      return;
    }

    const pricing = input.pricing ?? {};
    if (!pricing || Number(pricing.daily) <= 0) {
      res.status(400).json({ error: 'Valid daily rental pricing in NPR is required.' });
      return;
    }

    let resolvedOwnerId = actor.user.id;
    let isStaffOnBehalf = false;

    if (input.ownerId && input.ownerId !== actor.user.id) {
      const targetOwner = db.users.find((u) => u.id === input.ownerId);
      if (!targetOwner) {
        res.status(400).json({ error: 'Target owner account does not exist.' });
        return;
      }
      if (actor.user.role === 'admin') {
        resolvedOwnerId = targetOwner.id;
      } else if (
        actor.user.role === 'staff' &&
        actor.user.staffPermissions?.canUploadOnBehalf
      ) {
        const isAssigned =
          (actor.user.assignedOwnerIds ?? []).includes(targetOwner.id) ||
          targetOwner.assignedByStaffId === actor.user.id;
        const permissionConfirmed =
          Boolean(input.ownerPermissionConfirmed) || Boolean(targetOwner.ownerPermissionConfirmed);
        if (!isAssigned || !permissionConfirmed) {
          res.status(401).json({
            error:
              'Staff can only upload listings for assigned owners with documented owner permission.',
          });
          return;
        }
        resolvedOwnerId = targetOwner.id;
        isStaffOnBehalf = true;
      } else {
        res.status(401).json({
          error: 'You are not authorized to publish listings on behalf of another user.',
        });
        return;
      }
    }

    const cleanCountry = String(input.country || 'Nepal').trim().slice(0, 60) || 'Nepal';
    const cleanCity = String(input.city || 'Birgunj').trim().slice(0, 80) || 'Birgunj';
    const cleanDistrict = String(
      input.district || (cleanCity === 'Birgunj' ? 'Parsa' : cleanCity)
    )
      .trim()
      .slice(0, 80);
    const cleanProvince = String(
      input.province || findProvinceForDistrict(cleanDistrict)
    )
      .trim()
      .slice(0, 80);
    const cleanArea = String(input.area || input.neighborhood || cleanCity)
      .trim()
      .slice(0, 120);
    const cleanNeighborhood = String(input.neighborhood || cleanArea || cleanCity)
      .trim()
      .slice(0, 120);

    const parsedLat =
      input.latitude !== undefined && input.latitude !== null && input.latitude !== ''
        ? Number(input.latitude)
        : undefined;
    const parsedLng =
      input.longitude !== undefined && input.longitude !== null && input.longitude !== ''
        ? Number(input.longitude)
        : undefined;

    if (
      (parsedLat !== undefined &&
        (!Number.isFinite(parsedLat) || parsedLat < -90 || parsedLat > 90)) ||
      (parsedLng !== undefined &&
        (!Number.isFinite(parsedLng) || parsedLng < -180 || parsedLng > 180)) ||
      (parsedLat !== undefined) !== (parsedLng !== undefined)
    ) {
      res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
      return;
    }

    const isApproximateLocation =
      typeof input.isApproximateLocation === 'boolean' ? input.isApproximateLocation : true;
    const pickupAreaLabel =
      typeof input.pickupAreaLabel === 'string' && input.pickupAreaLabel.trim()
        ? input.pickupAreaLabel.trim().slice(0, 160)
        : undefined;

    const initialApproval: ListingApprovalStatus =
      actor.user.role === 'admin' ? 'approved' : 'pending';

    const newItem: RentalItem = {
      id: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ownerId: resolvedOwnerId,
      createdByUserId: actor.user.id,
      createdByStaffName: isStaffOnBehalf ? actor.user.name : undefined,
      title,
      category,
      province: cleanProvince,
      city: cleanCity,
      district: cleanDistrict,
      neighborhood: cleanNeighborhood,
      area: cleanArea,
      country: cleanCountry,
      ...(parsedLat !== undefined && parsedLng !== undefined
        ? {
            latitude: Number(parsedLat.toFixed(6)),
            longitude: Number(parsedLng.toFixed(6)),
            isApproximateLocation,
          }
        : {}),
      ...(pickupAreaLabel ? { pickupAreaLabel } : {}),
      description,
      specs: Array.isArray(input.specs) ? input.specs.filter(Boolean) : [],
      includedItems: Array.isArray(input.includedItems)
        ? input.includedItems.filter(Boolean)
        : [],
      images,
      pricing: {
        daily: Math.max(1, Math.round(Number(pricing.daily))),
        weekly: Math.max(1, Math.round(Number(pricing.weekly) || Number(pricing.daily) * 6)),
        monthly: Math.max(1, Math.round(Number(pricing.monthly) || Number(pricing.daily) * 22)),
        securityDeposit: Math.max(0, Math.round(Number(pricing.securityDeposit) || 0)),
      },
      availability: 'available',
      approvalStatus: initialApproval,
      rating: 0,
      reviewCount: 0,
      bookingCount: 0,
      isPopular: false,
      isRecommended: false,
      createdAt: new Date().toISOString().slice(0, 10),
    };

    db.listings.unshift(newItem);

    if (actor.user.role === 'staff') {
      const targetOwner = db.users.find((u) => u.id === resolvedOwnerId);
      db.staffActivityLogs.unshift({
        id: `slog-${Date.now()}`,
        staffId: actor.user.id,
        staffName: actor.user.name,
        action: 'upload_listing',
        targetId: newItem.id,
        targetLabel: newItem.title,
        ownerId: resolvedOwnerId,
        ownerName: targetOwner?.name,
        ownerPermissionConfirmed: Boolean(input.ownerPermissionConfirmed || targetOwner?.ownerPermissionConfirmed),
        createdAt: new Date().toISOString().slice(0, 10),
      });
    }

    writeDb(db);
    res.status(201).json({ listing: newItem });
  }));

  // Listings: Edit / Pause / Update availability / Admin Approve, Reject, or Suspend
  app.patch('/api/listings/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.listings.findIndex((l) => l.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }

    const current = db.listings[idx];
    const body = req.body ?? {};

    if (body.approvalStatus !== undefined && actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Only administrators can approve, reject, or suspend listings.' });
      return;
    }

    const isAssignedStaff =
      actor.user.role === 'staff' &&
      Boolean(actor.user.staffPermissions?.canManageAssignedListings) &&
      ((actor.user.assignedOwnerIds ?? []).includes(current.ownerId) ||
        current.createdByUserId === actor.user.id);

    if (actor.user.role !== 'admin' && actor.user.id !== current.ownerId && !isAssignedStaff) {
      res.status(401).json({ error: 'You can only edit your own or assigned listings.' });
      return;
    }

    const nextCountry =
      body.country !== undefined ? String(body.country).trim().slice(0, 60) || 'Nepal' : current.country;
    const nextCity = body.city !== undefined ? String(body.city).trim().slice(0, 80) : current.city;
    const nextDistrict =
      body.district !== undefined
        ? String(body.district).trim().slice(0, 80)
        : body.city !== undefined
        ? body.city === 'Birgunj'
          ? 'Parsa'
          : nextCity
        : current.district;
    const nextProvince =
      body.province !== undefined
        ? String(body.province).trim().slice(0, 80)
        : body.district !== undefined || body.city !== undefined
        ? findProvinceForDistrict(String(nextDistrict || nextCity))
        : current.province;
    const nextArea =
      body.area !== undefined
        ? String(body.area).trim().slice(0, 120)
        : body.neighborhood !== undefined
        ? String(body.neighborhood).trim().slice(0, 120)
        : current.area ?? current.neighborhood;
    const nextNeighborhood =
      body.neighborhood !== undefined
        ? String(body.neighborhood).trim().slice(0, 120)
        : body.area !== undefined
        ? nextArea
        : current.neighborhood;

    let nextLat = current.latitude;
    let nextLng = current.longitude;
    if (body.latitude !== undefined || body.longitude !== undefined) {
      const pLat = Number(body.latitude);
      const pLng = Number(body.longitude);
      if (
        !Number.isFinite(pLat) ||
        pLat < -90 ||
        pLat > 90 ||
        !Number.isFinite(pLng) ||
        pLng < -180 ||
        pLng > 180
      ) {
        res.status(400).json({ error: 'Invalid latitude or longitude coordinates.' });
        return;
      }
      nextLat = Number(pLat.toFixed(6));
      nextLng = Number(pLng.toFixed(6));
    }

    const updated: RentalItem = {
      ...current,
      title: body.title !== undefined ? String(body.title).trim() : current.title,
      category: body.category ?? current.category,
      country: nextCountry,
      province: nextProvince,
      city: nextCity,
      district: nextDistrict,
      neighborhood: nextNeighborhood,
      area: nextArea,
      ...(nextLat !== undefined && nextLng !== undefined
        ? {
            latitude: nextLat,
            longitude: nextLng,
            isApproximateLocation:
              typeof body.isApproximateLocation === 'boolean'
                ? body.isApproximateLocation
                : current.isApproximateLocation ?? true,
          }
        : {}),
      pickupAreaLabel:
        body.pickupAreaLabel !== undefined
          ? String(body.pickupAreaLabel).trim().slice(0, 160) || undefined
          : current.pickupAreaLabel,
      description:
        body.description !== undefined
          ? String(body.description).trim()
          : current.description,
      specs: Array.isArray(body.specs) ? body.specs : current.specs,
      includedItems: Array.isArray(body.includedItems)
        ? body.includedItems
        : current.includedItems,
      images: Array.isArray(body.images) ? body.images : current.images,
      pricing: body.pricing ?? current.pricing,
      availability: (body.availability as AvailabilityStatus | undefined) ?? current.availability,
      approvalStatus: body.approvalStatus ?? current.approvalStatus,
      flaggedReason:
        body.flaggedReason !== undefined ? body.flaggedReason : current.flaggedReason,
    };

    db.listings[idx] = updated;

    if (isAssignedStaff) {
      db.staffActivityLogs.unshift({
        id: `slog-${Date.now()}`,
        staffId: actor.user.id,
        staffName: actor.user.name,
        action: 'update_listing',
        targetId: updated.id,
        targetLabel: updated.title,
        ownerId: updated.ownerId,
        createdAt: new Date().toISOString().slice(0, 10),
      });
    }

    writeDb(db);
    res.json({ listing: updated });
  }));

  // Listings: Permanent Delete / Removal
  app.delete('/api/listings/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const target = db.listings.find((l) => l.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    const isAssignedStaff =
      actor.user.role === 'staff' &&
      Boolean(actor.user.staffPermissions?.canManageAssignedListings) &&
      ((actor.user.assignedOwnerIds ?? []).includes(target.ownerId) ||
        target.createdByUserId === actor.user.id);

    if (actor.user.role !== 'admin' && actor.user.id !== target.ownerId && !isAssignedStaff) {
      res.status(401).json({ error: 'Only the listing owner, assigned staff, or admin can delete this listing.' });
      return;
    }
    db.listings = db.listings.filter((l) => l.id !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  }));

  // Sale Listings: Create (verified registered users only, strictly separate from rentals)
  app.post('/api/sale-listings', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const input = req.body ?? {};
    const title = String(input.title ?? '').trim();
    const category = String(input.category ?? '').trim();
    const description = String(input.description ?? '').trim();
    const condition = input.condition as SaleCondition | undefined;
    const validConditions: SaleCondition[] = ['new', 'like_new', 'good', 'fair', 'for_parts'];
    const contactOption = (input.contactOption as SaleContactOption | undefined) ?? 'phone_message';
    const validContactOptions: SaleContactOption[] = [
      'phone_message',
      'phone_only',
      'email_message',
      'message_only',
    ];

    if (title.length < 3 || !category || description.length < 5) {
      res.status(400).json({ error: 'Product name, category, and description are required.' });
      return;
    }
    if (!condition || !validConditions.includes(condition)) {
      res.status(400).json({ error: 'Please select a valid product condition.' });
      return;
    }
    const numericPrice = Math.round(Number(input.price));
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      res.status(400).json({ error: 'Valid selling price in NPR is required.' });
      return;
    }
    const images = Array.isArray(input.images)
      ? input.images.filter((img: unknown) => typeof img === 'string' && img.length > 0)
      : [];
    if (images.length === 0) {
      res.status(400).json({ error: 'At least one real product photo is required.' });
      return;
    }
    if (!validContactOptions.includes(contactOption)) {
      res.status(400).json({ error: 'Unsupported seller contact option.' });
      return;
    }

    const contactPhone = String(input.contactPhone ?? actor.user.phone ?? '').trim();
    const contactEmail = String(input.contactEmail ?? actor.user.email ?? '').trim();
    if (
      (contactOption === 'phone_message' || contactOption === 'phone_only') &&
      contactPhone.length < 6
    ) {
      res.status(400).json({
        error: 'A valid contact phone number is required for your selected contact option.',
      });
      return;
    }

    const cleanCity = String(input.city || actor.user.city || 'Birgunj').trim();
    const cleanDistrict = String(
      input.district || actor.user.district || (cleanCity === 'Birgunj' ? 'Parsa' : cleanCity)
    ).trim();
    const cleanProvince = String(
      input.province || actor.user.province || findProvinceForDistrict(cleanDistrict)
    ).trim();
    const nowDate = new Date().toISOString().slice(0, 10);

    const newSaleItem: SaleListing = {
      id: `sale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      sellerId: actor.user.id,
      title,
      category,
      condition,
      price: numericPrice,
      negotiable: Boolean(input.negotiable),
      province: cleanProvince,
      city: cleanCity,
      district: cleanDistrict,
      neighborhood: String(input.neighborhood || cleanCity).trim(),
      country: 'Nepal',
      description,
      images,
      contactOption,
      contactPhone: contactPhone || undefined,
      contactEmail: contactEmail || undefined,
      contactNote: input.contactNote ? String(input.contactNote).trim().slice(0, 300) : undefined,
      status: 'available',
      approvalStatus: 'approved',
      inquiryCount: 0,
      createdAt: nowDate,
      updatedAt: nowDate,
    };

    db.saleListings.unshift(newSaleItem);
    writeDb(db);
    res.status(201).json({ saleListing: newSaleItem });
  }));

  // Sale Listings: Edit / Mark Reserved or Sold / Admin Moderation (owner-only or admin)
  app.patch('/api/sale-listings/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.saleListings.findIndex((s) => s.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Sale listing not found.' });
      return;
    }

    const current = db.saleListings[idx];
    const body = req.body ?? {};
    const isAdmin = actor.user.role === 'admin';

    if (body.approvalStatus !== undefined && !isAdmin) {
      res.status(401).json({ error: 'Only administrators can moderate sale listing visibility.' });
      return;
    }

    if (!isAdmin && current.sellerId !== actor.user.id) {
      res.status(401).json({ error: 'You can only edit your own sale listings.' });
      return;
    }

    const validConditions: SaleCondition[] = ['new', 'like_new', 'good', 'fair', 'for_parts'];
    const validContactOptions: SaleContactOption[] = [
      'phone_message',
      'phone_only',
      'email_message',
      'message_only',
    ];
    const validStatuses: SaleListingStatus[] = ['available', 'reserved', 'sold'];

    if (body.condition !== undefined && !validConditions.includes(body.condition)) {
      res.status(400).json({ error: 'Invalid product condition.' });
      return;
    }
    if (body.contactOption !== undefined && !validContactOptions.includes(body.contactOption)) {
      res.status(400).json({ error: 'Invalid contact option.' });
      return;
    }
    if (body.status !== undefined && !validStatuses.includes(body.status)) {
      res.status(400).json({ error: 'Invalid sale listing status.' });
      return;
    }
    if (body.price !== undefined && (!Number.isFinite(Number(body.price)) || Number(body.price) <= 0)) {
      res.status(400).json({ error: 'Selling price must be greater than 0 NPR.' });
      return;
    }
    if (body.images !== undefined && (!Array.isArray(body.images) || body.images.length === 0)) {
      res.status(400).json({ error: 'At least one product photo is required.' });
      return;
    }

    const nextCity = body.city !== undefined ? String(body.city).trim() : current.city;
    const nextDistrict =
      body.district !== undefined
        ? String(body.district).trim()
        : body.city !== undefined
        ? nextCity === 'Birgunj'
          ? 'Parsa'
          : nextCity
        : current.district;
    const nextProvince =
      body.province !== undefined
        ? String(body.province).trim()
        : body.district !== undefined || body.city !== undefined
        ? findProvinceForDistrict(String(nextDistrict || nextCity))
        : current.province;

    const updated: SaleListing = {
      ...current,
      title: body.title !== undefined ? String(body.title).trim() : current.title,
      category: body.category !== undefined ? String(body.category).trim() : current.category,
      condition: body.condition ?? current.condition,
      price: body.price !== undefined ? Math.round(Number(body.price)) : current.price,
      negotiable: body.negotiable !== undefined ? Boolean(body.negotiable) : current.negotiable,
      province: nextProvince,
      city: nextCity,
      district: nextDistrict,
      neighborhood:
        body.neighborhood !== undefined
          ? String(body.neighborhood).trim()
          : current.neighborhood,
      description:
        body.description !== undefined
          ? String(body.description).trim()
          : current.description,
      images: Array.isArray(body.images)
        ? body.images.filter((img: unknown) => typeof img === 'string' && img.length > 0)
        : current.images,
      contactOption: body.contactOption ?? current.contactOption,
      contactPhone:
        body.contactPhone !== undefined
          ? String(body.contactPhone).trim() || undefined
          : current.contactPhone,
      contactEmail:
        body.contactEmail !== undefined
          ? String(body.contactEmail).trim() || undefined
          : current.contactEmail,
      contactNote:
        body.contactNote !== undefined
          ? String(body.contactNote).trim().slice(0, 300) || undefined
          : current.contactNote,
      status: body.status ?? current.status,
      approvalStatus: isAdmin && body.approvalStatus ? body.approvalStatus : current.approvalStatus,
      flaggedReason:
        isAdmin && body.flaggedReason !== undefined ? body.flaggedReason : current.flaggedReason,
      updatedAt: new Date().toISOString().slice(0, 10),
    };

    db.saleListings[idx] = updated;
    writeDb(db);
    res.json({ saleListing: updated });
  }));

  // Sale Listings: Delete (owner-only or admin)
  app.delete('/api/sale-listings/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const target = db.saleListings.find((s) => s.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Sale listing not found.' });
      return;
    }
    if (actor.user.role !== 'admin' && actor.user.id !== target.sellerId) {
      res.status(401).json({ error: 'You can only delete your own sale listings.' });
      return;
    }
    db.saleListings = db.saleListings.filter((s) => s.id !== req.params.id);
    writeDb(db);
    res.json({ ok: true });
  }));

  // Sale Listings: Contact Seller / Send Inquiry (verified users only)
  app.post('/api/sale-listings/:id/inquire', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const listingIdx = db.saleListings.findIndex((s) => s.id === req.params.id);
    if (listingIdx === -1) {
      res.status(404).json({ error: 'Sale listing not found.' });
      return;
    }

    const listing = db.saleListings[listingIdx];
    if (listing.sellerId === actor.user.id) {
      res.status(400).json({ error: 'You cannot send a buyer inquiry to your own listing.' });
      return;
    }
    if (listing.approvalStatus !== 'approved') {
      res.status(400).json({ error: 'This listing is not active.' });
      return;
    }
    if (listing.status === 'sold') {
      res.status(400).json({ error: 'This product has already been marked as sold.' });
      return;
    }

    const message = String(req.body?.message ?? '').trim();
    if (message.length < 2 || message.length > 1500) {
      res.status(400).json({ error: 'Please write a message between 2 and 1,500 characters.' });
      return;
    }

    const seller = db.users.find((u) => u.id === listing.sellerId);
    const inquiry: SaleInquiry = {
      id: `inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      saleListingId: listing.id,
      listingTitle: listing.title,
      buyerId: actor.user.id,
      buyerName: actor.user.name,
      buyerPhone: String(req.body?.buyerPhone ?? actor.user.phone ?? '').trim() || undefined,
      sellerId: listing.sellerId,
      sellerName: seller?.name || 'Seller',
      message,
      status: 'sent',
      createdAt: new Date().toISOString().slice(0, 10),
    };

    db.saleInquiries.unshift(inquiry);
    db.saleListings[listingIdx] = {
      ...listing,
      inquiryCount: (listing.inquiryCount ?? 0) + 1,
    };
    writeDb(db);
    res.status(201).json({ inquiry });
  }));

  // Sale Inquiries: Seller Replies to Buyer Inquiry
  app.patch('/api/sale-inquiries/:id/reply', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.saleInquiries.findIndex((i) => i.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }

    const current = db.saleInquiries[idx];
    if (current.sellerId !== actor.user.id && actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Only the seller can reply to this buyer inquiry.' });
      return;
    }

    const sellerReply = String(req.body?.sellerReply ?? '').trim();
    if (sellerReply.length < 2 || sellerReply.length > 1500) {
      res.status(400).json({ error: 'Reply must be between 2 and 1,500 characters.' });
      return;
    }

    const updated: SaleInquiry = {
      ...current,
      status: 'replied',
      sellerReply,
    };
    db.saleInquiries[idx] = updated;
    writeDb(db);
    res.json({ inquiry: updated });
  }));

  // Bookings: Create (verified users only; server calculates rental cost & commission rate)
  app.post('/api/bookings', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const { listingId, startDate, endDate, paymentMethod, notes } = req.body ?? {};
    const listing = db.listings.find((l) => l.id === listingId);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }
    if (listing.ownerId === actor.user.id) {
      res.status(400).json({ error: 'You cannot book your own listing.' });
      return;
    }
    if (listing.approvalStatus !== 'approved') {
      res.status(400).json({ error: 'This listing is not publicly available for booking.' });
      return;
    }
    if (listing.availability !== 'available') {
      res.status(400).json({
        error:
          listing.availability === 'paused'
            ? 'This listing is currently paused by the owner.'
            : 'This item is currently marked unavailable by the owner.',
      });
      return;
    }
    if (!startDate || !endDate || startDate > endDate) {
      res.status(400).json({ error: 'End date must be on or after the start date.' });
      return;
    }

    const conflict = db.bookings.some(
      (b) =>
        b.listingId === listing.id &&
        (b.status === 'confirmed' || b.status === 'pending') &&
        !(endDate < b.startDate || startDate > b.endDate)
    );
    if (conflict) {
      res.status(409).json({
        error: 'Selected dates overlap with an existing booking for this item.',
      });
      return;
    }

    const owner = db.users.find((u) => u.id === listing.ownerId);
    const breakdown = calculateRentalCost(listing.pricing, startDate, endDate);
    const commissionRate = resolveCommissionRatePercent(
      listing.category,
      db.categories,
      db.commissionConfig
    );
    const commCalc = computeCommissionBreakdown(breakdown.baseRentalCost, commissionRate);

    const refDigits = Math.floor(1000 + Math.random() * 9000);
    const method: PaymentMethodId = paymentMethod || 'cash_pickup';
    const initialPaymentStatus: PaymentStatus =
      method === 'cash_pickup' ? 'pay_on_pickup' : 'awaiting_owner_approval';

    const newBooking: Booking = {
      id: `bk-${Date.now()}`,
      referenceCode: `RA-2026-${refDigits}`,
      listingId: listing.id,
      listingTitle: listing.title,
      listingImage: listing.images[0] ?? '',
      listingCity: listing.city,
      listingCategory: listing.category,
      renterId: actor.user.id,
      renterName: actor.user.name,
      renterPhone: actor.user.phone || actor.user.email,
      ownerId: listing.ownerId,
      ownerName: owner?.ownerVerification?.businessName || owner?.name || 'Listing Owner',
      startDate,
      endDate,
      breakdown,
      commission: {
        ...commCalc,
        status: 'pending_rental',
      },
      paymentMethod: method,
      paymentStatus: initialPaymentStatus,
      paymentVerified: false,
      cancellationStatus: 'none',
      refundStatus: 'not_applicable',
      notes: notes ? String(notes).trim() : undefined,
      status: 'pending',
      createdAt: new Date().toISOString().slice(0, 10),
    };

    db.bookings.unshift(newBooking);
    const lIdx = db.listings.findIndex((l) => l.id === listing.id);
    if (lIdx !== -1) {
      db.listings[lIdx].bookingCount += 1;
    }
    writeDb(db);
    res.status(201).json({ booking: newBooking });
  }));

  // Bookings: Status, cancellation, completion (server computes unpaid commission on completion!)
  app.patch('/api/bookings/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.bookings.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const current = db.bookings[idx];
    const isRenter = current.renterId === actor.user.id;
    const isOwner = current.ownerId === actor.user.id;
    const isAdmin = actor.user.role === 'admin';

    if (!isRenter && !isOwner && !isAdmin) {
      res.status(401).json({ error: 'You are not authorized to modify this booking.' });
      return;
    }

    const nextStatus = (req.body?.status as BookingStatus | undefined) ?? current.status;
    if (isRenter && !isOwner && !isAdmin && nextStatus !== 'cancelled') {
      res.status(401).json({ error: 'Renters can only cancel their own bookings.' });
      return;
    }

    const requestedRefundStatus = req.body?.refundStatus as RefundStatus | undefined;
    const cancellationReason =
      typeof req.body?.cancellationReason === 'string'
        ? req.body.cancellationReason.trim()
        : undefined;
    const nowDate = new Date().toISOString().slice(0, 10);

    const updated: Booking = {
      ...current,
      status: nextStatus,
    };

    if (req.body?.status === 'confirmed') {
      if (!current.paymentVerified) {
        updated.paymentStatus =
          current.paymentMethod === 'cash_pickup' ? 'pay_on_pickup' : 'ready_for_gateway';
      }
      updated.cancellationStatus = 'none';
      updated.refundStatus = 'not_applicable';
    } else if (req.body?.status === 'rejected') {
      updated.cancellationStatus = 'declined_by_owner';
      updated.cancellationReason =
        cancellationReason || 'Booking request declined by owner.';
      updated.cancelledAt = nowDate;
      if (!current.paymentVerified) {
        updated.paymentStatus = 'cancelled_no_charge';
        updated.refundStatus = 'no_payment_collected';
      } else {
        updated.refundStatus = 'rental_refund_pending';
      }
    } else if (req.body?.status === 'cancelled') {
      updated.cancellationStatus = 'cancelled_by_renter';
      updated.cancellationReason = cancellationReason || 'Cancelled by customer.';
      updated.cancelledAt = nowDate;
      if (!current.paymentVerified) {
        updated.paymentStatus = 'cancelled_no_charge';
        updated.refundStatus = 'no_payment_collected';
      } else {
        updated.refundStatus = 'rental_refund_pending';
      }
    } else if (req.body?.status === 'completed') {
      updated.completedAt = current.completedAt || nowDate;
      updated.refundStatus = requestedRefundStatus ?? 'deposit_refunded';

      // Calculate server-authoritative RentAnything commission and mark UNPAID until admin verifies settlement
      const listing = db.listings.find((l) => l.id === current.listingId);
      const rate =
        current.commission?.ratePercent ??
        resolveCommissionRatePercent(
          current.listingCategory ?? listing?.category,
          db.categories,
          db.commissionConfig
        );
      const calc = computeCommissionBreakdown(current.breakdown.baseRentalCost, rate);
      const existingCommStatus = current.commission?.status;
      updated.commission = {
        ...(current.commission ?? {}),
        ...calc,
        status:
          existingCommStatus === 'paid' ||
          existingCommStatus === 'payment_submitted' ||
          existingCommStatus === 'waived'
            ? existingCommStatus
            : 'unpaid',
      };
    } else if (requestedRefundStatus && (isOwner || isAdmin)) {
      updated.refundStatus = requestedRefundStatus;
    }

    db.bookings[idx] = updated;
    writeDb(db);
    res.json({ booking: updated });
  }));

  // Owner submits commission payment reference to Admin for verification (NEVER falsely marks paid!)
  app.post('/api/bookings/:id/commission/submit', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.bookings.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const booking = db.bookings[idx];
    if (booking.ownerId !== actor.user.id && actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Only the listing owner can submit commission payment details.' });
      return;
    }
    if (booking.status !== 'completed') {
      res.status(400).json({ error: 'Commission applies only after rental completion.' });
      return;
    }
    if (booking.commission?.status === 'paid') {
      res.status(400).json({ error: 'Commission for this rental is already verified as paid.' });
      return;
    }

    const paymentRef = String(req.body?.paymentRef ?? '').trim();
    const paymentMethod = String(req.body?.paymentMethod ?? 'eSewa / Bank Transfer').trim();
    const receiptUrl = req.body?.receiptUrl ? String(req.body.receiptUrl) : undefined;
    if (!paymentRef) {
      res.status(400).json({ error: 'Please provide a transaction reference or receipt ID.' });
      return;
    }

    const rate =
      booking.commission?.ratePercent ??
      resolveCommissionRatePercent(
        booking.listingCategory,
        db.categories,
        db.commissionConfig
      );
    const calc = computeCommissionBreakdown(booking.breakdown.baseRentalCost, rate);

    db.bookings[idx] = {
      ...booking,
      commission: {
        ...calc,
        status: 'payment_submitted',
        submittedPaymentRef: paymentRef,
        submittedPaymentMethod: paymentMethod,
        submittedReceiptUrl: receiptUrl,
        submittedAt: new Date().toISOString().slice(0, 10),
      },
    };
    writeDb(db);
    res.json({ booking: db.bookings[idx] });
  }));

  // Admin: Record or verify commission payment as Paid / Reject / Waive
  app.post('/api/admin/commissions/:bookingId/verify', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const idx = db.bookings.findIndex((b) => b.id === req.params.bookingId);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const booking = db.bookings[idx];
    if (booking.status !== 'completed') {
      res.status(400).json({ error: 'Only completed rentals have payable commission.' });
      return;
    }

    const action = req.body?.action as 'mark_paid' | 'reject_submission' | 'waive' | undefined;
    if (!action || !['mark_paid', 'reject_submission', 'waive'].includes(action)) {
      res.status(400).json({ error: 'Invalid commission verification action.' });
      return;
    }

    const rate =
      booking.commission?.ratePercent ??
      resolveCommissionRatePercent(
        booking.listingCategory,
        db.categories,
        db.commissionConfig
      );
    const calc = computeCommissionBreakdown(booking.breakdown.baseRentalCost, rate);
    const nowDate = new Date().toISOString().slice(0, 10);

    db.bookings[idx] = {
      ...booking,
      commission: {
        ...(booking.commission ?? {}),
        ...calc,
        status:
          action === 'mark_paid'
            ? 'paid'
            : action === 'waive'
            ? 'waived'
            : 'unpaid',
        submittedPaymentRef:
          req.body?.paymentRef !== undefined
            ? String(req.body.paymentRef).trim()
            : booking.commission?.submittedPaymentRef,
        verifiedAt: action === 'reject_submission' ? undefined : nowDate,
        verifiedByAdminId: action === 'reject_submission' ? undefined : actor.user.id,
        adminNote: req.body?.adminNote ? String(req.body.adminNote).trim() : booking.commission?.adminNote,
      },
    };
    writeDb(db);
    res.json({ booking: db.bookings[idx] });
  }));

  // Bookings: Switch payment method
  app.patch('/api/bookings/:id/payment-method', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.bookings.findIndex((b) => b.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const current = db.bookings[idx];
    if (current.renterId !== actor.user.id) {
      res.status(401).json({ error: 'Only the renter can change the payment method.' });
      return;
    }

    const nextMethod = req.body?.paymentMethod as PaymentMethodId | undefined;
    const validMethods: PaymentMethodId[] = [
      'esewa',
      'khalti',
      'fonepay',
      'card_intl',
      'cash_pickup',
    ];
    if (!nextMethod || !validMethods.includes(nextMethod)) {
      res.status(400).json({ error: 'Unsupported payment method.' });
      return;
    }
    if (current.paymentVerified) {
      res.status(400).json({ error: 'Payment has already been verified by a gateway.' });
      return;
    }
    if (current.status !== 'pending' && current.status !== 'confirmed') {
      res.status(400).json({ error: 'Payment method can only be updated for active bookings.' });
      return;
    }

    const nextPaymentStatus: PaymentStatus =
      nextMethod === 'cash_pickup'
        ? 'pay_on_pickup'
        : current.status === 'confirmed'
        ? 'ready_for_gateway'
        : 'awaiting_owner_approval';

    const updated: Booking = {
      ...current,
      paymentMethod: nextMethod,
      paymentStatus: nextPaymentStatus,
    };
    db.bookings[idx] = updated;
    writeDb(db);
    res.json({ booking: updated });
  }));

  // Payments: Prepare official gateway handoff (verified renter + owner accepted required)
  app.post('/api/payments/initiate', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const { bookingId, paymentMethod } = req.body ?? {};
    const idx = db.bookings.findIndex((b) => b.id === bookingId);
    if (idx === -1) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }

    const booking = db.bookings[idx];
    if (booking.renterId !== actor.user.id) {
      res.status(401).json({ error: 'Only the booking renter can initiate payment.' });
      return;
    }
    if (booking.status !== 'confirmed') {
      res.status(400).json({
        error:
          'Online payment is only available after the owner accepts your booking request.',
      });
      return;
    }

    if (booking.paymentVerified) {
      res.status(400).json({ error: 'This booking already has a verified gateway payment.' });
      return;
    }

    const chosenMethod: PaymentMethodId = paymentMethod || booking.paymentMethod;
    if (!isOnlinePaymentMethod(chosenMethod)) {
      res.status(400).json({
        error:
          'Direct payment at handover does not require an online gateway transaction. Pay the owner directly at pickup.',
      });
      return;
    }

    const gatewayEnvMap: Record<Exclude<PaymentMethodId, 'cash_pickup'>, boolean> = {
      esewa: Boolean(process.env.ESEWA_MERCHANT_CODE),
      khalti: Boolean(process.env.KHALTI_SECRET_KEY),
      fonepay: Boolean(process.env.FONEPAY_MERCHANT_CODE),
      card_intl: Boolean(process.env.STRIPE_SECRET_KEY),
    };
    const gatewayKey = chosenMethod as Exclude<PaymentMethodId, 'cash_pickup'>;
    const configured = gatewayEnvMap[gatewayKey];
    const gatewayName =
      PAYMENT_METHODS.find((m) => m.id === gatewayKey)?.name ?? gatewayKey;
    const intentId = `GW-INT-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

    const updated: Booking = {
      ...booking,
      paymentMethod: gatewayKey,
      paymentStatus: 'gateway_confirmation_pending',
      paymentVerified: false,
      gatewayIntentId: intentId,
    };
    db.bookings[idx] = updated;
    writeDb(db);

    const appBaseUrl = process.env.APP_URL || `http://localhost:${PORT}`;

    res.json({
      booking: updated,
      session: {
        intentId,
        bookingId: updated.id,
        referenceCode: updated.referenceCode,
        gateway: gatewayKey,
        gatewayName,
        configured,
        rentalChargesNPR: updated.breakdown.rentalChargesTotal,
        securityDepositNPR: updated.breakdown.securityDeposit,
        totalPayableNPR: updated.breakdown.totalPayable,
        currency: 'NPR',
        callbackUrl: `${appBaseUrl}/api/payments/webhook/${gatewayKey}?intent=${intentId}`,
        webhookUrl: `${appBaseUrl}/api/payments/webhook/${gatewayKey}`,
        verifiedByGateway: false,
        message: configured
          ? 'Gateway credentials detected. Awaiting verified server-side gateway callback before marking paid.'
          : `${gatewayName} merchant credentials are not connected. Customers pay rental owners directly, and owners settle platform commission separately.`,
      },
    });
  }));

  // Payments: Official Gateway Verification Webhook Scaffold
  app.post('/api/payments/webhook/:gateway', (req, res) => {
    const gateway = req.params.gateway as Exclude<PaymentMethodId, 'cash_pickup'>;
    const secretMap: Record<string, string | undefined> = {
      esewa: process.env.ESEWA_SECRET_KEY,
      khalti: process.env.KHALTI_SECRET_KEY,
      fonepay: process.env.FONEPAY_SECRET_KEY,
      card_intl: process.env.STRIPE_WEBHOOK_SECRET,
    };

    const secret = secretMap[gateway];
    if (!secret) {
      res.status(501).json({
        verified: false,
        error: `Gateway verification for ${gateway} is not configured. Configure merchant secrets before accepting live webhook confirmations.`,
      });
      return;
    }

    const signature = req.headers['x-gateway-signature'];
    if (!signature || signature !== secret) {
      res.status(401).json({
        verified: false,
        error: 'Invalid or missing gateway webhook signature.',
      });
      return;
    }

    const { bookingId, intentId } = req.body ?? {};
    const db = readDb();
    const idx = db.bookings.findIndex(
      (b) => b.id === bookingId || (intentId && b.gatewayIntentId === intentId)
    );
    if (idx === -1) {
      res.status(404).json({ verified: false, error: 'Matching booking intent not found.' });
      return;
    }

    db.bookings[idx] = {
      ...db.bookings[idx],
      paymentStatus: 'confirmed_by_gateway',
      paymentVerified: true,
    };
    writeDb(db);
    res.json({ verified: true, booking: db.bookings[idx] });
  });

  // Reviews: Verified Rentals Only (completed booking required)
  app.post('/api/reviews', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const { listingId, rating, comment } = req.body ?? {};
    if (!listingId || !String(comment ?? '').trim()) {
      res.status(400).json({ error: 'Listing ID and review comment are required.' });
      return;
    }

    const listing = db.listings.find((l) => l.id === listingId);
    if (!listing) {
      res.status(404).json({ error: 'Listing not found.' });
      return;
    }

    const completedBooking = db.bookings.find(
      (b) =>
        b.listingId === listingId &&
        b.renterId === actor.user.id &&
        b.status === 'completed'
    );
    if (!completedBooking) {
      res.status(400).json({
        error:
          'Verified rental required: only customers who have completed a rental for this item can submit a review.',
      });
      return;
    }

    const alreadyReviewed = db.reviews.some(
      (r) => r.listingId === listingId && r.authorId === actor.user.id
    );
    if (alreadyReviewed) {
      res.status(409).json({ error: 'You have already reviewed this rented item.' });
      return;
    }

    const newReview: Review = {
      id: `rev-${Date.now()}`,
      listingId,
      bookingId: completedBooking.id,
      verifiedRental: true,
      authorId: actor.user.id,
      authorName: actor.user.name,
      rating: Math.min(5, Math.max(1, Math.round(Number(rating) || 5))),
      comment: String(comment).trim(),
      moderationStatus: 'visible',
      createdAt: new Date().toISOString().slice(0, 10),
    };
    db.reviews.unshift(newReview);
    recomputeRatings(db, listingId);
    writeDb(db);
    res.status(201).json({ review: newReview });
  }));

  // Admin: Moderate Review (hide / restore / delete)
  app.patch('/api/admin/reviews/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const idx = db.reviews.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Review not found.' });
      return;
    }

    const listingId = db.reviews[idx].listingId;
    if (req.body?.delete === true) {
      db.reviews.splice(idx, 1);
      recomputeRatings(db, listingId);
      writeDb(db);
      res.json({ deleted: true });
      return;
    }

    const status = req.body?.moderationStatus === 'hidden' ? 'hidden' : 'visible';
    db.reviews[idx] = {
      ...db.reviews[idx],
      moderationStatus: status,
      moderatedByAdminId: actor.user.id,
    };
    recomputeRatings(db, listingId);
    writeDb(db);
    res.json({ review: db.reviews[idx] });
  }));

  // Disputes / Complaints: File dispute with optional booking & evidence uploads
  app.post('/api/complaints', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const body = req.body ?? {};
    const reason = String(body.reason ?? '').trim();
    const details = String(body.details ?? '').trim();
    if (!reason || !details) {
      res.status(400).json({ error: 'Dispute reason and details are required.' });
      return;
    }

    const evidenceUrls = Array.isArray(body.evidenceUrls)
      ? (body.evidenceUrls as string[]).filter((u) => typeof u === 'string' && u.length > 0)
      : [];
    const nowDate = new Date().toISOString().slice(0, 10);
    const evidence: DisputeEvidence[] = evidenceUrls.map((url, idx) => ({
      id: `ev-${Date.now()}-${idx}`,
      uploadedByUserId: actor.user.id,
      uploadedByRole: 'customer',
      uploaderName: actor.user.name,
      url,
      caption: 'Submitted by reporter',
      uploadedAt: nowDate,
    }));

    const complaint: Complaint = {
      id: `cmp-${Date.now()}`,
      bookingId: body.bookingId,
      bookingReference: body.bookingReference,
      reporterId: actor.user.id,
      reporterName: actor.user.name,
      listingId: body.listingId,
      listingType: body.listingType === 'sale' ? 'sale' : body.listingType === 'rental' ? 'rental' : undefined,
      listingTitle: body.listingTitle,
      targetUserId: body.targetUserId,
      targetUserName: body.targetUserName,
      reason,
      details,
      evidence,
      status: 'open',
      createdAt: nowDate,
    };
    db.complaints.unshift(complaint);
    writeDb(db);
    res.status(201).json({ complaint });
  }));

  // Disputes: Owner or Reporter responds / uploads supporting evidence
  app.post('/api/complaints/:id/respond', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const idx = db.complaints.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Dispute record not found.' });
      return;
    }

    const current = db.complaints[idx];
    const isTargetOwner = current.targetUserId === actor.user.id;
    const isReporter = current.reporterId === actor.user.id;
    const isAdmin = actor.user.role === 'admin';

    if (!isTargetOwner && !isReporter && !isAdmin) {
      res.status(401).json({ error: 'You are not a party to this dispute.' });
      return;
    }

    const message = String(req.body?.response ?? '').trim();
    const evidenceUrls = Array.isArray(req.body?.evidenceUrls)
      ? (req.body.evidenceUrls as string[]).filter((u) => typeof u === 'string' && u.length > 0)
      : [];

    if (!message && evidenceUrls.length === 0) {
      res.status(400).json({ error: 'Provide a written response or upload evidence.' });
      return;
    }

    const nowDate = new Date().toISOString().slice(0, 10);
    const uploaderRole: DisputeEvidence['uploadedByRole'] = isAdmin
      ? 'admin'
      : isTargetOwner
      ? 'owner'
      : 'customer';

    const newEvidence: DisputeEvidence[] = evidenceUrls.map((url, i) => ({
      id: `ev-${Date.now()}-${i}`,
      uploadedByUserId: actor.user.id,
      uploadedByRole: uploaderRole,
      uploaderName: actor.user.name,
      url,
      caption: message || `Evidence from ${uploaderRole}`,
      uploadedAt: nowDate,
    }));

    const updated: Complaint = {
      ...current,
      evidence: [...(current.evidence ?? []), ...newEvidence],
      ownerResponse: isTargetOwner && message ? message : current.ownerResponse,
      ownerRespondedAt: isTargetOwner ? nowDate : current.ownerRespondedAt,
      status:
        isTargetOwner && current.status === 'open'
          ? 'owner_responded'
          : current.status,
    };
    db.complaints[idx] = updated;
    writeDb(db);
    res.json({ complaint: updated });
  }));

  app.patch('/api/complaints/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const idx = db.complaints.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    const nextStatus = req.body.status as ComplaintStatus;
    db.complaints[idx] = {
      ...db.complaints[idx],
      status: nextStatus,
      resolutionNote:
        req.body.resolutionNote !== undefined
          ? req.body.resolutionNote
          : db.complaints[idx].resolutionNote,
      resolvedAt:
        nextStatus === 'resolved' || nextStatus === 'dismissed'
          ? new Date().toISOString().slice(0, 10)
          : db.complaints[idx].resolvedAt,
    };
    writeDb(db);
    res.json({ complaint: db.complaints[idx] });
  }));

  // Admin: Categories Management (add, edit, commission % override)
  app.post('/api/admin/categories', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const label = String(req.body?.label ?? '').trim();
    if (!label) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const id = String(req.body?.id || label)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    if (!id || db.categories.some((c) => c.id === id)) {
      res.status(409).json({ error: 'A category with this ID already exists.' });
      return;
    }

    const cat: CategoryMeta = {
      id,
      label,
      shortLabel: String(req.body?.shortLabel || label).trim(),
      description: String(req.body?.description || '').trim(),
      commissionRatePercent:
        req.body?.commissionRatePercent !== undefined
          ? Math.max(0, Math.min(50, Number(req.body.commissionRatePercent)))
          : db.commissionConfig.defaultRatePercent,
      active: true,
    };
    db.categories.push(cat);
    writeDb(db);
    res.status(201).json({ category: cat, categories: db.categories });
  }));

  app.patch('/api/admin/categories/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }

    const current = db.categories[idx];
    db.categories[idx] = {
      ...current,
      label: req.body?.label !== undefined ? String(req.body.label).trim() : current.label,
      shortLabel:
        req.body?.shortLabel !== undefined
          ? String(req.body.shortLabel).trim()
          : current.shortLabel,
      description:
        req.body?.description !== undefined
          ? String(req.body.description).trim()
          : current.description,
      commissionRatePercent:
        req.body?.commissionRatePercent !== undefined
          ? Math.max(0, Math.min(50, Number(req.body.commissionRatePercent)))
          : current.commissionRatePercent,
      active: req.body?.active !== undefined ? Boolean(req.body.active) : current.active,
    };
    writeDb(db);
    res.json({ category: db.categories[idx], categories: db.categories });
  }));

  // Admin: Platform Default Commission Rate
  app.patch('/api/admin/commission-config', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const rate = Number(req.body?.defaultRatePercent);
    if (Number.isNaN(rate) || rate < 0 || rate > 50) {
      res.status(400).json({ error: 'Commission percentage must be between 0% and 50%.' });
      return;
    }

    db.commissionConfig = {
      defaultRatePercent: Number(rate.toFixed(2)),
      updatedAt: new Date().toISOString().slice(0, 10),
      updatedByAdminId: actor.user.id,
    };
    writeDb(db);
    res.json({ commissionConfig: db.commissionConfig });
  }));

  // Admin: Team / Staff Assignment & Permissions
  app.post('/api/admin/staff', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const userId = String(req.body?.userId ?? '').trim();
    const targetIdx = db.users.findIndex(
      (u) => (userId && u.id === userId) || (email && u.email.toLowerCase() === email)
    );
    if (targetIdx === -1) {
      res.status(404).json({
        error:
          'No registered user found with that email. Ask the team member to register & verify their email first.',
      });
      return;
    }

    const target = db.users[targetIdx];
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Administrator accounts already have full access.' });
      return;
    }

    const permissions: StaffPermissions = {
      canRegisterBusinesses: Boolean(req.body?.permissions?.canRegisterBusinesses ?? true),
      canAddOwners: Boolean(req.body?.permissions?.canAddOwners ?? true),
      canUploadOnBehalf: Boolean(req.body?.permissions?.canUploadOnBehalf ?? true),
      canManageAssignedListings: Boolean(req.body?.permissions?.canManageAssignedListings ?? true),
      canViewAssignedContacts: Boolean(req.body?.permissions?.canViewAssignedContacts ?? true),
    };

    db.users[targetIdx] = {
      ...target,
      role: 'staff',
      staffPermissions: permissions,
      assignedOwnerIds: Array.isArray(req.body?.assignedOwnerIds)
        ? req.body.assignedOwnerIds
        : target.assignedOwnerIds ?? [],
    };
    writeDb(db);
    res.json({ staffUser: db.users[targetIdx] });
  }));

  app.patch('/api/admin/staff/:id', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }

    const current = db.users[idx];
    if (req.body?.revokeStaff === true) {
      db.users[idx] = {
        ...current,
        role: 'customer',
        staffPermissions: undefined,
      };
      writeDb(db);
      res.json({ staffUser: db.users[idx] });
      return;
    }

    db.users[idx] = {
      ...current,
      role: 'staff',
      staffPermissions: req.body?.permissions ?? current.staffPermissions,
      assignedOwnerIds: Array.isArray(req.body?.assignedOwnerIds)
        ? req.body.assignedOwnerIds
        : current.assignedOwnerIds ?? [],
    };
    writeDb(db);
    res.json({ staffUser: db.users[idx] });
  }));

  // Staff: Register a rental business or add owner account with explicit owner permission
  app.post('/api/staff/businesses', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;

    const isAdmin = actor.user.role === 'admin';
    const isAllowedStaff =
      actor.user.role === 'staff' &&
      (Boolean(actor.user.staffPermissions?.canRegisterBusinesses) ||
        Boolean(actor.user.staffPermissions?.canAddOwners));

    if (!isAdmin && !isAllowedStaff) {
      res.status(401).json({
        error: 'Staff permission required to register rental businesses or add owners.',
      });
      return;
    }

    const body = req.body ?? {};
    const ownerName = String(body.ownerName ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = String(body.phone ?? '').trim();
    const accountType = body.accountType === 'business' ? 'business' : 'individual';
    const businessName = String(body.businessName ?? '').trim();
    const businessAddress = String(body.businessAddress ?? '').trim();
    const district = String(body.district ?? 'Parsa').trim();
    const province = String(body.province ?? findProvinceForDistrict(district)).trim();
    const city = String(body.city ?? 'Birgunj').trim();
    const ownerPermissionConfirmed = Boolean(body.ownerPermissionConfirmed);

    if (!ownerPermissionConfirmed) {
      res.status(400).json({
        error: 'You must confirm that the owner gave explicit permission to register their profile.',
      });
      return;
    }
    if (!ownerName || !phone || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Valid owner name, email, and phone are required.' });
      return;
    }
    if (accountType === 'business' && !businessName) {
      res.status(400).json({ error: 'Rental business or shop name is required.' });
      return;
    }

    const nowDate = new Date().toISOString().slice(0, 10);
    const existingIdx = db.users.findIndex((u) => u.email.toLowerCase() === email);

    const verificationProfile: OwnerVerificationProfile = {
      accountType,
      businessName: businessName || undefined,
      registrationNumber: body.registrationNumber
        ? String(body.registrationNumber).trim()
        : undefined,
      idType: body.idType ? String(body.idType).trim() : 'Citizenship / National ID',
      idNumber: body.idNumber ? String(body.idNumber).trim() : undefined,
      idDocumentUrl: body.idDocumentUrl ? String(body.idDocumentUrl) : undefined,
      businessDocumentUrl: body.businessDocumentUrl
        ? String(body.businessDocumentUrl)
        : undefined,
      businessPhone: phone,
      businessAddress: businessAddress || `${city}, ${district}`,
      province,
      district,
      city,
      status: 'pending',
      submittedAt: nowDate,
    };

    let ownerRecord: User;
    if (existingIdx !== -1) {
      const existing = db.users[existingIdx];
      ownerRecord = {
        ...existing,
        name: existing.name || ownerName,
        phone: existing.phone || phone,
        province,
        district,
        city,
        role: existing.role === 'customer' ? 'owner' : existing.role,
        verificationPending: true,
        assignedByStaffId: actor.user.id,
        ownerPermissionConfirmed: true,
        ownerVerification: verificationProfile,
      };
      db.users[existingIdx] = ownerRecord;
    } else {
      ownerRecord = {
        id: `owner-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: ownerName,
        email,
        phone,
        province,
        district,
        city,
        country: 'Nepal',
        role: 'owner',
        verifiedOwner: false,
        emailVerified: true,
        verificationPending: true,
        assignedByStaffId: actor.user.id,
        ownerPermissionConfirmed: true,
        ownerVerification: verificationProfile,
        bio: businessName
          ? `${businessName} · Registered rental business in ${city}, ${district}.`
          : `Verified peer-to-peer owner in ${city}, ${district}.`,
        joinedAt: nowDate,
        responseRate: 100,
        ownerRating: 0,
        ownerReviewCount: 0,
      };
      db.users.unshift(ownerRecord);
    }

    // Link owner to staff's assigned list
    const staffIdx = db.users.findIndex((u) => u.id === actor.user.id);
    if (staffIdx !== -1) {
      const currentAssigned = new Set(db.users[staffIdx].assignedOwnerIds ?? []);
      currentAssigned.add(ownerRecord.id);
      db.users[staffIdx] = {
        ...db.users[staffIdx],
        assignedOwnerIds: Array.from(currentAssigned),
      };
    }

    db.staffActivityLogs.unshift({
      id: `slog-${Date.now()}`,
      staffId: actor.user.id,
      staffName: actor.user.name,
      action: accountType === 'business' ? 'register_business' : 'add_owner',
      targetId: ownerRecord.id,
      targetLabel: businessName || ownerName,
      ownerId: ownerRecord.id,
      ownerName: ownerRecord.name,
      ownerPermissionConfirmed: true,
      createdAt: nowDate,
    });

    writeDb(db);
    res.status(201).json({ owner: ownerRecord });
  }));

  // Admin: Real DB Business Analytics
  app.get('/api/admin/analytics', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }
    res.json({ analytics: computePlatformAnalytics(db) });
  }));

  // Admin: Export Commission & Financial Report CSV
  app.get('/api/admin/reports/commissions.csv', asyncHandler(async (req, res) => {
    const db = readDb();
    const actor = await requireVerifiedActor(req, res, db);
    if (!actor) return;
    if (actor.user.role !== 'admin') {
      res.status(401).json({ error: 'Administrator privileges required.' });
      return;
    }

    const escapeCsv = (val: unknown): string => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'BookingRef',
      'CompletedAt',
      'ListingTitle',
      'Category',
      'OwnerName',
      'RenterName',
      'TotalRentalAmountNPR',
      'CommissionRatePercent',
      'RentAnythingCommissionNPR',
      'OwnerEarningsNPR',
      'CommissionStatus',
      'SubmittedPaymentRef',
      'VerifiedAt',
    ];

    const rows = db.bookings
      .filter((b) => b.status === 'completed')
      .map((b) => {
        const rate =
          b.commission?.ratePercent ??
          resolveCommissionRatePercent(
            b.listingCategory,
            db.categories,
            db.commissionConfig
          );
        const calc = b.commission ?? computeCommissionBreakdown(b.breakdown.baseRentalCost, rate);
        return [
          b.referenceCode,
          b.completedAt || b.createdAt,
          b.listingTitle,
          b.listingCategory || '',
          b.ownerName,
          b.renterName,
          calc.totalRentalAmount,
          calc.ratePercent,
          calc.commissionAmount,
          calc.ownerEarnings,
          b.commission?.status ?? 'unpaid',
          b.commission?.submittedPaymentRef ?? '',
          b.commission?.verifiedAt ?? '',
        ]
          .map(escapeCsv)
          .join(',');
      });

    const csv = [headers.join(','), ...rows].join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rentanything-commission-report-${new Date().toISOString().slice(0, 10)}.csv"`
    );
    res.send(csv);
  }));

  // Never allow unmatched /api/* requests to fall through to Vite or SPA index.html
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Always return structured JSON on /api/* errors
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const rawStatus =
      typeof err === 'object' &&
      err !== null &&
      'status' in err &&
      typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const status =
      rawStatus === 403
        ? 401
        : rawStatus === 502 || rawStatus === 503 || rawStatus === 504
        ? 500
        : rawStatus;
    const message =
      err instanceof SyntaxError && status === 400
        ? 'Invalid JSON request payload.'
        : err instanceof Error && err.message
        ? err.message
        : 'Internal server error.';
    if (status >= 500) {
      console.error('Unhandled /api error:', err);
    }
    res.status(status).json({ error: message });
  });

  const isProduction =
    process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RentAnything server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RentAnything server:', err);
  process.exit(1);
});

export type CategoryId = string;

export interface CategoryMeta {
  id: CategoryId;
  label: string;
  shortLabel: string;
  description: string;
  commissionRatePercent?: number; // overrides global default if set
  active?: boolean;
}

export type UserRole = 'customer' | 'owner' | 'staff' | 'admin';

export type OwnerAccountType = 'individual' | 'business';
export type OwnerVerificationStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface OwnerVerificationProfile {
  accountType: OwnerAccountType;
  businessName?: string;
  registrationNumber?: string; // PAN / VAT / Shop Reg No
  idType?: string; // Citizenship / National ID / Passport
  idNumber?: string;
  idDocumentUrl?: string;
  businessDocumentUrl?: string;
  businessPhone: string;
  businessAddress: string;
  province: string;
  district: string;
  city: string;
  status: OwnerVerificationStatus;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedByAdminId?: string;
  rejectionReason?: string;
}

export interface StaffPermissions {
  canRegisterBusinesses: boolean;
  canAddOwners: boolean;
  canUploadOnBehalf: boolean;
  canManageAssignedListings: boolean;
  canViewAssignedContacts: boolean;
}

export interface StaffActivityLog {
  id: string;
  staffId: string;
  staffName: string;
  action:
    | 'register_business'
    | 'add_owner'
    | 'upload_listing'
    | 'update_listing';
  targetId: string;
  targetLabel: string;
  ownerId?: string;
  ownerName?: string;
  ownerPermissionConfirmed?: boolean;
  createdAt: string;
}

export interface CommissionConfig {
  defaultRatePercent: number; // default 10%
  updatedAt?: string;
  updatedByAdminId?: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  province?: string;
  district?: string;
  city: string;
  country: string;
  role: UserRole;
  verifiedOwner: boolean;
  emailVerified?: boolean;
  firebaseEmailVerified?: boolean;
  firebaseUid?: string;
  verificationPending?: boolean;
  ownerVerification?: OwnerVerificationProfile;
  staffPermissions?: StaffPermissions;
  assignedOwnerIds?: string[];
  assignedByStaffId?: string;
  ownerPermissionConfirmed?: boolean;
  suspended?: boolean;
  avatarUrl?: string;
  bio?: string;
  joinedAt: string;
  responseRate?: number;
  ownerRating?: number;
  ownerReviewCount?: number;
}

export type ListingApprovalStatus =
  | 'approved'
  | 'pending'
  | 'rejected'
  | 'suspended'
  | 'removed';

export type AvailabilityStatus =
  | 'available'
  | 'paused'
  | 'maintenance'
  | 'unavailable';

export interface PricingTiers {
  daily: number; // in NPR
  weekly: number; // in NPR
  monthly: number; // in NPR
  securityDeposit: number; // in NPR
}

export interface Review {
  id: string;
  listingId: string;
  bookingId?: string;
  verifiedRental?: boolean;
  authorId: string;
  authorName: string;
  rating: number; // 1 to 5
  comment: string;
  moderationStatus?: 'visible' | 'hidden';
  moderatedByAdminId?: string;
  createdAt: string;
}

export interface RentalItem {
  id: string;
  ownerId: string;
  createdByUserId?: string;
  createdByStaffName?: string;
  title: string;
  category: CategoryId;
  province?: string;
  city: string;
  district?: string;
  neighborhood: string;
  area?: string;
  country: string;
  latitude?: number;
  longitude?: number;
  isApproximateLocation?: boolean;
  pickupAreaLabel?: string;
  description: string;
  specs: string[];
  includedItems: string[];
  images: string[]; // URLs, DataURLs, or uploaded paths
  pricing: PricingTiers;
  availability: AvailabilityStatus;
  approvalStatus: ListingApprovalStatus;
  rating: number;
  reviewCount: number;
  bookingCount: number;
  isPopular?: boolean;
  isRecommended?: boolean;
  createdAt: string;
  flaggedReason?: string;
}

export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'completed'
  | 'rejected'
  | 'cancelled';

export type PaymentMethodId =
  | 'esewa'
  | 'khalti'
  | 'fonepay'
  | 'card_intl'
  | 'cash_pickup';

export type PaymentStatus =
  | 'awaiting_owner_approval'
  | 'ready_for_gateway'
  | 'gateway_confirmation_pending'
  | 'pay_on_pickup'
  | 'confirmed_by_gateway'
  | 'cancelled_no_charge';

export type CancellationStatus =
  | 'none'
  | 'cancelled_by_renter'
  | 'declined_by_owner';

export type RefundStatus =
  | 'not_applicable'
  | 'no_payment_collected'
  | 'deposit_refund_pending'
  | 'deposit_refunded'
  | 'rental_refund_pending'
  | 'refund_completed';

export type CommissionStatus =
  | 'pending_rental'
  | 'unpaid'
  | 'payment_submitted'
  | 'paid'
  | 'waived';

export interface BookingCostBreakdown {
  days: number;
  appliedTier: 'daily' | 'weekly' | 'monthly';
  baseRentalCost: number;
  tierDiscountSavings: number;
  serviceFee: number;
  rentalChargesTotal: number; // baseRentalCost + serviceFee (excludes refundable deposit)
  securityDeposit: number; // refundable deposit shown separately
  totalPayable: number; // rentalChargesTotal + securityDeposit
}

export interface BookingCommission {
  ratePercent: number;
  totalRentalAmount: number; // direct rental amount paid by customer to owner
  commissionAmount: number; // RentAnything commission
  ownerEarnings: number; // totalRentalAmount - commissionAmount
  status: CommissionStatus;
  submittedPaymentRef?: string;
  submittedPaymentMethod?: string;
  submittedReceiptUrl?: string;
  submittedAt?: string;
  verifiedAt?: string;
  verifiedByAdminId?: string;
  adminNote?: string;
}

export interface Booking {
  id: string;
  referenceCode: string;
  listingId: string;
  listingTitle: string;
  listingImage: string;
  listingCity: string;
  listingCategory?: CategoryId;
  renterId: string;
  renterName: string;
  renterPhone: string;
  ownerId: string;
  ownerName: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  breakdown: BookingCostBreakdown;
  commission?: BookingCommission;
  paymentMethod: PaymentMethodId;
  paymentStatus: PaymentStatus;
  paymentVerified: boolean;
  gatewayIntentId?: string;
  cancellationStatus: CancellationStatus;
  cancellationReason?: string;
  cancelledAt?: string;
  refundStatus: RefundStatus;
  notes?: string;
  status: BookingStatus;
  completedAt?: string;
  createdAt: string;
}

export type ComplaintStatus =
  | 'open'
  | 'owner_responded'
  | 'investigating'
  | 'resolved'
  | 'dismissed';

export interface DisputeEvidence {
  id: string;
  uploadedByUserId: string;
  uploadedByRole: 'customer' | 'owner' | 'admin';
  uploaderName: string;
  url: string;
  caption?: string;
  uploadedAt: string;
}

export interface Complaint {
  id: string;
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
  evidence?: DisputeEvidence[];
  ownerResponse?: string;
  ownerRespondedAt?: string;
  status: ComplaintStatus;
  resolutionNote?: string;
  resolvedAt?: string;
  createdAt: string;
}

export type SaleCondition = 'new' | 'like_new' | 'good' | 'fair' | 'for_parts';

export type SaleContactOption = 'phone_message' | 'phone_only' | 'email_message' | 'message_only';

export type SaleListingStatus = 'available' | 'reserved' | 'sold';

export interface SaleListing {
  id: string;
  sellerId: string;
  title: string;
  category: CategoryId;
  condition: SaleCondition;
  price: number; // Selling price in NPR
  negotiable?: boolean;
  province?: string;
  city: string;
  district?: string;
  neighborhood: string;
  country: string;
  description: string;
  images: string[];
  contactOption: SaleContactOption;
  contactPhone?: string;
  contactEmail?: string;
  contactNote?: string;
  status: SaleListingStatus;
  approvalStatus: ListingApprovalStatus;
  flaggedReason?: string;
  inquiryCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface SaleInquiry {
  id: string;
  saleListingId: string;
  listingTitle: string;
  buyerId: string;
  buyerName: string;
  buyerPhone?: string;
  sellerId: string;
  sellerName: string;
  message: string;
  status: 'sent' | 'read' | 'replied';
  sellerReply?: string;
  createdAt: string;
}

export interface PlatformAnalytics {
  totalCustomers: number;
  totalOwners: number;
  totalVerifiedOwners: number;
  totalRentalBusinesses: number;
  totalListings: number;
  approvedListings: number;
  pendingListings: number;
  totalBookings: number;
  completedRentals: number;
  totalRentalTransactionValue: number;
  totalCommissionEarned: number;
  outstandingCommission: number;
  paidCommission: number;
  monthlyGrowth: Array<{
    month: string; // YYYY-MM
    bookings: number;
    completedRentals: number;
    rentalValue: number;
    commissionEarned: number;
  }>;
}

export type MarketplaceMode = 'rent' | 'buy' | 'sell';

export type AppView =
  | 'home'
  | 'detail'
  | 'sale-detail'
  | 'bookings'
  | 'owner'
  | 'staff'
  | 'admin'
  | 'account';

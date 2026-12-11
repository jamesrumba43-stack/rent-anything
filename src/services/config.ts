import {
  DEFAULT_CATEGORIES,
  DEFAULT_COMMISSION_CONFIG,
  SALE_CONDITIONS,
  SALE_CONTACT_OPTIONS,
  SALE_EXTRA_CATEGORIES,
} from './defaultCatalog.ts';
import type {
  BookingCostBreakdown,
  CategoryMeta,
  CommissionConfig,
  PaymentMethodId,
  PricingTiers,
  SaleCondition,
  SaleContactOption,
} from '../types/marketplace.ts';

export const MARKETPLACE_CONFIG = {
  appName: 'RentAnything',
  primaryCurrency: 'NPR',
  defaultCommissionRatePercent: DEFAULT_COMMISSION_CONFIG.defaultRatePercent, // 10%
  serviceFeeRate: 0.0, // Customers pay rental owners directly; RentAnything earns 10% commission from owners
};

export const CATEGORIES: CategoryMeta[] = DEFAULT_CATEGORIES;

export const NEPAL_LOCATIONS: string[] = [
  'All Nepal',
  'Birgunj, Parsa',
  'Parsa',
  'Birgunj',
  'Kathmandu',
  'Pokhara',
  'Lalitpur',
  'Bhaktapur',
  'Chitwan',
  'Butwal',
  'Biratnagar',
  'Dharan',
  'Janakpur',
  'Hetauda',
  'Nepalgunj',
  'Dhangadhi',
];

export const PAYMENT_METHODS: Array<{
  id: PaymentMethodId;
  name: string;
  subtitle: string;
  region: string;
  isOnlineGateway: boolean;
}> = [
  {
    id: 'cash_pickup',
    name: 'Direct Payment to Owner (Handover / Local QR)',
    subtitle: 'Pay the rental owner directly at pickup via Cash, eSewa, Khalti, or Bank QR',
    region: 'Direct Model',
    isOnlineGateway: false,
  },
  {
    id: 'esewa',
    name: 'eSewa (Direct / Gateway)',
    subtitle: 'Digital wallet checkout in NPR (unlocks after owner accepts)',
    region: 'Nepal',
    isOnlineGateway: true,
  },
  {
    id: 'khalti',
    name: 'Khalti',
    subtitle: 'Khalti wallet & mobile banking in NPR (unlocks after owner accepts)',
    region: 'Nepal',
    isOnlineGateway: true,
  },
  {
    id: 'fonepay',
    name: 'Fonepay / ConnectIPS',
    subtitle: 'Bank QR or ConnectIPS transfer in NPR (unlocks after owner accepts)',
    region: 'Nepal',
    isOnlineGateway: true,
  },
  {
    id: 'card_intl',
    name: 'International Visa and Mastercard',
    subtitle: 'Global card payment gateway (unlocks after owner accepts)',
    region: 'International',
    isOnlineGateway: true,
  },
];

export const REFUND_POLICY_POINTS: string[] = [
  'Security deposit is tracked separately from rental charges and is 100% refundable upon timely return in original condition.',
  'Customers pay rental owners directly. Owners settle RentAnything platform commission separately after rental completion.',
  'Deposit deductions only apply for documented equipment damage or late return fees confirmed at return.',
  'Free cancellation while the request is Pending or before payment is collected.',
];

export function formatNPR(amount: number): string {
  const rounded = Math.round(amount || 0);
  return `NPR ${rounded.toLocaleString('en-IN')}`;
}

export function calculateDaysInclusive(startDate: string, endDate: string): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  const diffMs = end.getTime() - start.getTime();
  const days = Math.round(diffMs / (1000 * 60 * 60 * 24)) + 1;
  return days > 0 ? days : 0;
}

export function calculateRentalCost(
  pricing: PricingTiers,
  startDate: string,
  endDate: string
): BookingCostBreakdown {
  const days = Math.max(1, calculateDaysInclusive(startDate, endDate));
  const fullDailyCost = days * pricing.daily;

  let appliedTier: 'daily' | 'weekly' | 'monthly' = 'daily';
  let baseRentalCost = fullDailyCost;

  if (days >= 30 && pricing.monthly > 0) {
    appliedTier = 'monthly';
    const proRataDaily = pricing.monthly / 30;
    baseRentalCost = Math.round(days * proRataDaily);
  } else if (days >= 7 && pricing.weekly > 0) {
    appliedTier = 'weekly';
    const proRataDaily = pricing.weekly / 7;
    baseRentalCost = Math.round(days * proRataDaily);
  }

  const tierDiscountSavings = Math.max(0, fullDailyCost - baseRentalCost);
  const serviceFee = 0; // Direct customer-to-owner rental charges; RentAnything earns owner commission separately
  const rentalChargesTotal = baseRentalCost;
  const securityDeposit = pricing.securityDeposit;
  const totalPayable = rentalChargesTotal + securityDeposit;

  return {
    days,
    appliedTier,
    baseRentalCost,
    tierDiscountSavings,
    serviceFee,
    rentalChargesTotal,
    securityDeposit,
    totalPayable,
  };
}

export function resolveCommissionRatePercent(
  categoryId: string | undefined,
  categories: CategoryMeta[],
  config: CommissionConfig
): number {
  if (categoryId) {
    const cat = categories.find((c) => c.id === categoryId);
    if (cat && typeof cat.commissionRatePercent === 'number' && cat.commissionRatePercent >= 0) {
      return cat.commissionRatePercent;
    }
  }
  return typeof config.defaultRatePercent === 'number' && config.defaultRatePercent >= 0
    ? config.defaultRatePercent
    : 10;
}

export function computeCommissionBreakdown(
  totalRentalAmount: number,
  ratePercent: number
): {
  ratePercent: number;
  totalRentalAmount: number;
  commissionAmount: number;
  ownerEarnings: number;
} {
  const cleanTotal = Math.max(0, Math.round(totalRentalAmount));
  const cleanRate = Math.max(0, Math.min(100, Number(ratePercent) || 0));
  const commissionAmount = Math.round((cleanTotal * cleanRate) / 100);
  const ownerEarnings = Math.max(0, cleanTotal - commissionAmount);
  return {
    ratePercent: cleanRate,
    totalRentalAmount: cleanTotal,
    commissionAmount,
    ownerEarnings,
  };
}

export function getCategoryLabel(categoryId: string, customCategories?: CategoryMeta[]): string {
  const source =
    customCategories && customCategories.length > 0
      ? [...customCategories, ...SALE_EXTRA_CATEGORIES]
      : [...CATEGORIES, ...SALE_EXTRA_CATEGORIES];
  return source.find((c) => c.id === categoryId)?.label ?? categoryId;
}

export function getCategoryShortLabel(categoryId: string, customCategories?: CategoryMeta[]): string {
  const source =
    customCategories && customCategories.length > 0
      ? [...customCategories, ...SALE_EXTRA_CATEGORIES]
      : [...CATEGORIES, ...SALE_EXTRA_CATEGORIES];
  return source.find((c) => c.id === categoryId)?.shortLabel ?? categoryId;
}

export function getSaleCategories(customCategories?: CategoryMeta[]): CategoryMeta[] {
  const base = customCategories && customCategories.length > 0 ? customCategories : CATEGORIES;
  const seen = new Set(base.map((c) => c.id));
  const merged = [...base];
  for (const extra of SALE_EXTRA_CATEGORIES) {
    if (!seen.has(extra.id)) {
      merged.push(extra);
    }
  }
  return merged.filter((c) => c.active !== false);
}

export function getSaleConditionLabel(condition: SaleCondition): string {
  return SALE_CONDITIONS.find((c) => c.id === condition)?.label ?? condition;
}

export function getSaleContactLabel(option: SaleContactOption): string {
  return SALE_CONTACT_OPTIONS.find((o) => o.id === option)?.label ?? option;
}

export function isOnlinePaymentMethod(method: PaymentMethodId): boolean {
  return PAYMENT_METHODS.find((m) => m.id === method)?.isOnlineGateway ?? method !== 'cash_pickup';
}

export function normalizeBookingRecord<
  T extends {
    status: string;
    paymentMethod: PaymentMethodId;
    breakdown: {
      baseRentalCost: number;
      serviceFee: number;
      rentalChargesTotal?: number;
      securityDeposit: number;
      totalPayable: number;
    };
    paymentStatus?: string;
    paymentVerified?: boolean;
    cancellationStatus?: string;
    refundStatus?: string;
  }
>(booking: T): T {
  const rentalChargesTotal =
    typeof booking.breakdown.rentalChargesTotal === 'number'
      ? booking.breakdown.rentalChargesTotal
      : booking.breakdown.baseRentalCost + booking.breakdown.serviceFee;

  const paymentVerified = Boolean(booking.paymentVerified);

  let paymentStatus = booking.paymentStatus;
  if (!paymentStatus) {
    if (booking.status === 'rejected' || booking.status === 'cancelled') {
      paymentStatus = paymentVerified ? 'confirmed_by_gateway' : 'cancelled_no_charge';
    } else if (booking.paymentMethod === 'cash_pickup') {
      paymentStatus = 'pay_on_pickup';
    } else if (booking.status === 'confirmed' || booking.status === 'completed') {
      paymentStatus = paymentVerified ? 'confirmed_by_gateway' : 'ready_for_gateway';
    } else {
      paymentStatus = 'awaiting_owner_approval';
    }
  }

  let cancellationStatus = booking.cancellationStatus;
  if (!cancellationStatus) {
    if (booking.status === 'cancelled') {
      cancellationStatus = 'cancelled_by_renter';
    } else if (booking.status === 'rejected') {
      cancellationStatus = 'declined_by_owner';
    } else {
      cancellationStatus = 'none';
    }
  }

  let refundStatus = booking.refundStatus;
  if (!refundStatus) {
    if (booking.status === 'cancelled' || booking.status === 'rejected') {
      refundStatus = paymentVerified ? 'rental_refund_pending' : 'no_payment_collected';
    } else if (booking.status === 'completed') {
      refundStatus = 'deposit_refunded';
    } else {
      refundStatus = 'not_applicable';
    }
  }

  return {
    ...booking,
    breakdown: {
      ...booking.breakdown,
      rentalChargesTotal,
    },
    paymentStatus,
    paymentVerified,
    cancellationStatus,
    refundStatus,
  };
}

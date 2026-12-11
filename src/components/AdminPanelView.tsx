import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Briefcase,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  FolderKanban,
  Lock,
  Percent,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { adminService } from '../services/adminService';
import {
  computeCommissionBreakdown,
  formatNPR,
  getCategoryLabel,
  resolveCommissionRatePercent,
} from '../services/config';
import { paymentService } from '../services/paymentService';
import {
  Booking,
  BookingStatus,
  CategoryMeta,
  CommissionConfig,
  Complaint,
  ComplaintStatus,
  ListingApprovalStatus,
  PlatformAnalytics,
  RefundStatus,
  RentalItem,
  Review,
  SaleListing,
  StaffActivityLog,
  StaffPermissions,
  User,
} from '../types/marketplace';
import { RentalMedia } from './RentalMedia';

interface AdminPanelViewProps {
  currentUser: User | null;
  users: User[];
  listings: RentalItem[];
  saleListings?: SaleListing[];
  bookings: Booking[];
  reviews: Review[];
  complaints: Complaint[];
  categories: CategoryMeta[];
  commissionConfig: CommissionConfig;
  staffActivityLogs: StaffActivityLog[];
  analytics: PlatformAnalytics | null;
  onModerateListing: (
    listingId: string,
    status: ListingApprovalStatus,
    reason?: string
  ) => Promise<void>;
  onDeleteListingPermanent: (listingId: string) => Promise<void>;
  onModerateSaleListing?: (
    saleListingId: string,
    status: ListingApprovalStatus,
    reason?: string
  ) => Promise<void>;
  onDeleteSaleListingPermanent?: (saleListingId: string) => Promise<void>;
  onSuspendUser: (userId: string, suspended: boolean) => Promise<void>;
  onUpdateBookingStatus: (
    bookingId: string,
    status: BookingStatus,
    options?: { cancellationReason?: string; refundStatus?: RefundStatus }
  ) => Promise<void>;
  onUpdateRefundStatus: (bookingId: string, refundStatus: RefundStatus) => Promise<void>;
  onUpdateComplaint: (
    complaintId: string,
    status: ComplaintStatus,
    resolutionNote?: string
  ) => Promise<void>;
  onRefreshState: () => Promise<void>;
  onNotify: (msg: string) => void;
  onReturnExplore: () => void;
}

type AdminTab =
  | 'analytics'
  | 'listings'
  | 'owners'
  | 'bookings'
  | 'commissions'
  | 'users'
  | 'disputes'
  | 'team';

type ListingFilterTab = 'all' | 'pending' | 'approved' | 'rejected' | 'suspended';

const DEFAULT_STAFF_PERMS: StaffPermissions = {
  canRegisterBusinesses: true,
  canAddOwners: true,
  canUploadOnBehalf: true,
  canManageAssignedListings: true,
  canViewAssignedContacts: true,
};

export const AdminPanelView: React.FC<AdminPanelViewProps> = ({
  currentUser,
  users,
  listings,
  saleListings = [],
  bookings,
  reviews,
  complaints,
  categories,
  commissionConfig,
  staffActivityLogs,
  analytics,
  onModerateListing,
  onDeleteListingPermanent,
  onModerateSaleListing,
  onDeleteSaleListingPermanent,
  onSuspendUser,
  onUpdateBookingStatus,
  onUpdateRefundStatus,
  onUpdateComplaint,
  onRefreshState,
  onNotify,
  onReturnExplore,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('analytics');
  const [listingFilter, setListingFilter] = useState<ListingFilterTab>('all');
  const [bookingFilter, setBookingFilter] = useState<BookingStatus | 'all'>('all');
  const [reasonInputs, setReasonInputs] = useState<Record<string, string>>({});
  const [reasonErrors, setReasonErrors] = useState<Record<string, string>>({});
  const [ownerRejectReasons, setOwnerRejectReasons] = useState<Record<string, string>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [inspectedListingId, setInspectedListingId] = useState<string | null>(null);
  const [inspectedPhotoIdx, setInspectedPhotoIdx] = useState(0);

  // Commission & Category Management state
  const [globalRateInput, setGlobalRateInput] = useState(
    String(commissionConfig.defaultRatePercent)
  );
  const [savingRate, setSavingRate] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [newCatRate, setNewCatRate] = useState(String(commissionConfig.defaultRatePercent));
  const [catRateEdits, setCatRateEdits] = useState<Record<string, string>>({});
  const [commAdminNotes, setCommAdminNotes] = useState<Record<string, string>>({});

  // Staff / Team Management state
  const [staffEmailInput, setStaffEmailInput] = useState('');
  const [newStaffPerms, setNewStaffPerms] = useState<StaffPermissions>(DEFAULT_STAFF_PERMS);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [assigningStaff, setAssigningStaff] = useState(false);

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  const submittedListings = useMemo(
    () => listings.filter((l) => l.approvalStatus !== 'removed'),
    [listings]
  );

  const pendingCount = useMemo(
    () => submittedListings.filter((l) => l.approvalStatus === 'pending').length,
    [submittedListings]
  );
  const approvedCount = useMemo(
    () => submittedListings.filter((l) => l.approvalStatus === 'approved').length,
    [submittedListings]
  );
  const rejectedCount = useMemo(
    () => submittedListings.filter((l) => l.approvalStatus === 'rejected').length,
    [submittedListings]
  );
  const suspendedCount = useMemo(
    () => submittedListings.filter((l) => l.approvalStatus === 'suspended').length,
    [submittedListings]
  );

  const visibleListings = useMemo(() => {
    if (listingFilter === 'all') return submittedListings;
    return submittedListings.filter((l) => l.approvalStatus === listingFilter);
  }, [submittedListings, listingFilter]);

  const inspectedListing = useMemo(
    () => submittedListings.find((l) => l.id === inspectedListingId) ?? null,
    [submittedListings, inspectedListingId]
  );

  const ownerVerificationQueue = useMemo(
    () =>
      users.filter(
        (u) =>
          u.role === 'owner' ||
          u.verificationPending ||
          Boolean(u.ownerVerification)
      ),
    [users]
  );

  const pendingOwnerVerifications = useMemo(
    () =>
      ownerVerificationQueue.filter(
        (u) => u.ownerVerification?.status === 'pending' || u.verificationPending
      ).length,
    [ownerVerificationQueue]
  );

  const openComplaints = useMemo(
    () =>
      complaints.filter(
        (c) => c.status === 'open' || c.status === 'owner_responded' || c.status === 'investigating'
      ),
    [complaints]
  );

  const visibleBookings = useMemo(() => {
    if (bookingFilter === 'all') return bookings;
    return bookings.filter((b) => b.status === bookingFilter);
  }, [bookings, bookingFilter]);

  const completedBookings = useMemo(
    () => bookings.filter((b) => b.status === 'completed'),
    [bookings]
  );

  const ownerCommissionSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        ownerId: string;
        ownerName: string;
        completedCount: number;
        grossRental: number;
        totalCommission: number;
        ownerNet: number;
        paidCommission: number;
        unpaidCommission: number;
      }
    >();

    for (const b of completedBookings) {
      const rate =
        b.commission?.ratePercent ??
        resolveCommissionRatePercent(b.listingCategory, categories, commissionConfig);
      const calc =
        b.commission ?? computeCommissionBreakdown(b.breakdown.baseRentalCost, rate);
      const status = b.commission?.status ?? 'unpaid';
      const existing = map.get(b.ownerId) ?? {
        ownerId: b.ownerId,
        ownerName: b.ownerName,
        completedCount: 0,
        grossRental: 0,
        totalCommission: 0,
        ownerNet: 0,
        paidCommission: 0,
        unpaidCommission: 0,
      };
      existing.completedCount += 1;
      existing.grossRental += calc.totalRentalAmount;
      existing.totalCommission += calc.commissionAmount;
      existing.ownerNet += calc.ownerEarnings;
      if (status === 'paid') {
        existing.paidCommission += calc.commissionAmount;
      } else if (status === 'unpaid' || status === 'payment_submitted') {
        existing.unpaidCommission += calc.commissionAmount;
      }
      map.set(b.ownerId, existing);
    }

    return Array.from(map.values());
  }, [completedBookings, categories, commissionConfig]);

  const staffMembers = useMemo(
    () => users.filter((u) => u.role === 'staff'),
    [users]
  );

  const computedFallbackAnalytics = useMemo<PlatformAnalytics>(() => {
    if (analytics) return analytics;
    return {
      totalCustomers: users.filter((u) => u.role === 'customer').length,
      totalOwners: users.filter((u) => u.role === 'owner').length,
      totalVerifiedOwners: users.filter((u) => u.verifiedOwner).length,
      totalRentalBusinesses: users.filter(
        (u) => u.ownerVerification?.accountType === 'business'
      ).length,
      totalListings: submittedListings.length,
      approvedListings: approvedCount,
      pendingListings: pendingCount,
      totalBookings: bookings.length,
      completedRentals: completedBookings.length,
      totalRentalTransactionValue: completedBookings.reduce(
        (s, b) => s + b.breakdown.baseRentalCost,
        0
      ),
      totalCommissionEarned: ownerCommissionSummary.reduce(
        (s, r) => s + r.totalCommission,
        0
      ),
      outstandingCommission: ownerCommissionSummary.reduce(
        (s, r) => s + r.unpaidCommission,
        0
      ),
      paidCommission: ownerCommissionSummary.reduce((s, r) => s + r.paidCommission, 0),
      monthlyGrowth: [],
    };
  }, [
    analytics,
    users,
    submittedListings.length,
    approvedCount,
    pendingCount,
    bookings.length,
    completedBookings,
    ownerCommissionSummary,
  ]);

  if (currentUser?.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-slate-950">Administrator Access Required</h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          You do not have permission to view the RentAnything Admin Dashboard. This area is restricted to authorized marketplace administrators.
        </p>
        <button
          type="button"
          onClick={onReturnExplore}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
        >
          Return to Explore
        </button>
      </div>
    );
  }

  const handleRejectWithReason = async (listingId: string) => {
    const reason = (reasonInputs[listingId] ?? '').trim();
    if (!reason) {
      setReasonErrors((prev) => ({
        ...prev,
        [listingId]: 'Please enter a rejection reason before rejecting.',
      }));
      return;
    }
    setReasonErrors((prev) => ({ ...prev, [listingId]: '' }));
    await onModerateListing(listingId, 'rejected', reason);
  };

  const handleSuspendListing = async (listingId: string) => {
    const reason =
      (reasonInputs[listingId] ?? '').trim() ||
      'Suspended by administrator for suspicious listing review.';
    setReasonErrors((prev) => ({ ...prev, [listingId]: '' }));
    await onModerateListing(listingId, 'suspended', reason);
  };

  const handleApproveListing = async (listingId: string) => {
    setReasonErrors((prev) => ({ ...prev, [listingId]: '' }));
    await onModerateListing(listingId, 'approved');
  };

  const handleReviewOwner = async (
    userId: string,
    status: 'approved' | 'rejected'
  ) => {
    const reason = (ownerRejectReasons[userId] ?? '').trim();
    if (status === 'rejected' && !reason) {
      onNotify('Enter a rejection reason before rejecting verification.');
      return;
    }
    try {
      await adminService.reviewOwnerVerification(userId, status, reason || undefined);
      await onRefreshState();
      onNotify(
        status === 'approved'
          ? 'Owner / rental business verified!'
          : 'Verification application rejected.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to review verification.');
    }
  };

  const handleSaveGlobalCommission = async (e: React.FormEvent) => {
    e.preventDefault();
    const rate = Number(globalRateInput);
    if (Number.isNaN(rate) || rate < 0 || rate > 50) {
      onNotify('Commission rate must be between 0% and 50%.');
      return;
    }
    setSavingRate(true);
    try {
      await adminService.updateCommissionConfig(rate);
      await onRefreshState();
      onNotify(`Default platform commission set to ${rate}%.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save commission rate.');
    } finally {
      setSavingRate(false);
    }
  };

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCatLabel.trim()) return;
    try {
      await adminService.createCategory({
        label: newCatLabel.trim(),
        shortLabel: newCatLabel.trim(),
        description: newCatDesc.trim(),
        commissionRatePercent: Number(newCatRate) || commissionConfig.defaultRatePercent,
      });
      await onRefreshState();
      setNewCatLabel('');
      setNewCatDesc('');
      onNotify('Category created.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to add category.');
    }
  };

  const handleVerifyCommission = async (
    bookingId: string,
    action: 'mark_paid' | 'reject_submission' | 'waive'
  ) => {
    try {
      await adminService.verifyCommissionPayment(bookingId, action, {
        adminNote: commAdminNotes[bookingId],
      });
      await onRefreshState();
      onNotify(
        action === 'mark_paid'
          ? 'Commission verified & marked as Paid.'
          : action === 'reject_submission'
          ? 'Commission submission rejected; returned to Unpaid.'
          : 'Commission waived.'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to verify commission.');
    }
  };

  const handleAssignStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError(null);
    if (!staffEmailInput.trim()) return;
    setAssigningStaff(true);
    try {
      await adminService.assignStaffMember({
        email: staffEmailInput.trim(),
        permissions: newStaffPerms,
      });
      await onRefreshState();
      setStaffEmailInput('');
      onNotify('Staff member assigned and permissions granted.');
    } catch (err) {
      setStaffError(err instanceof Error ? err.message : 'Unable to assign staff.');
    } finally {
      setAssigningStaff(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-16 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">Admin Console</h1>
          <p className="text-sm text-slate-500 mt-1">
            Platform operations for Nepal: verify rental businesses, moderate listings, verify commissions, resolve disputes, and manage staff.
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            adminService.downloadCommissionCsv().catch((err) => onNotify(err.message))
          }
          className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-2 self-start cursor-pointer"
        >
          <Download className="w-4 h-4 text-rose-600" />
          <span>Export Commission CSV</span>
        </button>
      </div>

      {/* Primary Admin Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar w-full">
        {[
          { id: 'analytics', label: 'Analytics' },
          { id: 'listings', label: `Listings (${submittedListings.length})` },
          { id: 'owners', label: `Owner Verification (${pendingOwnerVerifications})` },
          { id: 'bookings', label: `Bookings (${bookings.length})` },
          { id: 'commissions', label: 'Commissions & Categories' },
          { id: 'users', label: `Users (${users.length}) & Reviews` },
          { id: 'disputes', label: `Disputes (${openComplaints.length})` },
          { id: 'team', label: `Staff Team (${staffMembers.length})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id as AdminTab)}
            className={`min-h-[40px] px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Real Database Analytics */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Customers</div>
              <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
                {computedFallbackAnalytics.totalCustomers}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Verified Owners</div>
              <div className="mt-1 text-2xl font-bold text-emerald-700 font-mono tabular-nums">
                {computedFallbackAnalytics.totalVerifiedOwners}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Rental Businesses</div>
              <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
                {computedFallbackAnalytics.totalRentalBusinesses}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Listings (Approved / Total)</div>
              <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
                {computedFallbackAnalytics.approvedListings} / {computedFallbackAnalytics.totalListings}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Completed / Total Bookings</div>
              <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
                {computedFallbackAnalytics.completedRentals} / {computedFallbackAnalytics.totalBookings}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Completed Rental Volume</div>
              <div className="mt-1 text-xl font-bold text-slate-950 font-mono tabular-nums">
                {formatNPR(computedFallbackAnalytics.totalRentalTransactionValue)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Total Commission Earned</div>
              <div className="mt-1 text-xl font-bold text-slate-950 font-mono tabular-nums">
                {formatNPR(computedFallbackAnalytics.totalCommissionEarned)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Commission Paid (Verified)</div>
              <div className="mt-1 text-xl font-bold text-emerald-700 font-mono tabular-nums">
                {formatNPR(computedFallbackAnalytics.paidCommission)}
              </div>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Commission Outstanding</div>
              <div className="mt-1 text-xl font-bold text-rose-600 font-mono tabular-nums">
                {formatNPR(computedFallbackAnalytics.outstandingCommission)}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-rose-600" />
              <h2 className="text-sm font-bold text-slate-950">Monthly Platform Growth (Real DB)</h2>
            </div>
            {computedFallbackAnalytics.monthlyGrowth.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No completed or active bookings recorded yet. Monthly figures populate automatically from real rentals.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Month</th>
                      <th className="py-3 px-4 font-medium">Total Bookings</th>
                      <th className="py-3 px-4 font-medium">Completed Rentals</th>
                      <th className="py-3 px-4 font-medium">Transaction Value</th>
                      <th className="py-3 px-4 font-medium">Commission Earned</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {computedFallbackAnalytics.monthlyGrowth.map((m) => (
                      <tr key={m.month}>
                        <td className="py-3 px-4 font-semibold text-slate-900">{m.month}</td>
                        <td className="py-3 px-4">{m.bookings}</td>
                        <td className="py-3 px-4">{m.completedRentals}</td>
                        <td className="py-3 px-4">{formatNPR(m.rentalValue)}</td>
                        <td className="py-3 px-4 text-emerald-700 font-semibold">
                          {formatNPR(m.commissionEarned)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 2: All Submitted Rental Listings Moderation */}
      {activeTab === 'listings' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: `All (${submittedListings.length})` },
                { id: 'pending', label: `Pending (${pendingCount})` },
                { id: 'approved', label: `Approved (${approvedCount})` },
                { id: 'rejected', label: `Rejected (${rejectedCount})` },
                { id: 'suspended', label: `Suspended (${suspendedCount})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setListingFilter(f.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                  listingFilter === f.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          {visibleListings.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
              No listings in this status filter.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleListings.map((item) => {
                const owner = userMap.get(item.ownerId);
                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col lg:flex-row gap-5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setInspectedListingId(item.id);
                        setInspectedPhotoIdx(0);
                      }}
                      className="w-full lg:w-52 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 shrink-0 relative cursor-pointer"
                    >
                      <RentalMedia src={item.images[0]} alt={item.title} category={item.category} />
                      <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-slate-900/80 text-white text-[11px] font-medium">
                        {item.images.length} {item.images.length === 1 ? 'photo' : 'photos'}
                      </span>
                    </button>

                    <div className="flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="text-slate-500">
                            {getCategoryLabel(item.category, categories)} · {item.neighborhood},{' '}
                            {item.city}
                            {item.district ? `, ${item.district}` : ''} · Owner:{' '}
                            <strong className="text-slate-800">{owner?.name ?? item.ownerId}</strong>
                            {item.createdByStaffName && (
                              <span className="text-slate-400">
                                {' '}
                                (Uploaded by Staff: {item.createdByStaffName})
                              </span>
                            )}
                          </span>
                          <span
                            className={`font-semibold capitalize ${
                              item.approvalStatus === 'approved'
                                ? 'text-emerald-700'
                                : item.approvalStatus === 'pending'
                                ? 'text-amber-700'
                                : 'text-rose-700'
                            }`}
                          >
                            {item.approvalStatus}
                          </span>
                        </div>

                        <h3 className="mt-1 text-base sm:text-lg font-semibold text-slate-950">
                          {item.title}
                        </h3>
                        <p className="mt-1 text-sm text-slate-600 line-clamp-2">
                          {item.description}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-600 font-mono tabular-nums">
                          <span>Daily: {formatNPR(item.pricing.daily)}</span>
                          <span>Weekly: {formatNPR(item.pricing.weekly)}</span>
                          <span>Monthly: {formatNPR(item.pricing.monthly)}</span>
                        </div>
                        {item.flaggedReason && item.approvalStatus !== 'approved' && (
                          <p className="mt-2 text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-1.5">
                            Moderation reason: {item.flaggedReason}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-slate-100 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                          <input
                            type="text"
                            value={reasonInputs[item.id] ?? ''}
                            onChange={(e) => {
                              setReasonInputs((prev) => ({
                                ...prev,
                                [item.id]: e.target.value,
                              }));
                              if (reasonErrors[item.id]) {
                                setReasonErrors((prev) => ({ ...prev, [item.id]: '' }));
                              }
                            }}
                            placeholder="Rejection or suspension reason..."
                            className="flex-1 min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs"
                          />
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setInspectedListingId(item.id);
                                setInspectedPhotoIdx(0);
                              }}
                              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Inspect</span>
                            </button>
                            {item.approvalStatus !== 'approved' && (
                              <button
                                type="button"
                                onClick={() => handleApproveListing(item.id)}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </button>
                            )}
                            {item.approvalStatus !== 'rejected' && (
                              <button
                                type="button"
                                onClick={() => handleRejectWithReason(item.id)}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 flex items-center gap-1 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                            )}
                            {item.approvalStatus !== 'suspended' && (
                              <button
                                type="button"
                                onClick={() => handleSuspendListing(item.id)}
                                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 flex items-center gap-1 cursor-pointer"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Suspend</span>
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label="Delete listing permanently"
                              onClick={() => onDeleteListingPermanent(item.id)}
                              className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-700 flex items-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {reasonErrors[item.id] && (
                          <p className="text-xs font-medium text-rose-600">
                            {reasonErrors[item.id]}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Owner & Rental Business Verification */}
      {activeTab === 'owners' && (
        <div className="space-y-4">
          {ownerVerificationQueue.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
              No owner verification applications submitted yet.
            </div>
          ) : (
            ownerVerificationQueue.map((owner) => {
              const ver = owner.ownerVerification;
              const status = ver?.status ?? (owner.verifiedOwner ? 'approved' : 'pending');
              return (
                <div
                  key={owner.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-950">{owner.name}</h3>
                        {ver?.accountType === 'business' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-xs font-semibold text-slate-700">
                            <Building2 className="w-3.5 h-3.5" />
                            {ver.businessName}
                          </span>
                        )}
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold ${
                            status === 'approved'
                              ? 'text-emerald-700'
                              : status === 'rejected'
                              ? 'text-rose-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {status === 'approved' && <ShieldCheck className="w-4 h-4" />}
                          {status === 'approved'
                            ? 'Approved · Verified Badge Active'
                            : status === 'rejected'
                            ? 'Rejected'
                            : 'Pending Review'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-1">
                        {owner.email} · Phone: {ver?.businessPhone || owner.phone} ·{' '}
                        {ver?.businessAddress || owner.city}, {ver?.district || owner.district}
                      </p>
                      {ver && (
                        <p className="text-xs text-slate-600 mt-1 font-mono">
                          ID: {ver.idType} ({ver.idNumber})
                          {ver.registrationNumber ? ` · Reg/PAN: ${ver.registrationNumber}` : ''}
                        </p>
                      )}
                      {ver?.rejectionReason && status === 'rejected' && (
                        <p className="text-xs text-rose-700 mt-1">
                          Rejection reason: {ver.rejectionReason}
                        </p>
                      )}
                    </div>

                    {(ver?.idDocumentUrl || ver?.businessDocumentUrl) && (
                      <div className="flex items-center gap-2 shrink-0">
                        {ver.idDocumentUrl && (
                          <img
                            src={ver.idDocumentUrl}
                            alt="Owner ID document"
                            className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                          />
                        )}
                        {ver.businessDocumentUrl && (
                          <img
                            src={ver.businessDocumentUrl}
                            alt="Business registration document"
                            className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                          />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <input
                      type="text"
                      value={ownerRejectReasons[owner.id] ?? ''}
                      onChange={(e) =>
                        setOwnerRejectReasons((prev) => ({
                          ...prev,
                          [owner.id]: e.target.value,
                        }))
                      }
                      placeholder="Rejection reason (required if rejecting)..."
                      className="flex-1 min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleReviewOwner(owner.id, 'approved')}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                      >
                        Approve Verification
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReviewOwner(owner.id, 'rejected')}
                        className="min-h-[38px] px-4 py-1.5 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 4: All Bookings Management */}
      {activeTab === 'bookings' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(['all', 'pending', 'confirmed', 'completed', 'cancelled', 'rejected'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setBookingFilter(st)}
                  className={`min-h-[36px] px-3 py-1 rounded-xl border text-xs font-semibold capitalize cursor-pointer ${
                    bookingFilter === st
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  {st}
                </button>
              )
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {visibleBookings.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No bookings match this filter.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Ref &amp; Item</th>
                      <th className="py-3 px-4 font-medium">Renter → Owner</th>
                      <th className="py-3 px-4 font-medium">Dates</th>
                      <th className="py-3 px-4 font-medium">Total / Commission</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Admin Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleBookings.map((b) => (
                      <tr key={b.id}>
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-500">{b.referenceCode}</div>
                          <div className="font-semibold text-slate-900">{b.listingTitle}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-600">
                          <div>{b.renterName}</div>
                          <div className="text-slate-400">Owner: {b.ownerName}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-600">
                          {b.startDate} → {b.endDate} ({b.breakdown.days}d)
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {formatNPR(b.breakdown.baseRentalCost)}
                          </div>
                          {b.commission && (
                            <div className="text-[11px] text-slate-500">
                              Comm: {formatNPR(b.commission.commissionAmount)} ({b.commission.status})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="capitalize font-semibold text-slate-800">{b.status}</span>
                          <div className="text-[11px] text-slate-500">
                            {paymentService.getRefundStatusMeta(b.refundStatus).label}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                          {b.status === 'confirmed' && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateBookingStatus(b.id, 'completed', {
                                  refundStatus: 'deposit_refunded',
                                })
                              }
                              className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                            >
                              Mark Completed
                            </button>
                          )}
                          {(b.status === 'pending' || b.status === 'confirmed') && (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateBookingStatus(b.id, 'cancelled', {
                                  cancellationReason: 'Cancelled by Administrator',
                                })
                              }
                              className="text-rose-600 font-semibold hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                          {b.status === 'completed' &&
                            b.refundStatus === 'deposit_refund_pending' && (
                              <button
                                type="button"
                                onClick={() => onUpdateRefundStatus(b.id, 'deposit_refunded')}
                                className="text-emerald-700 font-semibold hover:underline cursor-pointer"
                              >
                                Mark Deposit Refunded
                              </button>
                            )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Commissions, Categories & Payment Verification */}
      {activeTab === 'commissions' && (
        <div className="space-y-8">
          {/* Global Default Rate & Add Category */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleSaveGlobalCommission}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Percent className="w-5 h-5 text-rose-600" />
                <h2 className="text-base font-bold text-slate-950">
                  Global Default Commission Rate
                </h2>
              </div>
              <p className="text-xs text-slate-500">
                Applies to completed rentals unless the listing category specifies a custom commission rate.
              </p>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={50}
                  value={globalRateInput}
                  onChange={(e) => setGlobalRateInput(e.target.value)}
                  className="w-32 min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm font-mono"
                />
                <span className="text-sm font-semibold text-slate-600">%</span>
                <button
                  type="submit"
                  disabled={savingRate}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  {savingRate ? 'Saving...' : 'Save Global Rate'}
                </button>
              </div>
            </form>

            <form
              onSubmit={handleAddCategory}
              className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4"
            >
              <div className="flex items-center gap-2">
                <FolderKanban className="w-5 h-5 text-rose-600" />
                <h2 className="text-base font-bold text-slate-950">Add Rental Category</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={newCatLabel}
                  onChange={(e) => setNewCatLabel(e.target.value)}
                  placeholder="Category name"
                  className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <input
                  type="text"
                  value={newCatDesc}
                  onChange={(e) => setNewCatDesc(e.target.value)}
                  placeholder="Short description"
                  className="min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
                />
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.5"
                    min={0}
                    max={50}
                    value={newCatRate}
                    onChange={(e) => setNewCatRate(e.target.value)}
                    placeholder="Rate %"
                    className="w-20 min-h-[40px] rounded-xl border border-slate-300 px-2.5 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    className="flex-1 min-h-[40px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Categories & Per-Category Commission Rates */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-950">
                Categories &amp; Category-Specific Commission Rates ({categories.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-medium">Category</th>
                    <th className="py-3 px-4 font-medium">Commission Rate (%)</th>
                    <th className="py-3 px-4 font-medium">Visibility</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {categories.map((cat) => {
                    const rateVal =
                      catRateEdits[cat.id] ??
                      String(cat.commissionRatePercent ?? commissionConfig.defaultRatePercent);
                    return (
                      <tr key={cat.id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{cat.label}</div>
                          <div className="text-slate-500">{cat.description}</div>
                        </td>
                        <td className="py-3 px-4">
                          <input
                            type="number"
                            step="0.5"
                            min={0}
                            max={50}
                            value={rateVal}
                            onChange={(e) =>
                              setCatRateEdits((prev) => ({ ...prev, [cat.id]: e.target.value }))
                            }
                            className="w-20 min-h-[34px] rounded-lg border border-slate-300 px-2 font-mono"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`font-semibold ${
                              cat.active !== false ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {cat.active !== false ? 'Active' : 'Hidden'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          <button
                            type="button"
                            onClick={async () => {
                              await adminService.updateCategory(cat.id, {
                                commissionRatePercent: Number(rateVal),
                              });
                              await onRefreshState();
                              onNotify(`Commission rate updated for ${cat.label}.`);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
                          >
                            Save %
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminService.updateCategory(cat.id, {
                                active: cat.active === false,
                              });
                              await onRefreshState();
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-slate-700 cursor-pointer"
                          >
                            {cat.active !== false ? 'Disable' : 'Enable'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Commission Payment Verification Ledger (NEVER auto-paid) */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-950">
                  Commission Verification Ledger ({completedBookings.length} completed rentals)
                </h2>
                <p className="text-xs text-slate-500">
                  Completed rentals generate Unpaid commission. Owners submit payment references, and only Admin verification marks a commission Paid.
                </p>
              </div>
            </div>
            {completedBookings.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No completed rentals yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Booking / Owner</th>
                      <th className="py-3 px-4 font-medium">Total Rental</th>
                      <th className="py-3 px-4 font-medium">Owner Earnings</th>
                      <th className="py-3 px-4 font-medium">Commission</th>
                      <th className="py-3 px-4 font-medium">Submitted Proof</th>
                      <th className="py-3 px-4 font-medium">Status</th>
                      <th className="py-3 px-4 font-medium text-right">Verify Payment</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {completedBookings.map((b) => {
                      const rate =
                        b.commission?.ratePercent ??
                        resolveCommissionRatePercent(
                          b.listingCategory,
                          categories,
                          commissionConfig
                        );
                      const calc =
                        b.commission ??
                        computeCommissionBreakdown(b.breakdown.baseRentalCost, rate);
                      const cStatus = b.commission?.status ?? 'unpaid';
                      return (
                        <tr key={b.id}>
                          <td className="py-3 px-4">
                            <div className="font-mono text-slate-500">{b.referenceCode}</div>
                            <div className="font-semibold text-slate-900">{b.listingTitle}</div>
                            <div className="text-slate-600">Owner: {b.ownerName}</div>
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums font-semibold">
                            {formatNPR(calc.totalRentalAmount)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums text-emerald-700">
                            {formatNPR(calc.ownerEarnings)}
                          </td>
                          <td className="py-3 px-4 font-mono tabular-nums font-bold text-slate-950">
                            {formatNPR(calc.commissionAmount)} ({calc.ratePercent}%)
                          </td>
                          <td className="py-3 px-4">
                            {b.commission?.submittedPaymentRef ? (
                              <div className="space-y-1">
                                <div className="font-mono font-semibold text-slate-900">
                                  {b.commission.submittedPaymentRef}
                                </div>
                                <div className="text-slate-500">
                                  {b.commission.submittedPaymentMethod}
                                </div>
                                {b.commission.submittedReceiptUrl && (
                                  <img
                                    src={b.commission.submittedReceiptUrl}
                                    alt="Receipt"
                                    className="w-12 h-12 rounded object-cover border border-slate-200"
                                  />
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-400">Not submitted</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`font-semibold ${
                                cStatus === 'paid'
                                  ? 'text-emerald-700'
                                  : cStatus === 'payment_submitted'
                                  ? 'text-amber-700'
                                  : cStatus === 'waived'
                                  ? 'text-slate-500'
                                  : 'text-rose-700'
                              }`}
                            >
                              {cStatus === 'paid'
                                ? 'Paid (Verified)'
                                : cStatus === 'payment_submitted'
                                ? 'Payment Submitted'
                                : cStatus === 'waived'
                                ? 'Waived'
                                : 'Unpaid'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-y-1.5">
                            <input
                              type="text"
                              value={commAdminNotes[b.id] ?? ''}
                              onChange={(e) =>
                                setCommAdminNotes((prev) => ({
                                  ...prev,
                                  [b.id]: e.target.value,
                                }))
                              }
                              placeholder="Admin note..."
                              className="w-36 min-h-[30px] rounded border border-slate-200 px-2 text-[11px]"
                            />
                            <div className="flex justify-end gap-1.5">
                              {cStatus !== 'paid' && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyCommission(b.id, 'mark_paid')}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                                >
                                  Verify Paid
                                </button>
                              )}
                              {cStatus === 'payment_submitted' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleVerifyCommission(b.id, 'reject_submission')
                                  }
                                  className="px-2 py-1 rounded-lg border border-rose-300 text-rose-700 font-semibold cursor-pointer"
                                >
                                  Reject
                                </button>
                              )}
                              {cStatus === 'unpaid' && (
                                <button
                                  type="button"
                                  onClick={() => handleVerifyCommission(b.id, 'waive')}
                                  className="px-2 py-1 rounded-lg border border-slate-200 text-slate-600 cursor-pointer"
                                >
                                  Waive
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Per-Owner Earnings & Commission Report */}
          {ownerCommissionSummary.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <h2 className="text-sm font-bold text-slate-950">
                  Owner Earnings &amp; Commission Summary
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Owner</th>
                      <th className="py-3 px-4 font-medium">Completed Rentals</th>
                      <th className="py-3 px-4 font-medium">Gross Volume</th>
                      <th className="py-3 px-4 font-medium">Owner Net Earnings</th>
                      <th className="py-3 px-4 font-medium">Paid Commission</th>
                      <th className="py-3 px-4 font-medium">Outstanding Commission</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {ownerCommissionSummary.map((row) => (
                      <tr key={row.ownerId}>
                        <td className="py-3 px-4 font-sans font-semibold text-slate-900">
                          {row.ownerName}
                        </td>
                        <td className="py-3 px-4">{row.completedCount}</td>
                        <td className="py-3 px-4">{formatNPR(row.grossRental)}</td>
                        <td className="py-3 px-4 text-emerald-700">{formatNPR(row.ownerNet)}</td>
                        <td className="py-3 px-4 text-emerald-700">
                          {formatNPR(row.paidCommission)}
                        </td>
                        <td className="py-3 px-4 text-rose-700 font-bold">
                          {formatNPR(row.unpaidCommission)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 6: Manage Users & Moderate Reviews */}
      {activeTab === 'users' && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-950">
                Registered Customers, Owners &amp; Team ({users.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-medium">Name</th>
                    <th className="py-3 px-4 font-medium">Role</th>
                    <th className="py-3 px-4 font-medium">Contact</th>
                    <th className="py-3 px-4 font-medium">Location</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3.5 px-4 font-medium text-slate-900">{u.name}</td>
                      <td className="py-3.5 px-4 capitalize text-slate-600">{u.role}</td>
                      <td className="py-3.5 px-4 text-xs text-slate-600">
                        {u.email} · {u.phone || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-slate-600">
                        {u.city}
                        {u.district ? `, ${u.district}` : ''}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold">
                        {u.suspended ? (
                          <span className="text-rose-700">Suspended</span>
                        ) : (
                          <span className="text-emerald-700">Active</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => onSuspendUser(u.id, !u.suspended)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-rose-600 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>{u.suspended ? 'Reinstate' : 'Suspend'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Review Moderation */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-950">
                Customer Review Moderation ({reviews.length})
              </h2>
            </div>
            {reviews.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No verified rental reviews yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {reviews.map((rev) => {
                  const listing = listings.find((l) => l.id === rev.listingId);
                  return (
                    <div
                      key={rev.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900">{rev.authorName}</span>
                          <span className="inline-flex items-center gap-0.5 font-semibold text-amber-600">
                            <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                            {rev.rating}
                          </span>
                          <span className="text-slate-400">· {rev.createdAt}</span>
                          {rev.moderationStatus === 'hidden' && (
                            <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold">
                              Hidden
                            </span>
                          )}
                        </div>
                        {listing && (
                          <div className="text-slate-500 font-medium">{listing.title}</div>
                        )}
                        <p className="text-slate-700">{rev.comment}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminService.moderateReview(rev.id, {
                              moderationStatus:
                                rev.moderationStatus === 'hidden' ? 'visible' : 'hidden',
                            });
                            await onRefreshState();
                            onNotify('Review visibility updated.');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <EyeOff className="w-3.5 h-3.5" />
                          <span>{rev.moderationStatus === 'hidden' ? 'Restore' : 'Hide'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminService.moderateReview(rev.id, { delete: true });
                            await onRefreshState();
                            onNotify('Review deleted.');
                          }}
                          className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 font-medium hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 7: Disputes & Evidence Review */}
      {activeTab === 'disputes' && (
        <div className="space-y-4">
          {complaints.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center text-sm text-slate-500">
              No disputes or suspicious listing reports filed.
            </div>
          ) : (
            complaints.map((cmp) => {
              const targetSaleItem =
                cmp.listingType === 'sale' && cmp.listingId
                  ? saleListings.find((s) => s.id === cmp.listingId)
                  : undefined;

              return (
                <div
                  key={cmp.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-rose-700">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      {cmp.reason}
                      {cmp.listingType === 'sale' ? ' · Sale Listing Report' : ''}
                    </span>
                    <span className="capitalize font-semibold text-slate-700">
                      Status: {cmp.status.replace('_', ' ')} · {cmp.createdAt}
                    </span>
                  </div>

                  <div>
                    {cmp.listingTitle && (
                      <p className="text-sm font-semibold text-slate-900">
                        {cmp.listingTitle}
                        {cmp.bookingReference ? ` (${cmp.bookingReference})` : ''}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 mt-0.5">
                      Reported by {cmp.reporterName}
                      {cmp.targetUserName ? ` · Against ${cmp.targetUserName}` : ''}
                    </p>
                    <p className="text-sm text-slate-700 mt-2">{cmp.details}</p>

                    {targetSaleItem && (
                      <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-semibold text-slate-800">
                            Sale Item Status: {targetSaleItem.approvalStatus}
                          </span>{' '}
                          · {formatNPR(targetSaleItem.price)}
                        </div>
                        <div className="flex items-center gap-2">
                          {targetSaleItem.approvalStatus !== 'suspended' &&
                            onModerateSaleListing && (
                              <button
                                type="button"
                                onClick={() =>
                                  onModerateSaleListing(
                                    targetSaleItem.id,
                                    'suspended',
                                    cmp.reason
                                  )
                                }
                                className="min-h-[34px] px-3 rounded-lg bg-amber-600 text-white font-semibold hover:bg-amber-700 cursor-pointer"
                              >
                                Suspend Sale Listing
                              </button>
                            )}
                          {targetSaleItem.approvalStatus === 'suspended' &&
                            onModerateSaleListing && (
                              <button
                                type="button"
                                onClick={() =>
                                  onModerateSaleListing(targetSaleItem.id, 'approved')
                                }
                                className="min-h-[34px] px-3 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700 cursor-pointer"
                              >
                                Restore Sale Listing
                              </button>
                            )}
                          {onDeleteSaleListingPermanent && (
                            <button
                              type="button"
                              onClick={() => onDeleteSaleListingPermanent(targetSaleItem.id)}
                              className="min-h-[34px] px-3 rounded-lg border border-rose-200 text-rose-700 font-semibold hover:bg-rose-50 cursor-pointer"
                            >
                              Delete Sale Listing
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {cmp.ownerResponse && (
                      <div className="mt-2 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
                        <strong>Owner response ({cmp.ownerRespondedAt}):</strong>{' '}
                        {cmp.ownerResponse}
                      </div>
                    )}

                    {cmp.evidence && cmp.evidence.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {cmp.evidence.map((ev) => (
                          <div key={ev.id} className="space-y-1">
                            <img
                              src={ev.url}
                              alt={ev.caption || 'Dispute evidence'}
                              className="w-20 h-20 rounded-lg object-cover border border-slate-200"
                            />
                            <div className="text-[10px] text-slate-500 capitalize">
                              {ev.uploadedByRole}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {cmp.resolutionNote && (
                      <p className="text-xs text-emerald-700 mt-2 font-medium">
                        Admin Resolution: {cmp.resolutionNote}
                      </p>
                    )}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <input
                      type="text"
                      value={resolutionNotes[cmp.id] ?? ''}
                      onChange={(e) =>
                        setResolutionNotes((prev) => ({ ...prev, [cmp.id]: e.target.value }))
                      }
                      placeholder="Add admin resolution note..."
                      className="flex-1 min-h-[38px] rounded-xl border border-slate-200 px-3 text-xs"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateComplaint(cmp.id, 'investigating', resolutionNotes[cmp.id])
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Investigating
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateComplaint(
                            cmp.id,
                            'resolved',
                            resolutionNotes[cmp.id] || 'Resolved by RentAnything Administration'
                          )
                        }
                        className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateComplaint(
                            cmp.id,
                            'dismissed',
                            resolutionNotes[cmp.id] || 'No policy violation found'
                          )
                        }
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-500 hover:bg-slate-50 cursor-pointer"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab 8: Staff / Team Management & Activity Performance */}
      {activeTab === 'team' && (
        <div className="space-y-8">
          <form
            onSubmit={handleAssignStaff}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4 max-w-3xl"
          >
            <div className="flex items-center gap-2">
              <UserPlus className="w-5 h-5 text-rose-600" />
              <h2 className="text-lg font-bold text-slate-950">Assign Team / Staff Member</h2>
            </div>
            <p className="text-xs text-slate-500">
              Enter the verified email of a registered user to grant Staff permissions for onboarding rental shops and uploading products with owner consent.
            </p>

            <input
              type="email"
              required
              value={staffEmailInput}
              onChange={(e) => setStaffEmailInput(e.target.value)}
              placeholder="staff-member@example.com"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 text-sm"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              {(
                [
                  ['canRegisterBusinesses', 'Register rental businesses'],
                  ['canAddOwners', 'Add individual owner accounts'],
                  ['canUploadOnBehalf', 'Upload products on behalf of owners'],
                  ['canManageAssignedListings', 'Manage assigned listings'],
                  ['canViewAssignedContacts', 'View assigned owner contacts'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={newStaffPerms[key]}
                    onChange={(e) =>
                      setNewStaffPerms((prev) => ({ ...prev, [key]: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-rose-600"
                  />
                  <span className="font-medium text-slate-800">{label}</span>
                </label>
              ))}
            </div>

            {staffError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {staffError}
              </div>
            )}

            <button
              type="submit"
              disabled={assigningStaff}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
            >
              {assigningStaff ? 'Assigning...' : 'Grant Staff Role'}
            </button>
          </form>

          {/* Existing Staff Members + Live Permission Toggles + Performance */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200 flex items-center gap-2">
              <Briefcase className="w-4 h-4 text-rose-600" />
              <h2 className="text-sm font-bold text-slate-950">
                Active Staff Members &amp; Performance ({staffMembers.length})
              </h2>
            </div>
            {staffMembers.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">
                No staff members assigned yet.
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {staffMembers.map((st) => {
                  const p = st.staffPermissions ?? DEFAULT_STAFF_PERMS;
                  const logs = staffActivityLogs.filter((l) => l.staffId === st.id);
                  const regBizCount = logs.filter((l) => l.action === 'register_business').length;
                  const addOwnerCount = logs.filter((l) => l.action === 'add_owner').length;
                  const uploadCount = logs.filter((l) => l.action === 'upload_listing').length;

                  return (
                    <div key={st.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-950">{st.name}</div>
                          <div className="text-xs text-slate-500">{st.email}</div>
                        </div>
                        <div className="flex items-center gap-3 text-xs font-mono">
                          <span>Businesses: {regBizCount}</span>
                          <span>Owners: {addOwnerCount}</span>
                          <span>Listings: {uploadCount}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await adminService.updateStaffMember(st.id, { revokeStaff: true });
                              await onRefreshState();
                              onNotify(`Staff role revoked for ${st.name}.`);
                            }}
                            className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 font-sans font-semibold cursor-pointer"
                          >
                            Revoke
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs">
                        {(
                          [
                            ['canRegisterBusinesses', 'Register Businesses'],
                            ['canAddOwners', 'Add Owners'],
                            ['canUploadOnBehalf', 'Upload on Behalf'],
                            ['canManageAssignedListings', 'Manage Assigned'],
                            ['canViewAssignedContacts', 'View Contacts'],
                          ] as const
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            type="button"
                            onClick={async () => {
                              await adminService.updateStaffMember(st.id, {
                                permissions: { ...p, [k]: !p[k] },
                              });
                              await onRefreshState();
                              onNotify('Staff permission updated.');
                            }}
                            className={`px-2.5 py-1 rounded-lg border font-medium cursor-pointer ${
                              p[k]
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                : 'bg-slate-50 border-slate-200 text-slate-400'
                            }`}
                          >
                            {p[k] ? '✓ ' : ''}
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* All Staff Activity Logs */}
          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            <div className="p-4 border-b border-slate-200">
              <h2 className="text-sm font-bold text-slate-950">
                Platform Staff Activity Audit ({staffActivityLogs.length})
              </h2>
            </div>
            {staffActivityLogs.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500">No staff actions yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Date</th>
                      <th className="py-3 px-4 font-medium">Staff Member</th>
                      <th className="py-3 px-4 font-medium">Action</th>
                      <th className="py-3 px-4 font-medium">Target</th>
                      <th className="py-3 px-4 font-medium">Owner Consent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {staffActivityLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-3 px-4 font-mono text-slate-500">{log.createdAt}</td>
                        <td className="py-3 px-4 font-semibold text-slate-900">{log.staffName}</td>
                        <td className="py-3 px-4 capitalize">{log.action.replace('_', ' ')}</td>
                        <td className="py-3 px-4">{log.targetLabel}</td>
                        <td className="py-3 px-4">
                          {log.ownerPermissionConfirmed ? 'Confirmed' : 'N/A'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Admin Photo & Description Inspection Modal */}
      {inspectedListing && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {getCategoryLabel(inspectedListing.category, categories)} ·{' '}
                  {inspectedListing.neighborhood}, {inspectedListing.city}
                </p>
                <h2 className="text-xl font-bold text-slate-950 mt-0.5">
                  {inspectedListing.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedListingId(null)}
                aria-label="Close review modal"
                className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="relative aspect-[4/3] w-full rounded-xl overflow-hidden bg-slate-100 border border-slate-200">
                <RentalMedia
                  src={inspectedListing.images[inspectedPhotoIdx]}
                  alt={`${inspectedListing.title} — photo ${inspectedPhotoIdx + 1}`}
                  category={inspectedListing.category}
                  specs={inspectedListing.specs}
                />
                {inspectedListing.images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        setInspectedPhotoIdx(
                          (prev) =>
                            (prev - 1 + inspectedListing.images.length) %
                            inspectedListing.images.length
                        )
                      }
                      className="absolute left-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow cursor-pointer"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setInspectedPhotoIdx(
                          (prev) => (prev + 1) % inspectedListing.images.length
                        )
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow cursor-pointer"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <div>
                <h3 className="font-semibold text-slate-900">Description</h3>
                <p className="mt-1 text-slate-600 leading-relaxed">
                  {inspectedListing.description}
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs font-mono">
                <div>
                  <span className="text-slate-500 block font-sans">Daily</span>
                  <strong>{formatNPR(inspectedListing.pricing.daily)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Weekly</span>
                  <strong>{formatNPR(inspectedListing.pricing.weekly)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Monthly</span>
                  <strong>{formatNPR(inspectedListing.pricing.monthly)}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block font-sans">Deposit</span>
                  <strong>{formatNPR(inspectedListing.pricing.securityDeposit)}</strong>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <input
                type="text"
                value={reasonInputs[inspectedListing.id] ?? ''}
                onChange={(e) => {
                  setReasonInputs((prev) => ({
                    ...prev,
                    [inspectedListing.id]: e.target.value,
                  }));
                  if (reasonErrors[inspectedListing.id]) {
                    setReasonErrors((prev) => ({ ...prev, [inspectedListing.id]: '' }));
                  }
                }}
                placeholder="Reason for rejection or suspension..."
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-sm"
              />
              {reasonErrors[inspectedListing.id] && (
                <p className="text-xs font-medium text-rose-600">
                  {reasonErrors[inspectedListing.id]}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await handleApproveListing(inspectedListing.id);
                    setInspectedListingId(null);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 cursor-pointer"
                >
                  Approve listing
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const r = (reasonInputs[inspectedListing.id] ?? '').trim();
                    await handleRejectWithReason(inspectedListing.id);
                    if (r) setInspectedListingId(null);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-700 text-xs font-semibold hover:bg-rose-100 cursor-pointer"
                >
                  Reject with reason
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await handleSuspendListing(inspectedListing.id);
                    setInspectedListingId(null);
                  }}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                >
                  Suspend suspicious
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

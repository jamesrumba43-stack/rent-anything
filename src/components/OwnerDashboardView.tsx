import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  Calendar,
  Camera,
  Check,
  Clock,
  FileCheck,
  ImagePlus,
  MessageSquare,
  Pause,
  Pencil,
  Play,
  Plus,
  Receipt,
  ShieldCheck,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_NEPAL_DISTRICTS,
  findProvinceForDistrict,
  getCitiesForDistrict,
} from '../data/nepalGeography';
import { adminService } from '../services/adminService';
import { bookingService } from '../services/bookingService';
import {
  CATEGORIES,
  computeCommissionBreakdown,
  formatNPR,
  getCategoryShortLabel,
  resolveCommissionRatePercent,
} from '../services/config';
import { uploadRealProductImages } from '../services/imageUpload';
import { CreateListingInput, UpdateListingInput } from '../services/listingService';
import {
  obfuscatePublicCoordinates,
  resolveApproximateCoordinates,
} from '../services/locationService';
import { ownerAndStaffService } from '../services/ownerAndStaffService';
import { paymentService } from '../services/paymentService';
import {
  AvailabilityStatus,
  Booking,
  BookingStatus,
  CategoryId,
  CategoryMeta,
  CommissionConfig,
  Complaint,
  RefundStatus,
  RentalItem,
  Review,
  User,
} from '../types/marketplace';
import { RentalMedia } from './RentalMedia';
import { SellerLocationPicker } from './SellerLocationPicker';
import { UserAvatar } from './UserAvatar';

interface OwnerDashboardViewProps {
  currentUser: User | null;
  listings: RentalItem[];
  bookings: Booking[];
  reviews: Review[];
  complaints: Complaint[];
  categories: CategoryMeta[];
  commissionConfig: CommissionConfig;
  onCreateListing: (input: CreateListingInput) => Promise<void>;
  onUpdateListing: (listingId: string, updates: UpdateListingInput) => Promise<void>;
  onUpdateAvailability: (listingId: string, status: AvailabilityStatus) => Promise<void>;
  onDeleteListing: (listingId: string) => Promise<void>;
  onUpdateBookingStatus: (
    bookingId: string,
    status: BookingStatus,
    options?: { cancellationReason?: string; refundStatus?: RefundStatus }
  ) => Promise<void>;
  onUpdateRefundStatus: (bookingId: string, refundStatus: RefundStatus) => Promise<void>;
  onRefreshState: () => Promise<void>;
  onOpenListing: (listingId: string) => void;
  onRequireAuth: () => void;
  onNotify: (msg: string) => void;
}

type OwnerTab =
  | 'listings'
  | 'requests'
  | 'create'
  | 'history'
  | 'verification'
  | 'reviews_disputes';

export const OwnerDashboardView: React.FC<OwnerDashboardViewProps> = ({
  currentUser,
  listings,
  bookings,
  reviews,
  complaints,
  categories,
  commissionConfig,
  onCreateListing,
  onUpdateListing,
  onUpdateAvailability,
  onDeleteListing,
  onUpdateBookingStatus,
  onUpdateRefundStatus,
  onRefreshState,
  onOpenListing,
  onRequireAuth,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<OwnerTab>('listings');
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeCategories = useMemo(
    () => (categories.length > 0 ? categories : CATEGORIES).filter((c) => c.active !== false),
    [categories]
  );

  // Listing create / edit form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryId>('motorcycles');
  const [country, setCountry] = useState('Nepal');
  const [district, setDistrict] = useState(currentUser?.district ?? 'Parsa');
  const [city, setCity] = useState(currentUser?.city ?? 'Birgunj');
  const [neighborhood, setNeighborhood] = useState('');
  const [latitude, setLatitude] = useState<number | undefined>(() => {
    const c = resolveApproximateCoordinates(currentUser?.city ?? 'Birgunj', currentUser?.district ?? 'Parsa');
    return c.lat;
  });
  const [longitude, setLongitude] = useState<number | undefined>(() => {
    const c = resolveApproximateCoordinates(currentUser?.city ?? 'Birgunj', currentUser?.district ?? 'Parsa');
    return c.lng;
  });
  const [isApproximateLocation, setIsApproximateLocation] = useState(true);
  const [pickupAreaLabel, setPickupAreaLabel] = useState('');
  const [coordsEdited, setCoordsEdited] = useState(false);
  const [dailyPrice, setDailyPrice] = useState('3500');
  const [weeklyPrice, setWeeklyPrice] = useState('21000');
  const [monthlyPrice, setMonthlyPrice] = useState('75000');
  const [deposit, setDeposit] = useState('10000');
  const [availability, setAvailability] = useState<AvailabilityStatus>('available');
  const [description, setDescription] = useState('');
  const [specsRaw, setSpecsRaw] = useState('');
  const [includedRaw, setIncludedRaw] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Verification form state
  const existingVer = currentUser?.ownerVerification;
  const [verAccountType, setVerAccountType] = useState<'individual' | 'business'>(
    existingVer?.accountType ?? 'individual'
  );
  const [verBusinessName, setVerBusinessName] = useState(existingVer?.businessName ?? '');
  const [verRegNumber, setVerRegNumber] = useState(existingVer?.registrationNumber ?? '');
  const [verIdType, setVerIdType] = useState(existingVer?.idType ?? 'Citizenship Certificate');
  const [verIdNumber, setVerIdNumber] = useState(existingVer?.idNumber ?? '');
  const [verIdDocUrl, setVerIdDocUrl] = useState(existingVer?.idDocumentUrl ?? '');
  const [verBizDocUrl, setVerBizDocUrl] = useState(existingVer?.businessDocumentUrl ?? '');
  const [verPhone, setVerPhone] = useState(
    existingVer?.businessPhone ?? currentUser?.phone ?? ''
  );
  const [verAddress, setVerAddress] = useState(existingVer?.businessAddress ?? '');
  const [verDistrict, setVerDistrict] = useState(
    existingVer?.district ?? currentUser?.district ?? 'Parsa'
  );
  const [verCity, setVerCity] = useState(existingVer?.city ?? currentUser?.city ?? 'Birgunj');
  const [verError, setVerError] = useState<string | null>(null);
  const [verSubmitting, setVerSubmitting] = useState(false);

  // Commission payment reference modal state
  const [commissionBookingId, setCommissionBookingId] = useState<string | null>(null);
  const [commPayMethod, setCommPayMethod] = useState('eSewa / Fonepay Bank Transfer');
  const [commPayRef, setCommPayRef] = useState('');
  const [commReceiptUrl, setCommReceiptUrl] = useState('');
  const [commSubmitting, setCommSubmitting] = useState(false);
  const [commError, setCommError] = useState<string | null>(null);

  // Dispute response state
  const [disputeReplies, setDisputeReplies] = useState<Record<string, string>>({});
  const [disputeEvidence, setDisputeEvidence] = useState<Record<string, string[]>>({});
  const [disputeSubmittingId, setDisputeSubmittingId] = useState<string | null>(null);

  const citySuggestions = useMemo(() => getCitiesForDistrict(district), [district]);
  const verCitySuggestions = useMemo(() => getCitiesForDistrict(verDistrict), [verDistrict]);

  const myListings = useMemo(() => {
    if (!currentUser) return [];
    return listings.filter(
      (l) => l.ownerId === currentUser.id && l.approvalStatus !== 'removed'
    );
  }, [listings, currentUser]);

  const activeApprovedListings = useMemo(
    () =>
      myListings.filter(
        (l) => l.approvalStatus === 'approved' && l.availability === 'available'
      ),
    [myListings]
  );

  const myOwnerBookings = useMemo(() => {
    if (!currentUser) return [];
    return bookings.filter((b) => b.ownerId === currentUser.id);
  }, [bookings, currentUser]);

  const pendingRequests = useMemo(
    () => myOwnerBookings.filter((b) => b.status === 'pending'),
    [myOwnerBookings]
  );

  const calendarSchedule = useMemo(
    () =>
      myOwnerBookings
        .filter((b) => b.status === 'confirmed' || b.status === 'pending')
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [myOwnerBookings]
  );

  const completedRentals = useMemo(
    () => myOwnerBookings.filter((b) => b.status === 'completed'),
    [myOwnerBookings]
  );

  const ownerFinancials = useMemo(() => {
    let totalRentalRevenue = 0;
    let totalCommission = 0;
    let netEarnings = 0;
    let commissionOwed = 0;

    for (const b of myOwnerBookings) {
      if (b.status === 'completed' || b.status === 'confirmed') {
        totalRentalRevenue += b.breakdown.baseRentalCost;
      }
      if (b.status === 'completed') {
        const rate =
          b.commission?.ratePercent ??
          resolveCommissionRatePercent(b.listingCategory, categories, commissionConfig);
        const calc =
          b.commission ?? computeCommissionBreakdown(b.breakdown.baseRentalCost, rate);
        totalCommission += calc.commissionAmount;
        netEarnings += calc.ownerEarnings;
        const cStatus = b.commission?.status ?? 'unpaid';
        if (cStatus === 'unpaid' || cStatus === 'payment_submitted') {
          commissionOwed += calc.commissionAmount;
        }
      }
    }

    return {
      totalRentalRevenue,
      totalCommission,
      netEarnings,
      commissionOwed,
    };
  }, [myOwnerBookings, categories, commissionConfig]);

  const myReviews = useMemo(() => {
    const myListingIds = new Set(myListings.map((l) => l.id));
    return reviews.filter(
      (r) => myListingIds.has(r.listingId) && r.moderationStatus !== 'hidden'
    );
  }, [reviews, myListings]);

  const myDisputes = useMemo(() => {
    if (!currentUser) return [];
    return complaints.filter((c) => c.targetUserId === currentUser.id);
  }, [complaints, currentUser]);

  const resetForm = () => {
    const defaultCity = currentUser?.city ?? 'Birgunj';
    const defaultDistrict = currentUser?.district ?? 'Parsa';
    const defaultCoords = resolveApproximateCoordinates(defaultCity, defaultDistrict);
    setEditingListingId(null);
    setTitle('');
    setCategory(activeCategories[0]?.id ?? 'motorcycles');
    setCountry('Nepal');
    setDistrict(defaultDistrict);
    setCity(defaultCity);
    setNeighborhood('');
    setLatitude(defaultCoords.lat);
    setLongitude(defaultCoords.lng);
    setIsApproximateLocation(true);
    setPickupAreaLabel('');
    setCoordsEdited(false);
    setDailyPrice('3500');
    setWeeklyPrice('21000');
    setMonthlyPrice('75000');
    setDeposit('10000');
    setAvailability('available');
    setDescription('');
    setSpecsRaw('');
    setIncludedRaw('');
    setImages([]);
    setFormError(null);
  };

  const startCreateMode = () => {
    resetForm();
    setActiveTab('create');
  };

  const startEditListing = (item: RentalItem) => {
    const fallbackCoords = resolveApproximateCoordinates(item.city, item.district, item.province);
    setEditingListingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setCountry(item.country || 'Nepal');
    setDistrict(item.district ?? (item.city === 'Birgunj' ? 'Parsa' : item.city));
    setCity(item.city);
    setNeighborhood(item.area || item.neighborhood);
    setLatitude(typeof item.latitude === 'number' ? item.latitude : fallbackCoords.lat);
    setLongitude(typeof item.longitude === 'number' ? item.longitude : fallbackCoords.lng);
    setIsApproximateLocation(item.isApproximateLocation ?? true);
    setPickupAreaLabel(item.pickupAreaLabel ?? '');
    setCoordsEdited(false);
    setDailyPrice(String(item.pricing.daily));
    setWeeklyPrice(String(item.pricing.weekly));
    setMonthlyPrice(String(item.pricing.monthly));
    setDeposit(String(item.pricing.securityDeposit));
    setAvailability(item.availability);
    setDescription(item.description);
    setSpecsRaw(item.specs.join(', '));
    setIncludedRaw(item.includedItems.join(', '));
    setImages([...item.images]);
    setFormError(null);
    setActiveTab('create');
  };

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Owner Dashboard</h1>
        <p className="text-sm text-slate-600">
          Sign in or register an owner account to verify your rental shop, list items, upload real photos, and track bookings &amp; earnings.
        </p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="min-h-[44px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
        >
          Sign in to continue
        </button>
      </div>
    );
  }

  const handlePhotoSelection = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFormError(null);
    setIsUploading(true);
    try {
      const uploadedUrls = await uploadRealProductImages(files);
      if (uploadedUrls.length > 0) {
        setImages((prev) => [...prev, ...uploadedUrls]);
      } else {
        setFormError('Could not process the selected photo. Please try a JPG or PNG image.');
      }
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSingleDocUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    onDone: (url: string) => void
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const urls = await uploadRealProductImages(files);
    if (urls[0]) onDone(urls[0]);
    e.target.value = '';
  };

  const handleSetCoverPhoto = (idx: number) => {
    if (idx <= 0 || idx >= images.length) return;
    setImages((prev) => {
      const copy = [...prev];
      const [chosen] = copy.splice(idx, 1);
      return [chosen, ...copy];
    });
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!title.trim() || !description.trim()) {
      setFormError('Please provide both an item title and description.');
      return;
    }

    if (images.length === 0) {
      setFormError(
        'Please upload at least one real photo of your item from your phone gallery or camera.'
      );
      return;
    }

    setIsSaving(true);
    try {
      const specs = specsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const includedItems = includedRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const pricing = {
        daily: Math.max(100, Number(dailyPrice) || 1000),
        weekly: Math.max(500, Number(weeklyPrice) || 6000),
        monthly: Math.max(1000, Number(monthlyPrice) || 20000),
        securityDeposit: Math.max(0, Number(deposit) || 0),
      };
      const cleanCountry = country.trim() || 'Nepal';
      const province =
        cleanCountry.toLowerCase() === 'nepal'
          ? findProvinceForDistrict(district)
          : district.trim();
      const rawCoords =
        typeof latitude === 'number' && typeof longitude === 'number'
          ? { lat: latitude, lng: longitude }
          : resolveApproximateCoordinates(city, district, province);
      const shouldObfuscate =
        isApproximateLocation && (!editingListingId || coordsEdited);
      const savedCoords = shouldObfuscate
        ? obfuscatePublicCoordinates(
            rawCoords.lat,
            rawCoords.lng,
            editingListingId || `${currentUser.id}-${title.trim()}`
          )
        : rawCoords;

      if (editingListingId) {
        await onUpdateListing(editingListingId, {
          title,
          category,
          country: cleanCountry,
          province,
          district,
          city: city.trim() || district,
          neighborhood: neighborhood.trim() || city.trim() || district,
          area: neighborhood.trim() || city.trim() || district,
          latitude: savedCoords.lat,
          longitude: savedCoords.lng,
          isApproximateLocation,
          pickupAreaLabel: pickupAreaLabel.trim() || undefined,
          description,
          specs,
          includedItems,
          images,
          pricing,
          availability,
        });
      } else {
        await onCreateListing({
          ownerId: currentUser.id,
          title,
          category,
          country: cleanCountry,
          province,
          district,
          city: city.trim() || district,
          neighborhood: neighborhood.trim() || city.trim() || district,
          area: neighborhood.trim() || city.trim() || district,
          latitude: savedCoords.lat,
          longitude: savedCoords.lng,
          isApproximateLocation,
          pickupAreaLabel: pickupAreaLabel.trim() || undefined,
          description,
          specs,
          includedItems,
          images,
          pricing,
        });
      }

      resetForm();
      setActiveTab('listings');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save listing.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerError(null);
    if (!verIdNumber.trim() || !verPhone.trim() || !verAddress.trim()) {
      setVerError('ID number, business/contact phone, and address are required.');
      return;
    }
    if (verAccountType === 'business' && !verBusinessName.trim()) {
      setVerError('Please enter your rental shop or business name.');
      return;
    }

    setVerSubmitting(true);
    try {
      await ownerAndStaffService.submitOwnerVerification({
        accountType: verAccountType,
        businessName: verAccountType === 'business' ? verBusinessName.trim() : undefined,
        registrationNumber: verRegNumber.trim() || undefined,
        idType: verIdType,
        idNumber: verIdNumber.trim(),
        idDocumentUrl: verIdDocUrl || undefined,
        businessDocumentUrl: verBizDocUrl || undefined,
        businessPhone: verPhone.trim(),
        businessAddress: verAddress.trim(),
        province: findProvinceForDistrict(verDistrict),
        district: verDistrict,
        city: verCity.trim() || verDistrict,
      });
      await onRefreshState();
      onNotify('Verification application submitted for admin review.');
    } catch (err) {
      setVerError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerSubmitting(false);
    }
  };

  const handleSubmitCommissionPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commissionBookingId) return;
    setCommError(null);
    if (!commPayRef.trim()) {
      setCommError('Please enter the bank/wallet transaction reference ID.');
      return;
    }
    setCommSubmitting(true);
    try {
      await bookingService.submitCommissionPayment(commissionBookingId, {
        paymentRef: commPayRef.trim(),
        paymentMethod: commPayMethod,
        receiptUrl: commReceiptUrl || undefined,
      });
      await onRefreshState();
      setCommissionBookingId(null);
      setCommPayRef('');
      setCommReceiptUrl('');
      onNotify('Commission payment reference submitted. Pending Admin verification.');
    } catch (err) {
      setCommError(err instanceof Error ? err.message : 'Unable to submit reference.');
    } finally {
      setCommSubmitting(false);
    }
  };

  const handleDisputeRespond = async (complaintId: string) => {
    const responseText = (disputeReplies[complaintId] ?? '').trim();
    const evUrls = disputeEvidence[complaintId] ?? [];
    if (!responseText && evUrls.length === 0) {
      onNotify('Write a response or attach evidence photos first.');
      return;
    }
    setDisputeSubmittingId(complaintId);
    try {
      await adminService.respondToDispute(complaintId, {
        response: responseText,
        evidenceUrls: evUrls,
      });
      await onRefreshState();
      setDisputeReplies((prev) => ({ ...prev, [complaintId]: '' }));
      setDisputeEvidence((prev) => ({ ...prev, [complaintId]: [] }));
      onNotify('Dispute response and evidence saved.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit dispute response.');
    } finally {
      setDisputeSubmittingId(null);
    }
  };

  const verificationStatus = currentUser.ownerVerification?.status ?? (currentUser.verifiedOwner ? 'approved' : 'none');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-16 space-y-8">
      {/* Header + Verification Badge */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">Owner Dashboard</h1>
            {currentUser.verifiedOwner ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700">
                <BadgeCheck className="w-3.5 h-3.5" />
                <span>
                  {currentUser.ownerVerification?.accountType === 'business'
                    ? 'Verified Business'
                    : 'Verified Owner'}
                </span>
              </span>
            ) : verificationStatus === 'pending' ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-800">
                <Clock className="w-3.5 h-3.5" />
                <span>Verification Pending</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('verification')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-rose-600" />
                <span>Get Verified</span>
              </button>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1 flex flex-wrap items-center gap-2">
            <UserAvatar src={currentUser.avatarUrl} name={currentUser.name} size="xs" />
            <span>Managing rentals as {currentUser.name}</span>
            {currentUser.ownerVerification?.businessName && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-slate-700">
                  {currentUser.ownerVerification.businessName}
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>
              {currentUser.city}
              {currentUser.district ? `, ${currentUser.district}` : ''}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={startCreateMode}
          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors flex items-center gap-2 self-start md:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Publish Rental Item</span>
        </button>
      </div>

      {/* KPI Strip (All Owner Metrics) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total listings</div>
          <div className="mt-1 text-xl font-bold text-slate-950 font-mono tabular-nums">
            {myListings.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Active listings</div>
          <div className="mt-1 text-xl font-bold text-emerald-700 font-mono tabular-nums">
            {activeApprovedListings.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Pending bookings</div>
          <div className="mt-1 text-xl font-bold text-rose-600 font-mono tabular-nums">
            {pendingRequests.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Completed rentals</div>
          <div className="mt-1 text-xl font-bold text-slate-950 font-mono tabular-nums">
            {completedRentals.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Rental revenue</div>
          <div className="mt-1 text-lg font-bold text-slate-950 font-mono tabular-nums">
            {formatNPR(ownerFinancials.totalRentalRevenue)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Owner earnings</div>
          <div className="mt-1 text-lg font-bold text-emerald-700 font-mono tabular-nums">
            {formatNPR(ownerFinancials.netEarnings)}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Commission owed</div>
          <div className="mt-1 text-lg font-bold text-amber-700 font-mono tabular-nums">
            {formatNPR(ownerFinancials.commissionOwed)}
          </div>
        </div>
      </div>

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar w-full">
        {[
          { id: 'listings', label: `My Listings (${myListings.length})` },
          { id: 'requests', label: `Requests & Calendar (${pendingRequests.length})` },
          { id: 'create', label: editingListingId ? 'Edit Listing' : 'Add Product' },
          { id: 'history', label: `Rentals & Commissions (${myOwnerBookings.length})` },
          { id: 'verification', label: 'Owner / Business Verification' },
          {
            id: 'reviews_disputes',
            label: `Reviews (${myReviews.length}) & Disputes (${myDisputes.length})`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              if (tab.id === 'create' && !editingListingId) {
                startCreateMode();
              } else {
                setActiveTab(tab.id as OwnerTab);
              }
            }}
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

      {/* Tab 1: My Listings */}
      {activeTab === 'listings' && (
        <div className="space-y-4">
          {myListings.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
              <p className="text-base font-semibold text-slate-900">
                You haven&apos;t listed any items yet
              </p>
              <p className="text-sm text-slate-500 mt-1">
                Start earning NPR by listing equipment, vehicles, or apartments you own.
              </p>
              <button
                type="button"
                onClick={startCreateMode}
                className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
              >
                Create your first listing
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {myListings.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col sm:flex-row gap-4"
                >
                  <button
                    type="button"
                    onClick={() => onOpenListing(item.id)}
                    className="w-full sm:w-36 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 shrink-0 cursor-pointer"
                  >
                    <RentalMedia
                      src={item.images[0]}
                      alt={item.title}
                      category={item.category}
                    />
                  </button>

                  <div className="flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 truncate">
                          {item.city}
                          {item.district ? `, ${item.district}` : ''} ·{' '}
                          {getCategoryShortLabel(item.category, categories)}
                        </span>
                        <span
                          className={`font-semibold shrink-0 ${
                            item.approvalStatus === 'approved'
                              ? 'text-emerald-700'
                              : item.approvalStatus === 'pending'
                              ? 'text-amber-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {item.approvalStatus === 'approved'
                            ? 'Approved · Live'
                            : item.approvalStatus === 'pending'
                            ? 'Pending approval'
                            : item.approvalStatus === 'suspended'
                            ? 'Suspended by Admin'
                            : 'Rejected'}
                        </span>
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900 line-clamp-1">
                        {item.title}
                      </h3>
                      <p className="mt-1 text-sm font-mono font-bold text-slate-950 tabular-nums">
                        {formatNPR(item.pricing.daily)} / day · {item.images.length}{' '}
                        {item.images.length === 1 ? 'photo' : 'photos'}
                      </p>
                      {(item.approvalStatus === 'rejected' || item.approvalStatus === 'suspended') &&
                        item.flaggedReason && (
                          <p className="mt-1 text-xs text-rose-700">
                            Admin note: {item.flaggedReason}
                          </p>
                        )}
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <select
                          value={item.availability}
                          onChange={(e) =>
                            onUpdateAvailability(item.id, e.target.value as AvailabilityStatus)
                          }
                          aria-label="Listing availability"
                          className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-800 bg-slate-50 cursor-pointer"
                        >
                          <option value="available">Available</option>
                          <option value="paused">Paused</option>
                          <option value="maintenance">Maintenance</option>
                          <option value="unavailable">Unavailable</option>
                        </select>

                        <button
                          type="button"
                          onClick={() =>
                            onUpdateAvailability(
                              item.id,
                              item.availability === 'paused' ? 'available' : 'paused'
                            )
                          }
                          title={item.availability === 'paused' ? 'Resume listing' : 'Pause listing'}
                          className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          {item.availability === 'paused' ? (
                            <>
                              <Play className="w-3.5 h-3.5 text-emerald-700" />
                              <span>Resume</span>
                            </>
                          ) : (
                            <>
                              <Pause className="w-3.5 h-3.5 text-amber-700" />
                              <span>Pause</span>
                            </>
                          )}
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditListing(item)}
                          className="min-h-[38px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-800 hover:bg-slate-50 flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>

                        {confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteListing(item.id);
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[38px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
                            >
                              Confirm
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[38px] px-2 rounded-lg border border-slate-200 text-xs text-slate-600 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Incoming Requests & Booking Calendar */}
      {activeTab === 'requests' && (
        <div className="space-y-8">
          <div className="space-y-4">
            <h2 className="text-lg font-bold text-slate-950">Pending booking requests</h2>
            {pendingRequests.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center text-sm text-slate-500">
                No pending booking requests at the moment.
              </div>
            ) : (
              pendingRequests.map((req) => (
                <div
                  key={req.id}
                  className="rounded-2xl border border-slate-200 bg-white p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="text-xs font-mono text-slate-500">
                      {req.referenceCode} · Requested {req.createdAt}
                    </div>
                    <h3 className="text-base font-semibold text-slate-950">{req.listingTitle}</h3>
                    <p className="text-sm text-slate-600">
                      Renter: <span className="font-medium text-slate-900">{req.renterName}</span> (
                      {req.renterPhone || 'Phone shared upon booking'})
                    </p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-slate-600 tabular-nums">
                      <span>
                        {req.startDate} → {req.endDate} ({req.breakdown.days} days)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Rental amount:{' '}
                        <strong className="text-slate-950">
                          {formatNPR(req.breakdown.baseRentalCost)}
                        </strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Refundable deposit:{' '}
                        <strong className="text-emerald-700">
                          {formatNPR(req.breakdown.securityDeposit)}
                        </strong>
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Payment method: {paymentService.getMethodMeta(req.paymentMethod).name}
                    </p>
                    {req.notes && (
                      <p className="text-xs text-slate-500 italic">Note: &ldquo;{req.notes}&rdquo;</p>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBookingStatus(req.id, 'rejected', {
                          cancellationReason: 'Declined by owner',
                        })
                      }
                      className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateBookingStatus(req.id, 'confirmed')}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>Accept request</span>
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Booking Calendar Schedule */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="w-5 h-5 text-rose-600" />
              <h2 className="text-base font-bold text-slate-950">
                Booking Calendar Schedule ({calendarSchedule.length} reserved ranges)
              </h2>
            </div>
            {calendarSchedule.length === 0 ? (
              <p className="text-xs text-slate-500">
                No upcoming confirmed or pending booking dates on your calendar yet.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {calendarSchedule.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {b.startDate} → {b.endDate}
                      </span>
                      <span
                        className={`font-semibold capitalize ${
                          b.status === 'confirmed' ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 line-clamp-1">
                      {b.listingTitle}
                    </div>
                    <div className="text-slate-600">
                      {b.renterName} · {b.referenceCode}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 3: Add / Edit Product */}
      {activeTab === 'create' && (
        <form
          onSubmit={handleSubmitForm}
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 max-w-3xl space-y-6"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-950">
                {editingListingId ? 'Edit product listing' : 'Publish a rental item'}
              </h2>
              <p className="text-sm text-slate-500 mt-0.5">
                {editingListingId
                  ? 'Update pricing, photos, availability, or Nepal location details.'
                  : currentUser.role === 'admin'
                  ? 'Admin listings publish directly to Explore.'
                  : 'Listings are saved only when you press Publish and reviewed by an admin before appearing publicly in Explore.'}
              </p>
            </div>
            {editingListingId && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setActiveTab('listings');
                }}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Item title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Canon EOS R5 Cinema Rig or 2BHK Flat in Birgunj"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as CategoryId)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
              >
                {activeCategories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <SellerLocationPicker
              country={country}
              onCountryChange={setCountry}
              district={district}
              onDistrictChange={setDistrict}
              city={city}
              onCityChange={setCity}
              area={neighborhood}
              onAreaChange={setNeighborhood}
              latitude={latitude}
              longitude={longitude}
              onCoordinatesChange={(lat, lng) => {
                setLatitude(lat);
                setLongitude(lng);
                setCoordsEdited(true);
              }}
              isApproximateLocation={isApproximateLocation}
              onApproximateChange={setIsApproximateLocation}
              pickupAreaLabel={pickupAreaLabel}
              onPickupAreaLabelChange={setPickupAreaLabel}
              listingSeed={editingListingId || `${currentUser.id}-${title.trim()}`}
            />

            {editingListingId && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Availability status
                </label>
                <select
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
                >
                  <option value="available">Available</option>
                  <option value="paused">Paused</option>
                  <option value="maintenance">Maintenance</option>
                  <option value="unavailable">Unavailable</option>
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Daily price (NPR)
              </label>
              <input
                type="number"
                required
                min={100}
                value={dailyPrice}
                onChange={(e) => setDailyPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Weekly price (NPR)
              </label>
              <input
                type="number"
                required
                min={500}
                value={weeklyPrice}
                onChange={(e) => setWeeklyPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Monthly price (NPR)
              </label>
              <input
                type="number"
                required
                min={1000}
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Refundable deposit (NPR)
              </label>
              <input
                type="number"
                required
                min={0}
                value={deposit}
                onChange={(e) => setDeposit(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Description
              </label>
              <textarea
                required
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Condition, ideal use cases, pickup hours, and delivery availability..."
                className="w-full rounded-xl border border-slate-300 p-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Key specs (comma-separated)
              </label>
              <input
                type="text"
                value={specsRaw}
                onChange={(e) => setSpecsRaw(e.target.value)}
                placeholder="e.g., 4K 60fps, Dual Battery, Waterproof"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Included accessories (comma-separated)
              </label>
              <input
                type="text"
                value={includedRaw}
                onChange={(e) => setIncludedRaw(e.target.value)}
                placeholder="e.g., Hard Case, Charger, Helmet"
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
          </div>

          {/* Multi-Photo Upload */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-medium text-slate-700">
                Real product photos ({images.length} uploaded)
              </label>
              <span className="text-xs text-slate-500">First image is used as cover photo</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-rose-600" />
                <span>{isUploading ? 'Uploading...' : 'Upload from gallery'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={isUploading}
                  onChange={handlePhotoSelection}
                  className="sr-only"
                />
              </label>

              <label className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <Camera className="w-4 h-4 text-rose-600" />
                <span>Take photo (Camera)</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={isUploading}
                  onChange={handlePhotoSelection}
                  className="sr-only"
                />
              </label>
            </div>

            {images.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-xs text-slate-500">
                No photos added yet. Upload one or more real photos of this exact item.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {images.map((img, idx) => (
                  <div
                    key={`${img}-${idx}`}
                    className="relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 group"
                  >
                    <RentalMedia src={img} alt={`Product photo ${idx + 1}`} category={category} />
                    {idx === 0 ? (
                      <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-slate-900/85 text-white text-[10px] font-semibold">
                        Cover
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSetCoverPhoto(idx)}
                        className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-white/90 text-slate-900 text-[10px] font-semibold hover:bg-white inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Star className="w-2.5 h-2.5" />
                        <span>Set cover</span>
                      </button>
                    )}

                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-slate-900/80 text-white flex items-center justify-center cursor-pointer hover:bg-rose-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {formError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isUploading || isSaving}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 transition-colors cursor-pointer"
            >
              {isSaving ? 'Publishing...' : editingListingId ? 'Save listing changes' : 'Publish'}
            </button>
            {editingListingId && (
              <button
                type="button"
                onClick={() => {
                  resetForm();
                  setActiveTab('listings');
                }}
                className="min-h-[48px] px-5 py-3 rounded-xl border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {/* Tab 4: Rental History & Commission Settlement */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 leading-relaxed">
            <strong className="text-slate-900">Direct Payment &amp; Commission Model:</strong>{' '}
            Customers pay rental charges directly to you. Once a rental is marked completed,
            RentAnything automatically computes platform commission (default{' '}
            {commissionConfig.defaultRatePercent}% or category override). Submit your settlement
            reference below—Admin verification marks commission as paid.
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
            {myOwnerBookings.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                No rental history yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-500">
                    <tr>
                      <th className="py-3 px-4 font-medium">Ref &amp; Item</th>
                      <th className="py-3 px-4 font-medium">Renter &amp; Dates</th>
                      <th className="py-3 px-4 font-medium">Rental / Earnings</th>
                      <th className="py-3 px-4 font-medium">Commission</th>
                      <th className="py-3 px-4 font-medium">Status &amp; Refund</th>
                      <th className="py-3 px-4 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {myOwnerBookings.map((b) => {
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
                      const cStatus = b.commission?.status ?? (b.status === 'completed' ? 'unpaid' : 'pending_rental');
                      const refundMeta = paymentService.getRefundStatusMeta(b.refundStatus);

                      return (
                        <tr key={b.id}>
                          <td className="py-3.5 px-4">
                            <div className="font-mono text-[11px] text-slate-500">
                              {b.referenceCode}
                            </div>
                            <div className="font-medium text-slate-900">{b.listingTitle}</div>
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            <div>{b.renterName}</div>
                            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
                              {b.startDate} → {b.endDate}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                            <div className="font-semibold text-slate-900">
                              Gross: {formatNPR(calc.totalRentalAmount)}
                            </div>
                            <div className="text-[11px] text-emerald-700">
                              Net Earnings: {formatNPR(calc.ownerEarnings)}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs tabular-nums">
                            <div className="font-semibold text-slate-900">
                              {formatNPR(calc.commissionAmount)} ({calc.ratePercent}%)
                            </div>
                            <div
                              className={`text-[11px] font-sans font-semibold ${
                                cStatus === 'paid'
                                  ? 'text-emerald-700'
                                  : cStatus === 'payment_submitted'
                                  ? 'text-amber-700'
                                  : cStatus === 'unpaid'
                                  ? 'text-rose-700'
                                  : 'text-slate-500'
                              }`}
                            >
                              {cStatus === 'paid'
                                ? 'Paid (Verified)'
                                : cStatus === 'payment_submitted'
                                ? 'Submitted · Awaiting Admin'
                                : cStatus === 'unpaid'
                                ? 'Unpaid'
                                : cStatus === 'waived'
                                ? 'Waived'
                                : 'Pending Completion'}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-xs">
                            <div className="capitalize font-semibold text-slate-800">{b.status}</div>
                            <div className={`text-[11px] ${refundMeta.toneClass}`}>
                              {refundMeta.label}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-right space-y-1.5">
                            {b.status === 'confirmed' && (
                              <div className="flex flex-col items-end gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateBookingStatus(b.id, 'completed', {
                                      refundStatus: 'deposit_refunded',
                                    })
                                  }
                                  className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                                >
                                  Complete (Deposit refunded)
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onUpdateBookingStatus(b.id, 'completed', {
                                      refundStatus: 'deposit_refund_pending',
                                    })
                                  }
                                  className="text-[11px] text-amber-700 hover:underline cursor-pointer"
                                >
                                  Complete · Deposit pending
                                </button>
                              </div>
                            )}
                            {b.status === 'completed' &&
                              b.refundStatus === 'deposit_refund_pending' && (
                                <button
                                  type="button"
                                  onClick={() => onUpdateRefundStatus(b.id, 'deposit_refunded')}
                                  className="block ml-auto text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                                >
                                  Confirm deposit refunded
                                </button>
                              )}
                            {b.status === 'completed' &&
                              (cStatus === 'unpaid' || cStatus === 'payment_submitted') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCommissionBookingId(b.id);
                                    setCommPayRef(b.commission?.submittedPaymentRef ?? '');
                                    setCommPayMethod(
                                      b.commission?.submittedPaymentMethod ??
                                        'eSewa / Fonepay Bank Transfer'
                                    );
                                    setCommReceiptUrl(b.commission?.submittedReceiptUrl ?? '');
                                    setCommError(null);
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold hover:bg-slate-800 cursor-pointer"
                                >
                                  <Receipt className="w-3 h-3" />
                                  <span>
                                    {cStatus === 'payment_submitted'
                                      ? 'Update Payment Ref'
                                      : 'Pay Commission'}
                                  </span>
                                </button>
                              )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Individual / Business Owner Verification */}
      {activeTab === 'verification' && (
        <div className="max-w-3xl space-y-6">
          {/* Status Banner */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Building2 className="w-5 h-5 text-rose-600" />
                <h2 className="text-lg font-bold text-slate-950">
                  Owner &amp; Rental Business Verification
                </h2>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  verificationStatus === 'approved'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : verificationStatus === 'pending'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : verificationStatus === 'rejected'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {verificationStatus === 'approved'
                  ? 'Approved · Verified Badge Active'
                  : verificationStatus === 'pending'
                  ? 'Pending Admin Review'
                  : verificationStatus === 'rejected'
                  ? 'Rejected · Resubmit Required'
                  : 'Not Submitted'}
              </span>
            </div>

            {existingVer?.rejectionReason && verificationStatus === 'rejected' && (
              <p className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                Rejection reason: {existingVer.rejectionReason}
              </p>
            )}
            <p className="text-xs text-slate-500">
              Register as an Individual Owner or verified Rental Business/Shop in Nepal. Verified owners display a trust badge on all listings and owner profiles.
            </p>
          </div>

          <form
            onSubmit={handleSubmitVerification}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
          >
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-2">
                Owner Account Type
              </label>
              <div className="grid grid-cols-2 gap-3">
                {(
                  [
                    { id: 'individual', title: 'Individual Owner', sub: 'Personal items & vehicles' },
                    { id: 'business', title: 'Business / Rental Shop', sub: 'Registered shop or fleet' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setVerAccountType(opt.id)}
                    className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      verAccountType === opt.id
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 bg-white text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <div className="text-sm font-semibold">{opt.title}</div>
                    <div
                      className={`text-xs mt-0.5 ${
                        verAccountType === opt.id ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      {opt.sub}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {verAccountType === 'business' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Business / Rental Shop Name
                    </label>
                    <input
                      type="text"
                      required
                      value={verBusinessName}
                      onChange={(e) => setVerBusinessName(e.target.value)}
                      placeholder="e.g., Birgunj Moto & Equipment Rentals Pvt. Ltd."
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      PAN / VAT / Shop Registration No.
                    </label>
                    <input
                      type="text"
                      value={verRegNumber}
                      onChange={(e) => setVerRegNumber(e.target.value)}
                      placeholder="e.g., PAN-604912834"
                      className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ID Type</label>
                <select
                  value={verIdType}
                  onChange={(e) => setVerIdType(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
                >
                  <option value="Citizenship Certificate">Citizenship Certificate</option>
                  <option value="National ID (Rastriya Parichaya Patra)">
                    National ID (Rastriya Parichaya Patra)
                  </option>
                  <option value="Passport">Passport</option>
                  <option value="Driving License">Driving License</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Government ID Number
                </label>
                <input
                  type="text"
                  required
                  value={verIdNumber}
                  onChange={(e) => setVerIdNumber(e.target.value)}
                  placeholder="Enter ID number"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Business / Contact Phone
                </label>
                <input
                  type="text"
                  required
                  value={verPhone}
                  onChange={(e) => setVerPhone(e.target.value)}
                  placeholder="+977 98..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">District</label>
                <select
                  value={verDistrict}
                  onChange={(e) => {
                    const nextDist = e.target.value;
                    setVerDistrict(nextDist);
                    setVerCity(getCitiesForDistrict(nextDist)[0] || nextDist);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
                >
                  {ALL_NEPAL_DISTRICTS.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  City / Municipality
                </label>
                <input
                  type="text"
                  list="ver-cities"
                  value={verCity}
                  onChange={(e) => setVerCity(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
                <datalist id="ver-cities">
                  {verCitySuggestions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Shop / Pickup Address
                </label>
                <input
                  type="text"
                  required
                  value={verAddress}
                  onChange={(e) => setVerAddress(e.target.value)}
                  placeholder="Street, Ward No., Landmark"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>
            </div>

            {/* Document Photo Uploads */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
              <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                <div className="text-xs font-medium text-slate-800">
                  Owner Identity Document Photo
                </div>
                <label className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                  <FileCheck className="w-3.5 h-3.5 text-rose-600" />
                  <span>{verIdDocUrl ? 'Replace ID Photo' : 'Upload ID Photo'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleSingleDocUpload(e, setVerIdDocUrl)}
                    className="sr-only"
                  />
                </label>
                {verIdDocUrl && (
                  <img
                    src={verIdDocUrl}
                    alt="ID document preview"
                    className="h-24 w-full object-cover rounded-lg border border-slate-200"
                  />
                )}
              </div>

              {verAccountType === 'business' && (
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                  <div className="text-xs font-medium text-slate-800">
                    Business Registration / PAN Certificate
                  </div>
                  <label className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                    <FileCheck className="w-3.5 h-3.5 text-rose-600" />
                    <span>{verBizDocUrl ? 'Replace Document' : 'Upload Business Document'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleSingleDocUpload(e, setVerBizDocUrl)}
                      className="sr-only"
                    />
                  </label>
                  {verBizDocUrl && (
                    <img
                      src={verBizDocUrl}
                      alt="Business registration preview"
                      className="h-24 w-full object-cover rounded-lg border border-slate-200"
                    />
                  )}
                </div>
              )}
            </div>

            {verError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                {verError}
              </div>
            )}

            <button
              type="submit"
              disabled={verSubmitting}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
            >
              {verSubmitting ? 'Submitting verification...' : 'Submit verification application'}
            </button>
          </form>
        </div>
      )}

      {/* Tab 6: Customer Reviews & Disputes */}
      {activeTab === 'reviews_disputes' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Reviews */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-950">
              Verified Customer Reviews ({myReviews.length})
            </h2>
            {myReviews.length === 0 ? (
              <p className="text-xs text-slate-500">
                No verified customer reviews yet. Customers can leave reviews after completing a rental.
              </p>
            ) : (
              <div className="space-y-3">
                {myReviews.map((rev) => {
                  const item = listings.find((l) => l.id === rev.listingId);
                  return (
                    <div
                      key={rev.id}
                      className="rounded-xl border border-slate-100 bg-slate-50 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-900">{rev.authorName}</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                          <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                          {rev.rating.toFixed(1)}
                        </span>
                      </div>
                      {item && (
                        <div className="text-[11px] font-medium text-slate-500">{item.title}</div>
                      )}
                      <p className="text-xs text-slate-700 leading-relaxed">{rev.comment}</p>
                      <div className="text-[11px] text-slate-400">{rev.createdAt}</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Disputes Against Owner */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-950">
              Rental Disputes &amp; Reports ({myDisputes.length})
            </h2>
            {myDisputes.length === 0 ? (
              <p className="text-xs text-slate-500">
                No open or past disputes against your listings.
              </p>
            ) : (
              <div className="space-y-4">
                {myDisputes.map((cmp) => (
                  <div
                    key={cmp.id}
                    className="rounded-xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 font-semibold text-rose-700">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        {cmp.reason}
                      </span>
                      <span className="capitalize font-semibold text-slate-700">
                        {cmp.status.replace('_', ' ')} · {cmp.createdAt}
                      </span>
                    </div>

                    <div className="text-xs space-y-1">
                      {cmp.listingTitle && (
                        <div className="font-semibold text-slate-900">{cmp.listingTitle}</div>
                      )}
                      <div className="text-slate-500">From: {cmp.reporterName}</div>
                      <p className="text-slate-700">{cmp.details}</p>
                    </div>

                    {cmp.evidence && cmp.evidence.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {cmp.evidence.map((ev) => (
                          <img
                            key={ev.id}
                            src={ev.url}
                            alt={ev.caption || 'Dispute evidence'}
                            className="w-16 h-16 rounded-lg object-cover border border-slate-200"
                          />
                        ))}
                      </div>
                    )}

                    {cmp.ownerResponse && (
                      <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-xs text-slate-700">
                        <strong>Your response:</strong> {cmp.ownerResponse}
                      </div>
                    )}

                    {cmp.status !== 'resolved' && cmp.status !== 'dismissed' && (
                      <div className="space-y-2 pt-2 border-t border-slate-100">
                        <textarea
                          rows={2}
                          value={disputeReplies[cmp.id] ?? ''}
                          onChange={(e) =>
                            setDisputeReplies((prev) => ({ ...prev, [cmp.id]: e.target.value }))
                          }
                          placeholder="Write your official response and handover details..."
                          className="w-full rounded-xl border border-slate-300 p-2.5 text-xs"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                            <ImagePlus className="w-3.5 h-3.5 text-rose-600" />
                            <span>
                              Add Evidence ({(disputeEvidence[cmp.id] ?? []).length})
                            </span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              onChange={async (e) => {
                                const files = e.target.files;
                                if (!files || files.length === 0) return;
                                const urls = await uploadRealProductImages(files);
                                if (urls.length > 0) {
                                  setDisputeEvidence((prev) => ({
                                    ...prev,
                                    [cmp.id]: [...(prev[cmp.id] ?? []), ...urls],
                                  }));
                                }
                                e.target.value = '';
                              }}
                              className="sr-only"
                            />
                          </label>

                          <button
                            type="button"
                            disabled={disputeSubmittingId === cmp.id}
                            onClick={() => handleDisputeRespond(cmp.id)}
                            className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>
                              {disputeSubmittingId === cmp.id ? 'Sending...' : 'Submit Response'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Commission Payment Reference Modal */}
      {commissionBookingId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitCommissionPayment}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-950">
                  Submit Commission Payment Reference
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Send RentAnything commission via eSewa, Fonepay, or Bank Transfer. An Admin verifies your receipt before marking it Paid.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCommissionBookingId(null)}
                className="min-h-[36px] min-w-[36px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Settlement Method
              </label>
              <select
                value={commPayMethod}
                onChange={(e) => setCommPayMethod(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
              >
                <option value="eSewa Merchant Transfer">eSewa Merchant Transfer</option>
                <option value="Fonepay / ConnectIPS QR">Fonepay / ConnectIPS QR</option>
                <option value="Khalti Transfer">Khalti Transfer</option>
                <option value="Bank Deposit / Transfer">Bank Deposit / Transfer</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Transaction Reference / Voucher ID
              </label>
              <input
                type="text"
                required
                value={commPayRef}
                onChange={(e) => setCommPayRef(e.target.value)}
                placeholder="e.g., TXN-98431209"
                className="w-full min-h-[42px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Payment Receipt Screenshot (optional)
              </label>
              <label className="min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-rose-600" />
                <span>{commReceiptUrl ? 'Change Receipt Image' : 'Upload Receipt Image'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleSingleDocUpload(e, setCommReceiptUrl)}
                  className="sr-only"
                />
              </label>
              {commReceiptUrl && (
                <img
                  src={commReceiptUrl}
                  alt="Commission receipt"
                  className="mt-2 h-24 w-full object-cover rounded-lg border border-slate-200"
                />
              )}
            </div>

            {commError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {commError}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCommissionBookingId(null)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={commSubmitting}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 cursor-pointer"
              >
                {commSubmitting ? 'Submitting...' : 'Submit for Admin Verification'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

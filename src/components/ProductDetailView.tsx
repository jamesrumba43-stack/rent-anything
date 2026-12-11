import React, { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
} from '@vis.gl/react-google-maps';
import {
  ArrowLeft,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flag,
  Heart,
  ImagePlus,
  Info,
  Lock,
  MapPin,
  Navigation,
  Shield,
  ShieldCheck,
  Star,
  User as UserIcon,
  X,
} from 'lucide-react';
import { bookingService } from '../services/bookingService';
import {
  calculateRentalCost,
  formatNPR,
  getCategoryLabel,
  isOnlinePaymentMethod,
  PAYMENT_METHODS,
  REFUND_POLICY_POINTS,
} from '../services/config';
import { uploadRealProductImages } from '../services/imageUpload';
import {
  buildGoogleMapsDirectionsUrl,
  BuyerLocationState,
  calculateDistanceKm,
  formatDistanceKm,
  formatPublicLocationLabel,
  resolveListingCoordinates,
} from '../services/locationService';
import {
  Booking,
  CategoryMeta,
  PaymentMethodId,
  RentalItem,
  Review,
  User,
} from '../types/marketplace';
import { useMapsAvailability } from './MapsProvider';
import { RentalMedia } from './RentalMedia';
import { UserAvatar } from './UserAvatar';

interface ProductDetailViewProps {
  item: RentalItem;
  owner?: User;
  categories?: CategoryMeta[];
  currentUser: User | null;
  reviews: Review[];
  existingBookings: Booking[];
  buyerLocation?: BuyerLocationState | null;
  isFavorite: boolean;
  onBack: () => void;
  onToggleFavorite: (listingId: string) => void;
  onBookingCreated: (booking: Booking) => void;
  onReviewAdded: (listingId: string, rating: number, comment: string) => Promise<void>;
  onSubmitComplaint: (
    listing: RentalItem,
    reason: string,
    details: string,
    evidenceUrls?: string[]
  ) => Promise<void>;
  onViewOwnerProfile: (owner: User) => void;
  onRequireAuth: () => void;
  onNavigateBookings: () => void;
}

function getDefaultDates(): { start: string; end: string } {
  const today = new Date();
  const s = new Date(today);
  s.setDate(today.getDate() + 1);
  const e = new Date(today);
  e.setDate(today.getDate() + 3);
  return {
    start: s.toISOString().slice(0, 10),
    end: e.toISOString().slice(0, 10),
  };
}

function formatMonthLabel(year: number, monthIdx: number): string {
  return new Date(year, monthIdx, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

export const ProductDetailView: React.FC<ProductDetailViewProps> = ({
  item,
  owner,
  categories,
  currentUser,
  reviews,
  existingBookings,
  buyerLocation = null,
  isFavorite,
  onBack,
  onToggleFavorite,
  onBookingCreated,
  onReviewAdded,
  onSubmitComplaint,
  onViewOwnerProfile,
  onRequireAuth,
  onNavigateBookings,
}) => {
  const { canRenderMaps } = useMapsAvailability();
  const listingCoords = useMemo(() => resolveListingCoordinates(item), [item]);
  const publicLocationLabel = useMemo(() => formatPublicLocationLabel(item), [item]);
  const distanceKm = useMemo(() => {
    if (!buyerLocation) return undefined;
    return calculateDistanceKm(
      buyerLocation.lat,
      buyerLocation.lng,
      listingCoords.lat,
      listingCoords.lng
    );
  }, [buyerLocation, listingCoords]);
  const directionsUrl = useMemo(
    () =>
      buildGoogleMapsDirectionsUrl({
        lat: listingCoords.lat,
        lng: listingCoords.lng,
        fallbackQuery: publicLocationLabel,
        origin: buyerLocation,
      }),
    [listingCoords, publicLocationLabel, buyerLocation]
  );
  const defaults = useMemo(() => getDefaultDates(), []);
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [startDate, setStartDate] = useState(defaults.start);
  const [endDate, setEndDate] = useState(defaults.end);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodId>('cash_pickup');
  const [notes, setNotes] = useState('');
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [calendarRanges, setCalendarRanges] = useState<
    Array<{ startDate: string; endDate: string; status: string }>
  >([]);

  const now = new Date();
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());

  // Review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [submittingReview, setSubmittingReview] = useState(false);

  // Complaint modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Misleading description or pricing');
  const [reportDetails, setReportDetails] = useState('');
  const [reportEvidence, setReportEvidence] = useState<string[]>([]);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);

  useEffect(() => {
    let active = true;
    bookingService.getListingBlockedRanges(item.id).then((ranges) => {
      if (active) setCalendarRanges(ranges);
    });
    return () => {
      active = false;
    };
  }, [item.id, existingBookings.length]);

  const blockedRanges = useMemo(() => {
    if (calendarRanges.length > 0) return calendarRanges;
    return existingBookings
      .filter(
        (b) =>
          b.listingId === item.id &&
          (b.status === 'confirmed' || b.status === 'pending')
      )
      .map((b) => ({
        startDate: b.startDate,
        endDate: b.endDate,
        status: b.status,
      }));
  }, [calendarRanges, existingBookings, item.id]);

  const images = item.images.length > 0 ? item.images : ['studio://power-tools'];

  const breakdown = useMemo(
    () => calculateRentalCost(item.pricing, startDate, endDate),
    [item.pricing, startDate, endDate]
  );

  const hasConflict = useMemo(
    () =>
      blockedRanges.some((b) => !(endDate < b.startDate || startDate > b.endDate)),
    [blockedRanges, startDate, endDate]
  );

  const hasCompletedRental = useMemo(() => {
    if (!currentUser) return false;
    return existingBookings.some(
      (b) =>
        b.listingId === item.id &&
        b.renterId === currentUser.id &&
        b.status === 'completed'
    );
  }, [existingBookings, item.id, currentUser]);

  const alreadyReviewed = useMemo(() => {
    if (!currentUser) return false;
    return reviews.some((r) => r.authorId === currentUser.id);
  }, [reviews, currentUser]);

  const calendarDays = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1).getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const todayStr = new Date().toISOString().slice(0, 10);

    const cells: Array<{
      dateStr: string | null;
      dayNum: number | null;
      isPast: boolean;
      blockedStatus: string | null;
      isSelected: boolean;
    }> = [];

    for (let i = 0; i < firstDay; i += 1) {
      cells.push({
        dateStr: null,
        dayNum: null,
        isPast: false,
        blockedStatus: null,
        isSelected: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      const mm = String(calMonth + 1).padStart(2, '0');
      const dd = String(d).padStart(2, '0');
      const dateStr = `${calYear}-${mm}-${dd}`;
      const matchedBlock = blockedRanges.find(
        (r) => dateStr >= r.startDate && dateStr <= r.endDate
      );
      cells.push({
        dateStr,
        dayNum: d,
        isPast: dateStr < todayStr,
        blockedStatus: matchedBlock?.status ?? null,
        isSelected: dateStr >= startDate && dateStr <= endDate,
      });
    }

    return cells;
  }, [calYear, calMonth, blockedRanges, startDate, endDate]);

  const handleCalendarDayClick = (dateStr: string) => {
    setBookingError(null);
    if (!startDate || (startDate && endDate && startDate !== endDate)) {
      setStartDate(dateStr);
      setEndDate(dateStr);
      return;
    }
    if (dateStr < startDate) {
      setStartDate(dateStr);
    } else {
      setEndDate(dateStr);
    }
  };

  const applyPresetDuration = (daysCount: number) => {
    const start = new Date(`${startDate}T00:00:00`);
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start);
    end.setDate(start.getDate() + daysCount - 1);
    setEndDate(end.toISOString().slice(0, 10));
    setBookingError(null);
  };

  const handleBookNow = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);

    if (!currentUser) {
      onRequireAuth();
      return;
    }

    if (currentUser.id === item.ownerId) {
      setBookingError('You cannot book your own listing.');
      return;
    }

    const result = await bookingService.createBooking({
      listingId: item.id,
      renterId: currentUser.id,
      startDate,
      endDate,
      paymentMethod,
      notes,
    });

    if (result.error || !result.booking) {
      setBookingError(result.error ?? 'Unable to complete booking.');
      return;
    }

    setConfirmedBooking(result.booking);
    onBookingCreated(result.booking);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!reviewComment.trim()) return;
    setSubmittingReview(true);
    try {
      await onReviewAdded(item.id, reviewRating, reviewComment);
      setReviewComment('');
      setReviewRating(5);
    } catch (err) {
      setReviewError(
        err instanceof Error ? err.message : 'Unable to submit review.'
      );
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleUploadEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingEvidence(true);
    try {
      const urls = await uploadRealProductImages(files);
      if (urls.length > 0) {
        setReportEvidence((prev) => [...prev, ...urls]);
      }
    } finally {
      setUploadingEvidence(false);
      e.target.value = '';
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!reportDetails.trim()) return;
    await onSubmitComplaint(item, reportReason, reportDetails, reportEvidence);
    setShowReportModal(false);
    setReportDetails('');
    setReportEvidence([]);
  };

  const isVerifiedBusiness =
    owner?.verifiedOwner && owner?.ownerVerification?.accountType === 'business';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-28 md:pb-16">
      {/* Top Action Row */}
      <div className="flex items-center justify-between gap-4 mb-5">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 -ml-3 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to rentals</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onToggleFavorite(item.id)}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center gap-2 cursor-pointer"
          >
            <Heart
              className={`w-4 h-4 ${
                isFavorite ? 'fill-rose-600 text-rose-600' : 'text-slate-600'
              }`}
            />
            <span>{isFavorite ? 'Saved' : 'Save'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!currentUser) {
                onRequireAuth();
                return;
              }
              setShowReportModal(true);
            }}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer"
          >
            <Flag className="w-4 h-4" />
            <span className="hidden sm:inline">Report</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Gallery, Description, Specs, Booking Calendar, Owner, Reviews */}
        <div className="lg:col-span-7 space-y-8">
          {/* Multi-Image Gallery */}
          <div className="space-y-3">
            <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              <RentalMedia
                src={images[activeImageIdx]}
                alt={`${item.title} — image ${activeImageIdx + 1}`}
                category={item.category}
                specs={item.specs}
              />

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    aria-label="Previous image"
                    onClick={() =>
                      setActiveImageIdx((prev) => (prev - 1 + images.length) % images.length)
                    }
                    className="absolute left-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow hover:bg-white cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Next image"
                    onClick={() => setActiveImageIdx((prev) => (prev + 1) % images.length)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] rounded-full bg-white/90 text-slate-900 flex items-center justify-center shadow hover:bg-white cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {images.length > 1 && (
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`aspect-[4/3] rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                      idx === activeImageIdx
                        ? 'border-rose-600 ring-2 ring-rose-100'
                        : 'border-slate-200 opacity-75 hover:opacity-100'
                    }`}
                  >
                    <RentalMedia
                      src={img}
                      alt={`Thumbnail ${idx + 1}`}
                      category={item.category}
                      specs={item.specs}
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Title & Metadata */}
          <div className="border-b border-slate-200 pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span>{getCategoryLabel(item.category, categories)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-rose-600" />
                {publicLocationLabel}
                {item.isApproximateLocation !== false ? ' (Approx. area)' : ''}
              </span>
              {typeof distanceKm === 'number' && Number.isFinite(distanceKm) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 tabular-nums">
                    ~{formatDistanceKm(distanceKm)}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-slate-900 tabular-nums">
                <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                {item.reviewCount > 0
                  ? `${item.rating.toFixed(2)} (${item.reviewCount} reviews)`
                  : 'New listing'}
              </span>
            </div>

            <h1 className="mt-2 text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              {item.title}
            </h1>

            {/* Pricing Tiers Strip */}
            <div className="mt-5 grid grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => applyPresetDuration(1)}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-slate-300 text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-slate-500">Daily rate</div>
                <div className="mt-1 text-base font-bold text-slate-950 font-mono tabular-nums">
                  {formatNPR(item.pricing.daily)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => applyPresetDuration(7)}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-slate-300 text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-slate-500">Weekly (7+ days)</div>
                <div className="mt-1 text-base font-bold text-slate-950 font-mono tabular-nums">
                  {formatNPR(item.pricing.weekly)}
                </div>
              </button>
              <button
                type="button"
                onClick={() => applyPresetDuration(30)}
                className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 hover:border-slate-300 text-left transition-colors cursor-pointer"
              >
                <div className="text-xs text-slate-500">Monthly (30+ days)</div>
                <div className="mt-1 text-base font-bold text-slate-950 font-mono tabular-nums">
                  {formatNPR(item.pricing.monthly)}
                </div>
              </button>
            </div>
          </div>

          {/* Description & Included */}
          <div className="border-b border-slate-200 pb-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">About this rental</h2>
              <p className="mt-2 text-sm sm:text-base text-slate-600 leading-relaxed">
                {item.description}
              </p>
            </div>

            {item.specs.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Key specifications</h3>
                <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {item.specs.map((spec, idx) => (
                    <li key={idx} className="flex items-center gap-2 text-sm text-slate-700">
                      <Check className="w-4 h-4 text-rose-600 shrink-0" />
                      <span>{spec}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {item.includedItems.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Included in handover</h3>
                <ul className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {item.includedItems.map((inc, idx) => (
                    <li key={idx} className="flex items-center gap-2 text-sm text-slate-700">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{inc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Pickup Area Map & Google Maps Directions */}
          <div className="border-b border-slate-200 pb-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-rose-600" />
                  <span>Pickup Location &amp; Map</span>
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  {item.pickupAreaLabel ? `${item.pickupAreaLabel} · ` : ''}
                  {publicLocationLabel}
                  {typeof distanceKm === 'number' && Number.isFinite(distanceKm)
                    ? ` · ~${formatDistanceKm(distanceKm)}`
                    : ''}
                </p>
              </div>

              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2 shrink-0"
              >
                <Navigation className="w-4 h-4" />
                <span>Open Directions in Google Maps</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </a>
            </div>

            {canRenderMaps ? (
              <div className="h-[260px] sm:h-[300px] w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100">
                <GoogleMap
                  mapId="DEMO_MAP_ID"
                  internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                  defaultCenter={{ lat: listingCoords.lat, lng: listingCoords.lng }}
                  defaultZoom={14}
                  gestureHandling="cooperative"
                  streetViewControl={false}
                  mapTypeControl={false}
                >
                  <AdvancedMarker
                    position={{ lat: listingCoords.lat, lng: listingCoords.lng }}
                    title={item.pickupAreaLabel || publicLocationLabel}
                  >
                    <Pin
                      background="#e11d48"
                      borderColor="#9f1239"
                      glyphColor="#ffffff"
                    />
                  </AdvancedMarker>

                  {buyerLocation && (
                    <AdvancedMarker
                      position={{ lat: buyerLocation.lat, lng: buyerLocation.lng }}
                      title={buyerLocation.label}
                    >
                      <div className="w-3.5 h-3.5 rounded-full bg-sky-600 border-2 border-white shadow ring-4 ring-sky-500/30" />
                    </AdvancedMarker>
                  )}
                </GoogleMap>
              </div>
            ) : (
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
                Map preview is unavailable right now, but you can still open turn-by-turn directions directly in Google Maps using the button above.
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl bg-emerald-50/70 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
              <Shield className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>
                {item.isApproximateLocation !== false
                  ? 'Privacy protection: An approximate pickup area is displayed publicly. Exact handover details are shared with confirmed bookings.'
                  : 'Verified pickup landmark / rental shop location shown for convenient handover.'}
              </span>
            </div>
          </div>

          {/* Interactive Booking Calendar & Availability */}
          <div className="border-b border-slate-200 pb-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">Booking Calendar</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Status:{' '}
                  <span className="font-semibold text-slate-800">
                    {item.availability === 'available'
                      ? 'Available for immediate booking'
                      : item.availability === 'paused'
                      ? 'Paused by owner'
                      : item.availability === 'maintenance'
                      ? 'Under maintenance'
                      : 'Unavailable'}
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 0) {
                      setCalMonth(11);
                      setCalYear((y) => y - 1);
                    } else {
                      setCalMonth((m) => m - 1);
                    }
                  }}
                  aria-label="Previous month"
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold text-slate-900 px-2 min-w-[120px] text-center">
                  {formatMonthLabel(calYear, calMonth)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (calMonth === 11) {
                      setCalMonth(0);
                      setCalYear((y) => y + 1);
                    } else {
                      setCalMonth((m) => m + 1);
                    }
                  }}
                  aria-label="Next month"
                  className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 flex items-center justify-center hover:bg-slate-50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-3.5">
              <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-semibold text-slate-400 mb-2">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d}>{d}</div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1 text-xs">
                {calendarDays.map((cell, idx) => {
                  if (!cell.dateStr || !cell.dayNum) {
                    return <div key={`empty-${idx}`} className="h-9" />;
                  }
                  const disabled = cell.isPast || Boolean(cell.blockedStatus);
                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleCalendarDayClick(cell.dateStr!)}
                      className={`h-9 rounded-lg font-mono text-xs tabular-nums transition-colors ${
                        cell.blockedStatus
                          ? 'bg-rose-50 text-rose-500 line-through cursor-not-allowed'
                          : cell.isPast
                          ? 'text-slate-300 cursor-not-allowed'
                          : cell.isSelected
                          ? 'bg-rose-600 text-white font-bold cursor-pointer'
                          : 'hover:bg-slate-100 text-slate-800 cursor-pointer'
                      }`}
                    >
                      {cell.dayNum}
                    </button>
                  );
                })}
              </div>
              <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-rose-600" />
                  Selected dates
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-rose-100 border border-rose-300" />
                  Booked / Pending
                </span>
              </div>
            </div>
          </div>

          {/* Owner Info Card */}
          {owner && (
            <div className="border-b border-slate-200 pb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-start gap-4">
                  <UserAvatar src={owner.avatarUrl} name={owner.name} size="lg" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">
                        Hosted by{' '}
                        {isVerifiedBusiness && owner.ownerVerification?.businessName
                          ? owner.ownerVerification.businessName
                          : owner.name}
                      </h3>
                      {owner.verifiedOwner && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <ShieldCheck className="w-4 h-4" />
                          <span>{isVerifiedBusiness ? 'Verified Business' : 'Verified Owner'}</span>
                        </span>
                      )}
                      {owner.ownerReviewCount ? (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 tabular-nums">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {(owner.ownerRating ?? 0).toFixed(1)}
                        </span>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {owner.city}
                      {owner.district ? `, ${owner.district}` : ''}, {owner.country} · Joined{' '}
                      {owner.joinedAt}
                    </p>
                    {owner.bio && (
                      <p className="text-sm text-slate-600 mt-2">{owner.bio}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onViewOwnerProfile(owner)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>Owner profile</span>
                </button>
              </div>
            </div>
          )}

          {/* Verified Customer Reviews */}
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Verified Rental Reviews ({reviews.length})
              </h2>
              {item.reviewCount > 0 && (
                <span className="text-sm font-semibold text-slate-900 flex items-center gap-1 tabular-nums">
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  {item.rating.toFixed(2)} average
                </span>
              )}
            </div>

            {reviews.length === 0 ? (
              <p className="text-sm text-slate-500">
                No verified reviews yet. Only renters who complete a booking can review this item.
              </p>
            ) : (
              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-xl border border-slate-200 bg-white space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{rev.authorName}</span>
                        <span className="text-[11px] font-medium text-emerald-700">
                          Verified rental
                        </span>
                      </div>
                      <span className="text-slate-400">{rev.createdAt}</span>
                    </div>
                    <div className="flex items-center gap-1 text-amber-500">
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                      ))}
                    </div>
                    <p className="text-sm text-slate-600 leading-relaxed">{rev.comment}</p>
                  </div>
                ))}
              </div>
            )}

            {/* Verified Review Form */}
            {!currentUser ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center justify-between gap-3">
                <span>Sign in after completing a rental to leave a verified review.</span>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="px-3.5 py-2 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer"
                >
                  Sign In
                </button>
              </div>
            ) : !hasCompletedRental ? (
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                Verified reviews only: complete a booking for this item before posting a 5-star review.
              </div>
            ) : alreadyReviewed ? (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
                Thank you—you have already submitted your verified review for this rental.
              </div>
            ) : (
              <form
                onSubmit={handleReviewSubmit}
                className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900">
                    Leave a verified review
                  </span>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setReviewRating(num)}
                        className="p-1 cursor-pointer"
                        aria-label={`Rate ${num} stars`}
                      >
                        <Star
                          className={`w-4 h-4 ${
                            num <= reviewRating
                              ? 'fill-amber-400 text-amber-400'
                              : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                </div>
                <textarea
                  rows={2}
                  required
                  value={reviewComment}
                  onChange={(e) => setReviewComment(e.target.value)}
                  placeholder="Share condition, pickup experience, and performance..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                {reviewError && (
                  <p className="text-xs font-medium text-rose-600">{reviewError}</p>
                )}
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {submittingReview ? 'Submitting...' : 'Post verified review'}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Right Column: Sticky Booking Calculator & Request Module */}
        <aside id="booking-panel" className="lg:col-span-5 lg:sticky lg:top-24">
          {confirmedBooking ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-6 space-y-5 shadow-sm">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-7 h-7 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-semibold text-emerald-700">
                    Booking request sent · Direct payment to owner
                  </p>
                  <h2 className="text-xl font-bold text-slate-950 mt-0.5">
                    Reference {confirmedBooking.referenceCode}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    Sent to {confirmedBooking.ownerName} for approval. You pay the rental owner directly upon handover/acceptance.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Dates</span>
                  <span className="font-mono font-medium text-slate-900 tabular-nums">
                    {confirmedBooking.startDate} → {confirmedBooking.endDate}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Duration</span>
                  <span className="font-medium text-slate-900 tabular-nums">
                    {confirmedBooking.breakdown.days} days
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-100 flex justify-between">
                  <span className="text-slate-600">Rental charges (paid to owner)</span>
                  <span className="font-mono font-semibold text-slate-900 tabular-nums">
                    {formatNPR(confirmedBooking.breakdown.rentalChargesTotal)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-emerald-700 font-medium">
                    Refundable security deposit
                  </span>
                  <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                    {formatNPR(confirmedBooking.breakdown.securityDeposit)}
                  </span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-950">
                  <span>Total at handover</span>
                  <span className="font-mono tabular-nums">
                    {formatNPR(confirmedBooking.breakdown.totalPayable)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={onNavigateBookings}
                  className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  View my bookings
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmedBooking(null)}
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Book another date
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleBookNow}
              className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5"
            >
              <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
                <div>
                  <span className="text-2xl font-bold text-slate-950 font-mono tabular-nums">
                    {formatNPR(item.pricing.daily)}
                  </span>
                  <span className="text-sm text-slate-500"> / day</span>
                </div>
                <span className="text-xs font-medium text-slate-600 tabular-nums">
                  {item.bookingCount} bookings
                </span>
              </div>

              {/* Date Selectors */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Pickup date
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      if (e.target.value > endDate) setEndDate(e.target.value);
                      setBookingError(null);
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Return date
                  </label>
                  <input
                    type="date"
                    required
                    min={startDate}
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setBookingError(null);
                    }}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900 font-mono focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
              </div>

              {/* Payment Method */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">
                  Payment option
                </label>
                <div className="grid grid-cols-1 gap-2">
                  {PAYMENT_METHODS.map((pm) => (
                    <button
                      key={pm.id}
                      type="button"
                      onClick={() => setPaymentMethod(pm.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        paymentMethod === pm.id
                          ? 'border-rose-600 bg-rose-50/60'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{pm.name}</div>
                        <div className="text-xs text-slate-500">{pm.subtitle}</div>
                      </div>
                      <span className="text-[11px] font-medium text-slate-500 shrink-0">
                        {pm.region}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-600">
                  <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                  <span>
                    {isOnlinePaymentMethod(paymentMethod)
                      ? 'No charge at request submission. Pay the owner directly or via gateway once accepted.'
                      : 'Direct customer-to-owner payment at handover. Inspect the item before paying.'}
                  </span>
                </div>
              </div>

              {/* Optional Notes */}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Pickup notes for owner (optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Preferred pickup time or delivery request..."
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {/* Cost Breakdown */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3 text-sm">
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Rental Charges
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>
                      Base rental ({breakdown.days} {breakdown.days === 1 ? 'day' : 'days'} ·{' '}
                      {breakdown.appliedTier} tier)
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatNPR(breakdown.baseRentalCost)}
                    </span>
                  </div>

                  {breakdown.tierDiscountSavings > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Multi-day tier savings</span>
                      <span className="font-mono tabular-nums">
                        -{formatNPR(breakdown.tierDiscountSavings)}
                      </span>
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-slate-200/80 flex justify-between font-semibold text-slate-900">
                    <span>Rental amount (paid to owner)</span>
                    <span className="font-mono tabular-nums">
                      {formatNPR(breakdown.rentalChargesTotal)}
                    </span>
                  </div>
                </div>

                <div className="rounded-lg bg-white border border-emerald-200 p-3 space-y-1">
                  <div className="flex items-center justify-between text-slate-900 font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600" />
                      <span>Refundable security deposit</span>
                    </span>
                    <span className="font-mono tabular-nums text-emerald-700">
                      {formatNPR(breakdown.securityDeposit)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 leading-snug">
                    Held separately from rental income and 100% refundable upon timely return.
                  </p>
                </div>

                <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-slate-950 text-base">
                  <span>Estimated total</span>
                  <span className="font-mono tabular-nums">
                    {formatNPR(breakdown.totalPayable)}
                  </span>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                  <Info className="w-3.5 h-3.5 text-rose-600" />
                  <span>Direct payment &amp; deposit terms</span>
                </div>
                <ul className="space-y-1 text-[11px] text-slate-600 leading-relaxed list-disc pl-4">
                  {REFUND_POLICY_POINTS.map((point, idx) => (
                    <li key={idx}>{point}</li>
                  ))}
                </ul>
              </div>

              {(bookingError || hasConflict) && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                  {bookingError ??
                    'Selected dates overlap with an existing booking. Choose different dates.'}
                </div>
              )}

              <button
                type="submit"
                disabled={item.availability !== 'available' || hasConflict}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Calendar className="w-4 h-4" />
                <span>
                  {item.availability !== 'available'
                    ? 'Currently unavailable'
                    : currentUser
                    ? 'Request Rental'
                    : 'Sign in to Request Rental'}
                </span>
              </button>
            </form>
          )}
        </aside>
      </div>

      {/* Report / Dispute Modal with Evidence Upload */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleReportSubmit}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <h3 className="text-lg font-bold text-slate-900">Report listing or problem</h3>
            <p className="text-xs text-slate-500">
              Submitted to Trust &amp; Safety. Attach photos or screenshots if helpful.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              >
                <option>Misleading description or pricing</option>
                <option>Suspicious or duplicate listing</option>
                <option>Safety or equipment condition concern</option>
                <option>Unresponsive owner</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Details</label>
              <textarea
                required
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-rose-600" />
                <span>{uploadingEvidence ? 'Uploading...' : 'Attach supporting evidence'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingEvidence}
                  onChange={handleUploadEvidence}
                  className="sr-only"
                />
              </label>

              {reportEvidence.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {reportEvidence.map((url, idx) => (
                    <div key={idx} className="relative w-16 h-12 rounded-lg overflow-hidden border border-slate-200">
                      <img src={url} alt="Evidence" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setReportEvidence((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-slate-900/80 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingEvidence}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
              >
                Submit report
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

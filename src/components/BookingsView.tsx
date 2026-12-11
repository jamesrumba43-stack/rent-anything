import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  ImagePlus,
  Info,
  Lock,
  MapPin,
  ShieldCheck,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { adminService } from '../services/adminService';
import {
  formatNPR,
  isOnlinePaymentMethod,
  PAYMENT_METHODS,
  REFUND_POLICY_POINTS,
} from '../services/config';
import { uploadRealProductImages } from '../services/imageUpload';
import {
  GatewayCheckoutSession,
  paymentService,
} from '../services/paymentService';
import {
  Booking,
  BookingStatus,
  Complaint,
  PaymentMethodId,
  RentalItem,
  User,
} from '../types/marketplace';
import { RentalMedia } from './RentalMedia';

interface BookingsViewProps {
  currentUser: User | null;
  bookings: Booking[];
  listings: RentalItem[];
  complaints: Complaint[];
  onCancelBooking: (bookingId: string, reason?: string) => Promise<void>;
  onBookingUpdated: () => void;
  onNotify: (message: string) => void;
  onOpenListing: (listingId: string) => void;
  onRequireAuth: () => void;
}

const STATUS_DISPLAY: Record<
  BookingStatus,
  { label: string; colorClass: string; icon: React.ComponentType<{ className?: string }> }
> = {
  pending: {
    label: 'Pending owner approval',
    colorClass: 'text-amber-700',
    icon: Clock,
  },
  confirmed: {
    label: 'Accepted by owner',
    colorClass: 'text-emerald-700',
    icon: CheckCircle2,
  },
  completed: {
    label: 'Completed',
    colorClass: 'text-slate-700',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'Declined by owner',
    colorClass: 'text-rose-700',
    icon: XCircle,
  },
  cancelled: {
    label: 'Cancelled',
    colorClass: 'text-slate-500',
    icon: XCircle,
  },
};

export const BookingsView: React.FC<BookingsViewProps> = ({
  currentUser,
  bookings,
  listings,
  complaints,
  onCancelBooking,
  onBookingUpdated,
  onNotify,
  onOpenListing,
  onRequireAuth,
}) => {
  const [filter, setFilter] = useState<'all' | BookingStatus>('all');
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);
  const [showRefundInfo, setShowRefundInfo] = useState(false);

  // Cancellation modal state
  const [cancellingBooking, setCancellingBooking] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Official gateway handoff modal state
  const [gatewayModalBooking, setGatewayModalBooking] = useState<Booking | null>(null);
  const [gatewaySession, setGatewaySession] = useState<GatewayCheckoutSession | null>(null);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [selectedOnlineMethod, setSelectedOnlineMethod] =
    useState<Exclude<PaymentMethodId, 'cash_pickup'>>('esewa');

  // Dispute reporting modal state
  const [disputeBooking, setDisputeBooking] = useState<Booking | null>(null);
  const [disputeReason, setDisputeReason] = useState('Item condition or mismatch');
  const [disputeDetails, setDisputeDetails] = useState('');
  const [disputeEvidence, setDisputeEvidence] = useState<string[]>([]);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [submittingDispute, setSubmittingDispute] = useState(false);

  const myBookings = useMemo(() => {
    if (!currentUser) return [];
    return bookings
      .filter((b) => b.renterId === currentUser.id)
      .filter((b) => {
        if (filter === 'all') return true;
        if (filter === 'cancelled') {
          return b.status === 'cancelled' || b.status === 'rejected';
        }
        return b.status === filter;
      });
  }, [bookings, currentUser, filter]);

  const myDisputesByBooking = useMemo(() => {
    const map = new Map<string, Complaint>();
    complaints.forEach((c) => {
      if (c.bookingId) map.set(c.bookingId, c);
    });
    return map;
  }, [complaints]);

  const handleOpenGatewayModal = async (
    booking: Booking,
    overrideMethod?: Exclude<PaymentMethodId, 'cash_pickup'>
  ) => {
    const gatewayMethod: Exclude<PaymentMethodId, 'cash_pickup'> =
      overrideMethod ??
      (isOnlinePaymentMethod(booking.paymentMethod)
        ? (booking.paymentMethod as Exclude<PaymentMethodId, 'cash_pickup'>)
        : 'esewa');

    setSelectedOnlineMethod(gatewayMethod);
    setGatewayModalBooking(booking);
    setGatewaySession(null);
    setGatewayError(null);
    setBusyBookingId(booking.id);

    const res = await paymentService.initiateOfficialGateway(booking.id, gatewayMethod);
    setBusyBookingId(null);

    if (res.error || !res.session || !res.booking) {
      setGatewayError(res.error ?? 'Unable to prepare official gateway checkout.');
      return;
    }

    setGatewayModalBooking(res.booking);
    setGatewaySession(res.session);
    onBookingUpdated();
  };

  const handleSwitchPaymentMethod = async (
    bookingId: string,
    method: PaymentMethodId
  ) => {
    setBusyBookingId(bookingId);
    const res = await paymentService.switchBookingPaymentMethod(bookingId, method);
    setBusyBookingId(null);
    if (res.error) {
      onNotify(res.error);
      return;
    }
    onBookingUpdated();
    const methodName = paymentService.getMethodMeta(method).name;
    onNotify(`Payment method updated to ${methodName}.`);
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancellingBooking) return;
    setBusyBookingId(cancellingBooking.id);
    await onCancelBooking(cancellingBooking.id, cancelReason);
    setBusyBookingId(null);
    setCancellingBooking(null);
    setCancelReason('');
  };

  const handleUploadEvidence = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploadingEvidence(true);
    try {
      const urls = await uploadRealProductImages(files);
      if (urls.length > 0) setDisputeEvidence((prev) => [...prev, ...urls]);
    } finally {
      setUploadingEvidence(false);
      e.target.value = '';
    }
  };

  const handleSubmitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || !disputeBooking || !disputeDetails.trim()) return;
    setSubmittingDispute(true);
    try {
      await adminService.submitComplaint({
        bookingId: disputeBooking.id,
        bookingReference: disputeBooking.referenceCode,
        reporterId: currentUser.id,
        reporterName: currentUser.name,
        listingId: disputeBooking.listingId,
        listingTitle: disputeBooking.listingTitle,
        targetUserId: disputeBooking.ownerId,
        targetUserName: disputeBooking.ownerName,
        reason: disputeReason,
        details: disputeDetails,
        evidenceUrls: disputeEvidence,
      });
      setDisputeBooking(null);
      setDisputeDetails('');
      setDisputeEvidence([]);
      onBookingUpdated();
      onNotify('Dispute submitted. Owner and Admin have been notified.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to submit dispute.');
    } finally {
      setSubmittingDispute(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Your rental bookings</h1>
        <p className="text-sm text-slate-600">
          Sign in to view upcoming rentals, payment statuses, deposit refunds, and booking history.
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

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-16 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">My Bookings</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track owner approvals, direct payments, refundable deposits, cancellations, and disputes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowRefundInfo((prev) => !prev)}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Info className="w-3.5 h-3.5 text-rose-600" />
            <span>Payment &amp; refund rules</span>
          </button>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
            {(['all', 'pending', 'confirmed', 'completed', 'cancelled'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg capitalize whitespace-nowrap transition-colors cursor-pointer ${
                  filter === tab
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      </div>

      {showRefundInfo && (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>Direct Payment, Deposit &amp; Cancellation Conditions</span>
            </h2>
            <button
              type="button"
              onClick={() => setShowRefundInfo(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Close
            </button>
          </div>
          <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4 leading-relaxed">
            {REFUND_POLICY_POINTS.map((point, idx) => (
              <li key={idx}>{point}</li>
            ))}
          </ul>
        </div>
      )}

      {myBookings.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
          <Calendar className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-base font-semibold text-slate-900">No bookings in this view</p>
          <p className="text-sm text-slate-500 mt-1">
            Browse real user listings across Nepal in Explore to request a rental.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {myBookings.map((booking) => {
            const statusMeta = STATUS_DISPLAY[booking.status];
            const StatusIcon = statusMeta.icon;
            const listing = listings.find((l) => l.id === booking.listingId);
            const paymentName = paymentService.getMethodMeta(booking.paymentMethod).name;
            const paymentStatusMeta = paymentService.getPaymentStatusMeta(
              booking.paymentStatus,
              booking.paymentVerified
            );
            const refundMeta = paymentService.getRefundStatusMeta(booking.refundStatus);
            const isOnline = isOnlinePaymentMethod(booking.paymentMethod);
            const isActiveBooking =
              booking.status === 'pending' || booking.status === 'confirmed';
            const canPayOnlineNow = paymentService.canInitiateOnlinePayment(booking);
            const isBusy = busyBookingId === booking.id;
            const existingDispute = myDisputesByBooking.get(booking.id);

            return (
              <div
                key={booking.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 flex flex-col md:flex-row gap-5"
              >
                <button
                  type="button"
                  onClick={() => onOpenListing(booking.listingId)}
                  className="w-full md:w-44 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 shrink-0 cursor-pointer"
                >
                  <RentalMedia
                    src={booking.listingImage}
                    alt={booking.listingTitle}
                    category={listing?.category ?? 'tools'}
                  />
                </button>

                <div className="flex-1 flex flex-col justify-between gap-3.5">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-slate-500">{booking.referenceCode}</span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${statusMeta.colorClass}`}
                      >
                        <StatusIcon className="w-3.5 h-3.5" />
                        <span>{statusMeta.label}</span>
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenListing(booking.listingId)}
                      className="mt-1 text-left text-base sm:text-lg font-semibold text-slate-950 hover:text-rose-600 transition-colors cursor-pointer"
                    >
                      {booking.listingTitle}
                    </button>

                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {booking.listingCity}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {booking.startDate} to {booking.endDate} ({booking.breakdown.days} days)
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Owner: {booking.ownerName}</span>
                    </div>

                    {/* Separated Rental Charges vs Refundable Deposit */}
                    <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs">
                      <div>
                        <div className="text-slate-500">Rental charges (direct to owner)</div>
                        <div className="mt-0.5 font-mono font-semibold text-slate-900 tabular-nums">
                          {formatNPR(booking.breakdown.rentalChargesTotal)}
                        </div>
                      </div>
                      <div>
                        <div className="text-emerald-700 font-medium">
                          Refundable security deposit
                        </div>
                        <div className="mt-0.5 font-mono font-semibold text-emerald-700 tabular-nums">
                          {formatNPR(booking.breakdown.securityDeposit)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500">Total payable</div>
                        <div className="mt-0.5 font-mono font-bold text-slate-950 tabular-nums">
                          {formatNPR(booking.breakdown.totalPayable)}
                        </div>
                      </div>
                    </div>

                    {/* Payment, Cancellation & Refund Status Row */}
                    <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs border border-slate-100 rounded-xl p-3">
                      <div>
                        <div className="text-slate-400">Payment ({paymentName})</div>
                        <div className={`mt-0.5 font-semibold ${paymentStatusMeta.toneClass}`}>
                          {paymentStatusMeta.label}
                        </div>
                      </div>

                      <div>
                        <div className="text-slate-400">Cancellation status</div>
                        <div className="mt-0.5 font-medium text-slate-800">
                          {paymentService.getCancellationStatusLabel(booking.cancellationStatus)}
                          {booking.cancelledAt ? ` · ${booking.cancelledAt}` : ''}
                        </div>
                        {booking.cancellationReason && (
                          <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">
                            {booking.cancellationReason}
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="text-slate-400">Refund status</div>
                        <div className={`mt-0.5 font-semibold ${refundMeta.toneClass}`}>
                          {refundMeta.label}
                        </div>
                      </div>
                    </div>

                    {/* Dispute status display if filed */}
                    {existingDispute && (
                      <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between font-semibold text-amber-900">
                          <span className="inline-flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                            Dispute: {existingDispute.reason}
                          </span>
                          <span className="capitalize">Status: {existingDispute.status.replace('_', ' ')}</span>
                        </div>
                        <p className="text-amber-900/90">{existingDispute.details}</p>
                        {existingDispute.ownerResponse && (
                          <p className="text-slate-800 bg-white/80 rounded-lg px-2.5 py-1.5 border border-amber-200/80">
                            <strong>Owner response:</strong> {existingDispute.ownerResponse}
                          </p>
                        )}
                        {existingDispute.resolutionNote && (
                          <p className="text-emerald-800 font-medium">
                            Admin resolution: {existingDispute.resolutionNote}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action Bar */}
                  <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs text-slate-600 flex items-center gap-1.5">
                      {booking.status === 'pending' && isOnline && (
                        <>
                          <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Online payment unlocks after {booking.ownerName} accepts.</span>
                        </>
                      )}
                      {booking.status === 'confirmed' && !booking.paymentVerified && isOnline && (
                        <>
                          <Wallet className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                          <span>
                            Owner accepted. Proceed with {paymentName} or pay owner directly at pickup.
                          </span>
                        </>
                      )}
                      {isActiveBooking && booking.paymentMethod === 'cash_pickup' && (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                          <span>Direct customer-to-owner payment at handover.</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {canPayOnlineNow && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOpenGatewayModal(booking)}
                          className="min-h-[40px] px-4 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Proceed to {paymentName}</span>
                        </button>
                      )}

                      {isActiveBooking && !booking.paymentVerified && isOnline && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSwitchPaymentMethod(booking.id, 'cash_pickup')}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Pay owner directly at pickup
                        </button>
                      )}

                      {isActiveBooking && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setCancellingBooking(booking);
                            setCancelReason('');
                          }}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel booking
                        </button>
                      )}

                      {(booking.status === 'confirmed' || booking.status === 'completed') &&
                        !existingDispute && (
                          <button
                            type="button"
                            onClick={() => {
                              setDisputeBooking(booking);
                              setDisputeDetails('');
                              setDisputeEvidence([]);
                            }}
                            className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-xs font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                          >
                            Report problem / Dispute
                          </button>
                        )}

                      <button
                        type="button"
                        onClick={() => onOpenListing(booking.listingId)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                      >
                        View item
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Cancellation Confirmation Modal */}
      {cancellingBooking && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleConfirmCancel}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-950">Cancel booking request</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {cancellingBooking.referenceCode} · {cancellingBooking.listingTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancellingBooking(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Reason for cancellation (optional)
              </label>
              <textarea
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g., Travel dates changed..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCancellingBooking(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Keep booking
              </button>
              <button
                type="submit"
                disabled={busyBookingId === cancellingBooking.id}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
              >
                Confirm cancellation
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dispute Filing Modal with Evidence Upload */}
      {disputeBooking && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleSubmitDispute}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-slate-950">Report Rental Problem</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {disputeBooking.referenceCode} · {disputeBooking.listingTitle}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDisputeBooking(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Issue type</label>
              <select
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              >
                <option>Item condition or mismatch</option>
                <option>Deposit refund delay</option>
                <option>Late handover or no-show</option>
                <option>Safety or billing dispute</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Describe the problem
              </label>
              <textarea
                required
                rows={3}
                value={disputeDetails}
                onChange={(e) => setDisputeDetails(e.target.value)}
                placeholder="Provide clear details for the owner and RentAnything admin..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-rose-600" />
                <span>{uploadingEvidence ? 'Uploading...' : 'Upload photo evidence'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingEvidence}
                  onChange={handleUploadEvidence}
                  className="sr-only"
                />
              </label>

              {disputeEvidence.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {disputeEvidence.map((url, idx) => (
                    <div key={idx} className="relative w-16 h-12 rounded-lg overflow-hidden border border-slate-200">
                      <img src={url} alt="Evidence" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() =>
                          setDisputeEvidence((prev) => prev.filter((_, i) => i !== idx))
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

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisputeBooking(null)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingDispute || uploadingEvidence}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
              >
                {submittingDispute ? 'Submitting...' : 'Submit Dispute'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Official Gateway Integration Handoff Modal */}
      {gatewayModalBooking && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-rose-600">
                  Payment Checkout Preparation
                </p>
                <h3 className="text-lg font-bold text-slate-950 mt-0.5">
                  {gatewayModalBooking.referenceCode} · {gatewayModalBooking.listingTitle}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setGatewayModalBooking(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                Choose online gateway
              </label>
              <div className="grid grid-cols-2 gap-2">
                {PAYMENT_METHODS.filter((m) => m.isOnlineGateway).map((pm) => (
                  <button
                    key={pm.id}
                    type="button"
                    disabled={busyBookingId === gatewayModalBooking.id}
                    onClick={() =>
                      handleOpenGatewayModal(
                        gatewayModalBooking,
                        pm.id as Exclude<PaymentMethodId, 'cash_pickup'>
                      )
                    }
                    className={`min-h-[42px] px-3 py-2 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer ${
                      selectedOnlineMethod === pm.id
                        ? 'border-rose-600 bg-rose-50 text-rose-800'
                        : 'border-slate-200 text-slate-800 hover:border-slate-300'
                    }`}
                  >
                    {pm.name}
                  </button>
                ))}
              </div>
            </div>

            {gatewayError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{gatewayError}</span>
              </div>
            )}

            {gatewaySession && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2 text-xs">
                <div className="font-semibold text-amber-900 flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Direct Owner Payment Model</span>
                </div>
                <p className="text-amber-900/90 leading-relaxed">{gatewaySession.message}</p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={async () => {
                  const id = gatewayModalBooking.id;
                  setGatewayModalBooking(null);
                  await handleSwitchPaymentMethod(id, 'cash_pickup');
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Switch to Direct Payment at Pickup
              </button>
              <button
                type="button"
                onClick={() => setGatewayModalBooking(null)}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

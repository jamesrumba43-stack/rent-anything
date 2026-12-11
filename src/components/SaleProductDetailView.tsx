import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  ImagePlus,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  ShieldCheck,
  Tag,
  User as UserIcon,
  X,
} from 'lucide-react';
import {
  formatNPR,
  getCategoryLabel,
  getSaleConditionLabel,
  getSaleContactLabel,
} from '../services/config';
import { uploadRealProductImages } from '../services/imageUpload';
import { saleListingService } from '../services/saleListingService';
import {
  CategoryMeta,
  SaleInquiry,
  SaleListing,
  User,
} from '../types/marketplace';
import { RentalMedia } from './RentalMedia';
import { UserAvatar } from './UserAvatar';

interface SaleProductDetailViewProps {
  item: SaleListing;
  seller?: User;
  categories?: CategoryMeta[];
  currentUser: User | null;
  inquiries: SaleInquiry[];
  isFavorite: boolean;
  onBack: () => void;
  onToggleFavorite: (listingId: string) => void;
  onInquirySent: () => Promise<void>;
  onSubmitComplaint: (
    item: SaleListing,
    reason: string,
    details: string,
    evidenceUrls?: string[]
  ) => Promise<void>;
  onViewSellerProfile: (seller: User) => void;
  onManageInSellDashboard: () => void;
  onRequireAuth: () => void;
}

export const SaleProductDetailView: React.FC<SaleProductDetailViewProps> = ({
  item,
  seller,
  categories,
  currentUser,
  inquiries,
  isFavorite,
  onBack,
  onToggleFavorite,
  onInquirySent,
  onSubmitComplaint,
  onViewSellerProfile,
  onManageInSellDashboard,
  onRequireAuth,
}) => {
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [messageText, setMessageText] = useState('');
  const [buyerPhone, setBuyerPhone] = useState(currentUser?.phone || '');
  const [sendingMessage, setSendingMessage] = useState(false);
  const [inquiryError, setInquiryError] = useState<string | null>(null);
  const [inquirySuccess, setInquirySuccess] = useState<string | null>(null);

  // Report suspicious listing modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Suspicious or counterfeit product');
  const [reportDetails, setReportDetails] = useState('');
  const [reportEvidence, setReportEvidence] = useState<string[]>([]);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);

  const images = item.images.length > 0 ? item.images : ['studio://generic'];
  const isOwner = Boolean(currentUser && currentUser.id === item.sellerId);

  const itemInquiries = useMemo(
    () =>
      inquiries.filter(
        (inq) =>
          inq.saleListingId === item.id &&
          currentUser &&
          (inq.buyerId === currentUser.id || inq.sellerId === currentUser.id)
      ),
    [inquiries, item.id, currentUser]
  );

  const allowPhone =
    item.contactOption === 'phone_message' || item.contactOption === 'phone_only';
  const allowEmail = item.contactOption === 'email_message';
  const allowInAppMessage =
    item.contactOption === 'phone_message' ||
    item.contactOption === 'email_message' ||
    item.contactOption === 'message_only';

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setInquiryError(null);
    setInquirySuccess(null);

    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (isOwner) {
      setInquiryError('You cannot send a buyer inquiry to your own product.');
      return;
    }
    if (!messageText.trim()) return;

    setSendingMessage(true);
    try {
      await saleListingService.sendInquiry(item.id, {
        message: messageText.trim(),
        buyerPhone: buyerPhone.trim() || undefined,
      });
      setMessageText('');
      setInquirySuccess('Message sent to the seller! You can track replies in your Sell & Inquiries tab.');
      await onInquirySent();
    } catch (err) {
      setInquiryError(
        err instanceof Error ? err.message : 'Unable to send message to seller.'
      );
    } finally {
      setSendingMessage(false);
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
    seller?.verifiedOwner && seller?.ownerVerification?.accountType === 'business';

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-28 md:pb-16">
      {/* Top Action Bar */}
      <div className="flex items-center justify-between gap-4 mb-5">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-3 -ml-3 rounded-xl text-sm font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Buy marketplace</span>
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
            <span className="hidden sm:inline">Report suspicious listing</span>
            <span className="sm:hidden">Report</span>
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Column: Gallery, Details, Description, Seller Profile */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-3">
            <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              <RentalMedia
                src={images[activeImageIdx]}
                alt={`${item.title} — image ${activeImageIdx + 1}`}
                category={item.category}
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
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Product Summary */}
          <div className="border-b border-slate-200 pb-6 space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span>{getCategoryLabel(item.category, categories)}</span>
              <span aria-hidden="true">·</span>
              <span className="text-slate-800 font-semibold">
                Condition: {getSaleConditionLabel(item.condition)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-slate-700">
                <MapPin className="w-3.5 h-3.5 text-rose-600" />
                {item.neighborhood}, {item.city}
                {item.district ? `, ${item.district}` : ''}, {item.country}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 [text-wrap:balance]">
              {item.title}
            </h1>

            <div className="flex flex-wrap items-baseline gap-3 pt-1">
              <span className="text-3xl font-bold text-slate-950 font-mono tabular-nums">
                {formatNPR(item.price)}
              </span>
              {item.negotiable && (
                <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                  <Tag className="w-3.5 h-3.5" />
                  Price negotiable
                </span>
              )}
              <span className="text-xs font-semibold text-slate-500">
                · Status:{' '}
                <span
                  className={
                    item.status === 'sold'
                      ? 'text-rose-600'
                      : item.status === 'reserved'
                      ? 'text-amber-700'
                      : 'text-emerald-700'
                  }
                >
                  {item.status === 'sold'
                    ? 'Sold'
                    : item.status === 'reserved'
                    ? 'Reserved'
                    : 'Available'}
                </span>
              </span>
            </div>
          </div>

          {/* Description */}
          <div className="border-b border-slate-200 pb-6 space-y-2">
            <h2 className="text-lg font-semibold text-slate-900">Product details</h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed whitespace-pre-line">
              {item.description}
            </p>
            <p className="text-xs text-slate-400 pt-2">Posted on {item.createdAt}</p>
          </div>

          {/* Seller Profile Card */}
          {seller && (
            <div className="border-b border-slate-200 pb-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-slate-50 border border-slate-200">
                <div className="flex items-start gap-4">
                  <UserAvatar src={seller.avatarUrl} name={seller.name} size="lg" />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-semibold text-slate-900">
                        Sold by{' '}
                        {isVerifiedBusiness && seller.ownerVerification?.businessName
                          ? seller.ownerVerification.businessName
                          : seller.name}
                      </h3>
                      {seller.verifiedOwner && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <ShieldCheck className="w-4 h-4" />
                          <span>{isVerifiedBusiness ? 'Verified Business' : 'Verified Seller'}</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {seller.city}
                      {seller.district ? `, ${seller.district}` : ''}, {seller.country} · Joined{' '}
                      {seller.joinedAt}
                    </p>
                    {seller.bio && (
                      <p className="text-sm text-slate-600 mt-2">{seller.bio}</p>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onViewSellerProfile(seller)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-2"
                >
                  <UserIcon className="w-4 h-4" />
                  <span>Seller profile</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Sticky Contact Seller Panel */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex items-baseline justify-between border-b border-slate-100 pb-4">
              <div>
                <p className="text-xs font-medium text-slate-500">Selling Price</p>
                <div className="text-2xl font-bold text-slate-950 font-mono tabular-nums mt-0.5">
                  {formatNPR(item.price)}
                </div>
              </div>
              <span className="text-xs font-semibold text-slate-600">
                {getSaleConditionLabel(item.condition)}
              </span>
            </div>

            {isOwner ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  This is your product listing
                </p>
                <p className="text-xs text-slate-600">
                  Edit details, mark it as reserved or sold, or view buyer messages in your Sell dashboard.
                </p>
                <button
                  type="button"
                  onClick={onManageInSellDashboard}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  Edit / Manage Listing
                </button>
              </div>
            ) : !currentUser ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <p className="text-sm font-semibold text-slate-900">
                  Contact {seller?.name?.split(' ')[0] || 'Seller'}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Preferred contact: {getSaleContactLabel(item.contactOption)}. Sign in with a verified account to view seller contact details or send a message.
                </p>
                <button
                  type="button"
                  onClick={onRequireAuth}
                  className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
                >
                  Sign in to Contact Seller
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Contact Options · {getSaleContactLabel(item.contactOption)}
                  </p>

                  {allowPhone && item.contactPhone && (
                    <a
                      href={`tel:${item.contactPhone}`}
                      className="min-h-[46px] w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-900 flex items-center justify-between"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Phone className="w-4 h-4 text-rose-600" />
                        <span>Call / WhatsApp Seller</span>
                      </span>
                      <span className="font-mono text-xs text-slate-700">{item.contactPhone}</span>
                    </a>
                  )}

                  {allowEmail && item.contactEmail && (
                    <a
                      href={`mailto:${item.contactEmail}?subject=${encodeURIComponent(
                        `RentAnything Buy Inquiry: ${item.title}`
                      )}`}
                      className="min-h-[46px] w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-sm font-semibold text-slate-900 flex items-center justify-between gap-2"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Mail className="w-4 h-4 text-rose-600" />
                        <span>Email Seller</span>
                      </span>
                      <span className="text-xs text-slate-600 truncate">{item.contactEmail}</span>
                    </a>
                  )}

                  {item.contactNote && (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                      Seller note: {item.contactNote}
                    </p>
                  )}
                </div>

                {allowInAppMessage && item.status !== 'sold' && (
                  <form onSubmit={handleSendMessage} className="space-y-3 pt-2 border-t border-slate-100">
                    <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                      <MessageSquare className="w-4 h-4 text-rose-600" />
                      <span>Send message to seller</span>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Your phone number (optional)
                      </label>
                      <input
                        type="tel"
                        value={buyerPhone}
                        onChange={(e) => setBuyerPhone(e.target.value)}
                        placeholder="+977-98..."
                        className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        Message
                      </label>
                      <textarea
                        required
                        rows={3}
                        value={messageText}
                        onChange={(e) => setMessageText(e.target.value)}
                        placeholder={`Hi ${seller?.name?.split(' ')[0] || 'there'}, is ${item.title} still available?`}
                        className="w-full rounded-xl border border-slate-300 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                      />
                    </div>

                    {inquiryError && (
                      <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
                        {inquiryError}
                      </div>
                    )}

                    {inquirySuccess && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{inquirySuccess}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={sendingMessage}
                      className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 transition-colors cursor-pointer"
                    >
                      {sendingMessage ? 'Sending message...' : 'Contact Seller'}
                    </button>
                  </form>
                )}

                {item.status === 'sold' && (
                  <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600">
                    This product has been marked as Sold by the seller.
                  </div>
                )}

                {itemInquiries.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">Your messages on this item</p>
                    {itemInquiries.map((inq) => (
                      <div
                        key={inq.id}
                        className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 text-xs"
                      >
                        <p className="text-slate-800">{inq.message}</p>
                        {inq.sellerReply && (
                          <div className="pt-1.5 border-t border-slate-200 text-emerald-800">
                            <span className="font-semibold">Seller reply: </span>
                            {inq.sellerReply}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed pt-2 border-t border-slate-100">
              Safety tip: Meet in a public place in {item.city} and inspect the item carefully before paying. Use the Report button above if anything looks suspicious.
            </p>
          </div>
        </aside>
      </div>

      {/* Report Suspicious Sale Listing Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleReportSubmit}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />
            <h3 className="text-lg font-bold text-slate-900">Report suspicious sale listing</h3>
            <p className="text-xs text-slate-500">
              Reports go directly to Trust &amp; Safety moderators for review.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reason</label>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
              >
                <option>Suspicious or counterfeit product</option>
                <option>Misleading photos or unrealistic price</option>
                <option>Advance payment scam attempt</option>
                <option>Prohibited or unsafe item</option>
                <option>Duplicate or spam listing</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Details</label>
              <textarea
                required
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Explain why this listing looks suspicious..."
                className="w-full rounded-xl border border-slate-300 p-3 text-sm"
              />
            </div>

            <div className="space-y-2">
              <label className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-rose-600" />
                <span>{uploadingEvidence ? 'Uploading...' : 'Attach screenshot or photo'}</span>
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
                    <div
                      key={idx}
                      className="relative w-16 h-12 rounded-lg overflow-hidden border border-slate-200"
                    >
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

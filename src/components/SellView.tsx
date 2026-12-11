import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Edit3,
  Eye,
  ImagePlus,
  MessageSquare,
  Package,
  Plus,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  findProvinceForDistrict,
  getCitiesForDistrict,
  NEPAL_PROVINCES,
} from '../data/nepalGeography';
import {
  formatNPR,
  getCategoryLabel,
  getSaleCategories,
  getSaleConditionLabel,
  getSaleContactLabel,
} from '../services/config';
import {
  SALE_CONDITIONS,
  SALE_CONTACT_OPTIONS,
} from '../services/defaultCatalog';
import { uploadRealProductImages } from '../services/imageUpload';
import {
  CreateSaleListingInput,
  UpdateSaleListingInput,
} from '../services/saleListingService';
import {
  CategoryMeta,
  SaleCondition,
  SaleContactOption,
  SaleInquiry,
  SaleListing,
  SaleListingStatus,
  User,
} from '../types/marketplace';
import { RentalMedia } from './RentalMedia';

interface SellViewProps {
  currentUser: User | null;
  saleListings: SaleListing[];
  saleInquiries: SaleInquiry[];
  categories: CategoryMeta[];
  onCreateSaleListing: (input: CreateSaleListingInput) => Promise<void>;
  onUpdateSaleListing: (id: string, updates: UpdateSaleListingInput) => Promise<void>;
  onDeleteSaleListing: (id: string) => Promise<void>;
  onReplyInquiry: (inquiryId: string, sellerReply: string) => Promise<void>;
  onOpenSaleListing: (item: SaleListing) => void;
  onRequireAuth: () => void;
}

export const SellView: React.FC<SellViewProps> = ({
  currentUser,
  saleListings,
  saleInquiries,
  categories,
  onCreateSaleListing,
  onUpdateSaleListing,
  onDeleteSaleListing,
  onReplyInquiry,
  onOpenSaleListing,
  onRequireAuth,
}) => {
  const saleCategories = useMemo(() => getSaleCategories(categories), [categories]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(saleCategories[0]?.id || 'electronics');
  const [condition, setCondition] = useState<SaleCondition>('like_new');
  const [price, setPrice] = useState('');
  const [negotiable, setNegotiable] = useState(true);
  const [province, setProvince] = useState(currentUser?.province || 'Madhesh Province');
  const [district, setDistrict] = useState(currentUser?.district || 'Parsa');
  const [city, setCity] = useState(currentUser?.city || 'Birgunj');
  const [neighborhood, setNeighborhood] = useState('');
  const [description, setDescription] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [contactOption, setContactOption] = useState<SaleContactOption>('phone_message');
  const [contactPhone, setContactPhone] = useState(currentUser?.phone || '');
  const [contactEmail, setContactEmail] = useState(currentUser?.email || '');
  const [contactNote, setContactNote] = useState('');

  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const provinceDistricts = useMemo(() => {
    const found = NEPAL_PROVINCES.find((p) => p.name === province);
    return found ? found.districts : NEPAL_PROVINCES.flatMap((p) => p.districts);
  }, [province]);

  const districtCities = useMemo(() => getCitiesForDistrict(district), [district]);

  const myListings = useMemo(() => {
    if (!currentUser) return [];
    return saleListings.filter(
      (item) => item.sellerId === currentUser.id && item.approvalStatus !== 'removed'
    );
  }, [saleListings, currentUser]);

  const receivedInquiries = useMemo(() => {
    if (!currentUser) return [];
    return saleInquiries.filter((inq) => inq.sellerId === currentUser.id);
  }, [saleInquiries, currentUser]);

  const sentInquiries = useMemo(() => {
    if (!currentUser) return [];
    return saleInquiries.filter((inq) => inq.buyerId === currentUser.id);
  }, [saleInquiries, currentUser]);

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory(saleCategories[0]?.id || 'electronics');
    setCondition('like_new');
    setPrice('');
    setNegotiable(true);
    setProvince(currentUser?.province || 'Madhesh Province');
    setDistrict(currentUser?.district || 'Parsa');
    setCity(currentUser?.city || 'Birgunj');
    setNeighborhood('');
    setDescription('');
    setImages([]);
    setContactOption('phone_message');
    setContactPhone(currentUser?.phone || '');
    setContactEmail(currentUser?.email || '');
    setContactNote('');
    setFormError(null);
  };

  const populateEditForm = (item: SaleListing) => {
    setEditingId(item.id);
    setTitle(item.title);
    setCategory(item.category);
    setCondition(item.condition);
    setPrice(String(item.price));
    setNegotiable(Boolean(item.negotiable));
    const dist = item.district || 'Parsa';
    setDistrict(dist);
    setProvince(item.province || findProvinceForDistrict(dist));
    setCity(item.city);
    setNeighborhood(item.neighborhood || '');
    setDescription(item.description);
    setImages(item.images);
    setContactOption(item.contactOption);
    setContactPhone(item.contactPhone || currentUser?.phone || '');
    setContactEmail(item.contactEmail || currentUser?.email || '');
    setContactNote(item.contactNote || '');
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setFormError(null);
    setUploadingPhotos(true);
    try {
      const urls = await uploadRealProductImages(files);
      if (urls.length > 0) {
        setImages((prev) => [...prev, ...urls].slice(0, 8));
      } else {
        setFormError('Could not process selected photo(s).');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to upload photos.');
    } finally {
      setUploadingPhotos(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!currentUser) {
      onRequireAuth();
      return;
    }

    if (title.trim().length < 3) {
      setFormError('Product name must be at least 3 characters.');
      return;
    }
    if (images.length === 0) {
      setFormError('Please upload at least one real photo of the product.');
      return;
    }
    const numericPrice = Math.round(Number(price));
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setFormError('Please enter a valid selling price in NPR.');
      return;
    }
    if (description.trim().length < 5) {
      setFormError('Please provide a clear description (at least 5 characters).');
      return;
    }
    if (
      (contactOption === 'phone_message' || contactOption === 'phone_only') &&
      contactPhone.trim().length < 6
    ) {
      setFormError('Please provide your contact phone number for buyers.');
      return;
    }

    setSubmitting(true);
    try {
      const payload: CreateSaleListingInput = {
        title: title.trim(),
        category,
        condition,
        price: numericPrice,
        negotiable,
        province,
        district,
        city: city.trim() || district,
        neighborhood: neighborhood.trim() || city.trim() || district,
        description: description.trim(),
        images,
        contactOption,
        contactPhone: contactPhone.trim() || undefined,
        contactEmail: contactEmail.trim() || currentUser.email,
        contactNote: contactNote.trim() || undefined,
      };

      if (editingId) {
        await onUpdateSaleListing(editingId, payload);
      } else {
        await onCreateSaleListing(payload);
      }
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save sale listing.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSendReply = async (inquiryId: string) => {
    const text = (replyDrafts[inquiryId] ?? '').trim();
    if (text.length < 2) return;
    setReplyingId(inquiryId);
    try {
      await onReplyInquiry(inquiryId, text);
      setReplyDrafts((prev) => ({ ...prev, [inquiryId]: '' }));
    } finally {
      setReplyingId(null);
    }
  };

  if (!currentUser) {
    return (
      <section className="rounded-3xl border border-slate-200 bg-slate-50 p-8 sm:p-12 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-rose-600 flex items-center justify-center mx-auto shadow-sm">
          <ShieldCheck className="w-7 h-7" />
        </div>
        <h2 className="text-2xl font-bold text-slate-950">
          Sign in to sell products on RentAnything
        </h2>
        <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
          Only real registered, email-verified RentAnything users can publish products for sale, upload real item photos, and communicate with buyers.
        </p>
        <div>
          <button
            type="button"
            onClick={onRequireAuth}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
          >
            Sign In or Register to Sell
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Selling Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 sm:p-7 shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-xl font-bold text-slate-950">
                {editingId ? 'Edit product for sale' : 'Post a product for sale'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Your product goes live in the Buy section only after you press Publish.
              </p>
            </div>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Cancel edit
              </button>
            )}
          </div>

          {/* 1. Product Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Product name *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Sony A7 III Mirrorless Camera Body or Honda Shine 125"
              className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* 2. Category & Condition */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              >
                {saleCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Product condition *
              </label>
              <select
                value={condition}
                onChange={(e) => setCondition(e.target.value as SaleCondition)}
                className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3 text-sm text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
              >
                {SALE_CONDITIONS.map((cond) => (
                  <option key={cond.id} value={cond.id}>
                    {cond.label} — {cond.hint}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* 3. Selling Price */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Selling price (NPR) *
              </label>
              <input
                type="number"
                required
                min={1}
                step={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 45000"
                className="w-full min-h-[46px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <label className="min-h-[46px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center gap-2.5 text-sm font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={negotiable}
                onChange={(e) => setNegotiable(e.target.checked)}
                className="w-4 h-4 accent-rose-600"
              />
              <span>Price is negotiable</span>
            </label>
          </div>

          {/* 4. Product Photos */}
          <div className="space-y-2.5">
            <label className="block text-xs font-semibold text-slate-700">
              Product photos * (up to 8 real photos)
            </label>
            <div className="flex flex-wrap gap-2.5">
              <label className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4 text-rose-600" />
                <span>{uploadingPhotos ? 'Uploading...' : 'Upload from gallery'}</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={uploadingPhotos}
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
              <label className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                <Camera className="w-4 h-4 text-rose-600" />
                <span>Take photo</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  disabled={uploadingPhotos}
                  onChange={handlePhotoUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {images.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3 pt-1">
                {images.map((imgUrl, idx) => (
                  <div
                    key={idx}
                    className="relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                  >
                    <img
                      src={imgUrl}
                      alt={`Product photo ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                    {idx === 0 && (
                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-[10px] font-semibold text-white">
                        Cover
                      </span>
                    )}
                    {idx !== 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setImages((prev) => [
                            prev[idx],
                            ...prev.filter((_, i) => i !== idx),
                          ])
                        }
                        className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-white/90 text-[10px] font-semibold text-slate-800 cursor-pointer"
                      >
                        Set cover
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 5. Description */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Description *
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include brand/model, age, usage history, accessories included, and reason for selling..."
              className="w-full rounded-xl border border-slate-300 p-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          {/* 6. Location (Province, District, City, Neighborhood) */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-700">
              Location in Nepal *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={province}
                onChange={(e) => {
                  const nextProv = e.target.value;
                  setProvince(nextProv);
                  const provObj = NEPAL_PROVINCES.find((p) => p.name === nextProv);
                  if (provObj && provObj.districts.length > 0) {
                    const nextDist = provObj.districts[0];
                    setDistrict(nextDist);
                    setCity(getCitiesForDistrict(nextDist)[0] || nextDist);
                  }
                }}
                aria-label="Province"
                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
              >
                {NEPAL_PROVINCES.map((p) => (
                  <option key={p.name} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>

              <select
                value={district}
                onChange={(e) => {
                  const nextDist = e.target.value;
                  setDistrict(nextDist);
                  setProvince(findProvinceForDistrict(nextDist));
                  setCity(getCitiesForDistrict(nextDist)[0] || nextDist);
                }}
                aria-label="District"
                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
              >
                {provinceDistricts.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>

              <select
                value={districtCities.includes(city) ? city : districtCities[0] || city}
                onChange={(e) => setCity(e.target.value)}
                aria-label="City"
                className="min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
              >
                {districtCities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              value={neighborhood}
              onChange={(e) => setNeighborhood(e.target.value)}
              placeholder="Area / Neighborhood / Landmark (e.g. Adarshanagar, Ghantaghar)"
              className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
            />
          </div>

          {/* 7. Contact Seller Option */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <label className="block text-xs font-semibold text-slate-700">
              How should buyers contact you? *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {SALE_CONTACT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setContactOption(opt.id)}
                  className={`min-h-[54px] p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                    contactOption === opt.id
                      ? 'border-rose-600 bg-rose-50/70'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">{opt.label}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                    {opt.description}
                  </div>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(contactOption === 'phone_message' || contactOption === 'phone_only') && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Contact phone / WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+977-98..."
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              )}

              {contactOption === 'email_message' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Contact email *
                  </label>
                  <input
                    type="email"
                    required
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Contact / Pickup note (optional)
                </label>
                <input
                  type="text"
                  value={contactNote}
                  onChange={(e) => setContactNote(e.target.value)}
                  placeholder="e.g. Call 9 AM - 7 PM, inspect in Birgunj"
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm"
                />
              </div>
            </div>
          </div>

          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {formError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || uploadingPhotos}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {submitting
                ? 'Saving...'
                : editingId
                ? 'Save Changes'
                : 'Publish Product for Sale'}
            </span>
          </button>
        </form>

        {/* Right Column: My Sale Listings + Inquiries */}
        <div className="lg:col-span-5 space-y-6">
          {/* Seller's Own Listings */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
                  <Package className="w-4 h-4 text-rose-600" />
                  <span>My Sale Listings ({myListings.length})</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  You can edit, update status, or delete your own items anytime.
                </p>
              </div>
            </div>

            {myListings.length === 0 ? (
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-5 text-center text-xs text-slate-500">
                You haven&apos;t posted any products for sale yet. Complete the form to publish your first item.
              </div>
            ) : (
              <div className="space-y-3">
                {myListings.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 p-3 space-y-3"
                  >
                    <div className="flex gap-3">
                      <div className="w-20 h-16 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                        <RentalMedia
                          src={item.images[0]}
                          alt={item.title}
                          category={item.category}
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 truncate">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-500 truncate">
                          {getCategoryLabel(item.category, categories)} ·{' '}
                          {getSaleConditionLabel(item.condition)} · {item.city}
                        </p>
                        <div className="mt-1 flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-950 font-mono tabular-nums">
                            {formatNPR(item.price)}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {getSaleContactLabel(item.contactOption)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <select
                        value={item.status}
                        aria-label="Sale status"
                        onChange={(e) =>
                          onUpdateSaleListing(item.id, {
                            status: e.target.value as SaleListingStatus,
                          })
                        }
                        className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-semibold bg-white"
                      >
                        <option value="available">Available</option>
                        <option value="reserved">Reserved</option>
                        <option value="sold">Sold</option>
                      </select>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenSaleListing(item)}
                          className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => populateEditForm(item)}
                          className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        {confirmDeleteId === item.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteSaleListing(item.id);
                                setConfirmDeleteId(null);
                                if (editingId === item.id) resetForm();
                              }}
                              className="min-h-[38px] px-2.5 rounded-lg bg-rose-600 text-white text-xs font-semibold cursor-pointer"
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
                            aria-label={`Delete ${item.title}`}
                            className="min-h-[38px] px-2.5 rounded-lg border border-rose-200 text-xs font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Buyer Inquiries Received */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-950 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-rose-600" />
              <span>Buyer Messages Received ({receivedInquiries.length})</span>
            </h3>

            {receivedInquiries.length === 0 ? (
              <p className="text-xs text-slate-500">
                Messages from interested buyers will appear here.
              </p>
            ) : (
              <div className="space-y-3">
                {receivedInquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">{inq.buyerName}</span>
                      <span className="text-slate-400">{inq.createdAt}</span>
                    </div>
                    <p className="text-[11px] font-medium text-rose-700 truncate">
                      Item: {inq.listingTitle}
                    </p>
                    <p className="text-slate-700 leading-relaxed">{inq.message}</p>
                    {inq.buyerPhone && (
                      <p className="text-[11px] text-slate-600 font-mono">
                        Buyer phone: {inq.buyerPhone}
                      </p>
                    )}

                    {inq.sellerReply ? (
                      <div className="pt-2 border-t border-slate-200 text-emerald-800 flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>
                          <strong>Your reply:</strong> {inq.sellerReply}
                        </span>
                      </div>
                    ) : (
                      <div className="pt-2 flex gap-2">
                        <input
                          type="text"
                          value={replyDrafts[inq.id] ?? ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))
                          }
                          placeholder="Write a reply to buyer..."
                          className="flex-1 min-h-[38px] rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                        />
                        <button
                          type="button"
                          disabled={replyingId === inq.id}
                          onClick={() => handleSendReply(inq.id)}
                          className="min-h-[38px] px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Reply</span>
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {sentInquiries.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-xs font-semibold text-slate-700">
                  Inquiries you sent ({sentInquiries.length})
                </p>
                {sentInquiries.map((inq) => (
                  <div
                    key={inq.id}
                    className="rounded-xl border border-slate-200 p-3 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-medium text-slate-900">
                      <span className="truncate">{inq.listingTitle}</span>
                      <span className="text-slate-400 shrink-0">{inq.createdAt}</span>
                    </div>
                    <p className="text-slate-600">{inq.message}</p>
                    {inq.sellerReply && (
                      <p className="text-emerald-700 font-medium">
                        Seller replied: {inq.sellerReply}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

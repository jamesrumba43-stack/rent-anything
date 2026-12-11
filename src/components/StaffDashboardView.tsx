import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardList,
  FileCheck,
  ImagePlus,
  Lock,
  Pause,
  Pencil,
  Play,
  Plus,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ALL_NEPAL_DISTRICTS,
  findProvinceForDistrict,
  getCitiesForDistrict,
} from '../data/nepalGeography';
import {
  CATEGORIES,
  formatNPR,
  getCategoryShortLabel,
} from '../services/config';
import { uploadRealProductImages } from '../services/imageUpload';
import { listingService, UpdateListingInput } from '../services/listingService';
import {
  obfuscatePublicCoordinates,
  resolveApproximateCoordinates,
} from '../services/locationService';
import { ownerAndStaffService } from '../services/ownerAndStaffService';
import {
  AvailabilityStatus,
  CategoryId,
  CategoryMeta,
  RentalItem,
  StaffActivityLog,
  User,
} from '../types/marketplace';
import { RentalMedia } from './RentalMedia';
import { SellerLocationPicker } from './SellerLocationPicker';

interface StaffDashboardViewProps {
  currentUser: User | null;
  users: User[];
  listings: RentalItem[];
  categories: CategoryMeta[];
  staffActivityLogs: StaffActivityLog[];
  onRefreshState: () => Promise<void>;
  onOpenListing: (listingId: string) => void;
  onReturnExplore: () => void;
  onNotify: (msg: string) => void;
}

type StaffTab = 'register_business' | 'upload_listing' | 'assigned' | 'activity';

export const StaffDashboardView: React.FC<StaffDashboardViewProps> = ({
  currentUser,
  users,
  listings,
  categories,
  staffActivityLogs,
  onRefreshState,
  onOpenListing,
  onReturnExplore,
  onNotify,
}) => {
  const perms = currentUser?.staffPermissions ?? {
    canRegisterBusinesses: false,
    canAddOwners: false,
    canUploadOnBehalf: false,
    canManageAssignedListings: false,
    canViewAssignedContacts: false,
  };
  const isAdmin = currentUser?.role === 'admin';
  const canRegister = isAdmin || perms.canRegisterBusinesses || perms.canAddOwners;
  const canUpload = isAdmin || perms.canUploadOnBehalf;
  const canManageListings = isAdmin || perms.canManageAssignedListings;
  const canViewContacts = isAdmin || perms.canViewAssignedContacts;

  const [activeTab, setActiveTab] = useState<StaffTab>(
    canRegister ? 'register_business' : canUpload ? 'upload_listing' : 'assigned'
  );

  const activeCategories = useMemo(
    () => (categories.length > 0 ? categories : CATEGORIES).filter((c) => c.active !== false),
    [categories]
  );

  // Assigned owners visible to this staff member
  const assignedOwners = useMemo(() => {
    if (!currentUser) return [];
    const assignedSet = new Set(currentUser.assignedOwnerIds ?? []);
    return users.filter(
      (u) =>
        isAdmin
          ? u.role === 'owner'
          : assignedSet.has(u.id) || u.assignedByStaffId === currentUser.id
    );
  }, [users, currentUser, isAdmin]);

  const assignedListings = useMemo(() => {
    if (!currentUser) return [];
    const ownerIds = new Set(assignedOwners.map((o) => o.id));
    return listings.filter(
      (l) =>
        l.approvalStatus !== 'removed' &&
        (isAdmin ||
          l.createdByUserId === currentUser.id ||
          ownerIds.has(l.ownerId))
    );
  }, [listings, assignedOwners, currentUser, isAdmin]);

  // Register Business / Owner form state
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [accountType, setAccountType] = useState<'business' | 'individual'>('business');
  const [businessName, setBusinessName] = useState('');
  const [regNumber, setRegNumber] = useState('');
  const [idNumber, setIdNumber] = useState('');
  const [idDocUrl, setIdDocUrl] = useState('');
  const [bizDocUrl, setBizDocUrl] = useState('');
  const [bizDistrict, setBizDistrict] = useState('Parsa');
  const [bizCity, setBizCity] = useState('Birgunj');
  const [bizAddress, setBizAddress] = useState('');
  const [bizPermissionConfirmed, setBizPermissionConfirmed] = useState(false);
  const [bizSubmitting, setBizSubmitting] = useState(false);
  const [bizError, setBizError] = useState<string | null>(null);

  // Upload / Edit listing on behalf form state
  const [editingListingId, setEditingListingId] = useState<string | null>(null);
  const [selectedOwnerId, setSelectedOwnerId] = useState('');
  const [uploadPermConfirmed, setUploadPermConfirmed] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<CategoryId>(activeCategories[0]?.id ?? 'motorcycles');
  const [country, setCountry] = useState('Nepal');
  const [district, setDistrict] = useState('Parsa');
  const [city, setCity] = useState('Birgunj');
  const [neighborhood, setNeighborhood] = useState('');
  const [latitude, setLatitude] = useState<number | undefined>(27.0104);
  const [longitude, setLongitude] = useState<number | undefined>(84.8777);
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
  const [isSavingListing, setIsSavingListing] = useState(false);
  const [listingError, setListingError] = useState<string | null>(null);

  if (currentUser?.role !== 'staff' && currentUser?.role !== 'admin') {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold text-slate-950">Staff Console Access Required</h1>
        <p className="text-sm text-slate-600">
          This workspace is reserved for authorized RentAnything team &amp; staff members assigned by an administrator.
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

  const handleRegisterBusiness = async (e: React.FormEvent) => {
    e.preventDefault();
    setBizError(null);
    if (!bizPermissionConfirmed) {
      setBizError(
        'Owner consent confirmation is mandatory before registering an owner or rental shop.'
      );
      return;
    }
    setBizSubmitting(true);
    try {
      const created = await ownerAndStaffService.registerBusinessAsStaff({
        ownerName: ownerName.trim(),
        email: ownerEmail.trim(),
        phone: ownerPhone.trim(),
        accountType,
        businessName: accountType === 'business' ? businessName.trim() : undefined,
        registrationNumber: regNumber.trim() || undefined,
        idNumber: idNumber.trim() || undefined,
        idDocumentUrl: idDocUrl || undefined,
        businessDocumentUrl: bizDocUrl || undefined,
        businessAddress: bizAddress.trim(),
        province: findProvinceForDistrict(bizDistrict),
        district: bizDistrict,
        city: bizCity.trim() || bizDistrict,
        ownerPermissionConfirmed: true,
      });
      await onRefreshState();
      setSelectedOwnerId(created.id);
      setOwnerName('');
      setOwnerEmail('');
      setOwnerPhone('');
      setBusinessName('');
      setRegNumber('');
      setIdNumber('');
      setIdDocUrl('');
      setBizDocUrl('');
      setBizAddress('');
      setBizPermissionConfirmed(false);
      onNotify(
        `${created.ownerVerification?.businessName || created.name} registered & queued for admin verification.`
      );
    } catch (err) {
      setBizError(err instanceof Error ? err.message : 'Unable to register owner/business.');
    } finally {
      setBizSubmitting(false);
    }
  };

  const handleSubmitOnBehalf = async (e: React.FormEvent) => {
    e.preventDefault();
    setListingError(null);

    if (!editingListingId && !selectedOwnerId) {
      setListingError('Select the registered owner account you are uploading for.');
      return;
    }
    if (!editingListingId && !uploadPermConfirmed) {
      setListingError('You must confirm explicit owner permission to upload on their behalf.');
      return;
    }
    if (!title.trim() || !description.trim() || images.length === 0) {
      setListingError('Title, description, and at least one real product photo are required.');
      return;
    }

    setIsSavingListing(true);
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
            editingListingId || `${selectedOwnerId}-${title.trim()}`
          )
        : rawCoords;

      if (editingListingId) {
        const updates: UpdateListingInput = {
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
        };
        await listingService.updateListing(editingListingId, updates);
        onNotify('Assigned listing updated.');
      } else {
        await listingService.createListing({
          ownerId: selectedOwnerId,
          ownerPermissionConfirmed: true,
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
        onNotify('Listing uploaded on behalf of owner (pending Admin approval).');
      }

      await onRefreshState();
      setEditingListingId(null);
      setTitle('');
      setCountry('Nepal');
      setNeighborhood('');
      setLatitude(27.0104);
      setLongitude(84.8777);
      setIsApproximateLocation(true);
      setPickupAreaLabel('');
      setCoordsEdited(false);
      setDescription('');
      setSpecsRaw('');
      setIncludedRaw('');
      setImages([]);
      setUploadPermConfirmed(false);
      setActiveTab('assigned');
    } catch (err) {
      setListingError(err instanceof Error ? err.message : 'Unable to save listing.');
    } finally {
      setIsSavingListing(false);
    }
  };

  const startEditAssigned = (item: RentalItem) => {
    const fallbackCoords = resolveApproximateCoordinates(item.city, item.district, item.province);
    setEditingListingId(item.id);
    setSelectedOwnerId(item.ownerId);
    setTitle(item.title);
    setCategory(item.category);
    setCountry(item.country || 'Nepal');
    setDistrict(item.district ?? 'Parsa');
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
    setListingError(null);
    setActiveTab('upload_listing');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-16 space-y-8">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Briefcase className="w-6 h-6 text-rose-600" />
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-950">Staff Operations Console</h1>
        </div>
        <p className="text-sm text-slate-500 mt-1">
          Onboard verified rental shops &amp; owners with documented permission, upload products on their behalf, and track assigned accounts.
        </p>
      </div>

      {/* Permissions & Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Assigned Owners / Shops</div>
          <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
            {assignedOwners.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Managed Listings</div>
          <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
            {assignedListings.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Logged Actions</div>
          <div className="mt-1 text-2xl font-bold text-slate-950 font-mono tabular-nums">
            {staffActivityLogs.length}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Active Permissions</div>
          <div className="mt-1 text-xs font-medium text-slate-700 leading-snug">
            {[
              canRegister && 'Register Shops/Owners',
              canUpload && 'Upload Listings',
              canManageListings && 'Manage Assigned',
              canViewContacts && 'View Contacts',
            ]
              .filter(Boolean)
              .join(' · ') || 'View Only'}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar w-full sm:w-fit">
        {canRegister && (
          <button
            type="button"
            onClick={() => setActiveTab('register_business')}
            className={`min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === 'register_business'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register Business / Owner
          </button>
        )}
        {(canUpload || editingListingId) && (
          <button
            type="button"
            onClick={() => setActiveTab('upload_listing')}
            className={`min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
              activeTab === 'upload_listing'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {editingListingId ? 'Edit Assigned Listing' : 'Upload on Behalf'}
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('assigned')}
          className={`min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            activeTab === 'assigned'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Assigned Shops &amp; Listings ({assignedListings.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('activity')}
          className={`min-h-[40px] px-4 py-1.5 text-xs sm:text-sm font-medium rounded-lg whitespace-nowrap cursor-pointer ${
            activeTab === 'activity'
              ? 'bg-white text-slate-900 shadow-sm'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Activity Log ({staffActivityLogs.length})
        </button>
      </div>

      {/* Tab 1: Register Business or Individual Owner */}
      {activeTab === 'register_business' && canRegister && (
        <form
          onSubmit={handleRegisterBusiness}
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 max-w-3xl space-y-5"
        >
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-rose-600" />
            <h2 className="text-xl font-bold text-slate-950">
              Register Rental Business or Owner Account
            </h2>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {(
              [
                { id: 'business', title: 'Rental Business / Shop' },
                { id: 'individual', title: 'Individual Owner' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setAccountType(opt.id)}
                className={`p-3 rounded-xl border text-left text-xs sm:text-sm font-semibold cursor-pointer ${
                  accountType === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-800'
                }`}
              >
                {opt.title}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner full name</label>
              <input
                type="text"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Owner email</label>
              <input
                type="email"
                required
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact phone</label>
              <input
                type="text"
                required
                value={ownerPhone}
                onChange={(e) => setOwnerPhone(e.target.value)}
                placeholder="+977 98..."
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            {accountType === 'business' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Business / Shop Name
                  </label>
                  <input
                    type="text"
                    required
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    PAN / VAT / Reg No.
                  </label>
                  <input
                    type="text"
                    value={regNumber}
                    onChange={(e) => setRegNumber(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Owner ID Number
              </label>
              <input
                type="text"
                value={idNumber}
                onChange={(e) => setIdNumber(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">District</label>
              <select
                value={bizDistrict}
                onChange={(e) => {
                  const next = e.target.value;
                  setBizDistrict(next);
                  setBizCity(getCitiesForDistrict(next)[0] || next);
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
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={bizCity}
                onChange={(e) => setBizCity(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Shop / Pickup Address
              </label>
              <input
                type="text"
                required
                value={bizAddress}
                onChange={(e) => setBizAddress(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 flex items-center gap-2 cursor-pointer">
              <FileCheck className="w-4 h-4 text-rose-600" />
              <span>{idDocUrl ? 'Owner ID Uploaded' : 'Upload Owner ID Photo'}</span>
              <input
                type="file"
                accept="image/*"
                onChange={async (e) => {
                  const files = e.target.files;
                  if (files && files.length > 0) {
                    const urls = await uploadRealProductImages(files);
                    if (urls[0]) setIdDocUrl(urls[0]);
                  }
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>
            {accountType === 'business' && (
              <label className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-800 flex items-center gap-2 cursor-pointer">
                <Building2 className="w-4 h-4 text-rose-600" />
                <span>{bizDocUrl ? 'Shop Certificate Uploaded' : 'Upload Business Certificate'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const files = e.target.files;
                    if (files && files.length > 0) {
                      const urls = await uploadRealProductImages(files);
                      if (urls[0]) setBizDocUrl(urls[0]);
                    }
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={bizPermissionConfirmed}
              onChange={(e) => setBizPermissionConfirmed(e.target.checked)}
              className="mt-0.5 rounded border-slate-300 text-rose-600"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              I confirm that the business / property owner has given explicit consent to register their rental account on RentAnything and verify their business contact details.
            </span>
          </label>

          {bizError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {bizError}
            </div>
          )}

          <button
            type="submit"
            disabled={bizSubmitting}
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 cursor-pointer"
          >
            {bizSubmitting ? 'Registering...' : 'Register Business / Owner'}
          </button>
        </form>
      )}

      {/* Tab 2: Upload Listing on Behalf */}
      {activeTab === 'upload_listing' && (canUpload || editingListingId) && (
        <form
          onSubmit={handleSubmitOnBehalf}
          className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 max-w-3xl space-y-5"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-950">
              {editingListingId
                ? 'Edit Assigned Product Listing'
                : 'Upload Rental Product on Behalf of Owner'}
            </h2>
            {editingListingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingListingId(null);
                  setActiveTab('assigned');
                }}
                className="min-h-[36px] px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 cursor-pointer"
              >
                Cancel
              </button>
            )}
          </div>

          {!editingListingId && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Assigned Owner / Rental Business
              </label>
              <select
                required
                value={selectedOwnerId}
                onChange={(e) => setSelectedOwnerId(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
              >
                <option value="">Select an assigned owner...</option>
                {assignedOwners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.ownerVerification?.businessName
                      ? `${o.ownerVerification.businessName} (${o.name})`
                      : o.name}{' '}
                    — {o.city}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Product Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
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
              listingSeed={editingListingId || `${selectedOwnerId}-${title.trim()}`}
            />

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Daily (NPR)</label>
              <input
                type="number"
                min={100}
                required
                value={dailyPrice}
                onChange={(e) => setDailyPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Weekly (NPR)</label>
              <input
                type="number"
                min={500}
                required
                value={weeklyPrice}
                onChange={(e) => setWeeklyPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Monthly (NPR)</label>
              <input
                type="number"
                min={1000}
                required
                value={monthlyPrice}
                onChange={(e) => setMonthlyPrice(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Deposit (NPR)</label>
              <input
                type="number"
                min={0}
                required
                value={deposit}
                onChange={(e) => setDeposit(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
              <textarea
                rows={3}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-3.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Specs (comma-separated)
              </label>
              <input
                type="text"
                value={specsRaw}
                onChange={(e) => setSpecsRaw(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Included Items (comma-separated)
              </label>
              <input
                type="text"
                value={includedRaw}
                onChange={(e) => setIncludedRaw(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <label className="min-h-[42px] px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
              <ImagePlus className="w-4 h-4 text-rose-600" />
              <span>{isUploading ? 'Uploading...' : `Upload Product Photos (${images.length})`}</span>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={isUploading}
                onChange={async (e) => {
                  const files = e.target.files;
                  if (!files || files.length === 0) return;
                  setIsUploading(true);
                  const urls = await uploadRealProductImages(files);
                  if (urls.length > 0) setImages((prev) => [...prev, ...urls]);
                  setIsUploading(false);
                  e.target.value = '';
                }}
                className="sr-only"
              />
            </label>

            {images.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                {images.map((img, i) => (
                  <div
                    key={i}
                    className="relative aspect-[4/3] rounded-xl overflow-hidden border border-slate-200"
                  >
                    <RentalMedia src={img} alt={`Photo ${i + 1}`} category={category} />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                      className="absolute top-1 right-1 w-6 h-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {!editingListingId && (
            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={uploadPermConfirmed}
                onChange={(e) => setUploadPermConfirmed(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-rose-600"
              />
              <span className="text-xs text-slate-700 leading-relaxed">
                I confirm the owner approved these exact product photos, NPR rental rates, and publishing terms.
              </span>
            </label>
          )}

          {listingError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {listingError}
            </div>
          )}

          <button
            type="submit"
            disabled={isSavingListing || isUploading}
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 disabled:bg-slate-300 inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>
              {isSavingListing
                ? 'Saving...'
                : editingListingId
                ? 'Save Listing Updates'
                : 'Publish Listing on Behalf'}
            </span>
          </button>
        </form>
      )}

      {/* Tab 3: Assigned Businesses & Listings */}
      {activeTab === 'assigned' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-base font-bold text-slate-950">
              Assigned Owners &amp; Rental Shops ({assignedOwners.length})
            </h2>
            {assignedOwners.length === 0 ? (
              <p className="text-xs text-slate-500">No owners assigned to your account yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {assignedOwners.map((owner) => (
                  <div
                    key={owner.id}
                    className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">
                        {owner.ownerVerification?.businessName || owner.name}
                      </span>
                      {owner.verifiedOwner && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      )}
                    </div>
                    <div className="text-slate-600">
                      Owner: {owner.name} · {owner.city}
                      {owner.district ? `, ${owner.district}` : ''}
                    </div>
                    {canViewContacts ? (
                      <div className="text-slate-700 font-mono">
                        {owner.phone || owner.ownerVerification?.businessPhone || 'No phone'} ·{' '}
                        {owner.email || 'Contact shared'}
                      </div>
                    ) : (
                      <div className="text-slate-400 italic">
                        Contact details hidden (permission disabled)
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-950">
              Assigned Product Listings ({assignedListings.length})
            </h2>
            {assignedListings.length === 0 ? (
              <p className="text-xs text-slate-500">No listings uploaded or assigned yet.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {assignedListings.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200 p-4 flex gap-3.5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenListing(item.id)}
                      className="w-28 aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 shrink-0 cursor-pointer"
                    >
                      <RentalMedia src={item.images[0]} alt={item.title} category={item.category} />
                    </button>
                    <div className="flex-1 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          {item.city} · {getCategoryShortLabel(item.category, categories)}
                        </span>
                        <span className="capitalize font-semibold text-slate-700">
                          {item.approvalStatus}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-950 line-clamp-1">
                        {item.title}
                      </h3>
                      <div className="text-xs font-mono font-bold text-slate-900">
                        {formatNPR(item.pricing.daily)} / day
                      </div>
                      {canManageListings && (
                        <div className="flex flex-wrap items-center gap-2 pt-1.5">
                          <button
                            type="button"
                            onClick={() => startEditAssigned(item)}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await listingService.updateAvailability(
                                item.id,
                                item.availability === 'paused' ? 'available' : 'paused'
                              );
                              await onRefreshState();
                              onNotify('Listing availability updated.');
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            {item.availability === 'paused' ? (
                              <>
                                <Play className="w-3 h-3 text-emerald-700" />
                                <span>Resume</span>
                              </>
                            ) : (
                              <>
                                <Pause className="w-3 h-3 text-amber-700" />
                                <span>Pause</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await listingService.deleteListing(item.id);
                              await onRefreshState();
                              onNotify('Listing removed.');
                            }}
                            className="px-2.5 py-1 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Staff Activity Log */}
      {activeTab === 'activity' && (
        <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex items-center gap-2">
            <ClipboardList className="w-4 h-4 text-rose-600" />
            <h2 className="text-sm font-bold text-slate-950">Staff Activity Log</h2>
          </div>
          {staffActivityLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No staff actions logged yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Action</th>
                    <th className="py-3 px-4 font-medium">Target</th>
                    <th className="py-3 px-4 font-medium">Owner</th>
                    <th className="py-3 px-4 font-medium">Owner Consent</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {staffActivityLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-3 px-4 font-mono text-slate-500">{log.createdAt}</td>
                      <td className="py-3 px-4 capitalize font-semibold text-slate-800">
                        {log.action.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{log.targetLabel}</td>
                      <td className="py-3 px-4 text-slate-600">{log.ownerName ?? '—'}</td>
                      <td className="py-3 px-4">
                        {log.ownerPermissionConfirmed ? (
                          <span className="text-emerald-700 font-semibold">Confirmed</span>
                        ) : (
                          <span className="text-slate-400">N/A</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

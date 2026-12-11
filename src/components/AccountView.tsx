import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Camera,
  CheckCircle2,
  Lock,
  LogOut,
  Shield,
  ShieldCheck,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {
  ALL_NEPAL_DISTRICTS,
  findProvinceForDistrict,
  getCitiesForDistrict,
} from '../data/nepalGeography';
import { uploadUserProfilePicture } from '../services/profileImageService';
import { Booking, RentalItem, User } from '../types/marketplace';
import { BrandLogo } from './BrandLogo';
import { SecuritySettingsPanel } from './SecuritySettingsPanel';
import { UserAvatar } from './UserAvatar';

interface AccountViewProps {
  currentUser: User | null;
  bookings: Booking[];
  listings: RentalItem[];
  onUpdateProfile: (
    updates: Partial<
      Pick<User, 'name' | 'phone' | 'province' | 'district' | 'city' | 'bio' | 'avatarUrl'>
    >
  ) => Promise<void> | void;
  onSignOut: () => void;
  onSecureLogout?: () => Promise<void> | void;
  onRefreshSession?: () => Promise<void> | void;
  onNotify?: (msg: string) => void;
  onOpenAuth: () => void;
  onNavigateAdmin: () => void;
  onNavigateStaff: () => void;
  onNavigateOwner: () => void;
  onNavigateBookings: () => void;
}

export const AccountView: React.FC<AccountViewProps> = ({
  currentUser,
  bookings,
  listings,
  onUpdateProfile,
  onSignOut,
  onSecureLogout,
  onRefreshSession,
  onNotify,
  onOpenAuth,
  onNavigateAdmin,
  onNavigateStaff,
  onNavigateOwner,
  onNavigateBookings,
}) => {
  const [activeTab, setActiveTab] = useState<'profile' | 'security'>('profile');
  const [name, setName] = useState(currentUser?.name ?? '');
  const [phone, setPhone] = useState(currentUser?.phone ?? '');
  const [district, setDistrict] = useState(currentUser?.district ?? 'Parsa');
  const [city, setCity] = useState(currentUser?.city ?? 'Birgunj');
  const [bio, setBio] = useState(currentUser?.bio ?? '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  React.useEffect(() => {
    setName(currentUser?.name ?? '');
    setPhone(currentUser?.phone ?? '');
    setDistrict(currentUser?.district ?? 'Parsa');
    setCity(currentUser?.city ?? 'Birgunj');
    setBio(currentUser?.bio ?? '');
  }, [currentUser]);

  const myRentalsCount = useMemo(
    () => (currentUser ? bookings.filter((b) => b.renterId === currentUser.id).length : 0),
    [bookings, currentUser]
  );

  const myListingsCount = useMemo(
    () => (currentUser ? listings.filter((l) => l.ownerId === currentUser.id).length : 0),
    [listings, currentUser]
  );

  const citySuggestions = useMemo(() => getCitiesForDistrict(district), [district]);

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !currentUser) return;

    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      const uploaded = await uploadUserProfilePicture(currentUser.id, file);
      await onUpdateProfile({ avatarUrl: uploaded.url });
    } catch (err) {
      setAvatarError(
        err instanceof Error
          ? err.message
          : 'Unable to upload profile picture. Please use JPG, JPEG, or PNG.'
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!currentUser || !currentUser.avatarUrl) return;
    setAvatarError(null);
    setUploadingAvatar(true);
    try {
      await onUpdateProfile({ avatarUrl: '' });
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    onUpdateProfile({
      name: name.trim() || currentUser.name,
      phone: phone.trim() || currentUser.phone,
      province: findProvinceForDistrict(district),
      district,
      city: city.trim() || district,
      bio: bio.trim(),
    });
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-16 space-y-8">
      {!currentUser ? (
        <div className="rounded-3xl border border-slate-200 bg-slate-50 p-8 text-center space-y-4">
          <div className="flex justify-center">
            <BrandLogo size="lg" />
          </div>
          <h1 className="text-2xl font-bold text-slate-950">Welcome to RentAnything</h1>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Sign in or register an account to rent items across Nepal, save favorites, or start earning as a verified owner.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 cursor-pointer"
          >
            Sign in or Register
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Left Profile Card */}
          <div className="md:col-span-4 rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-col items-center text-center">
              <div className="relative">
                <UserAvatar
                  src={currentUser.avatarUrl}
                  name={currentUser.name}
                  size="xl"
                  className="border-2 border-slate-200 shadow-sm"
                />
                <label
                  title="Upload profile picture"
                  className="absolute bottom-0 right-0 w-9 h-9 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer hover:bg-rose-700"
                >
                  <Camera className="w-4 h-4" />
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    disabled={uploadingAvatar}
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <label className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 cursor-pointer">
                  <Camera className="w-3.5 h-3.5 text-rose-600" />
                  <span>
                    {uploadingAvatar
                      ? 'Uploading...'
                      : currentUser.avatarUrl
                      ? 'Change Photo'
                      : 'Upload Profile Picture'}
                  </span>
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                    disabled={uploadingAvatar}
                    onChange={handleAvatarUpload}
                    className="sr-only"
                  />
                </label>
                {currentUser.avatarUrl && (
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={handleRemoveAvatar}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                )}
              </div>

              {avatarError && (
                <p className="mt-2 text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  {avatarError}
                </p>
              )}

              <h2 className="mt-4 text-lg font-bold text-slate-950">{currentUser.name}</h2>
              <p className="text-xs text-slate-500 capitalize">
                {currentUser.role} · {currentUser.city}
                {currentUser.district ? `, ${currentUser.district}` : ''}
              </p>

              <div className="mt-2 flex flex-wrap justify-center gap-2">
                {currentUser.emailVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Email verified</span>
                  </span>
                )}
                {currentUser.verifiedOwner && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verified Owner</span>
                  </span>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 grid grid-cols-2 gap-3 text-center">
              <button
                type="button"
                onClick={onNavigateBookings}
                className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer"
              >
                <div className="text-lg font-bold text-slate-950 font-mono tabular-nums">
                  {myRentalsCount}
                </div>
                <div className="text-xs text-slate-500">Rentals</div>
              </button>
              <button
                type="button"
                onClick={onNavigateOwner}
                className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100 cursor-pointer"
              >
                <div className="text-lg font-bold text-slate-950 font-mono tabular-nums">
                  {myListingsCount}
                </div>
                <div className="text-xs text-slate-500">Listings</div>
              </button>
            </div>

            <div className="space-y-2 pt-2">
              {currentUser.role === 'staff' && (
                <button
                  type="button"
                  onClick={onNavigateStaff}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Briefcase className="w-4 h-4" />
                  <span>Open Staff Console</span>
                </button>
              )}
              {currentUser.role === 'admin' && (
                <button
                  type="button"
                  onClick={onNavigateAdmin}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Shield className="w-4 h-4" />
                  <span>Open Admin Console</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="w-full min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          </div>

          {/* Right Column: Profile Editor or Settings -> Security */}
          <div className="md:col-span-8 space-y-4">
            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'profile'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserIcon className="w-4 h-4" />
                <span>Account &amp; Profile</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`min-h-[42px] rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'security'
                    ? 'bg-white text-slate-950 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Lock className="w-4 h-4 text-rose-600" />
                <span>Settings &rarr; Security</span>
              </button>
            </div>

            {activeTab === 'security' ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
                <SecuritySettingsPanel
                  currentUser={currentUser}
                  onRefreshSession={onRefreshSession ?? (() => {})}
                  onSecureLogout={onSecureLogout ?? onSignOut}
                  onNotify={onNotify ?? (() => {})}
                />
              </div>
            ) : (
              <form
                onSubmit={handleSave}
                className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
              >
                <h1 className="text-xl font-bold text-slate-950">Account &amp; Contact Information</h1>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full name</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Email address
                </label>
                <input
                  type="email"
                  disabled
                  value={currentUser.email}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone number
                </label>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  District (77 Districts)
                </label>
                <select
                  value={district}
                  onChange={(e) => {
                    const nextDist = e.target.value;
                    setDistrict(nextDist);
                    const suggested = getCitiesForDistrict(nextDist);
                    setCity(suggested[0] || nextDist);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3 text-sm bg-white"
                >
                  {ALL_NEPAL_DISTRICTS.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist} ({findProvinceForDistrict(dist).replace(' Province', '')})
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  City / Municipality
                </label>
                <input
                  type="text"
                  list="account-city-suggestions"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-slate-300 px-3.5 text-sm"
                />
                <datalist id="account-city-suggestions">
                  {citySuggestions.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Profile bio
                </label>
                <textarea
                  rows={3}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Introduce yourself to owners and renters..."
                  className="w-full rounded-xl border border-slate-300 p-3.5 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
            >
              Save profile changes
            </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

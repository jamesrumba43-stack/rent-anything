import React, { useMemo, useState } from 'react';
import {
  Bike,
  Camera,
  Car,
  Crosshair,
  Hammer,
  Home,
  Laptop,
  LayoutGrid,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Music,
  Navigation,
  PackageOpen,
  Plus,
  Search,
  ShoppingBag,
  Tag,
  Tractor,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { ALL_NEPAL_DISTRICTS, NEPAL_PROVINCES, findProvinceForDistrict } from '../data/nepalGeography';
import { AppLanguage, TRANSLATIONS } from '../i18n/translations';
import {
  CATEGORIES,
  getCategoryLabel,
  getSaleCategories,
  getSaleConditionLabel,
} from '../services/config';
import { SALE_CONDITIONS } from '../services/defaultCatalog';
import {
  BuyerLocationState,
  calculateDistanceKm,
  NEARBY_DISTANCE_OPTIONS_KM,
  NearbyDistanceKm,
  QUICK_BUYER_LOCATIONS,
  requestCurrentGpsLocation,
  resolveApproximateCoordinates,
  resolveListingCoordinates,
} from '../services/locationService';
import {
  CreateSaleListingInput,
  UpdateSaleListingInput,
} from '../services/saleListingService';
import {
  CategoryId,
  CategoryMeta,
  MarketplaceMode,
  RentalItem,
  SaleCondition,
  SaleInquiry,
  SaleListing,
  User,
} from '../types/marketplace';
import { ProductCard } from './ProductCard';
import { RentalsMapView } from './RentalsMapView';
import { SaleProductCard } from './SaleProductCard';
import { SellView } from './SellView';

interface HomeViewProps {
  marketplaceMode: MarketplaceMode;
  onChangeMode: (mode: MarketplaceMode) => void;
  listings: RentalItem[];
  saleListings: SaleListing[];
  saleInquiries: SaleInquiry[];
  users: User[];
  currentUser: User | null;
  categories?: CategoryMeta[];
  favorites: string[];
  language: AppLanguage;
  buyerLocation: BuyerLocationState | null;
  onChangeBuyerLocation: (loc: BuyerLocationState | null) => void;
  onSelectListing: (item: RentalItem) => void;
  onSelectSaleListing: (item: SaleListing) => void;
  onViewUserProfile: (user: User) => void;
  onToggleFavorite: (listingId: string) => void;
  onNavigateHost: () => void;
  onCreateSaleListing: (input: CreateSaleListingInput) => Promise<void>;
  onUpdateSaleListing: (id: string, updates: UpdateSaleListingInput) => Promise<void>;
  onDeleteSaleListing: (id: string) => Promise<void>;
  onReplySaleInquiry: (inquiryId: string, sellerReply: string) => Promise<void>;
  onRequireAuth: () => void;
}

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  motorcycles: Bike,
  cars: Car,
  apartments: Home,
  cameras: Camera,
  laptops: Laptop,
  'agricultural-equipment': Tractor,
  'construction-equipment': Hammer,
  generators: Zap,
  'event-equipment': Music,
  tools: Wrench,
  electronics: Laptop,
  'furniture-home': Home,
  'fashion-lifestyle': ShoppingBag,
  'sports-musical': Music,
  other: Tag,
};

function matchesLocation(
  item: { city: string; district?: string; province?: string; neighborhood: string },
  selectedProvince: string,
  selectedDistrict: string,
  quickLocation: string
): boolean {
  const city = item.city.toLowerCase();
  const district = (item.district ?? '').toLowerCase();
  const province = (item.province ?? findProvinceForDistrict(item.district ?? '')).toLowerCase();
  const neighborhood = item.neighborhood.toLowerCase();

  if (quickLocation && quickLocation !== 'All Nepal') {
    const target = quickLocation.toLowerCase();
    if (target === 'birgunj, parsa') {
      if (!(city === 'birgunj' || district === 'parsa' || neighborhood.includes('birgunj'))) {
        return false;
      }
    } else if (
      !city.includes(target) &&
      !district.includes(target) &&
      !neighborhood.includes(target)
    ) {
      return false;
    }
  }

  if (selectedProvince !== 'all' && province !== selectedProvince.toLowerCase()) {
    return false;
  }

  if (selectedDistrict !== 'all') {
    const targetDist = selectedDistrict.toLowerCase();
    if (district !== targetDist && !city.includes(targetDist)) {
      return false;
    }
  }

  return true;
}

export const HomeView: React.FC<HomeViewProps> = ({
  marketplaceMode,
  onChangeMode,
  listings,
  saleListings,
  saleInquiries,
  users,
  currentUser,
  categories,
  favorites,
  language,
  buyerLocation,
  onChangeBuyerLocation,
  onSelectListing,
  onSelectSaleListing,
  onViewUserProfile,
  onToggleFavorite,
  onNavigateHost,
  onCreateSaleListing,
  onUpdateSaleListing,
  onDeleteSaleListing,
  onReplySaleInquiry,
  onRequireAuth,
}) => {
  const t = TRANSLATIONS[language];
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProvince, setSelectedProvince] = useState('all');
  const [selectedDistrict, setSelectedDistrict] = useState('all');
  const [quickLocation, setQuickLocation] = useState('All Nepal');
  const [selectedCategory, setSelectedCategory] = useState<CategoryId | 'all'>('all');
  const [selectedCondition, setSelectedCondition] = useState<SaleCondition | 'all'>('all');
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [nearbyRadiusKm, setNearbyRadiusKm] = useState<NearbyDistanceKm | null>(null);
  const [rentViewMode, setRentViewMode] = useState<'list' | 'map'>('list');
  const [requestingGps, setRequestingGps] = useState(false);
  const [gpsFeedback, setGpsFeedback] = useState<string | null>(null);
  const [showManualLocationPicker, setShowManualLocationPicker] = useState(false);
  const [manualCityInput, setManualCityInput] = useState('');

  const activeRentalCategories = useMemo(() => {
    const src = categories && categories.length > 0 ? categories : CATEGORIES;
    return src.filter((c) => c.active !== false);
  }, [categories]);

  const activeSaleCategories = useMemo(
    () => getSaleCategories(categories),
    [categories]
  );

  const availableDistricts = useMemo(() => {
    if (selectedProvince === 'all') return ALL_NEPAL_DISTRICTS;
    return (
      NEPAL_PROVINCES.find((p) => p.name === selectedProvince)?.districts ??
      ALL_NEPAL_DISTRICTS
    );
  }, [selectedProvince]);

  const userMap = useMemo(() => {
    const map = new Map<string, User>();
    users.forEach((u) => map.set(u.id, u));
    return map;
  }, [users]);

  // Only real user-submitted rental listings approved by admin (with valid ownerId)
  const approvedListings = useMemo(
    () =>
      listings.filter(
        (item) => item.approvalStatus === 'approved' && Boolean(item.ownerId)
      ),
    [listings]
  );

  // Only real user-submitted sale listings (strictly separate from rentals)
  const approvedSaleListings = useMemo(
    () =>
      saleListings.filter(
        (item) => item.approvalStatus === 'approved' && Boolean(item.sellerId)
      ),
    [saleListings]
  );

  const distanceByListingId = useMemo(() => {
    const distances: Record<string, number> = {};
    if (!buyerLocation) return distances;
    for (const item of approvedListings) {
      const coords = resolveListingCoordinates(item);
      distances[item.id] = calculateDistanceKm(
        buyerLocation.lat,
        buyerLocation.lng,
        coords.lat,
        coords.lng
      );
    }
    return distances;
  }, [approvedListings, buyerLocation]);

  const filteredRentals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = approvedListings.filter((item) => {
      if (!matchesLocation(item, selectedProvince, selectedDistrict, quickLocation)) {
        return false;
      }
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (showSavedOnly && !favorites.includes(item.id)) return false;

      if (nearbyRadiusKm !== null && buyerLocation) {
        const dist = distanceByListingId[item.id];
        if (typeof dist === 'number' && dist > nearbyRadiusKm) {
          return false;
        }
      }

      if (!q) return true;

      const categoryLabel = getCategoryLabel(item.category, activeRentalCategories).toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        (item.area ?? '').toLowerCase().includes(q) ||
        (item.pickupAreaLabel ?? '').toLowerCase().includes(q) ||
        (item.country ?? '').toLowerCase().includes(q) ||
        (item.district ?? '').toLowerCase().includes(q) ||
        (item.province ?? '').toLowerCase().includes(q) ||
        item.neighborhood.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        categoryLabel.includes(q)
      );
    });

    if (buyerLocation) {
      return [...list].sort((a, b) => {
        const dA = distanceByListingId[a.id] ?? Number.MAX_SAFE_INTEGER;
        const dB = distanceByListingId[b.id] ?? Number.MAX_SAFE_INTEGER;
        return dA - dB;
      });
    }
    return list;
  }, [
    approvedListings,
    searchQuery,
    selectedProvince,
    selectedDistrict,
    quickLocation,
    selectedCategory,
    showSavedOnly,
    favorites,
    activeRentalCategories,
    nearbyRadiusKm,
    buyerLocation,
    distanceByListingId,
  ]);

  const filteredSales = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return approvedSaleListings.filter((item) => {
      if (!matchesLocation(item, selectedProvince, selectedDistrict, quickLocation)) {
        return false;
      }
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (selectedCondition !== 'all' && item.condition !== selectedCondition) return false;
      if (showSavedOnly && !favorites.includes(item.id)) return false;
      if (!q) return true;

      const categoryLabel = getCategoryLabel(item.category, activeSaleCategories).toLowerCase();
      const condLabel = getSaleConditionLabel(item.condition).toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.city.toLowerCase().includes(q) ||
        (item.district ?? '').toLowerCase().includes(q) ||
        (item.province ?? '').toLowerCase().includes(q) ||
        item.neighborhood.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        categoryLabel.includes(q) ||
        condLabel.includes(q)
      );
    });
  }, [
    approvedSaleListings,
    searchQuery,
    selectedProvince,
    selectedDistrict,
    quickLocation,
    selectedCategory,
    selectedCondition,
    showSavedOnly,
    favorites,
    activeSaleCategories,
  ]);

  const isFiltered =
    searchQuery.trim() !== '' ||
    selectedProvince !== 'all' ||
    selectedDistrict !== 'all' ||
    quickLocation !== 'All Nepal' ||
    selectedCategory !== 'all' ||
    nearbyRadiusKm !== null ||
    Boolean(buyerLocation) ||
    (marketplaceMode === 'buy' && selectedCondition !== 'all') ||
    showSavedOnly;

  const recentRentals = useMemo(
    () =>
      [...approvedListings].sort((a, b) => {
        const aParsa = a.district === 'Parsa' || a.city === 'Birgunj' ? 0 : 1;
        const bParsa = b.district === 'Parsa' || b.city === 'Birgunj' ? 0 : 1;
        if (aParsa !== bParsa) return aParsa - bParsa;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [approvedListings]
  );

  const topRatedItems = useMemo(
    () =>
      [...approvedListings]
        .filter((i) => i.reviewCount > 0 || i.bookingCount > 0)
        .sort((a, b) => b.rating - a.rating || b.bookingCount - a.bookingCount)
        .slice(0, 4),
    [approvedListings]
  );

  const recentSales = useMemo(
    () =>
      [...approvedSaleListings].sort((a, b) => {
        const aParsa = a.district === 'Parsa' || a.city === 'Birgunj' ? 0 : 1;
        const bParsa = b.district === 'Parsa' || b.city === 'Birgunj' ? 0 : 1;
        if (aParsa !== bParsa) return aParsa - bParsa;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [approvedSaleListings]
  );

  const handleEnableBuyerGps = async () => {
    setGpsFeedback(null);
    setRequestingGps(true);
    try {
      const coords = await requestCurrentGpsLocation();
      onChangeBuyerLocation({
        lat: coords.lat,
        lng: coords.lng,
        label: 'Your current GPS location',
        source: 'gps',
      });
      setShowManualLocationPicker(false);
    } catch (err) {
      setGpsFeedback(
        err instanceof Error
          ? err.message
          : 'GPS access denied or unavailable. Select a city manually below.'
      );
      setShowManualLocationPicker(true);
    } finally {
      setRequestingGps(false);
    }
  };

  const handleSelectManualLocation = (cityOrAreaLabel: string) => {
    const clean = cityOrAreaLabel.trim();
    if (!clean) return;
    const coords = resolveApproximateCoordinates(clean);
    onChangeBuyerLocation({
      lat: coords.lat,
      lng: coords.lng,
      label: `${clean} (Manual area)`,
      source: 'manual',
    });
    setGpsFeedback(null);
    setShowManualLocationPicker(false);
  };

  const handleSelectRadius = (radius: NearbyDistanceKm | null) => {
    setNearbyRadiusKm(radius);
    if (radius !== null && !buyerLocation) {
      if (selectedDistrict !== 'all') {
        const coords = resolveApproximateCoordinates(selectedDistrict, selectedDistrict);
        onChangeBuyerLocation({
          lat: coords.lat,
          lng: coords.lng,
          label: `${selectedDistrict} center`,
          source: 'manual',
        });
      } else {
        setShowManualLocationPicker(true);
        setGpsFeedback('Enable GPS or select your city below to filter listings within ' + radius + ' km.');
      }
    }
  };

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedProvince('all');
    setSelectedDistrict('all');
    setQuickLocation('All Nepal');
    setSelectedCategory('all');
    setSelectedCondition('all');
    setNearbyRadiusKm(null);
    setGpsFeedback(null);
    setShowSavedOnly(false);
  };

  const handleModeSwitch = (nextMode: MarketplaceMode) => {
    onChangeMode(nextMode);
    setSelectedCategory('all');
    setSelectedCondition('all');
  };

  const modeTitle =
    marketplaceMode === 'rent'
      ? t.heroTitle
      : marketplaceMode === 'buy'
      ? t.buyHeroTitle
      : t.sellHeroTitle;

  const modeSubtitle =
    marketplaceMode === 'rent'
      ? t.heroSubtitle
      : marketplaceMode === 'buy'
      ? t.buyHeroSubtitle
      : t.sellHeroSubtitle;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:pb-14 space-y-10">
      {/* Hero + Three Main Marketplace Options (1. RENT · 2. BUY · 3. SELL) */}
      <section className="rounded-3xl bg-slate-50 border border-slate-200/80 p-5 sm:p-8 lg:p-10">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-3xl">
            <p className="text-xs font-medium text-rose-600 tracking-wide">
              {t.heroTag}
            </p>
            <h1 className="mt-2 text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-950 leading-[1.12] [text-wrap:balance]">
              {modeTitle}
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              {modeSubtitle}
            </p>
          </div>
        </div>

        {/* Three Primary Homepage Options: RENT · BUY · SELL */}
        <div
          role="tablist"
          aria-label="Marketplace options"
          className="mt-6 grid grid-cols-3 gap-2 sm:gap-3 max-w-xl bg-white p-1.5 rounded-2xl border border-slate-200 shadow-sm"
        >
          <button
            type="button"
            role="tab"
            aria-selected={marketplaceMode === 'rent'}
            onClick={() => handleModeSwitch('rent')}
            className={`min-h-[48px] px-3 sm:px-5 py-2.5 rounded-xl text-sm sm:text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
              marketplaceMode === 'rent'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>{t.rentTab}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={marketplaceMode === 'buy'}
            onClick={() => handleModeSwitch('buy')}
            className={`min-h-[48px] px-3 sm:px-5 py-2.5 rounded-xl text-sm sm:text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
              marketplaceMode === 'buy'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <ShoppingBag className="w-4 h-4 shrink-0" />
            <span>{t.buyTab}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={marketplaceMode === 'sell'}
            onClick={() => handleModeSwitch('sell')}
            className={`min-h-[48px] px-3 sm:px-5 py-2.5 rounded-xl text-sm sm:text-base font-bold transition-colors flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer ${
              marketplaceMode === 'sell'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Tag className="w-4 h-4 shrink-0" />
            <span>{t.sellTab}</span>
          </button>
        </div>

        {/* Search + Location Filters (Shown in RENT and BUY modes) */}
        {marketplaceMode !== 'sell' && (
          <>
            <div className="mt-6 bg-white rounded-2xl border border-slate-200 p-2 shadow-sm grid grid-cols-1 md:grid-cols-[1fr_190px_190px_auto] gap-2">
              <div className="relative flex items-center">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    marketplaceMode === 'buy'
                      ? t.buySearchPlaceholder
                      : t.searchPlaceholder
                  }
                  aria-label={
                    marketplaceMode === 'buy' ? 'Search products for sale' : 'Search rentals'
                  }
                  className="w-full min-h-[46px] pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 bg-transparent rounded-xl focus:outline-none focus:bg-slate-50"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="relative flex items-center border-t md:border-t-0 md:border-l border-slate-200 pt-2 md:pt-0 md:pl-2">
                <select
                  value={selectedProvince}
                  onChange={(e) => {
                    setSelectedProvince(e.target.value);
                    setSelectedDistrict('all');
                    setQuickLocation('All Nepal');
                  }}
                  aria-label="Select province"
                  className="w-full min-h-[46px] px-3 text-sm font-medium text-slate-800 bg-transparent rounded-xl focus:outline-none focus:bg-slate-50 cursor-pointer"
                >
                  <option value="all">{t.allProvinces}</option>
                  {NEPAL_PROVINCES.map((prov) => (
                    <option key={prov.name} value={prov.name}>
                      {prov.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="relative flex items-center border-t md:border-t-0 md:border-l border-slate-200 pt-2 md:pt-0 md:pl-2">
                <MapPin className="w-4 h-4 text-rose-600 absolute left-3 md:left-4 pointer-events-none" />
                <select
                  value={selectedDistrict}
                  onChange={(e) => {
                    setSelectedDistrict(e.target.value);
                    setQuickLocation('All Nepal');
                  }}
                  aria-label="Select district"
                  className="w-full min-h-[46px] pl-9 pr-3 text-sm font-medium text-slate-800 bg-transparent rounded-xl focus:outline-none focus:bg-slate-50 cursor-pointer"
                >
                  <option value="all">{t.allDistricts}</option>
                  {availableDistricts.map((dist) => (
                    <option key={dist} value={dist}>
                      {dist}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSavedOnly((prev) => !prev)}
                  className={`min-h-[46px] px-4 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showSavedOnly
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {t.saved} ({favorites.length})
                </button>
              </div>
            </div>

            {/* Quick Location Shortcuts */}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>Quick regions:</span>
              {(['Birgunj, Parsa', 'Parsa', 'Kathmandu', 'Pokhara', 'All Nepal'] as const).map(
                (loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => {
                      setQuickLocation(loc);
                      setSelectedProvince('all');
                      setSelectedDistrict('all');
                    }}
                    className={`px-2.5 py-1 rounded-lg transition-colors cursor-pointer ${
                      quickLocation === loc &&
                      selectedProvince === 'all' &&
                      selectedDistrict === 'all'
                        ? 'bg-rose-600 text-white font-semibold'
                        : 'bg-white border border-slate-200 text-slate-700 hover:border-slate-300'
                    }`}
                  >
                    {loc}
                  </button>
                )
              )}
            </div>

            {/* GPS & Nearby Distance Filter Bar (RENT mode) */}
            {marketplaceMode === 'rent' && (
              <div className="mt-4 rounded-2xl bg-white border border-slate-200 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleEnableBuyerGps}
                      disabled={requestingGps}
                      className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        buyerLocation?.source === 'gps'
                          ? 'bg-sky-600 text-white hover:bg-sky-700'
                          : 'bg-slate-900 text-white hover:bg-slate-800'
                      }`}
                    >
                      {requestingGps ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Crosshair className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {requestingGps
                          ? 'Requesting GPS...'
                          : buyerLocation?.source === 'gps'
                          ? 'GPS Active'
                          : 'Use My GPS Location'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowManualLocationPicker((prev) => !prev)}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Navigation className="w-3.5 h-3.5 text-rose-600" />
                      <span>
                        {buyerLocation ? `Area: ${buyerLocation.label}` : 'Set Location Manually'}
                      </span>
                    </button>

                    {buyerLocation && (
                      <button
                        type="button"
                        onClick={() => {
                          onChangeBuyerLocation(null);
                          setNearbyRadiusKm(null);
                          setGpsFeedback(null);
                        }}
                        className="min-h-[34px] px-2.5 rounded-lg text-xs text-slate-500 hover:text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Clear location</span>
                      </button>
                    )}
                  </div>

                  {/* List View / Map View Toggle */}
                  <div
                    role="group"
                    aria-label="Rental view mode"
                    className="inline-flex items-center p-1 rounded-xl bg-slate-100 border border-slate-200"
                  >
                    <button
                      type="button"
                      onClick={() => setRentViewMode('list')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        rentViewMode === 'list'
                          ? 'bg-white text-slate-950 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <List className="w-3.5 h-3.5" />
                      <span>List View</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRentViewMode('map')}
                      className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        rentViewMode === 'map'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>Map View</span>
                    </button>
                  </div>
                </div>

                {/* Nearby Distance Pills (1 km, 5 km, 10 km, 25 km, 50 km) */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-medium text-slate-600 mr-1">Nearby radius:</span>
                  <button
                    type="button"
                    onClick={() => handleSelectRadius(null)}
                    className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                      nearbyRadiusKm === null
                        ? 'bg-slate-900 text-white border-slate-900 font-semibold'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    Any distance
                  </button>
                  {NEARBY_DISTANCE_OPTIONS_KM.map((km) => (
                    <button
                      key={km}
                      type="button"
                      onClick={() => handleSelectRadius(km)}
                      className={`px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        nearbyRadiusKm === km
                          ? 'bg-rose-600 text-white border-rose-600 font-semibold'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      Within {km} km
                    </button>
                  ))}
                </div>

                {gpsFeedback && (
                  <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    {gpsFeedback}
                  </p>
                )}

                {showManualLocationPicker && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                    <div className="text-xs font-semibold text-slate-800">
                      Select a city or enter your area (used when GPS is off or denied):
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_BUYER_LOCATIONS.map((loc) => (
                        <button
                          key={loc.label}
                          type="button"
                          onClick={() => {
                            onChangeBuyerLocation({
                              lat: loc.lat,
                              lng: loc.lng,
                              label: loc.label,
                              source: 'manual',
                            });
                            setShowManualLocationPicker(false);
                            setGpsFeedback(null);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:border-rose-400 hover:text-rose-700 cursor-pointer"
                        >
                          {loc.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={manualCityInput}
                        onChange={(e) => setManualCityInput(e.target.value)}
                        placeholder="Or type any Nepal city/district (e.g., Hetauda, Ilam, Dang)..."
                        className="flex-1 min-h-[38px] rounded-lg border border-slate-300 bg-white px-3 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSelectManualLocation(manualCityInput)}
                        className="min-h-[38px] px-4 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* SELL MODE WORKSPACE */}
      {marketplaceMode === 'sell' && (
        <SellView
          currentUser={currentUser}
          saleListings={saleListings}
          saleInquiries={saleInquiries}
          categories={categories ?? CATEGORIES}
          onCreateSaleListing={onCreateSaleListing}
          onUpdateSaleListing={onUpdateSaleListing}
          onDeleteSaleListing={onDeleteSaleListing}
          onReplyInquiry={onReplySaleInquiry}
          onOpenSaleListing={onSelectSaleListing}
          onRequireAuth={onRequireAuth}
        />
      )}

      {/* RENT MODE CATALOG */}
      {marketplaceMode === 'rent' && (
        <>
          <section aria-label="Rental categories">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-slate-900">{t.browseByCategory}</h2>
              {isFiltered && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="text-sm font-medium text-rose-600 hover:text-rose-700 whitespace-nowrap cursor-pointer"
                >
                  {t.resetFilters}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>{t.allCategories}</span>
              </button>

              {activeRentalCategories.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.id] ?? Wrench;
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {approvedListings.length === 0 ? (
            <section className="rounded-3xl border border-slate-200 bg-slate-50/80 p-10 sm:p-14 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-rose-600 flex items-center justify-center mx-auto shadow-sm">
                <PackageOpen className="w-7 h-7" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-950">
                {t.emptyMarketplaceTitle}
              </h2>
              <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                {t.emptyMarketplaceSubtitle}
              </p>
              <div>
                <button
                  type="button"
                  onClick={onNavigateHost}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.beFirstHost}</span>
                </button>
              </div>
            </section>
          ) : rentViewMode === 'map' ? (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Interactive Rental Map ({filteredRentals.length} {filteredRentals.length === 1 ? 'listing' : 'listings'})
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    {buyerLocation
                      ? `Showing distances from ${buyerLocation.label}${nearbyRadiusKm ? ` within ${nearbyRadiusKm} km` : ''}`
                      : 'Enable GPS or pick a city above to calculate distances from you'}
                  </p>
                </div>
                {filteredRentals.length === 0 && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-sm font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                  >
                    Reset filters to see all pins
                  </button>
                )}
              </div>

              <RentalsMapView
                entries={filteredRentals.map((item) => ({
                  item,
                  owner: userMap.get(item.ownerId),
                  distanceKm: buyerLocation ? distanceByListingId[item.id] : undefined,
                }))}
                buyerLocation={buyerLocation}
                categories={activeRentalCategories}
                language={language}
                onSelectListing={onSelectListing}
                onSwitchToList={() => setRentViewMode('list')}
              />
            </section>
          ) : isFiltered ? (
            <section>
              <div className="flex items-baseline justify-between mb-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {selectedCategory === 'all'
                      ? buyerLocation
                        ? 'Rentals near you'
                        : 'Matching rentals'
                      : getCategoryLabel(selectedCategory, activeRentalCategories)}
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                    {filteredRentals.length} {filteredRentals.length === 1 ? 'item' : 'items'} found
                    {nearbyRadiusKm && buyerLocation
                      ? ` within ${nearbyRadiusKm} km of ${buyerLocation.label}`
                      : selectedDistrict !== 'all'
                      ? ` in ${selectedDistrict}`
                      : selectedProvince !== 'all'
                      ? ` in ${selectedProvince}`
                      : quickLocation !== 'All Nepal'
                      ? ` in ${quickLocation}`
                      : ' across Nepal'}
                  </p>
                </div>
              </div>

              {filteredRentals.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
                  <p className="text-base font-semibold text-slate-900">
                    No rentals matched your current filters
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    Try expanding the distance radius, switching to All Nepal, or clearing your search query.
                  </p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
                  >
                    Show all rentals
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {filteredRentals.map((item) => (
                    <ProductCard
                      key={item.id}
                      item={item}
                      owner={userMap.get(item.ownerId)}
                      categories={activeRentalCategories}
                      language={language}
                      distanceKm={buyerLocation ? distanceByListingId[item.id] : undefined}
                      isFavorite={favorites.includes(item.id)}
                      onSelect={onSelectListing}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <div className="space-y-12">
              <section>
                <div className="flex items-baseline justify-between mb-5">
                  <div>
                    <h2 className="text-xl font-bold text-slate-900">
                      Available rentals across Nepal
                    </h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      Genuine equipment, vehicles, apartments, and tools posted by registered owners
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                  {recentRentals.map((item) => (
                    <ProductCard
                      key={item.id}
                      item={item}
                      owner={userMap.get(item.ownerId)}
                      categories={activeRentalCategories}
                      language={language}
                      distanceKm={buyerLocation ? distanceByListingId[item.id] : undefined}
                      isFavorite={favorites.includes(item.id)}
                      onSelect={onSelectListing}
                      onToggleFavorite={onToggleFavorite}
                    />
                  ))}
                </div>
              </section>

              {topRatedItems.length > 0 && (
                <section>
                  <div className="flex items-baseline justify-between mb-5">
                    <div>
                      <h2 className="text-xl font-bold text-slate-900">
                        Top-rated verified rentals
                      </h2>
                      <p className="text-sm text-slate-500 mt-0.5">
                        Ranked by completed bookings and verified customer reviews
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {topRatedItems.map((item) => (
                      <ProductCard
                        key={item.id}
                        item={item}
                        owner={userMap.get(item.ownerId)}
                        categories={activeRentalCategories}
                        language={language}
                        distanceKm={buyerLocation ? distanceByListingId[item.id] : undefined}
                        isFavorite={favorites.includes(item.id)}
                        onSelect={onSelectListing}
                        onToggleFavorite={onToggleFavorite}
                      />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          <section className="rounded-3xl bg-slate-950 text-white p-6 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="text-2xl font-bold tracking-tight [text-wrap:balance]">
                {t.ownerCalloutTitle}
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                {t.ownerCalloutSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateHost}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.listItemCta}
            </button>
          </section>
        </>
      )}

      {/* BUY MODE CATALOG */}
      {marketplaceMode === 'buy' && (
        <>
          <section aria-label="Sale categories" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold text-slate-900">{t.browseByCategory}</h2>
              <div className="flex items-center gap-3">
                <select
                  value={selectedCondition}
                  onChange={(e) =>
                    setSelectedCondition(e.target.value as SaleCondition | 'all')
                  }
                  aria-label="Filter by condition"
                  className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-medium text-slate-700 cursor-pointer"
                >
                  <option value="all">All conditions</option>
                  {SALE_CONDITIONS.map((cond) => (
                    <option key={cond.id} value={cond.id}>
                      {cond.label}
                    </option>
                  ))}
                </select>
                {isFiltered && (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-sm font-medium text-rose-600 hover:text-rose-700 whitespace-nowrap cursor-pointer"
                  >
                    {t.resetFilters}
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-2">
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selectedCategory === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>{t.allCategories}</span>
              </button>

              {activeSaleCategories.map((cat) => {
                const Icon = CATEGORY_ICONS[cat.id] ?? Tag;
                const active = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-medium flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {approvedSaleListings.length === 0 ? (
            <section className="rounded-3xl border border-slate-200 bg-slate-50/80 p-10 sm:p-14 text-center space-y-4">
              <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 text-rose-600 flex items-center justify-center mx-auto shadow-sm">
                <ShoppingBag className="w-7 h-7" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-950">
                {t.emptyBuyTitle}
              </h2>
              <p className="text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
                {t.emptyBuySubtitle}
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => handleModeSwitch('sell')}
                  className="min-h-[46px] px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.beFirstSeller}</span>
                </button>
              </div>
            </section>
          ) : isFiltered ? (
            <section>
              <div className="flex items-baseline justify-between mb-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    {selectedCategory === 'all'
                      ? 'Matching items for sale'
                      : getCategoryLabel(selectedCategory, activeSaleCategories)}
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5 tabular-nums">
                    {filteredSales.length} {filteredSales.length === 1 ? 'product' : 'products'} found
                  </p>
                </div>
              </div>

              {filteredSales.length === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-10 text-center">
                  <p className="text-base font-semibold text-slate-900">
                    No products for sale matched your filters
                  </p>
                  <p className="text-sm text-slate-500 mt-1">
                    Try clearing your search query or condition filter.
                  </p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 min-h-[44px] px-5 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
                  >
                    Show all items for sale
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
                  {filteredSales.map((item) => (
                    <SaleProductCard
                      key={item.id}
                      item={item}
                      seller={userMap.get(item.sellerId)}
                      categories={activeSaleCategories}
                      isFavorite={favorites.includes(item.id)}
                      onSelect={onSelectSaleListing}
                      onToggleFavorite={onToggleFavorite}
                      onViewSellerProfile={onViewUserProfile}
                    />
                  ))}
                </div>
              )}
            </section>
          ) : (
            <section>
              <div className="flex items-baseline justify-between mb-5">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">
                    Products for sale across Nepal
                  </h2>
                  <p className="text-sm text-slate-500 mt-0.5">
                    Real items listed by registered RentAnything community sellers
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {recentSales.map((item) => (
                  <SaleProductCard
                    key={item.id}
                    item={item}
                    seller={userMap.get(item.sellerId)}
                    categories={activeSaleCategories}
                    isFavorite={favorites.includes(item.id)}
                    onSelect={onSelectSaleListing}
                    onToggleFavorite={onToggleFavorite}
                    onViewSellerProfile={onViewUserProfile}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Seller Callout */}
          <section className="rounded-3xl bg-slate-950 text-white p-6 sm:p-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="text-2xl font-bold tracking-tight [text-wrap:balance]">
                Have equipment, electronics, or vehicles to sell?
              </h2>
              <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                Publish your item for sale with photos, NPR price, condition, and preferred contact option so local buyers can reach you directly.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleModeSwitch('sell')}
              className="min-h-[48px] px-6 py-3 rounded-xl bg-rose-600 text-white text-sm font-semibold hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Post an item for sale
            </button>
          </section>
        </>
      )}
    </div>
  );
};

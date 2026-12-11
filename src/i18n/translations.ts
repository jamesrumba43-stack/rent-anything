export type AppLanguage = 'en' | 'ne';

const STORAGE_LANG_KEY = 'rentanything_lang';

export function loadSavedLanguage(): AppLanguage {
  try {
    const val = window.localStorage.getItem(STORAGE_LANG_KEY);
    return val === 'ne' ? 'ne' : 'en';
  } catch {
    return 'en';
  }
}

export function saveLanguagePreference(lang: AppLanguage): void {
  try {
    window.localStorage.setItem(STORAGE_LANG_KEY, lang);
  } catch {
    // ignore storage errors
  }
}

export const TRANSLATIONS: Record<
  AppLanguage,
  {
    explore: string;
    rentTab: string;
    buyTab: string;
    sellTab: string;
    bookings: string;
    hostDashboard: string;
    staffConsole: string;
    adminDashboard: string;
    signIn: string;
    heroTag: string;
    heroTitle: string;
    heroSubtitle: string;
    buyHeroTitle: string;
    buyHeroSubtitle: string;
    sellHeroTitle: string;
    sellHeroSubtitle: string;
    searchPlaceholder: string;
    buySearchPlaceholder: string;
    allNepal: string;
    allProvinces: string;
    allDistricts: string;
    saved: string;
    browseByCategory: string;
    allCategories: string;
    resetFilters: string;
    emptyMarketplaceTitle: string;
    emptyMarketplaceSubtitle: string;
    emptyBuyTitle: string;
    emptyBuySubtitle: string;
    beFirstHost: string;
    beFirstSeller: string;
    ownerCalloutTitle: string;
    ownerCalloutSubtitle: string;
    listItemCta: string;
    perDay: string;
    verifiedOwner: string;
    verifiedBusiness: string;
    available: string;
    paused: string;
    maintenance: string;
    unavailable: string;
  }
> = {
  en: {
    explore: 'Explore',
    rentTab: 'RENT',
    buyTab: 'BUY',
    sellTab: 'SELL',
    bookings: 'Bookings',
    hostDashboard: 'Host Dashboard',
    staffConsole: 'Staff Console',
    adminDashboard: 'Admin Dashboard',
    signIn: 'Sign In',
    heroTag: 'Starting in Birgunj & Parsa · Expanding Across All 77 Districts of Nepal',
    heroTitle: 'Rent, buy, or sell items locally across Nepal.',
    heroSubtitle:
      'From motorcycles, cars, and apartments to laptops, cameras, furniture, and tools—browse verified user-submitted listings in NPR.',
    buyHeroTitle: 'Buy quality products directly from local sellers.',
    buyHeroSubtitle:
      'Browse real products posted by registered sellers across Nepal, compare prices and conditions, inspect seller profiles, and contact sellers directly.',
    sellHeroTitle: 'Sell your products to verified buyers near you.',
    sellHeroSubtitle:
      'Publish items for sale with real photos, condition details, selling price in NPR, and your preferred contact option.',
    searchPlaceholder:
      'Search by item, category, district, or city (e.g. Birgunj, Parsa, Laptop)...',
    buySearchPlaceholder:
      'Search products for sale by name, category, condition, or city...',
    allNepal: 'All Nepal',
    allProvinces: 'All 7 Provinces',
    allDistricts: 'All 77 Districts',
    saved: 'Saved',
    browseByCategory: 'Browse by category',
    allCategories: 'All categories',
    resetFilters: 'Reset filters',
    emptyMarketplaceTitle: 'No listings available yet. Be the first to post something for rent!',
    emptyMarketplaceSubtitle:
      'RentAnything shows only genuine rental items submitted by registered owners and businesses.',
    emptyBuyTitle: 'No products for sale yet. Be the first to sell an item!',
    emptyBuySubtitle:
      'RentAnything Buy shows only genuine products posted by registered users.',
    beFirstHost: 'Post an item for rent',
    beFirstSeller: 'Post a product for sale',
    ownerCalloutTitle: 'Turn unused equipment, vehicles, or rooms into steady NPR income.',
    ownerCalloutSubtitle:
      'Verify as an individual or rental business, set daily, weekly, and monthly rates, and manage bookings and commissions in one dashboard.',
    listItemCta: 'List an item for rent',
    perDay: '/ day',
    verifiedOwner: 'Verified Owner',
    verifiedBusiness: 'Verified Business',
    available: 'Available',
    paused: 'Paused',
    maintenance: 'Maintenance',
    unavailable: 'Unavailable',
  },
  ne: {
    explore: 'खोज्नुहोस्',
    rentTab: 'भाडा (RENT)',
    buyTab: 'किन्नुहोस् (BUY)',
    sellTab: 'बेच्नुहोस् (SELL)',
    bookings: 'बुकिङहरू',
    hostDashboard: 'मालिक ड्यासबोर्ड',
    staffConsole: 'स्टाफ कन्सोल',
    adminDashboard: 'एडमिन ड्यासबोर्ड',
    signIn: 'साइन इन',
    heroTag: 'वीरगञ्ज र पर्साबाट सुरु · नेपालका ७७ वटै जिल्लामा विस्तार हुँदै',
    heroTitle: 'नेपालभर स्थानीय प्रयोगकर्ताबाट सामग्री भाडामा लिनुहोस्, किन्नुहोस् वा बेच्नुहोस्।',
    heroSubtitle:
      'मोटरसाइकल, कार, अपार्टमेन्टदेखि ल्यापटप, क्यामेरा, फर्निचर र उपकरणसम्म—नेपाली रुपैयाँ (NPR) मा वास्तविक सामग्री हेर्नुहोस्।',
    buyHeroTitle: 'स्थानीय विक्रेताबाट सिधै गुणस्तरीय सामग्री किन्नुहोस्।',
    buyHeroSubtitle:
      'दर्ता भएका प्रयोगकर्ताहरूले राखेका सामग्रीको फोटो, मूल्य, अवस्था र विक्रेता प्रोफाइल हेरी सिधै सम्पर्क गर्नुहोस्।',
    sellHeroTitle: 'आफू नजिकका खरिदकर्तालाई आफ्ना सामग्री बेच्नुहोस्।',
    sellHeroSubtitle:
      'वास्तविक फोटो, अवस्था, बिक्री मूल्य (NPR) र सम्पर्क विकल्पसहित बिक्रीका लागि सामग्री पोस्ट गर्नुहोस्।',
    searchPlaceholder: 'सामग्री, श्रेणी, जिल्ला वा सहर खोज्नुहोस् (उदा. वीरगञ्ज, पर्सा, ल्यापटप)...',
    buySearchPlaceholder: 'बिक्रीका सामग्री नाम, श्रेणी, अवस्था वा सहर अनुसार खोज्नुहोस्...',
    allNepal: 'सम्पूर्ण नेपाल',
    allProvinces: 'सबै ७ प्रदेश',
    allDistricts: 'सबै ७७ जिल्ला',
    saved: 'बचत गरिएका',
    browseByCategory: 'श्रेणी अनुसार हेर्नुहोस्',
    allCategories: 'सबै श्रेणी',
    resetFilters: 'फिल्टर रिसेट गर्नुहोस्',
    emptyMarketplaceTitle:
      'अहिलेसम्म कुनै सामग्री उपलब्ध छैन। भाडामा सामग्री राख्ने पहिलो व्यक्ति बन्नुहोस्!',
    emptyMarketplaceSubtitle:
      'RentAnything मा दर्ता भएका मालिक र व्यवसायहरूले राखेका वास्तविक भाडा सामग्रीहरू मात्र देखाइन्छ।',
    emptyBuyTitle: 'बिक्रीका लागि अहिलेसम्म कुनै सामग्री छैन। सामग्री बेच्ने पहिलो व्यक्ति बन्नुहोस्!',
    emptyBuySubtitle: 'RentAnything मा दर्ता भएका प्रयोगकर्ताले राखेका वास्तविक सामग्री मात्र देखाइन्छ।',
    beFirstHost: 'भाडामा सामग्री राख्नुहोस्',
    beFirstSeller: 'बिक्रीमा सामग्री राख्नुहोस्',
    ownerCalloutTitle:
      'प्रयोगमा नआएका उपकरण, सवारी साधन वा कोठाबाट नियमित NPR आम्दानी गर्नुहोस्।',
    ownerCalloutSubtitle:
      'व्यक्तिगत वा व्यवसायको रूपमा प्रमाणित हुनुहोस्, दैनिक/साप्ताहिक/मासिक दर तोक्नुहोस्, र बुकिङ व्यवस्थापन गर्नुहोस्।',
    listItemCta: 'सामग्री भाडामा राख्नुहोस्',
    perDay: '/ दिन',
    verifiedOwner: 'प्रमाणित मालिक',
    verifiedBusiness: 'प्रमाणित व्यवसाय',
    available: 'उपलब्ध',
    paused: 'रोकिएको',
    maintenance: 'मर्मतमा',
    unavailable: 'अनुपलब्ध',
  },
};

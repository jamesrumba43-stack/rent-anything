import type { CategoryMeta, CommissionConfig } from '../types/marketplace.ts';

export const DEFAULT_COMMISSION_CONFIG: CommissionConfig = {
  defaultRatePercent: 10,
};

export const DEFAULT_CATEGORIES: CategoryMeta[] = [
  {
    id: 'motorcycles',
    label: 'Motorcycles',
    shortLabel: 'Motorcycles',
    description:
      'Adventure bikes, city commuters, and scooters across Birgunj, Parsa, and Nepal.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'cars',
    label: 'Cars',
    shortLabel: 'Cars',
    description: 'SUVs, sedans, and highway-ready vehicles for family or business travel.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'apartments',
    label: 'Apartments',
    shortLabel: 'Apartments',
    description: 'Furnished flats, studio residences, and short-term business apartments.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'cameras',
    label: 'Cameras',
    shortLabel: 'Cameras',
    description: 'Full-frame mirrorless cameras, cinema lenses, tripods, and wireless audio kits.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'laptops',
    label: 'Laptops',
    shortLabel: 'Laptops',
    description: 'MacBook Pros, workstation laptops, and editing rigs for projects and events.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'agricultural-equipment',
    label: 'Agricultural equipment',
    shortLabel: 'Agricultural',
    description: 'Compact tractors, rotary tillers, threshers, and irrigation pumps.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'construction-equipment',
    label: 'Construction equipment',
    shortLabel: 'Construction',
    description: 'Mini excavators, concrete mixers, breakers, and site machinery.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'generators',
    label: 'Generators',
    shortLabel: 'Generators',
    description: 'Silent inverter and diesel backup generators for homes, shops, and sites.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'event-equipment',
    label: 'Event equipment',
    shortLabel: 'Events',
    description: 'PA sound systems, DMX stage lighting, wedding trusses, and microphones.',
    commissionRatePercent: 10,
    active: true,
  },
  {
    id: 'tools',
    label: 'Tools',
    shortLabel: 'Tools',
    description: 'Cordless hammer drills, angle grinders, saws, and precision workshop kits.',
    commissionRatePercent: 10,
    active: true,
  },
];

export const SALE_EXTRA_CATEGORIES: CategoryMeta[] = [
  {
    id: 'electronics',
    label: 'Phones & Electronics',
    shortLabel: 'Electronics',
    description: 'Smartphones, tablets, monitors, TVs, speakers, and gadgets.',
    active: true,
  },
  {
    id: 'furniture-home',
    label: 'Furniture & Home',
    shortLabel: 'Furniture',
    description: 'Sofas, beds, office desks, wardrobes, and household appliances.',
    active: true,
  },
  {
    id: 'fashion-lifestyle',
    label: 'Fashion & Accessories',
    shortLabel: 'Fashion',
    description: 'Watches, bags, footwear, outdoor gear, and personal accessories.',
    active: true,
  },
  {
    id: 'sports-musical',
    label: 'Sports & Musical',
    shortLabel: 'Sports & Music',
    description: 'Bicycles, guitars, gym weights, and trekking equipment.',
    active: true,
  },
  {
    id: 'other',
    label: 'Other Items',
    shortLabel: 'Other',
    description: 'Books, collectibles, and general second-hand or brand-new items.',
    active: true,
  },
];

export const SALE_CONDITIONS: Array<{ id: 'new' | 'like_new' | 'good' | 'fair' | 'for_parts'; label: string; hint: string }> = [
  { id: 'new', label: 'Brand New', hint: 'Unused, sealed, or original packaging' },
  { id: 'like_new', label: 'Like New', hint: 'Barely used with no visible wear' },
  { id: 'good', label: 'Good', hint: 'Gently used and fully functional' },
  { id: 'fair', label: 'Fair', hint: 'Visible signs of use, works properly' },
  { id: 'for_parts', label: 'For Parts / Repair', hint: 'Needs repair or sold for spare parts' },
];

export const SALE_CONTACT_OPTIONS: Array<{ id: 'phone_message' | 'phone_only' | 'email_message' | 'message_only'; label: string; description: string }> = [
  {
    id: 'phone_message',
    label: 'Phone & In-App Message',
    description: 'Buyers can call/WhatsApp your contact number or message you on RentAnything',
  },
  {
    id: 'phone_only',
    label: 'Phone / WhatsApp Call',
    description: 'Share your contact phone number directly with signed-in buyers',
  },
  {
    id: 'email_message',
    label: 'Email & In-App Message',
    description: 'Buyers can email you or send an inquiry message inside RentAnything',
  },
  {
    id: 'message_only',
    label: 'In-App Message Only',
    description: 'Keep your phone private; receive buyer messages in your Sell dashboard',
  },
];


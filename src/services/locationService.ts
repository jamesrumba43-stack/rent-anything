import { RentalItem } from '../types/marketplace';

export interface Coordinates {
  lat: number;
  lng: number;
}

export interface BuyerLocationState {
  lat: number;
  lng: number;
  label: string;
  source: 'gps' | 'manual';
}

export const NEARBY_DISTANCE_OPTIONS_KM = [1, 5, 10, 25, 50] as const;
export type NearbyDistanceKm = (typeof NEARBY_DISTANCE_OPTIONS_KM)[number];

export const DEFAULT_NEPAL_CENTER: Coordinates = {
  lat: 27.0104,
  lng: 84.8777, // Birgunj, Parsa (starting hub)
};

export const KATHMANDU_CENTER: Coordinates = {
  lat: 27.7172,
  lng: 85.324,
};

const CITY_AND_DISTRICT_COORDS: Record<string, Coordinates> = {
  birgunj: { lat: 27.0104, lng: 84.8777 },
  parsa: { lat: 27.0104, lng: 84.8777 },
  pokhariya: { lat: 27.0789, lng: 84.7492 },
  kalaiya: { lat: 27.0322, lng: 85.0044 },
  bara: { lat: 27.0322, lng: 85.0044 },
  simara: { lat: 27.1631, lng: 84.9776 },
  jeepur: { lat: 27.1194, lng: 84.9481 },
  gaur: { lat: 26.7644, lng: 85.2784 },
  rautahat: { lat: 26.7644, lng: 85.2784 },
  janakpur: { lat: 26.7288, lng: 85.926 },
  dhanusha: { lat: 26.7288, lng: 85.926 },
  hetauda: { lat: 27.4287, lng: 85.0322 },
  makwanpur: { lat: 27.4287, lng: 85.0322 },
  kathmandu: { lat: 27.7172, lng: 85.324 },
  kirtipur: { lat: 27.6787, lng: 85.2775 },
  lalitpur: { lat: 27.6588, lng: 85.3247 },
  patan: { lat: 27.6644, lng: 85.3188 },
  bhaktapur: { lat: 27.671, lng: 85.4298 },
  thimi: { lat: 27.6797, lng: 85.3879 },
  pokhara: { lat: 28.2096, lng: 83.9856 },
  kaski: { lat: 28.2096, lng: 83.9856 },
  bharatpur: { lat: 27.6833, lng: 84.4333 },
  chitwan: { lat: 27.6833, lng: 84.4333 },
  narayangadh: { lat: 27.7026, lng: 84.4216 },
  biratnagar: { lat: 26.4525, lng: 87.2718 },
  morang: { lat: 26.4525, lng: 87.2718 },
  itahari: { lat: 26.6646, lng: 87.2718 },
  dharan: { lat: 26.8147, lng: 87.2797 },
  sunsari: { lat: 26.6646, lng: 87.2718 },
  butwal: { lat: 27.7006, lng: 83.4484 },
  rupandehi: { lat: 27.6266, lng: 83.4451 },
  bhairahawa: { lat: 27.5065, lng: 83.4508 },
  siddharthanagar: { lat: 27.5065, lng: 83.4508 },
  nepalgunj: { lat: 28.05, lng: 81.6167 },
  banke: { lat: 28.05, lng: 81.6167 },
  dhangadhi: { lat: 28.6942, lng: 80.5836 },
  kailali: { lat: 28.6942, lng: 80.5836 },
  birtamode: { lat: 26.6431, lng: 87.9896 },
  damak: { lat: 26.6572, lng: 87.6997 },
  jhapa: { lat: 26.6431, lng: 87.9896 },
  lahan: { lat: 26.7176, lng: 86.4831 },
  siraha: { lat: 26.6542, lng: 86.2081 },
  rajbiraj: { lat: 26.5405, lng: 86.7453 },
  saptari: { lat: 26.5405, lng: 86.7453 },
  jaleshwor: { lat: 26.649, lng: 85.8004 },
  mahottari: { lat: 26.649, lng: 85.8004 },
  malangwa: { lat: 26.8567, lng: 85.5594 },
  sarlahi: { lat: 26.8567, lng: 85.5594 },
  banepa: { lat: 27.6298, lng: 85.5214 },
  dhulikhel: { lat: 27.6221, lng: 85.5428 },
  kavrepalanchok: { lat: 27.6221, lng: 85.5428 },
  tansen: { lat: 27.8669, lng: 83.5467 },
  palpa: { lat: 27.8669, lng: 83.5467 },
  gorkha: { lat: 28.0, lng: 84.6333 },
  ilam: { lat: 26.9094, lng: 87.9282 },
  surkhet: { lat: 28.6, lng: 81.6333 },
  birendranagar: { lat: 28.6, lng: 81.6333 },
  dang: { lat: 28.0422, lng: 82.4872 },
  ghorahi: { lat: 28.0422, lng: 82.4872 },
  tulsipur: { lat: 28.131, lng: 82.2973 },
  mahendranagar: { lat: 28.9631, lng: 80.177 },
  kanchanpur: { lat: 28.9631, lng: 80.177 },
  baglung: { lat: 28.2669, lng: 83.5892 },
  syangja: { lat: 28.0972, lng: 83.8739 },
  tanahun: { lat: 27.9775, lng: 84.2731 },
  damauli: { lat: 27.9775, lng: 84.2731 },
  lamjung: { lat: 28.2278, lng: 84.3775 },
  besishahar: { lat: 28.2278, lng: 84.3775 },
  nuwakot: { lat: 27.9167, lng: 85.1667 },
  bidur: { lat: 27.9167, lng: 85.1667 },
  sindhupalchok: { lat: 27.7833, lng: 85.7 },
  dhading: { lat: 27.9125, lng: 84.8925 },
  nawalparasi: { lat: 27.6486, lng: 84.1228 },
  kawasoti: { lat: 27.6486, lng: 84.1228 },
  parasi: { lat: 27.5333, lng: 83.6667 },
  kapilvastu: { lat: 27.565, lng: 83.0531 },
  gulmi: { lat: 28.0667, lng: 83.25 },
  arghakhanchi: { lat: 27.9739, lng: 83.1333 },
  pyuthan: { lat: 28.1, lng: 82.8667 },
  rolpa: { lat: 28.3, lng: 82.6333 },
  jumla: { lat: 29.2747, lng: 82.1838 },
  mustang: { lat: 28.7842, lng: 83.7267 },
  jomsom: { lat: 28.7842, lng: 83.7267 },
  solukhumbu: { lat: 27.5136, lng: 86.5881 },
  lukla: { lat: 27.6869, lng: 86.7297 },
  namche: { lat: 27.8069, lng: 86.714 },
  okhaldhunga: { lat: 27.3167, lng: 86.5 },
  udayapur: { lat: 26.7925, lng: 86.6997 },
  gaighat: { lat: 26.7925, lng: 86.6997 },
  dhankuta: { lat: 26.9833, lng: 87.3333 },
  panchthar: { lat: 27.1436, lng: 87.7686 },
  taplejung: { lat: 27.35, lng: 87.6667 },
  dadeldhura: { lat: 29.2986, lng: 80.5806 },
  doti: { lat: 29.2667, lng: 80.95 },
  baitadi: { lat: 29.5333, lng: 80.4167 },
};

const PROVINCE_COORDS: Record<string, Coordinates> = {
  'koshi province': { lat: 26.4525, lng: 87.2718 },
  'madhesh province': { lat: 27.0104, lng: 84.8777 },
  'bagmati province': { lat: 27.7172, lng: 85.324 },
  'gandaki province': { lat: 28.2096, lng: 83.9856 },
  'lumbini province': { lat: 27.7006, lng: 83.4484 },
  'karnali province': { lat: 28.6, lng: 81.6333 },
  'sudurpashchim province': { lat: 28.6942, lng: 80.5836 },
};

export const QUICK_BUYER_LOCATIONS: Array<{ label: string; lat: number; lng: number }> = [
  { label: 'Birgunj, Parsa', lat: 27.0104, lng: 84.8777 },
  { label: 'Kathmandu', lat: 27.7172, lng: 85.324 },
  { label: 'Lalitpur', lat: 27.6588, lng: 85.3247 },
  { label: 'Pokhara', lat: 28.2096, lng: 83.9856 },
  { label: 'Bharatpur, Chitwan', lat: 27.6833, lng: 84.4333 },
  { label: 'Biratnagar', lat: 26.4525, lng: 87.2718 },
  { label: 'Butwal', lat: 27.7006, lng: 83.4484 },
  { label: 'Janakpur', lat: 26.7288, lng: 85.926 },
  { label: 'Hetauda', lat: 27.4287, lng: 85.0322 },
  { label: 'Nepalgunj', lat: 28.05, lng: 81.6167 },
  { label: 'Dhangadhi', lat: 28.6942, lng: 80.5836 },
];

export function resolveApproximateCoordinates(
  city?: string,
  district?: string,
  province?: string
): Coordinates {
  const candidates = [city, district].filter(Boolean).map((v) => v!.trim().toLowerCase());
  for (const cand of candidates) {
    if (CITY_AND_DISTRICT_COORDS[cand]) {
      return CITY_AND_DISTRICT_COORDS[cand];
    }
    const partialMatch = Object.keys(CITY_AND_DISTRICT_COORDS).find((key) =>
      cand.includes(key) || key.includes(cand)
    );
    if (partialMatch) {
      return CITY_AND_DISTRICT_COORDS[partialMatch];
    }
  }

  if (province) {
    const provKey = province.trim().toLowerCase();
    if (PROVINCE_COORDS[provKey]) {
      return PROVINCE_COORDS[provKey];
    }
  }

  return DEFAULT_NEPAL_CENTER;
}

/**
 * Computes Haversine great-circle distance in kilometers between two lat/lng points.
 */
export function calculateDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return '';
  if (km < 0.2) return '0.2 km away';
  if (km < 10) return `${km.toFixed(1)} km away`;
  return `${Math.round(km)} km away`;
}

/**
 * Privacy helper: when a seller chooses "Approximate Public Area", applies a deterministic
 * ~300–450m offset so exact residential home addresses are never exposed on public maps.
 */
export function obfuscatePublicCoordinates(
  lat: number,
  lng: number,
  seedKey = ''
): Coordinates {
  const basis = `${seedKey}|${lat.toFixed(4)}|${lng.toFixed(4)}`;
  let hash = 2166136261;
  for (let i = 0; i < basis.length; i += 1) {
    hash ^= basis.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const angle = ((hash >>> 0) % 360) * (Math.PI / 180);
  const radiusMeters = 280 + ((hash >>> 8) % 180); // 280m - 460m offset
  const dLat = (radiusMeters * Math.cos(angle)) / 111320;
  const cosLat = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const dLng = (radiusMeters * Math.sin(angle)) / (111320 * cosLat);

  return {
    lat: Number((lat + dLat).toFixed(5)),
    lng: Number((lng + dLng).toFixed(5)),
  };
}

export function resolveListingCoordinates(item: RentalItem): {
  lat: number;
  lng: number;
  hasPin: boolean;
} {
  if (
    typeof item.latitude === 'number' &&
    Number.isFinite(item.latitude) &&
    typeof item.longitude === 'number' &&
    Number.isFinite(item.longitude)
  ) {
    return {
      lat: item.latitude,
      lng: item.longitude,
      hasPin: true,
    };
  }

  const fallback = resolveApproximateCoordinates(item.city, item.district, item.province);
  return {
    lat: fallback.lat,
    lng: fallback.lng,
    hasPin: false,
  };
}

export function formatPublicLocationLabel(item: RentalItem): string {
  const areaPart = (item.area || item.neighborhood || '').trim();
  const parts = [areaPart, item.city, item.district !== item.city ? item.district : '', item.country]
    .filter((v): v is string => Boolean(v && v.trim()));
  const deduped: string[] = [];
  for (const part of parts) {
    if (!deduped.some((existing) => existing.toLowerCase() === part.toLowerCase())) {
      deduped.push(part);
    }
  }
  return deduped.join(', ');
}

export function buildGoogleMapsDirectionsUrl(options: {
  lat?: number;
  lng?: number;
  fallbackQuery?: string;
  origin?: Coordinates | null;
}): string {
  const params = new URLSearchParams({ api: '1' });
  if (
    typeof options.lat === 'number' &&
    Number.isFinite(options.lat) &&
    typeof options.lng === 'number' &&
    Number.isFinite(options.lng)
  ) {
    params.set('destination', `${options.lat},${options.lng}`);
  } else {
    params.set('destination', options.fallbackQuery?.trim() || 'Birgunj, Nepal');
  }
  if (
    options.origin &&
    Number.isFinite(options.origin.lat) &&
    Number.isFinite(options.origin.lng)
  ) {
    params.set('origin', `${options.origin.lat},${options.origin.lng}`);
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

export function requestCurrentGpsLocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('geolocation' in navigator)) {
      reject(new Error('GPS location is not supported on this browser or device.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6)),
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location permission was denied. You can pick your location manually instead.'
            )
          );
          return;
        }
        if (err.code === err.POSITION_UNAVAILABLE) {
          reject(
            new Error(
              'Your device could not determine its current GPS coordinates. Please select your city or pin manually.'
            )
          );
          return;
        }
        if (err.code === err.TIMEOUT) {
          reject(
            new Error(
              'GPS request timed out. Try again outdoors or choose your location manually.'
            )
          );
          return;
        }
        reject(new Error('Unable to access GPS location. Please choose a location manually.'));
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      }
    );
  });
}

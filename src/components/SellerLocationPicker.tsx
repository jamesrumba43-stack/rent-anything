import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  AlertCircle,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Shield,
} from 'lucide-react';
import {
  ALL_NEPAL_DISTRICTS,
  findProvinceForDistrict,
  getCitiesForDistrict,
} from '../data/nepalGeography';
import {
  obfuscatePublicCoordinates,
  requestCurrentGpsLocation,
  resolveApproximateCoordinates,
} from '../services/locationService';
import { useMapsAvailability } from './MapsProvider';

interface MapCameraSyncProps {
  lat: number;
  lng: number;
  panTrigger: number;
}

const MapCameraSync: React.FC<MapCameraSyncProps> = ({ lat, lng, panTrigger }) => {
  const map = useMap();
  const lastTriggerRef = useRef(0);

  useEffect(() => {
    if (!map || panTrigger === 0 || lastTriggerRef.current === panTrigger) return;
    lastTriggerRef.current = panTrigger;
    map.panTo({ lat, lng });
    const zoom = map.getZoom();
    if (typeof zoom === 'number' && zoom < 13) {
      map.setZoom(14);
    }
  }, [map, lat, lng, panTrigger]);

  return null;
};

interface SellerLocationPickerProps {
  country: string;
  onCountryChange: (country: string) => void;
  district: string;
  onDistrictChange: (district: string) => void;
  city: string;
  onCityChange: (city: string) => void;
  area: string;
  onAreaChange: (area: string) => void;
  latitude?: number;
  longitude?: number;
  onCoordinatesChange: (lat: number, lng: number) => void;
  isApproximateLocation: boolean;
  onApproximateChange: (approx: boolean) => void;
  pickupAreaLabel: string;
  onPickupAreaLabelChange: (label: string) => void;
  listingSeed?: string;
}

export const SellerLocationPicker: React.FC<SellerLocationPickerProps> = ({
  country,
  onCountryChange,
  district,
  onDistrictChange,
  city,
  onCityChange,
  area,
  onAreaChange,
  latitude,
  longitude,
  onCoordinatesChange,
  isApproximateLocation,
  onApproximateChange,
  pickupAreaLabel,
  onPickupAreaLabelChange,
  listingSeed = '',
}) => {
  const { canRenderMaps, quotaExceeded } = useMapsAvailability();
  const [detectingGps, setDetectingGps] = useState(false);
  const [gpsMessage, setGpsMessage] = useState<string | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [panTrigger, setPanTrigger] = useState(0);

  const isNepal = country.trim().toLowerCase() === 'nepal' || country.trim() === '';
  const citySuggestions = useMemo(
    () => (isNepal ? getCitiesForDistrict(district) : []),
    [isNepal, district]
  );

  const fallbackCenter = useMemo(
    () => resolveApproximateCoordinates(city, district),
    [city, district]
  );

  const hasSavedPin =
    typeof latitude === 'number' &&
    Number.isFinite(latitude) &&
    typeof longitude === 'number' &&
    Number.isFinite(longitude);

  const pinPosition = useMemo(
    () =>
      hasSavedPin
        ? { lat: latitude!, lng: longitude! }
        : fallbackCenter,
    [hasSavedPin, latitude, longitude, fallbackCenter]
  );

  const publicPreviewPosition = useMemo(
    () =>
      isApproximateLocation
        ? obfuscatePublicCoordinates(pinPosition.lat, pinPosition.lng, listingSeed || city)
        : pinPosition,
    [isApproximateLocation, pinPosition, listingSeed, city]
  );

  const handleDetectGps = async () => {
    setGpsError(null);
    setGpsMessage(null);
    setDetectingGps(true);
    try {
      const coords = await requestCurrentGpsLocation();
      onCoordinatesChange(coords.lat, coords.lng);
      setPanTrigger((n) => n + 1);
      setGpsMessage(
        `GPS location detected (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}). Drag pin or click map to fine-tune.`
      );
    } catch (err) {
      setGpsError(
        err instanceof Error
          ? err.message
          : 'Unable to detect GPS location. You can click directly on the map instead.'
      );
    } finally {
      setDetectingGps(false);
    }
  };

  const handleCenterOnCity = () => {
    const cityCoords = resolveApproximateCoordinates(city, district);
    onCoordinatesChange(cityCoords.lat, cityCoords.lng);
    setPanTrigger((n) => n + 1);
    setGpsError(null);
    setGpsMessage(`Centered pin near ${city || district}. Click map to place exact pickup area.`);
  };

  return (
    <div className="sm:col-span-2 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-rose-600" />
            <span>Pickup Location &amp; Interactive Map Pin</span>
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Enter your country, city, and area, then detect GPS or click on the map so nearby renters can find your item.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleDetectGps}
            disabled={detectingGps}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:bg-slate-400 inline-flex items-center gap-1.5 cursor-pointer"
          >
            {detectingGps ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" />
            )}
            <span>{detectingGps ? 'Detecting GPS...' : 'Detect Current GPS'}</span>
          </button>

          <button
            type="button"
            onClick={handleCenterOnCity}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Navigation className="w-3.5 h-3.5 text-rose-600" />
            <span>Center on City</span>
          </button>
        </div>
      </div>

      {/* Country, District (if Nepal), City, Area */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Country
          </label>
          <input
            type="text"
            required
            list="seller-country-list"
            value={country}
            onChange={(e) => onCountryChange(e.target.value)}
            placeholder="e.g., Nepal"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
          />
          <datalist id="seller-country-list">
            <option value="Nepal" />
            <option value="India" />
          </datalist>
        </div>

        {isNepal ? (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              District (All 77 Districts)
            </label>
            <select
              value={district}
              onChange={(e) => {
                const nextDist = e.target.value;
                onDistrictChange(nextDist);
                const suggested = getCitiesForDistrict(nextDist);
                const nextCity = suggested[0] || nextDist;
                onCityChange(nextCity);
                const coords = resolveApproximateCoordinates(nextCity, nextDist);
                onCoordinatesChange(coords.lat, coords.lng);
                setPanTrigger((n) => n + 1);
              }}
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            >
              {ALL_NEPAL_DISTRICTS.map((dist) => (
                <option key={dist} value={dist}>
                  {dist} ({findProvinceForDistrict(dist).replace(' Province', '')})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              State / Region
            </label>
            <input
              type="text"
              value={district}
              onChange={(e) => onDistrictChange(e.target.value)}
              placeholder="State or Province"
              className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
            />
          </div>
        )}

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            City / Municipality
          </label>
          <input
            type="text"
            list="seller-location-cities"
            required
            value={city}
            onChange={(e) => onCityChange(e.target.value)}
            placeholder="e.g., Birgunj, Kathmandu, Pokhara"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
          />
          <datalist id="seller-location-cities">
            {citySuggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Area / Neighborhood
          </label>
          <input
            type="text"
            required
            value={area}
            onChange={(e) => onAreaChange(e.target.value)}
            placeholder="e.g., Adarsh Nagar, Ghantaghar, Lakeside"
            className="w-full min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-sm"
          />
        </div>
      </div>

      {/* Status alerts for GPS */}
      {gpsMessage && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800">
          {gpsMessage}
        </div>
      )}
      {gpsError && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
          <span>{gpsError}</span>
        </div>
      )}

      {/* Interactive Google Map Picker */}
      {canRenderMaps ? (
        <div className="space-y-2">
          <div className="relative h-[300px] sm:h-[340px] w-full rounded-xl overflow-hidden border border-slate-300 bg-slate-100">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={pinPosition}
              defaultZoom={hasSavedPin ? 14 : 13}
              gestureHandling="greedy"
              streetViewControl={false}
              mapTypeControl={false}
              onClick={(e) => {
                const ll = e.detail?.latLng;
                if (!ll) return;
                onCoordinatesChange(Number(ll.lat.toFixed(6)), Number(ll.lng.toFixed(6)));
                setGpsError(null);
              }}
            >
              <MapCameraSync
                lat={pinPosition.lat}
                lng={pinPosition.lng}
                panTrigger={panTrigger}
              />
              <AdvancedMarker
                position={pinPosition}
                draggable
                title="Drag or click map to set pickup location"
                onDragEnd={(e) => {
                  const ll = e.latLng;
                  if (!ll) return;
                  onCoordinatesChange(
                    Number(ll.lat().toFixed(6)),
                    Number(ll.lng().toFixed(6))
                  );
                }}
              >
                <Pin
                  background="#e11d48"
                  borderColor="#9f1239"
                  glyphColor="#ffffff"
                />
              </AdvancedMarker>
            </GoogleMap>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>Click anywhere on the map or drag the red pin to set pickup coordinates.</span>
            <span className="font-mono text-slate-700 tabular-nums">
              {hasSavedPin
                ? `Pinned: ${pinPosition.lat.toFixed(4)}, ${pinPosition.lng.toFixed(4)}`
                : `Default city center: ${pinPosition.lat.toFixed(4)}, ${pinPosition.lng.toFixed(4)}`}
            </span>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-600 space-y-2">
          <p className="font-medium text-slate-800">
            {quotaExceeded
              ? 'Interactive Google Map preview is paused because the daily map quota was reached.'
              : 'Interactive map preview is unavailable right now.'}
          </p>
          <p>
            You can still use <strong>Detect Current GPS</strong> or enter your City and Area above—coordinates ({pinPosition.lat.toFixed(4)}, {pinPosition.lng.toFixed(4)}) will still be saved for distance search.
          </p>
        </div>
      )}

      {/* Privacy Control */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          <Shield className="w-4 h-4 text-emerald-600" />
          <span>Location Privacy Protection</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => onApproximateChange(true)}
            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              isApproximateLocation
                ? 'border-emerald-600 bg-emerald-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-xs font-semibold text-slate-900">
              Approximate Public Area (Recommended)
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
              Protects residential privacy—shows only a general ~400m area pin ({publicPreviewPosition.lat.toFixed(4)}, {publicPreviewPosition.lng.toFixed(4)}) publicly.
            </p>
          </button>

          <button
            type="button"
            onClick={() => onApproximateChange(false)}
            className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
              !isApproximateLocation
                ? 'border-rose-600 bg-rose-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <div className="text-xs font-semibold text-slate-900">
              Exact Pickup Landmark / Shop
            </div>
            <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
              Displays the pinned pickup spot directly on the map—ideal for commercial rental shops and public meeting hubs.
            </p>
          </button>
        </div>

        <div>
          <label className="block text-[11px] font-medium text-slate-700 mb-1">
            Public pickup landmark (optional — avoid sharing private house numbers)
          </label>
          <input
            type="text"
            maxLength={140}
            value={pickupAreaLabel}
            onChange={(e) => onPickupAreaLabelChange(e.target.value)}
            placeholder="e.g., Near Ghantaghar Chowk Main Gate, Lakeside Road"
            className="w-full min-h-[38px] rounded-lg border border-slate-300 px-3 text-xs"
          />
        </div>
      </div>
    </div>
  );
};

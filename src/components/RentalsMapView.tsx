import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useAdvancedMarkerRef,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  ExternalLink,
  List,
  MapPin,
  Navigation,
  Shield,
} from 'lucide-react';
import { AppLanguage } from '../i18n/translations';
import { formatNPR, getCategoryShortLabel } from '../services/config';
import {
  buildGoogleMapsDirectionsUrl,
  BuyerLocationState,
  DEFAULT_NEPAL_CENTER,
  formatDistanceKm,
  formatPublicLocationLabel,
  resolveListingCoordinates,
} from '../services/locationService';
import { CategoryMeta, RentalItem, User } from '../types/marketplace';
import { useMapsAvailability } from './MapsProvider';
import { RentalMedia } from './RentalMedia';

export interface MappedRentalEntry {
  item: RentalItem;
  owner?: User;
  distanceKm?: number;
}

interface RentalsMapViewProps {
  entries: MappedRentalEntry[];
  buyerLocation: BuyerLocationState | null;
  categories: CategoryMeta[];
  language?: AppLanguage;
  onSelectListing: (item: RentalItem) => void;
  onSwitchToList: () => void;
}

interface CameraControllerProps {
  entries: MappedRentalEntry[];
  buyerLocation: BuyerLocationState | null;
}

const CameraController: React.FC<CameraControllerProps> = ({
  entries,
  buyerLocation,
}) => {
  const map = useMap();
  const lastSignatureRef = useRef('');

  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps) return;

    const sig = `${buyerLocation ? `${buyerLocation.lat.toFixed(3)},${buyerLocation.lng.toFixed(3)}` : 'none'}|${entries
      .slice(0, 20)
      .map((e) => e.item.id)
      .join(',')}`;
    if (lastSignatureRef.current === sig) return;
    lastSignatureRef.current = sig;

    if (buyerLocation && entries.length === 0) {
      map.panTo({ lat: buyerLocation.lat, lng: buyerLocation.lng });
      map.setZoom(12);
      return;
    }

    if (entries.length === 0) {
      map.panTo(DEFAULT_NEPAL_CENTER);
      map.setZoom(7);
      return;
    }

    if (entries.length === 1 && !buyerLocation) {
      const c = resolveListingCoordinates(entries[0].item);
      map.panTo({ lat: c.lat, lng: c.lng });
      map.setZoom(13);
      return;
    }

    const bounds = new google.maps.LatLngBounds();
    if (buyerLocation) {
      bounds.extend({ lat: buyerLocation.lat, lng: buyerLocation.lng });
    }
    entries.forEach((entry) => {
      const c = resolveListingCoordinates(entry.item);
      bounds.extend({ lat: c.lat, lng: c.lng });
    });
    map.fitBounds(bounds, { top: 50, right: 40, bottom: 50, left: 40 });
  }, [map, entries, buyerLocation]);

  return null;
};

interface RentalPinMarkerProps {
  entry: MappedRentalEntry;
  categories: CategoryMeta[];
  buyerLocation: BuyerLocationState | null;
  isSelected: boolean;
  onSelect: () => void;
  onClose: () => void;
  onViewDetails: (item: RentalItem) => void;
}

const RentalPinMarker: React.FC<RentalPinMarkerProps> = ({
  entry,
  categories,
  buyerLocation,
  isSelected,
  onSelect,
  onClose,
  onViewDetails,
}) => {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const { item, distanceKm } = entry;
  const coords = resolveListingCoordinates(item);
  const publicLocation = formatPublicLocationLabel(item);
  const directionsUrl = buildGoogleMapsDirectionsUrl({
    lat: coords.lat,
    lng: coords.lng,
    fallbackQuery: publicLocation,
    origin: buyerLocation,
  });

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={{ lat: coords.lat, lng: coords.lng }}
        onClick={onSelect}
        zIndex={isSelected ? 50 : 10}
        title={`${item.title} — ${formatNPR(item.pricing.daily)}/day`}
      >
        <div
          className={`px-2.5 py-1 rounded-xl text-xs font-bold font-mono tabular-nums shadow-md border transition-transform cursor-pointer whitespace-nowrap ${
            isSelected
              ? 'bg-rose-600 text-white border-rose-700 scale-110'
              : 'bg-white text-slate-950 border-slate-300 hover:scale-105 hover:border-rose-500'
          }`}
        >
          {formatNPR(item.pricing.daily)}
        </div>
      </AdvancedMarker>

      {isSelected && marker && (
        <InfoWindow
          anchor={marker}
          maxWidth={290}
          onCloseClick={onClose}
        >
          <div className="w-[240px] sm:w-[260px] space-y-2.5 text-slate-900 p-0.5">
            <div className="aspect-[16/10] w-full rounded-lg overflow-hidden bg-slate-100 border border-slate-200">
              <RentalMedia
                src={item.images[0]}
                alt={item.title}
                category={item.category}
                specs={item.specs}
              />
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-medium text-slate-500 flex items-center justify-between gap-2">
                <span>{getCategoryShortLabel(item.category, categories)}</span>
                {typeof distanceKm === 'number' && (
                  <span className="text-emerald-700 font-semibold">
                    {formatDistanceKm(distanceKm)}
                  </span>
                )}
              </div>
              <h3 className="text-sm font-bold text-slate-950 leading-snug line-clamp-2">
                {item.title}
              </h3>
              <div className="text-sm font-bold text-rose-600 font-mono tabular-nums">
                {formatNPR(item.pricing.daily)}{' '}
                <span className="text-xs font-normal text-slate-500">/ day</span>
              </div>
              <div className="text-[11px] text-slate-600 flex items-start gap-1">
                <MapPin className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                <span>
                  {item.pickupAreaLabel || publicLocation}
                  {item.isApproximateLocation !== false ? ' (Approx. area)' : ''}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onViewDetails(item)}
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700 transition-colors cursor-pointer"
              >
                View Details
              </button>
              <a
                href={directionsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 inline-flex items-center justify-center gap-1"
              >
                <Navigation className="w-3 h-3 text-rose-600" />
                <span>Directions</span>
                <ExternalLink className="w-2.5 h-2.5 text-slate-400" />
              </a>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
};

export const RentalsMapView: React.FC<RentalsMapViewProps> = ({
  entries,
  buyerLocation,
  categories,
  onSelectListing,
  onSwitchToList,
}) => {
  const { canRenderMaps, quotaExceeded } = useMapsAvailability();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const initialCenter = useMemo(() => {
    if (buyerLocation) return { lat: buyerLocation.lat, lng: buyerLocation.lng };
    if (entries.length > 0) {
      const first = resolveListingCoordinates(entries[0].item);
      return { lat: first.lat, lng: first.lng };
    }
    return DEFAULT_NEPAL_CENTER;
  }, [buyerLocation, entries]);

  if (!canRenderMaps) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-slate-50 p-8 text-center space-y-3">
        <MapPin className="w-8 h-8 text-rose-600 mx-auto" />
        <h3 className="text-base font-bold text-slate-900">
          {quotaExceeded
            ? 'Interactive Map Temporarily Paused (Daily Quota Reached)'
            : 'Interactive Map Unavailable'}
        </h3>
        <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
          You can continue browsing all matching rental listings and distances in List View.
        </p>
        <button
          type="button"
          onClick={onSwitchToList}
          className="min-h-[42px] px-5 py-2 rounded-xl bg-slate-900 text-white text-xs sm:text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2 cursor-pointer"
        >
          <List className="w-4 h-4" />
          <span>Switch to List View</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="relative h-[460px] sm:h-[560px] w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-100 shadow-sm">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={initialCenter}
          defaultZoom={buyerLocation ? 12 : 8}
          gestureHandling="greedy"
          streetViewControl={false}
          mapTypeControl={false}
          onClick={() => setSelectedId(null)}
        >
          <CameraController entries={entries} buyerLocation={buyerLocation} />

          {buyerLocation && (
            <AdvancedMarker
              position={{ lat: buyerLocation.lat, lng: buyerLocation.lng }}
              title={buyerLocation.label}
              zIndex={60}
            >
              <div className="flex flex-col items-center">
                <div className="w-4 h-4 rounded-full bg-sky-600 border-2 border-white shadow-md ring-4 ring-sky-500/30" />
              </div>
            </AdvancedMarker>
          )}

          {entries.map((entry) => (
            <RentalPinMarker
              key={entry.item.id}
              entry={entry}
              categories={categories}
              buyerLocation={buyerLocation}
              isSelected={selectedId === entry.item.id}
              onSelect={() => setSelectedId(entry.item.id)}
              onClose={() => setSelectedId(null)}
              onViewDetails={onSelectListing}
            />
          ))}
        </GoogleMap>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
        <div className="flex items-center gap-4">
          {buyerLocation && (
            <span className="inline-flex items-center gap-1.5 text-slate-700 font-medium">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-600 inline-block" />
              <span>{buyerLocation.label}</span>
            </span>
          )}
          <span className="inline-flex items-center gap-1">
            <Shield className="w-3.5 h-3.5 text-emerald-600" />
            <span>Exact home addresses hidden — approximate pickup locations shown</span>
          </span>
        </div>
        <span>Click any price pin for details &amp; Google Maps directions</span>
      </div>
    </div>
  );
};

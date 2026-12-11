import React from 'react';
import { Heart, MapPin, ShieldCheck, Star } from 'lucide-react';
import { AppLanguage, TRANSLATIONS } from '../i18n/translations';
import { formatNPR, getCategoryShortLabel } from '../services/config';
import { formatDistanceKm } from '../services/locationService';
import { CategoryMeta, RentalItem, User } from '../types/marketplace';
import { RentalMedia } from './RentalMedia';
import { UserAvatar } from './UserAvatar';

interface ProductCardProps {
  item: RentalItem;
  owner?: User;
  categories?: CategoryMeta[];
  language?: AppLanguage;
  distanceKm?: number;
  isFavorite: boolean;
  onSelect: (item: RentalItem) => void;
  onToggleFavorite: (listingId: string) => void;
}

export const ProductCard: React.FC<ProductCardProps> = ({
  item,
  owner,
  categories,
  language = 'en',
  distanceKm,
  isFavorite,
  onSelect,
  onToggleFavorite,
}) => {
  const t = TRANSLATIONS[language];
  const locationLabel =
    item.district && item.district !== item.city
      ? `${item.city}, ${item.district}`
      : item.city;

  const availabilityLabel =
    item.availability === 'available'
      ? t.available
      : item.availability === 'paused'
      ? t.paused
      : item.availability === 'maintenance'
      ? t.maintenance
      : t.unavailable;

  const availabilityColor =
    item.availability === 'available'
      ? 'text-emerald-700'
      : item.availability === 'paused' || item.availability === 'maintenance'
      ? 'text-amber-700'
      : 'text-rose-700';

  const displayRating =
    item.reviewCount > 0 ? item.rating : owner?.ownerReviewCount ? owner.ownerRating ?? null : null;

  const isVerifiedBusiness =
    owner?.verifiedOwner && owner?.ownerVerification?.accountType === 'business';

  return (
    <article className="group flex flex-col bg-white rounded-2xl border border-slate-200/90 overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md">
      {/* 4:3 Photo Area */}
      <div className="relative aspect-[4/3] w-full bg-slate-100 overflow-hidden">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="w-full h-full block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 cursor-pointer"
        >
          <RentalMedia
            src={item.images[0]}
            alt={item.title}
            category={item.category}
            specs={item.specs}
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>

        {/* Favorite Heart Button (>= 44px touch target) */}
        <button
          type="button"
          aria-label={isFavorite ? 'Remove from saved rentals' : 'Save rental'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(item.id);
          }}
          className="absolute top-2 right-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/90 backdrop-blur-sm text-slate-800 hover:bg-white transition-colors shadow-sm cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 transition-colors ${
              isFavorite ? 'fill-rose-600 text-rose-600' : 'text-slate-700'
            }`}
          />
        </button>
      </div>

      {/* Card Content */}
      <button
        type="button"
        onClick={() => onSelect(item)}
        className="flex-1 p-4 flex flex-col justify-between text-left cursor-pointer"
      >
        <div>
          {/* Location & Category */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
              <span className="truncate">
                {locationLabel} · {getCategoryShortLabel(item.category, categories)}
              </span>
            </span>

            <span className="flex items-center gap-1 text-slate-800 font-medium shrink-0 tabular-nums">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              {displayRating ? displayRating.toFixed(1) : 'New'}
            </span>
          </div>

          <h3 className="mt-1.5 text-[15px] font-semibold text-slate-900 leading-snug line-clamp-2">
            {item.title}
          </h3>

          {typeof distanceKm === 'number' && Number.isFinite(distanceKm) && (
            <div className="mt-1 text-[11px] font-semibold text-emerald-700 tabular-nums">
              ~{formatDistanceKm(distanceKm)}
            </div>
          )}

          {owner && (
            <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-600">
              <div className="flex items-center gap-2 min-w-0">
                <UserAvatar src={owner.avatarUrl} name={owner.name} size="xs" />
                <span className="font-medium text-slate-700 truncate">
                  {isVerifiedBusiness && owner.ownerVerification?.businessName
                    ? owner.ownerVerification.businessName
                    : owner.name}
                </span>
                {owner.verifiedOwner && (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
              </div>
              {owner.verifiedOwner && (
                <span className="text-[11px] font-semibold text-emerald-700 shrink-0">
                  {isVerifiedBusiness ? t.verifiedBusiness : t.verifiedOwner}
                </span>
              )}
            </div>
          )}
        </div>

        <div className="mt-3 pt-3 border-t border-slate-100 flex items-baseline justify-between gap-2">
          <div className="flex items-baseline gap-1">
            <span className="text-[15px] font-bold text-slate-950 font-mono tabular-nums">
              {formatNPR(item.pricing.daily)}
            </span>
            <span className="text-xs text-slate-500">{t.perDay}</span>
          </div>

          <span className={`text-xs font-semibold shrink-0 ${availabilityColor}`}>
            {availabilityLabel}
          </span>
        </div>
      </button>
    </article>
  );
};

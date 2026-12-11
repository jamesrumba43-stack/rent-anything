import React from 'react';
import { Heart, MapPin, ShieldCheck } from 'lucide-react';
import {
  formatNPR,
  getCategoryShortLabel,
  getSaleConditionLabel,
} from '../services/config';
import { CategoryMeta, SaleListing, User } from '../types/marketplace';
import { RentalMedia } from './RentalMedia';
import { UserAvatar } from './UserAvatar';

interface SaleProductCardProps {
  item: SaleListing;
  seller?: User;
  categories?: CategoryMeta[];
  isFavorite: boolean;
  onSelect: (item: SaleListing) => void;
  onToggleFavorite: (listingId: string) => void;
  onViewSellerProfile?: (seller: User) => void;
}

export const SaleProductCard: React.FC<SaleProductCardProps> = ({
  item,
  seller,
  categories,
  isFavorite,
  onSelect,
  onToggleFavorite,
  onViewSellerProfile,
}) => {
  const locationLabel =
    item.district && item.district !== item.city
      ? `${item.city}, ${item.district}`
      : item.city;

  const statusLabel =
    item.status === 'sold'
      ? 'Sold'
      : item.status === 'reserved'
      ? 'Reserved'
      : item.negotiable
      ? 'Negotiable'
      : 'For Sale';

  const statusColor =
    item.status === 'sold'
      ? 'text-slate-500'
      : item.status === 'reserved'
      ? 'text-amber-700'
      : 'text-emerald-700';

  const sellerDisplayName =
    seller?.verifiedOwner &&
    seller?.ownerVerification?.accountType === 'business' &&
    seller?.ownerVerification?.businessName
      ? seller.ownerVerification.businessName
      : seller?.name || 'Registered Seller';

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
            className="transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </button>

        {/* Favorite Heart Button (>= 44px touch target) */}
        <button
          type="button"
          aria-label={isFavorite ? 'Remove from saved items' : 'Save item'}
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

      {/* Card Body */}
      <div className="flex-1 p-4 flex flex-col justify-between">
        <button
          type="button"
          onClick={() => onSelect(item)}
          className="text-left cursor-pointer focus-visible:outline-none"
        >
          {/* Location · Category · Condition */}
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1 truncate">
              <MapPin className="w-3 h-3 text-rose-600 shrink-0" />
              <span className="truncate">
                {locationLabel} · {getCategoryShortLabel(item.category, categories)}
              </span>
            </span>
            <span className="text-[11px] font-semibold text-slate-700 shrink-0">
              {getSaleConditionLabel(item.condition)}
            </span>
          </div>

          <h3 className="mt-1.5 text-[15px] font-semibold text-slate-900 leading-snug line-clamp-2">
            {item.title}
          </h3>
        </button>

        <div className="mt-3 space-y-2.5">
          {/* Seller Profile Strip */}
          {seller && (
            <button
              type="button"
              onClick={() => (onViewSellerProfile ? onViewSellerProfile(seller) : onSelect(item))}
              className="w-full flex items-center justify-between gap-2 text-left py-1 border-t border-slate-100 hover:text-rose-600 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <UserAvatar src={seller.avatarUrl} name={seller.name} size="xs" />
                <span className="text-xs font-medium text-slate-700 truncate">
                  {sellerDisplayName}
                </span>
                {seller.verifiedOwner && (
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                )}
              </div>
              <span className="text-[11px] text-slate-400 shrink-0">Seller</span>
            </button>
          )}

          {/* Selling Price & Status */}
          <button
            type="button"
            onClick={() => onSelect(item)}
            className="w-full pt-2 border-t border-slate-100 flex items-baseline justify-between gap-2 text-left cursor-pointer"
          >
            <span className="text-base font-bold text-slate-950 font-mono tabular-nums">
              {formatNPR(item.price)}
            </span>
            <span className={`text-xs font-semibold shrink-0 ${statusColor}`}>
              {statusLabel}
            </span>
          </button>
        </div>
      </div>
    </article>
  );
};

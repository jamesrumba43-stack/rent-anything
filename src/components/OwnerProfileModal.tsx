import React from 'react';
import { Building2, MapPin, ShieldCheck, Star, X } from 'lucide-react';
import { formatNPR, getSaleConditionLabel } from '../services/config';
import { RentalItem, SaleListing, User } from '../types/marketplace';
import { RentalMedia } from './RentalMedia';
import { UserAvatar } from './UserAvatar';

interface OwnerProfileModalProps {
  owner: User;
  ownerListings: RentalItem[];
  sellerSaleListings?: SaleListing[];
  onClose: () => void;
  onSelectListing: (item: RentalItem) => void;
  onSelectSaleListing?: (item: SaleListing) => void;
}

export const OwnerProfileModal: React.FC<OwnerProfileModalProps> = ({
  owner,
  ownerListings,
  sellerSaleListings = [],
  onClose,
  onSelectListing,
  onSelectSaleListing,
}) => {
  const isBusiness =
    owner.ownerVerification?.accountType === 'business' &&
    owner.ownerVerification?.businessName;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
            <UserAvatar
              src={owner.avatarUrl}
              name={owner.name}
              size="lg"
              className="w-14 h-14"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-bold text-slate-950">
                  {isBusiness ? owner.ownerVerification?.businessName : owner.name}
                </h2>
                {owner.verifiedOwner && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{isBusiness ? 'Verified Business' : 'Verified Member'}</span>
                  </span>
                )}
              </div>
              {isBusiness && (
                <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-slate-400" />
                  <span>Managed by {owner.name}</span>
                </p>
              )}
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {owner.city}
                  {owner.district ? `, ${owner.district}` : ''}, {owner.country}
                </span>
                {owner.ownerReviewCount ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800 tabular-nums">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {(owner.ownerRating ?? 0).toFixed(1)} ({owner.ownerReviewCount} reviews)
                  </span>
                ) : (
                  <span>Joined {owner.joinedAt}</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close owner profile"
            className="min-h-[40px] min-w-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {owner.bio && (
          <p className="text-sm text-slate-600 leading-relaxed bg-slate-50 border border-slate-200 rounded-xl p-4">
            {owner.bio}
          </p>
        )}

        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Rental listings by {owner.name.split(' ')[0]} ({ownerListings.length})
          </h3>
          {ownerListings.length === 0 ? (
            <p className="text-xs text-slate-500">No public rental listings yet.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {ownerListings.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectListing(item);
                    onClose();
                  }}
                  className="rounded-xl border border-slate-200 p-2.5 text-left hover:border-slate-300 flex gap-3 items-center cursor-pointer"
                >
                  <div className="w-16 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                    <RentalMedia
                      src={item.images[0]}
                      alt={item.title}
                      category={item.category}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {item.title}
                    </p>
                    <p className="text-xs font-mono text-slate-600 mt-0.5 tabular-nums">
                      {formatNPR(item.pricing.daily)} / day
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {sellerSaleListings.length > 0 && (
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-900">
              Products for sale by {owner.name.split(' ')[0]} ({sellerSaleListings.length})
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {sellerSaleListings.map((saleItem) => (
                <button
                  key={saleItem.id}
                  type="button"
                  onClick={() => {
                    onSelectSaleListing?.(saleItem);
                    onClose();
                  }}
                  className="rounded-xl border border-slate-200 p-2.5 text-left hover:border-slate-300 flex gap-3 items-center cursor-pointer"
                >
                  <div className="w-16 h-12 rounded-lg overflow-hidden bg-slate-100 shrink-0">
                    <RentalMedia
                      src={saleItem.images[0]}
                      alt={saleItem.title}
                      category={saleItem.category}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {saleItem.title}
                    </p>
                    <p className="text-xs font-mono text-slate-700 mt-0.5 tabular-nums">
                      {formatNPR(saleItem.price)} · {getSaleConditionLabel(saleItem.condition)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

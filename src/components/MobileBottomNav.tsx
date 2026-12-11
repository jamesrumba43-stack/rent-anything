import React from 'react';
import {
  CalendarCheck,
  Compass,
  PlusCircle,
  ShoppingBag,
  UserCircle2,
} from 'lucide-react';
import { AppView, MarketplaceMode } from '../types/marketplace';

interface MobileBottomNavProps {
  activeView: AppView;
  marketplaceMode: MarketplaceMode;
  onNavigate: (view: AppView) => void;
  onSelectMode: (mode: MarketplaceMode) => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  marketplaceMode,
  onNavigate,
  onSelectMode,
}) => {
  const isRentActive =
    (activeView === 'home' && marketplaceMode === 'rent') || activeView === 'detail';
  const isBuyActive =
    (activeView === 'home' && marketplaceMode === 'buy') || activeView === 'sale-detail';
  const isSellActive = activeView === 'home' && marketplaceMode === 'sell';

  const items: Array<{
    key: string;
    label: string;
    active: boolean;
    icon: React.ComponentType<{ className?: string }>;
    onClick: () => void;
  }> = [
    {
      key: 'rent',
      label: 'Rent',
      active: isRentActive,
      icon: Compass,
      onClick: () => {
        onSelectMode('rent');
        onNavigate('home');
      },
    },
    {
      key: 'buy',
      label: 'Buy',
      active: isBuyActive,
      icon: ShoppingBag,
      onClick: () => {
        onSelectMode('buy');
        onNavigate('home');
      },
    },
    {
      key: 'sell',
      label: 'Sell',
      active: isSellActive,
      icon: PlusCircle,
      onClick: () => {
        onSelectMode('sell');
        onNavigate('home');
      },
    },
    {
      key: 'bookings',
      label: 'Bookings',
      active: activeView === 'bookings',
      icon: CalendarCheck,
      onClick: () => onNavigate('bookings'),
    },
    {
      key: 'account',
      label: 'Account',
      active: activeView === 'account',
      icon: UserCircle2,
      onClick: () => onNavigate('account'),
    },
  ];

  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
    >
      <div className="grid grid-cols-5 items-center h-16">
        {items.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={tab.onClick}
              className={`min-h-[44px] flex flex-col items-center justify-center transition-colors cursor-pointer ${
                tab.active ? 'text-rose-600' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium tracking-tight mt-1 whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

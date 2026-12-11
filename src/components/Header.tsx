import React from 'react';
import { Globe } from 'lucide-react';
import { AppLanguage, TRANSLATIONS } from '../i18n/translations';
import { AppView, MarketplaceMode, User } from '../types/marketplace';
import { BrandLogo } from './BrandLogo';
import { PWAInstallButton } from './PWAInstallButton';
import { UserAvatar } from './UserAvatar';

interface HeaderProps {
  activeView: AppView;
  marketplaceMode: MarketplaceMode;
  currentUser: User | null;
  pendingAdminCount: number;
  pendingOwnerRequests: number;
  language: AppLanguage;
  onChangeLanguage: (lang: AppLanguage) => void;
  onNavigate: (view: AppView) => void;
  onSelectMode: (mode: MarketplaceMode) => void;
  onOpenAuth: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  marketplaceMode,
  currentUser,
  pendingAdminCount,
  pendingOwnerRequests,
  language,
  onChangeLanguage,
  onNavigate,
  onSelectMode,
  onOpenAuth,
}) => {
  const t = TRANSLATIONS[language];

  const modeNavItems: Array<{ mode: MarketplaceMode; label: string }> = [
    { mode: 'rent', label: t.rentTab },
    { mode: 'buy', label: t.buyTab },
    { mode: 'sell', label: t.sellTab },
  ];

  const viewNavItems: Array<{ id: AppView; label: string; count?: number }> = [
    { id: 'bookings', label: t.bookings },
    {
      id: 'owner',
      label: t.hostDashboard,
      count: pendingOwnerRequests > 0 ? pendingOwnerRequests : undefined,
    },
    ...(currentUser?.role === 'staff'
      ? [
          {
            id: 'staff' as AppView,
            label: t.staffConsole,
          },
        ]
      : []),
    ...(currentUser?.role === 'admin'
      ? [
          {
            id: 'admin' as AppView,
            label: t.adminDashboard,
            count: pendingAdminCount > 0 ? pendingAdminCount : undefined,
          },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
        {/* Zone 1: Brand Logo & Wordmark */}
        <button
          type="button"
          onClick={() => {
            onSelectMode('rent');
            onNavigate('home');
          }}
          className="text-xl font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-lg py-1 cursor-pointer"
        >
          <BrandLogo size="sm" />
          <span>RentAnything</span>
        </button>

        {/* Zone 2: Primary navigation (Rent · Buy · Sell + Bookings · Host) */}
        <nav className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium text-slate-600">
          {modeNavItems.map((item) => {
            const isModeActive =
              (activeView === 'home' && marketplaceMode === item.mode) ||
              (activeView === 'detail' && item.mode === 'rent') ||
              (activeView === 'sale-detail' && item.mode === 'buy');
            return (
              <button
                key={item.mode}
                type="button"
                onClick={() => {
                  onSelectMode(item.mode);
                  onNavigate('home');
                }}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isModeActive
                    ? 'text-slate-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{item.label}</span>
                {isModeActive && (
                  <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-rose-600" />
                )}
              </button>
            );
          })}

          {viewNavItems.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative py-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  isActive
                    ? 'text-slate-950 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <span>{item.label}</span>
                {item.count !== undefined && (
                  <span className="ml-1.5 text-xs font-mono tabular-nums text-rose-600">
                    ({item.count})
                  </span>
                )}
                {isActive && (
                  <span className="absolute left-0 right-0 -bottom-[17px] h-0.5 bg-rose-600" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Language Switcher + PWA Install + Account */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onChangeLanguage(language === 'en' ? 'ne' : 'en')}
            aria-label="Switch language"
            title={language === 'en' ? 'नेपाली भाषामा बदल्नुहोस्' : 'Switch to English'}
            className="min-h-[38px] px-2.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5 text-slate-500" />
            <span>{language === 'en' ? 'नेपाली' : 'EN'}</span>
          </button>

          <PWAInstallButton />

          {currentUser ? (
            <button
              type="button"
              onClick={() => onNavigate('account')}
              className="min-h-[40px] px-3 py-1.5 text-sm font-medium text-slate-900 border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer"
            >
              <UserAvatar src={currentUser.avatarUrl} name={currentUser.name} size="xs" />
              <span className="max-w-[110px] truncate">{currentUser.name.split(' ')[0]}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-rose-600 rounded-xl hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.signIn}
            </button>
          )}
        </div>
      </div>
    </header>
  );
};

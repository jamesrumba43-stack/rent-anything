import React, { useState } from 'react';
import {
  Bike,
  Camera,
  Car,
  CheckCircle2,
  Hammer,
  Home,
  Laptop,
  Music,
  Shield,
  Tractor,
  Wrench,
  Zap,
} from 'lucide-react';
import { CategoryId } from '../types/marketplace';

interface RentalMediaProps {
  src: string;
  alt: string;
  category: CategoryId;
  specs?: string[];
  className?: string;
}

function StudioGraphic({
  descriptor,
  alt,
  category,
  specs = [],
}: {
  descriptor: string;
  alt: string;
  category: CategoryId;
  specs?: string[];
}) {
  const key = descriptor.replace('studio://', '');

  if (key === 'laptop-pro') {
    return (
      <div className="w-full h-full bg-slate-100 flex flex-col justify-between p-5 relative overflow-hidden">
        <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
          <span>Workstation Laptop</span>
          <span className="font-mono">16&quot; · 36GB RAM</span>
        </div>
        <div className="my-auto flex items-center justify-center">
          <svg viewBox="0 0 240 130" className="w-48 h-28" fill="none">
            <rect x="40" y="20" width="160" height="86" rx="8" fill="#0F172A" />
            <rect x="48" y="28" width="144" height="70" rx="4" fill="#1E293B" />
            <rect x="64" y="42" width="60" height="40" rx="3" fill="#E11D48" fillOpacity="0.85" />
            <rect x="132" y="42" width="44" height="16" rx="3" fill="#334155" />
            <rect x="132" y="64" width="44" height="18" rx="3" fill="#475569" />
            <path d="M22 106H218L206 116H34L22 106Z" fill="#CBD5E1" />
          </svg>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 truncate">
          <Laptop className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span className="truncate">{alt}</span>
        </div>
      </div>
    );
  }

  if (key === 'generator-unit') {
    return (
      <div className="w-full h-full bg-slate-100 flex flex-col justify-between p-5 relative overflow-hidden">
        <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
          <span>Backup Power Unit</span>
          <span className="font-mono">7.5 kVA · AVR</span>
        </div>
        <div className="my-auto flex items-center justify-center">
          <svg viewBox="0 0 240 130" className="w-48 h-28" fill="none">
            <rect x="38" y="34" width="164" height="72" rx="10" fill="#1E293B" />
            <rect x="48" y="44" width="84" height="52" rx="6" fill="#E11D48" />
            <rect x="142" y="46" width="48" height="22" rx="4" fill="#0F172A" />
            <circle cx="154" cy="84" r="7" fill="#94A3B8" />
            <circle cx="176" cy="84" r="7" fill="#94A3B8" />
            <circle cx="62" cy="112" r="10" fill="#0F172A" />
            <circle cx="178" cy="112" r="10" fill="#0F172A" />
          </svg>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 truncate">
          <Zap className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span className="truncate">{alt}</span>
        </div>
      </div>
    );
  }

  if (key === 'power-tools') {
    return (
      <div className="w-full h-full bg-slate-100 flex flex-col justify-between p-5 relative overflow-hidden">
        <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
          <span>Workshop Tool Kit</span>
          <span className="font-mono">18V Brushless</span>
        </div>
        <div className="my-auto flex items-center justify-center">
          <svg viewBox="0 0 240 130" className="w-48 h-28 text-slate-800" fill="none">
            <rect x="24" y="48" width="94" height="58" rx="8" fill="#0F172A" />
            <rect x="34" y="58" width="44" height="22" rx="4" fill="#E11D48" />
            <circle cx="96" cy="76" r="12" stroke="#94A3B8" strokeWidth="3" />
            <path d="M52 48V38C52 34.6863 54.6863 32 58 32H84C87.3137 32 90 34.6863 90 38V48" stroke="#334155" strokeWidth="5" />
            <rect x="136" y="40" width="76" height="32" rx="6" fill="#334155" />
            <rect x="196" y="49" width="22" height="14" rx="2" fill="#94A3B8" />
            <path d="M150 72L144 106H168L174 72" fill="#1E293B" />
            <rect x="140" y="102" width="38" height="10" rx="3" fill="#E11D48" />
          </svg>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 truncate">
          <Wrench className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span className="truncate">{alt}</span>
        </div>
      </div>
    );
  }

  if (key === 'event-sound') {
    return (
      <div className="w-full h-full bg-slate-900 text-white flex flex-col justify-between p-5 relative overflow-hidden">
        <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
          <span>Stage Audio & DMX</span>
          <span className="font-mono">2,400W PA</span>
        </div>
        <div className="my-auto flex items-center justify-center">
          <svg viewBox="0 0 240 130" className="w-48 h-28" fill="none">
            <rect x="34" y="20" width="48" height="82" rx="6" fill="#1E293B" stroke="#475569" strokeWidth="2" />
            <circle cx="58" cy="46" r="12" stroke="#E11D48" strokeWidth="3" />
            <circle cx="58" cy="78" r="16" stroke="#94A3B8" strokeWidth="3" />
            <rect x="158" y="20" width="48" height="82" rx="6" fill="#1E293B" stroke="#475569" strokeWidth="2" />
            <circle cx="182" cy="46" r="12" stroke="#E11D48" strokeWidth="3" />
            <circle cx="182" cy="78" r="16" stroke="#94A3B8" strokeWidth="3" />
            <rect x="94" y="56" width="52" height="46" rx="6" fill="#334155" />
            <circle cx="120" cy="79" r="14" stroke="#E2E8F0" strokeWidth="2.5" />
            <path d="M58 102V118M182 102V118" stroke="#64748B" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-300 truncate">
          <Music className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <span className="truncate">{alt}</span>
        </div>
      </div>
    );
  }

  if (key === 'suv-fleet') {
    return (
      <div className="w-full h-full bg-slate-100 flex flex-col justify-between p-5 relative overflow-hidden">
        <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
          <span>4x4 Highway Fleet</span>
          <span className="font-mono">7 SEATS · AWD</span>
        </div>
        <div className="my-auto flex items-center justify-center">
          <svg viewBox="0 0 240 120" className="w-52 h-26" fill="none">
            <path
              d="M28 74L42 42C45 36 52 32 60 32H154C164 32 172 37 178 46L196 58C206 62 212 68 212 76V88H28V74Z"
              fill="#1E293B"
            />
            <path d="M54 40H102V58H44L54 40Z" fill="#CBD5E1" />
            <path d="M110 40H152L166 58H110V40Z" fill="#CBD5E1" />
            <circle cx="66" cy="90" r="16" fill="#0F172A" stroke="#E2E8F0" strokeWidth="4" />
            <circle cx="174" cy="90" r="16" fill="#0F172A" stroke="#E2E8F0" strokeWidth="4" />
            <rect x="64" y="24" width="84" height="5" rx="2.5" fill="#E11D48" />
          </svg>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 truncate">
          <Car className="w-3.5 h-3.5 text-rose-600 shrink-0" />
          <span className="truncate">{alt}</span>
        </div>
      </div>
    );
  }

  if (key === 'camera-kit-layout') {
    return (
      <div className="w-full h-full bg-stone-100 flex flex-col justify-between p-5">
        <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
          <span>Production Kit Layout</span>
          <span className="font-mono">4K 60P</span>
        </div>
        <div className="my-auto grid grid-cols-3 gap-3">
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col items-center justify-center text-center">
            <Camera className="w-6 h-6 text-slate-800 mb-1.5" />
            <span className="text-[11px] font-medium text-slate-700">Main Body</span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col items-center justify-center text-center">
            <Zap className="w-6 h-6 text-rose-600 mb-1.5" />
            <span className="text-[11px] font-medium text-slate-700">3x Batteries</span>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col items-center justify-center text-center">
            <Shield className="w-6 h-6 text-slate-800 mb-1.5" />
            <span className="text-[11px] font-medium text-slate-700">Hard Case</span>
          </div>
        </div>
        <p className="text-xs text-slate-500 truncate">{alt}</p>
      </div>
    );
  }

  if (key === 'inspection-checklist') {
    return (
      <div className="w-full h-full bg-slate-50 border border-slate-200 flex flex-col justify-between p-5">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Handover Checklist</span>
          <span className="text-slate-700 font-medium">Included items</span>
        </div>
        <div className="space-y-2 my-auto">
          {(specs.length > 0
            ? specs.slice(0, 3)
            : ['Pre-rental condition check at pickup', 'All accessories listed in handover', 'Refundable security deposit terms']
          ).map((line, i) => (
            <div key={i} className="flex items-center gap-2.5 text-sm text-slate-800 bg-white border border-slate-200/80 rounded-lg px-3 py-2">
              <CheckCircle2 className="w-4 h-4 text-slate-600 shrink-0" />
              <span className="truncate">{line}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500 truncate">{alt}</p>
      </div>
    );
  }

  const Icon =
    category === 'motorcycles'
      ? Bike
      : category === 'cars'
      ? Car
      : category === 'apartments'
      ? Home
      : category === 'cameras'
      ? Camera
      : category === 'laptops'
      ? Laptop
      : category === 'agricultural-equipment'
      ? Tractor
      : category === 'construction-equipment'
      ? Hammer
      : category === 'generators'
      ? Zap
      : category === 'event-equipment'
      ? Music
      : Wrench;

  return (
    <div className="w-full h-full bg-slate-100 flex flex-col justify-between p-5">
      <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
        <span>Equipment Specs</span>
        <span className="font-mono">NPR</span>
      </div>
      <div className="my-auto flex flex-col items-center text-center gap-3">
        <div className="w-12 h-12 rounded-2xl bg-white border border-slate-200 flex items-center justify-center text-slate-800">
          <Icon className="w-6 h-6" />
        </div>
        <div className="space-y-1 max-w-xs">
          <p className="text-sm font-semibold text-slate-900 line-clamp-2">{alt}</p>
          {specs.length > 0 && (
            <p className="text-xs text-slate-500">{specs.slice(0, 2).join(' · ')}</p>
          )}
        </div>
      </div>
      <div className="text-[11px] text-slate-400">RentAnything Preview</div>
    </div>
  );
}

export const RentalMedia: React.FC<RentalMediaProps> = ({
  src,
  alt,
  category,
  specs,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || src.startsWith('studio://') || failed) {
    return (
      <div className={`w-full h-full overflow-hidden ${className}`}>
        <StudioGraphic
          descriptor={src || 'studio://generic'}
          alt={alt}
          category={category}
          specs={specs}
        />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
};

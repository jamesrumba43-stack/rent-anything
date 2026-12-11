import React from 'react';
import rentAnythingLogo from '../assets/rentanything-logo.png';

interface BrandLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  xs: 'w-7 h-7 rounded-md',
  sm: 'w-9 h-9 md:w-10 md:h-10 rounded-lg',
  md: 'w-12 h-12 rounded-xl',
  lg: 'w-16 h-16 rounded-2xl',
  xl: 'w-24 h-24 rounded-2xl',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'sm',
  className = '',
}) => {
  return (
    <img
      src={rentAnythingLogo}
      alt="RentAnything logo"
      loading="eager"
      decoding="async"
      className={`${SIZE_CLASSES[size]} aspect-square object-contain bg-white border border-slate-200/80 shadow-xs shrink-0 ${className}`.trim()}
    />
  );
};

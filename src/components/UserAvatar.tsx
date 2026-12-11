import React, { useEffect, useState } from 'react';
import { User as UserIcon } from 'lucide-react';

interface UserAvatarProps {
  src?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-6 h-6',
  sm: 'w-8 h-8',
  md: 'w-10 h-10',
  lg: 'w-12 h-12',
  xl: 'w-24 h-24',
};

const ICON_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
  lg: 'w-6 h-6',
  xl: 'w-10 h-10',
};

export const UserAvatar: React.FC<UserAvatarProps> = ({
  src,
  name = 'User',
  size = 'sm',
  className = '',
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const cleanSrc = typeof src === 'string' ? src.trim() : '';
  const showImage = Boolean(cleanSrc) && !imgError;

  return (
    <span
      className={`${SIZE_CLASSES[size]} rounded-full bg-slate-100 border border-slate-200 text-slate-500 inline-flex items-center justify-center overflow-hidden shrink-0 ${className}`.trim()}
    >
      {showImage ? (
        <img
          src={cleanSrc}
          alt={name ? `${name} profile picture` : 'Profile picture'}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <UserIcon className={ICON_CLASSES[size]} aria-hidden="true" />
      )}
    </span>
  );
};

import { useEffect, useState } from 'react';

function getInitials(name = '') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function UserAvatar({
  src = '',
  name = '',
  size = 'md',
  className = '',
}) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const sizeClasses = {
    xs: 'w-7 h-7 text-[11px]',
    sm: 'w-8 h-8 text-[12px]',
    md: 'w-10 h-10 text-[13px]',
    lg: 'w-16 h-16 text-[18px]',
    xl: 'w-20 h-20 text-[22px]',
  }[size] || 'w-10 h-10 text-[13px]';

  const showImage = Boolean(src) && !imgError;

  if (showImage) {
    return (
      <img
        src={src}
        alt={name ? `${name} avatar` : 'User avatar'}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClasses} rounded-full object-cover border border-[#E2E5EC] dark:border-[#252A36] shrink-0 bg-[#EEF0F4] dark:bg-[#1A1E28] ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name ? `${name} initials` : 'User initials'}
      className={`${sizeClasses} rounded-full shrink-0 inline-flex items-center justify-center font-display font-semibold tracking-tight bg-[#EFF6FF] text-[#1D4ED8] border border-[#BFDBFE] dark:bg-[#1E3A8A]/40 dark:text-[#93C5FD] dark:border-[#1D4ED8]/40 select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
}

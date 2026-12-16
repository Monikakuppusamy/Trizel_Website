'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useTheme } from 'next-themes';

import { cn } from '@kit/ui/utils';

function LogoImage({
  className,
  width = 300,
  companyLogo,
  collapsed = false,
}: {
  className?: string;
  width?: number;
  companyLogo?: string | null;
  collapsed?: boolean;
}) {
  const [imageError, setImageError] = useState(false);
  const { resolvedTheme } = useTheme();
  
  let logoSrc;
  let logoAlt;
  
  if (collapsed) {
    // Use app icons when collapsed
    logoSrc = resolvedTheme === 'dark' ? '/images/app_white.svg' : '/images/app_black.svg';
    logoAlt = 'Trizel Icon';
  } else {
    // Use full logo when expanded
    logoSrc = companyLogo && !imageError ? companyLogo : '/images/trizel-logo.svg';
    logoAlt = companyLogo && !imageError ? 'Company Logo' : 'Trizel Logo';
  }

  return (
    <Image
      src={logoSrc}
      alt={logoAlt}
      width={collapsed ? 40 : width}
      height={collapsed ? 40 : Math.round((width * 350) / 1291)} // Maintain aspect ratio
      className={cn(
        collapsed ? 'w-[40px] h-[40px]' : 'w-[80px] lg:w-[95px]',
        'transition-all duration-300',
        className
      )}
      priority
      onError={() => setImageError(true)}
    />
  );
}

export function AppLogo({
  href,
  label,
  className,
  companyLogo,
  collapsed = false,
}: {
  href?: string | null;
  className?: string;
  label?: string;
  companyLogo?: string | null;
  collapsed?: boolean;
}) {
  if (href === null) {
    return <LogoImage className={className} companyLogo={companyLogo} collapsed={collapsed} />;
  }

  return (
    <Link aria-label={label ?? 'Home Page'} href={href ?? '/'} prefetch={true}>
      <LogoImage className={className} companyLogo={companyLogo} collapsed={collapsed} />
    </Link>
  );
}

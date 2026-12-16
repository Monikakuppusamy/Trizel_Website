'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';

import { LogIn } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { PersonalAccountDropdown } from '@kit/accounts/personal-account-dropdown';
import { useSignOut } from '@kit/supabase/hooks/use-sign-out';
import { JWTUserData } from '@kit/supabase/types';
import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';

import featuresFlagConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';

const ModeToggle = dynamic(
  () =>
    import('@kit/ui/mode-toggle').then((mod) => ({
      default: mod.ModeToggle,
    })),
  { ssr: false },
);

const MobileModeToggle = dynamic(
  () =>
    import('@kit/ui/mobile-mode-toggle').then((mod) => ({
      default: mod.MobileModeToggle,
    })),
  { ssr: false },
);

const paths = {
  home: pathsConfig.app.home,
};

const features = {
  enableThemeToggle: featuresFlagConfig.enableThemeToggle,
};

export function SiteHeaderAccountSection({
  user,
}: {
  user: JWTUserData | null;
}) {
  const signOut = useSignOut();

  if (user) {
    return (
      <PersonalAccountDropdown
        showProfileName={false}
        paths={paths}
        features={features}
        user={user}
        signOutRequested={() => signOut.mutateAsync()}
      />
    );
  }

  return <AuthButtonsWrapper />;
}

// Wrapper to avoid hydration mismatch with i18n translations
const AuthButtonsWrapper = dynamic(() => Promise.resolve(AuthButtons), {
  ssr: false,
});

function AuthButtons() {
  const { t } = useTranslation('auth');

  return (
    <div
      className={
        'animate-in fade-in flex items-center gap-x-2 duration-150 ease-out'
      }
    >
      <div className={'hidden md:flex'}>
        <If condition={features.enableThemeToggle}>
          <ModeToggle />
        </If>
      </div>

      <div className={'md:hidden'}>
        <If condition={features.enableThemeToggle}>
          <MobileModeToggle />
        </If>
      </div>

      <div className={'flex items-center gap-x-2'}>
        {/* the front door's sign-in button: solid blue with its icon, to the same sign-in page */}
        <Link
          href={pathsConfig.auth.signIn}
          data-test="site-header-sign-in"
          className={
            'hidden h-9 items-center gap-2 rounded-[10px] bg-[var(--primary-solid)] px-4 text-[13px] font-semibold text-[var(--primary-solid-foreground)] no-underline shadow-[var(--elev-xs)] transition-colors duration-150 ease-out hover:bg-[var(--primary-solid-hover)] md:inline-flex'
          }
        >
          <LogIn className={'h-4 w-4'} strokeWidth={1.75} aria-hidden />
          {t('signIn')}
        </Link>

        {featuresFlagConfig.enableSignup && (
          <Button
            asChild
            className="text-xs md:text-sm"
            variant={'default'}
            size={'sm'}
          >
            <Link href={pathsConfig.auth.signUp}>{t('signUp')}</Link>
          </Button>
        )}
      </div>
    </div>
  );
}

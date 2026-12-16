import Link from 'next/link';

import { LogIn, Menu } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { NavigationMenu, NavigationMenuList } from '@kit/ui/navigation-menu';
import { Trans } from '@kit/ui/trans';

import featureFlagsConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';

import { marketingThemeStyle } from './marketing-theme';
import { SiteNavigationItem } from './site-navigation-item';

// The landing page's sections, as the Trizel front door's header lists them. Each points at the home page's section
// (/#id), so the link also works from the blog or the contact page.
const sectionLinks = {
  Workflow: {
    label: 'marketing:landing.nav.workflow',
    path: '/#platform',
  },
  Journey: {
    label: 'marketing:landing.nav.journey',
    path: '/#how',
  },
  Why: {
    label: 'marketing:landing.nav.why',
    path: '/#why',
  },
};

const baseLinks = {
  Blog: {
    label: 'marketing:blog',
    path: '/blog',
  },
  Contact: {
    label: 'marketing:contact',
    path: '/contact',
  },
};

// Conditionally add pricing and FAQ links based on feature flags
const conditionalLinks = {
  ...(featureFlagsConfig.enablePricing && {
    Pricing: {
      label: 'marketing:pricing',
      path: '/pricing',
    },
  }),
  ...(featureFlagsConfig.enableFaq && {
    FAQ: {
      label: 'marketing:faq',
      path: '/faq',
    },
  }),
};

const links = { ...sectionLinks, ...baseLinks, ...conditionalLinks };

export function SiteNavigation(props: { signedIn: boolean }) {
  const NavItems = Object.values(links).map((item) => {
    return (
      <SiteNavigationItem key={item.path} path={item.path}>
        <Trans i18nKey={item.label} />
      </SiteNavigationItem>
    );
  });

  return (
    <>
      <div className={'hidden items-center justify-center md:flex'}>
        <NavigationMenu>
          <NavigationMenuList className={'gap-x-1'}>
            {NavItems}
          </NavigationMenuList>
        </NavigationMenu>
      </div>

      <div className={'flex justify-start sm:items-center md:hidden'}>
        <MobileDropdown signedIn={props.signedIn} />
      </div>
    </>
  );
}

function MobileDropdown(props: { signedIn: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={'Open Menu'}>
        <Menu className={'h-8 w-8'} />
      </DropdownMenuTrigger>

      {/* the panel is portalled outside the page's theme box, so it carries the marketing theme itself */}
      <DropdownMenuContent
        className={'marketing-theme w-full'}
        style={marketingThemeStyle()}
      >
        {Object.values(links).map((item) => {
          const className = 'flex w-full h-full items-center';

          return (
            <DropdownMenuItem key={item.path} asChild>
              <Link className={className} href={item.path}>
                <Trans i18nKey={item.label} />
              </Link>
            </DropdownMenuItem>
          );
        })}

        {/* Sign in is hidden in the header at phone width, so the menu offers it to a visitor who is not signed in */}
        {props.signedIn ? null : (
          <DropdownMenuItem asChild>
            <Link
              className={'flex h-full w-full items-center gap-2'}
              href={pathsConfig.auth.signIn}
              data-test="site-menu-sign-in"
            >
              <LogIn className={'h-4 w-4'} strokeWidth={1.75} aria-hidden />
              <Trans i18nKey={'auth:signIn'} />
            </Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

import { CreditCard, Home, User, DollarSign, FileText, BookOpen } from 'lucide-react';
import { z } from 'zod';

import { NavigationConfigSchema } from '@kit/ui/navigation-schema';

import featureFlagsConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';

const iconClasses = 'w-4';

export function getPersonalAccountNavigationWithApplications(
  hasApplications: boolean,
  isSuperAdmin: boolean = false,
  isBlogMember: boolean = false,
) {
  const routes = [
    {
      label: 'common:routes.application',
      children: [
        {
          label: 'common:routes.home',
          path: pathsConfig.app.home,
          Icon: <Home className={iconClasses} />,
          end: true,
        },
        featureFlagsConfig.enablePricing
          ? {
              label: 'Pricing Plans',
              path: '/pricing',
              Icon: <DollarSign className={iconClasses} />,
            }
          : undefined,
        hasApplications
          ? {
              label: 'My Applications',
              path: '/home/applications',
              Icon: <FileText className={iconClasses} />,
            }
          : undefined,
        // blog membership, not super-admin: the portal is for whoever manages
        // the blog. Super admins count as members via public.is_blog_member().
        isBlogMember
          ? {
              label: 'Blog',
              path: '/home/blog',
              Icon: <BookOpen className={iconClasses} />,
            }
          : undefined,
      ].filter((item): item is NonNullable<typeof item> => Boolean(item)),
    },
    {
      label: 'common:routes.settings',
      children: [
        {
          label: 'common:routes.profile',
          path: pathsConfig.app.personalAccountSettings,
          Icon: <User className={iconClasses} />,
        },
        featureFlagsConfig.enablePersonalAccountBilling
          ? {
              label: 'common:routes.billing',
              path: pathsConfig.app.personalAccountBilling,
              Icon: <CreditCard className={iconClasses} />,
            }
          : undefined,
      ].filter((route): route is NonNullable<typeof route> => !!route),
    },
  ] satisfies z.infer<typeof NavigationConfigSchema>['routes'];

  return NavigationConfigSchema.parse({
    routes,
    style: process.env.NEXT_PUBLIC_USER_NAVIGATION_STYLE,
    sidebarCollapsed: process.env.NEXT_PUBLIC_HOME_SIDEBAR_COLLAPSED,
    sidebarCollapsedStyle: process.env.NEXT_PUBLIC_SIDEBAR_COLLAPSIBLE_STYLE,
  });
}
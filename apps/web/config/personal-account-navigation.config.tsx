import { CreditCard, Home, User, DollarSign, Activity } from 'lucide-react';
import { z } from 'zod';

import { NavigationConfigSchema } from '@kit/ui/navigation-schema';

import featureFlagsConfig from '~/config/feature-flags.config';
import {
  filterHiddenNavItems,
  type NavNode,
} from '~/config/hidden-nav-items';
import pathsConfig from '~/config/paths.config';

const iconClasses = 'w-4';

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
      {
        label: 'Usage & Billing',
        path: '/home/usage',
        Icon: <Activity className={iconClasses} />,
      },
      featureFlagsConfig.enablePricing
        ? {
            label: 'Pricing Plans',
            path: '/pricing',
            Icon: <DollarSign className={iconClasses} />,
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

export const personalAccountNavigationConfig = NavigationConfigSchema.parse({
  // Hide the parked menu items (their routes still exist and work directly).
  routes: filterHiddenNavItems(routes as NavNode[]),
  style: process.env.NEXT_PUBLIC_USER_NAVIGATION_STYLE,
  sidebarCollapsed: process.env.NEXT_PUBLIC_HOME_SIDEBAR_COLLAPSED,
  sidebarCollapsedStyle: process.env.NEXT_PUBLIC_SIDEBAR_COLLAPSIBLE_STYLE,
});

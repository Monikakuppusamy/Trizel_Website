import {
  CreditCard,
  LayoutDashboard,
  Settings,
  Users,
  FileText,
  DollarSign,
  Building2,
  Package,
  Link,
  Link2Off,
  Truck,
  Shield,
  Globe,
  GitCompare,
  ListTodo,
  Receipt,
  ClipboardList,
  Ruler
} from 'lucide-react';

import { NavigationConfigSchema } from '@kit/ui/navigation-schema';

import featureFlagsConfig from '~/config/feature-flags.config';
import {
  filterHiddenNavItems,
  type NavNode,
} from '~/config/hidden-nav-items';
import pathsConfig from '~/config/paths.config';

const iconClasses = 'w-4';

const getShipperRoutes = (account: string) => [
  {
    label: 'common:routes.application',
    children: [
      {
        label: 'common:routes.dashboard',
        path: pathsConfig.app.accountHome.replace('[account]', account),
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'Vendor Management',
        path: `/home/${account}/vendors`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
        children: [
          {
            label: 'My Rate Cards',
            path: `/home/${account}/rate-cards`,
            Icon: <FileText className={iconClasses} />,
            end: true,
          },
          {
            label: 'Rate Comparison',
            path: `/home/${account}/rate-cards/compare`,
            Icon: <GitCompare className={iconClasses} />,
          },
        ],
      },
      {
        label: 'Invoice Validation',
        path: `/home/${account}/invoices`,
        Icon: <FileText className={iconClasses} />,
      },
      {
        label: 'Tasks',
        path: `/home/${account}/tasks`,
        Icon: <ListTodo className={iconClasses} />,
      },
      {
        label: 'Purchase Orders',
        path: `/home/${account}/purchase-orders`,
        Icon: <ClipboardList className={iconClasses} />,
      },
      {
        label: 'Shipments',
        path: `/home/${account}/shipments`,
        Icon: <Package className={iconClasses} />,
      },
      {
        label: 'Unmatched POs',
        path: `/home/${account}/shipments/unmatched-pos`,
        Icon: <Link2Off className={iconClasses} />,
      },
      featureFlagsConfig.enablePricing
        ? {
            label: 'Pricing Plans',
            path: '/pricing',
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
  {
    label: 'common:routes.settings',
    collapsible: false,
    children: [
      {
        label: 'Company Profile',
        path: `/home/${account}/settings/profile`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Charge Codes',
        path: `/home/${account}/charge-codes`,
        Icon: <FileText className={iconClasses} />,
      },
      {
        label: 'Units of Measurement',
        path: `/home/${account}/units-of-measurement`,
        Icon: <Ruler className={iconClasses} />,
      },
      {
        label: 'common:routes.settings',
        path: createPath(pathsConfig.app.accountSettings, account),
        Icon: <Settings className={iconClasses} />,
      },
      {
        label: 'common:routes.members',
        path: createPath(pathsConfig.app.accountMembers, account),
        Icon: <Users className={iconClasses} />,
      },
      {
        label: 'Dashboard Settings',
        path: createPath(pathsConfig.app.accountSettings + '/dashboard', account),
        Icon: <LayoutDashboard className={iconClasses} />,
      },
      {
        label: 'teams:roles.title',
        path: createPath(pathsConfig.app.accountSettings + '/roles', account),
        Icon: <Shield className={iconClasses} />,
      },
      {
        label: 'Tax Rates',
        path: `/home/${account}/settings/tax-rates`,
        Icon: <Receipt className={iconClasses} />,
      },
      featureFlagsConfig.enableTeamAccountBilling
        ? {
            label: 'common:routes.billing',
            path: createPath(pathsConfig.app.accountBilling, account),
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
];

// LSP-specific routes for logistics service providers
const getLSPRoutes = (account: string) => [
  {
    label: 'LSP Portal',
    children: [
      {
        label: 'Dashboard',
        path: pathsConfig.app.accountHome.replace('[account]', account),
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'My Customers',
        path: `/home/${account}/customers`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Partner Network',
        path: `/home/${account}/partners`,
        Icon: <Link className={iconClasses} />,
      },
      {
        label: 'Tasks',
        path: `/home/${account}/tasks`,
        Icon: <ListTodo className={iconClasses} />,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
        children: [
          {
            label: 'My Rate Cards',
            path: `/home/${account}/rate-cards`,
            Icon: <FileText className={iconClasses} />,
            end: true,
          },

        ],
      },
      {
        label: 'Assigned POs',
        path: `/home/${account}/assigned-pos`,
        Icon: <ClipboardList className={iconClasses} />,
      },
      {
        label: 'Shipments',
        path: `/home/${account}/shipments`,
        Icon: <Truck className={iconClasses} />,
      },
      featureFlagsConfig.enablePricing
        ? {
            label: 'Pricing Plans',
            path: '/pricing',
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
  {
    label: 'Settings',
    collapsible: false,
    children: [
      {
        label: 'Company Profile',
        path: `/home/${account}/settings/profile`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Team Members',
        path: createPath(pathsConfig.app.accountMembers, account),
        Icon: <Users className={iconClasses} />,
      },
      {
        label: 'Roles & Permissions',
        path: createPath(pathsConfig.app.accountSettings + '/roles', account),
        Icon: <Shield className={iconClasses} />,
      },
      {
        label: 'Dashboard Settings',
        path: createPath(pathsConfig.app.accountSettings + '/dashboard', account),
        Icon: <LayoutDashboard className={iconClasses} />,
      },
      {
        label: 'Charge Code Mappings',
        path: `/home/${account}/settings/charge-code-mappings`,
        Icon: <FileText className={iconClasses} />,
      },
      {
        label: 'Charge Templates',
        path: `/home/${account}/charge-templates`,
        Icon: <Package className={iconClasses} />,
      },
      {
        label: 'Tax Rates',
        path: `/home/${account}/settings/tax-rates`,
        Icon: <Receipt className={iconClasses} />,
      },
      featureFlagsConfig.enableTeamAccountBilling
        ? {
            label: 'Billing',
            path: createPath(pathsConfig.app.accountBilling, account),
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
];

// Fallback to show all features for existing accounts without type
// Limited routes for customers accessing LSP accounts
const getCustomerRoutes = (account: string) => [
  {
    label: 'Customer Portal',
    children: [
      {
        label: 'Dashboard',
        path: pathsConfig.app.accountHome.replace('[account]', account),
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
        children: [
          {
            label: 'My Rate Cards',
            path: `/home/${account}/rate-cards`,
            Icon: <FileText className={iconClasses} />,
            end: true,
          },
          {
            label: 'Rate Comparison',
            path: `/home/${account}/rate-cards/compare`,
            Icon: <GitCompare className={iconClasses} />,
          },
        ],
      },
      {
        label: 'Shipments',
        path: `/home/${account}/shipments`,
        Icon: <Truck className={iconClasses} />,
      },
      featureFlagsConfig.enablePricing
        ? {
            label: 'Pricing Plans',
            path: '/pricing',
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
];

// Limited routes for vendors accessing shipper accounts
const getVendorRoutes = (account: string) => [
  {
    label: 'Vendor Portal',
    children: [
      {
        label: 'Dashboard',
        path: pathsConfig.app.accountHome.replace('[account]', account),
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'Vendor Profile',
        path: `/home/${account}/vendor-profile`,
        Icon: <Building2 className={iconClasses} />,
      },
      {
        label: 'Purchase Orders',
        path: `/home/${account}/purchase-orders`,
        Icon: <ClipboardList className={iconClasses} />,
      },
      {
        label: 'Shipments',
        path: `/home/${account}/shipments`,
        Icon: <Truck className={iconClasses} />,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
        children: [
          {
            label: 'My Rate Cards',
            path: `/home/${account}/rate-cards`,
            Icon: <FileText className={iconClasses} />,
            end: true,
          },

        ],
      },
      {
        label: 'Charge Codes',
        path: `/home/${account}/charge-codes`,
        Icon: <FileText className={iconClasses} />,
      },
      {
        label: 'Units of Measurement',
        path: `/home/${account}/units-of-measurement`,
        Icon: <Ruler className={iconClasses} />,
      },
    ],
  },
];

// Limited routes for partners accessing LSP accounts
const getPartnerRoutes = (account: string) => [
  {
    label: 'Partner Portal',
    children: [
      {
        label: 'Dashboard',
        path: pathsConfig.app.accountHome.replace('[account]', account),
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/partners/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
      },
    ],
  },
];

const getDefaultRoutes = (account: string) => [
  {
    label: 'common:routes.application',
    children: [
      {
        label: 'common:routes.dashboard',
        path: pathsConfig.app.accountHome.replace('[account]', account),
        Icon: <LayoutDashboard className={iconClasses} />,
        end: true,
      },
      {
        label: 'Invoice Management',
        path: `/home/${account}/invoices`,
        Icon: <FileText className={iconClasses} />,
      },
      {
        label: 'Rate Cards',
        path: `/home/${account}/rate-cards`,
        Icon: <DollarSign className={iconClasses} />,
      },
      featureFlagsConfig.enablePricing
        ? {
            label: 'Pricing Plans',
            path: '/pricing',
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
  {
    label: 'common:routes.settings',
    collapsible: false,
    children: [
      {
        label: 'common:routes.settings',
        path: createPath(pathsConfig.app.accountSettings, account),
        Icon: <Settings className={iconClasses} />,
      },
      {
        label: 'common:routes.members',
        path: createPath(pathsConfig.app.accountMembers, account),
        Icon: <Users className={iconClasses} />,
      },
      {
        label: 'Dashboard Settings',
        path: createPath(pathsConfig.app.accountSettings + '/dashboard', account),
        Icon: <LayoutDashboard className={iconClasses} />,
      },
      {
        label: 'teams:roles.title',
        path: createPath(pathsConfig.app.accountSettings + '/roles', account),
        Icon: <Shield className={iconClasses} />,
      },
      {
        label: 'Tax Rates',
        path: `/home/${account}/settings/tax-rates`,
        Icon: <Receipt className={iconClasses} />,
      },
      featureFlagsConfig.enableTeamAccountBilling
        ? {
            label: 'common:routes.billing',
            path: createPath(pathsConfig.app.accountBilling, account),
            Icon: <CreditCard className={iconClasses} />,
          }
        : undefined,
    ].filter(Boolean),
  },
];

export function getTeamAccountSidebarConfig(
  account: string,
  accountType?: 'lsp' | 'shipper',
  isVendor?: boolean,
  isCustomer?: boolean,
  isSubcontractor?: boolean,
  isPartner?: boolean
) {
  let routes;
  
  // If the user is a partner accessing an LSP account, show limited routes
  if (isPartner && accountType === 'lsp') {
    routes = getPartnerRoutes(account);
  }
  // If the user is a customer accessing an LSP account, show limited routes
  else if (isCustomer && accountType === 'lsp') {
    routes = getCustomerRoutes(account);
  }
  // If the user is a vendor accessing a shipper account, show limited routes
  else if (isVendor && accountType === 'shipper') {
    routes = getVendorRoutes(account);
  }
  // If the user is a subcontractor/partner accessing a primary LSP account, show limited routes
  else if (isSubcontractor && accountType === 'lsp') {
    routes = getPartnerRoutes(account);
  } else {
    switch (accountType) {
      case 'lsp':
        routes = getLSPRoutes(account);
        break;
      case 'shipper':
        routes = getShipperRoutes(account);
        break;
      default:
        routes = getDefaultRoutes(account);
    }
  }

  // Hide the parked menu items (their routes still exist and work directly).
  routes = filterHiddenNavItems(routes as NavNode[]);

  return NavigationConfigSchema.parse({
    routes,
    style: process.env.NEXT_PUBLIC_TEAM_NAVIGATION_STYLE,
    sidebarCollapsed: process.env.NEXT_PUBLIC_TEAM_SIDEBAR_COLLAPSED,
    sidebarCollapsedStyle: process.env.NEXT_PUBLIC_SIDEBAR_COLLAPSIBLE_STYLE,
  });
}

function createPath(path: string, account: string) {
  return path.replace('[account]', account);
}
'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  LayoutDashboard,
  Users,
  Truck,
  Package,
  CreditCard,
  Ruler,
  MapPin,
  Globe,
  GitBranch,
  FileText,
  DollarSign,
  FileCheck,
  BarChart3,
  FileQuestion,
  Activity,
  TrendingUp,
  ChevronRight,
  Receipt,
  Coins,
  Settings2
} from 'lucide-react';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '@kit/ui/shadcn-sidebar';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';

import { AppLogo } from '~/components/app-logo';
import { ProfileAccountDropdownContainer } from '~/components/personal-account-dropdown-container';

export function AdminSidebar() {
  const path = usePathname();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className={'m-2'}>
        <AppLogo href={'/admin'} className="max-w-full" />
      </SidebarHeader>

      <SidebarContent>
        {/* Overview Section */}
        <SidebarGroup>
          <SidebarGroupLabel>Overview</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuButton isActive={path === '/admin'} asChild>
                <Link className={'flex gap-2.5'} href={'/admin'}>
                  <LayoutDashboard className={'h-4'} />
                  <span>Dashboard</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Account Management */}
        <SidebarGroup>
          <SidebarGroupLabel>Account Management</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuButton
                isActive={path.includes('/admin/accounts')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/accounts'}
                >
                  <Users className={'h-4'} />
                  <span>Accounts</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/account-applications')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/account-applications'}
                >
                  <FileCheck className={'h-4'} />
                  <span>Applications</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/subscription-requests')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/subscription-requests'}
                >
                  <FileQuestion className={'h-4'} />
                  <span>Subscription Requests</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Billing & Pricing */}
        <SidebarGroup>
          <SidebarGroupLabel>Billing & Pricing</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuButton
                isActive={path.includes('/admin/pricing')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/pricing'}
                >
                  <DollarSign className={'h-4'} />
                  <span>Pricing Tiers</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuItem>
                <Collapsible defaultOpen={path.includes('/admin/usage')}>
                  <CollapsibleTrigger asChild>
                    <SidebarMenuButton className="w-full">
                      <BarChart3 className={'h-4'} />
                      <span>Usage & Analytics</span>
                      <ChevronRight className="ml-auto h-4 w-4 transition-transform duration-200 data-[state=open]:rotate-90" />
                    </SidebarMenuButton>
                  </CollapsibleTrigger>
                  <CollapsibleContent>
                    <SidebarMenuSub>
                      <SidebarMenuSubItem>
                        <SidebarMenuSubButton 
                          isActive={path === '/admin/usage'}
                          asChild
                        >
                          <Link href="/admin/usage">
                            <span>Usage Overview</span>
                          </Link>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                      <SidebarMenuSubItem>
                        <SidebarMenuSubButton 
                          isActive={path.includes('/admin/usage/realtime')}
                          asChild
                        >
                          <Link href="/admin/usage/realtime">
                            <Activity className="h-3 w-3 mr-2" />
                            <span>Real-time Monitor</span>
                          </Link>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                      <SidebarMenuSubItem>
                        <SidebarMenuSubButton 
                          isActive={path.includes('/admin/usage/analytics')}
                          asChild
                        >
                          <Link href="/admin/usage/analytics">
                            <TrendingUp className="h-3 w-3 mr-2" />
                            <span>Analytics Dashboard</span>
                          </Link>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    </SidebarMenuSub>
                  </CollapsibleContent>
                </Collapsible>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {/* Platform Configuration */}
        <SidebarGroup>
          <SidebarGroupLabel>Platform Configuration</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuButton
                isActive={path.includes('/admin/service-types')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/service-types'}
                >
                  <Package className={'h-4'} />
                  <span>Service Types</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/charge-codes')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/charge-codes'}
                >
                  <CreditCard className={'h-4'} />
                  <span>Charge Codes</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/tax-management')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/tax-management'}
                >
                  <Receipt className={'h-4'} />
                  <span>Tax Configuration</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/carriers')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/carriers'}
                >
                  <Truck className={'h-4'} />
                  <span>Global Carriers</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/uom-management')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/uom-management'}
                >
                  <Ruler className={'h-4'} />
                  <span>Units of Measure</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/currencies')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/currencies'}
                >
                  <Coins className={'h-4'} />
                  <span>Currencies</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/countries')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/countries'}
                >
                  <Globe className={'h-4'} />
                  <span>Countries</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/locations')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/locations'}
                >
                  <MapPin className={'h-4'} />
                  <span>Locations</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/incoterms')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/incoterms'}
                >
                  <FileText className={'h-4'} />
                  <span>Incoterms</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/platform-settings')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/platform-settings'}
                >
                  <Settings2 className={'h-4'} />
                  <span>Platform Settings</span>
                </Link>
              </SidebarMenuButton>

              <SidebarMenuButton
                isActive={path.includes('/admin/transport-mode-mappings')}
                asChild
              >
                <Link
                  className={'flex size-full gap-2.5'}
                  href={'/admin/transport-mode-mappings'}
                >
                  <GitBranch className={'h-4'} />
                  <span>Transport Mappings</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <ProfileAccountDropdownContainer />
      </SidebarFooter>
    </Sidebar>
  );
}

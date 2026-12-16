'use client';

import type { User } from '@supabase/supabase-js';
import { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { 
  ChevronLeft, 
  ChevronRight, 
  Menu,
  Search,
  Bell,
  LogOut,
  Settings,
  User as UserIcon,
  HelpCircle,
  Moon,
  Sun
} from 'lucide-react';

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarSeparator,
} from '@kit/ui/shadcn-sidebar';

import { Button } from '@kit/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@kit/ui/avatar';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@kit/ui/tooltip';
import { cn } from '@kit/ui/cn';
import { Badge } from '@kit/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';

import { ProfileAccountDropdownContainer } from '~/components/personal-account-dropdown-container';
import { AppLogo } from '~/components/app-logo';
import { getTeamAccountSidebarConfig } from '~/config/team-account-navigation-enhanced.config';
import { TeamAccountNotifications } from '~/home/[account]/_components/team-account-notifications';
import { TeamAccountAccountsSelector } from '../_components/team-account-accounts-selector';

type AccountModel = {
  label: string | null;
  value: string | null;
  image: string | null;
};

interface ModernSidebarProps {
  account: string;
  accountId: string;
  accountPictureUrl?: string | null;
  accounts: AccountModel[];
  user: User;
  accountType?: 'lsp' | 'shipper';
  isVendor?: boolean;
  isCustomer?: boolean;
  isSubcontractor?: boolean;
  isPartner?: boolean;
}

export function TeamAccountLayoutSidebarModern({
  account,
  accountId,
  accountPictureUrl,
  accounts,
  user,
  accountType,
  isVendor,
  isCustomer,
  isSubcontractor,
  isPartner,
}: ModernSidebarProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState(false);
  const pathname = usePathname();

  const config = getTeamAccountSidebarConfig(
    account,
    accountType,
    isVendor,
    isCustomer,
    isSubcontractor,
    isPartner
  );

  useEffect(() => {
    const checkMobile = () => setIsMobile(window.innerWidth < 768);
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  useEffect(() => {
    // Check for dark mode preference
    const isDark = document.documentElement.classList.contains('dark');
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Reading DOM state on mount
    setIsDarkMode(isDark);
  }, []);

  const toggleDarkMode = () => {
    document.documentElement.classList.toggle('dark');
    setIsDarkMode(!isDarkMode);
  };

  const renderNavItem = (item: any, depth = 0) => {
    const isActive = pathname === item.path || 
      (item.path && pathname.startsWith(item.path) && !item.end);
    
    const hasChildren = item.children && item.children.length > 0;

    return (
      <SidebarMenuItem key={item.path || item.label}>
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <SidebarMenuButton
                asChild
                className={cn(
                  'relative group transition-all duration-200 rounded-lg',
                  'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
                  isActive && 'bg-gradient-to-r from-sidebar-accent to-sidebar-accent/50',
                  isActive && 'text-sidebar-primary font-medium',
                  depth > 0 && 'ml-6'
                )}
              >
                <a href={item.path || '#'} className="flex items-center gap-3 px-3 py-2.5">
                  {isActive && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-[60%] bg-gradient-to-b from-primary to-primary/60 rounded-r-full" />
                  )}
                  
                  {item.Icon && (
                    <span className={cn(
                      'transition-all duration-200',
                      isActive && 'text-primary',
                      'group-hover:scale-110'
                    )}>
                      {item.Icon}
                    </span>
                  )}
                  
                  {!isCollapsed && (
                    <span className="flex-1 text-sm">
                      {item.label}
                    </span>
                  )}
                  
                  {!isCollapsed && item.badge && (
                    <Badge variant="secondary" className="ml-auto">
                      {item.badge}
                    </Badge>
                  )}
                </a>
              </SidebarMenuButton>
            </TooltipTrigger>
            {isCollapsed && (
              <TooltipContent side="right" className="z-50">
                {item.label}
              </TooltipContent>
            )}
          </Tooltip>
        </TooltipProvider>

        {hasChildren && !isCollapsed && (
          <div className="ml-6 mt-1 space-y-1">
            {item.children.map((child: any) => renderNavItem(child, depth + 1))}
          </div>
        )}
      </SidebarMenuItem>
    );
  };

  return (
    <div className={cn(
      'relative flex h-screen transition-all duration-300',
      isCollapsed ? 'w-20' : 'w-64'
    )}>
      <Sidebar 
        collapsible="icon"
        className={cn(
          'sidebar-modern border-r border-sidebar-border',
          isDarkMode && 'sidebar-modern-dark'
        )}
      >
        {/* Header */}
        <SidebarHeader className="sidebar-header-glass px-4 py-3 h-auto">
          <div className="flex items-center justify-between gap-2">
            {!isCollapsed ? (
              <>
                <AppLogo 
                  companyLogo={accountPictureUrl} 
                  className="h-10"
                  href={null}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => setIsCollapsed(true)}
                  className="ml-auto hover:bg-sidebar-accent"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
              </>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsCollapsed(false)}
                className="mx-auto hover:bg-sidebar-accent"
              >
                <Menu className="h-5 w-5" />
              </Button>
            )}
          </div>

          {!isCollapsed && (
            <div className="mt-4">
              <TeamAccountAccountsSelector
                userId={user.id}
                selectedAccount={account}
                accounts={accounts}
              />
            </div>
          )}
        </SidebarHeader>

        {/* Search Bar */}
        {!isCollapsed && (
          <div className="px-4 py-2">
            <Button
              variant="outline"
              className="w-full justify-start text-muted-foreground hover:bg-sidebar-accent"
              onClick={() => setIsSearchOpen(true)}
            >
              <Search className="mr-2 h-4 w-4" />
              Search...
            </Button>
          </div>
        )}

        {/* Navigation */}
        <SidebarContent className="sidebar-scrollbar px-2">
          <ScrollArea className="flex-1">
            {config.routes.map((group: any) => (
              <SidebarGroup key={group.label}>
                {!isCollapsed && group.label && (
                  <SidebarGroupLabel className="text-xs font-semibold text-sidebar-foreground/60 uppercase tracking-wider px-3 py-2">
                    {group.label}
                  </SidebarGroupLabel>
                )}
                <SidebarGroupContent>
                  <SidebarMenu>
                    {group.children?.map((item: any) => renderNavItem(item))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </SidebarGroup>
            ))}
          </ScrollArea>
        </SidebarContent>

        {/* Footer */}
        <SidebarFooter className="border-t border-sidebar-border p-2">
          {/* Quick Actions */}
          <div className={cn(
            'flex items-center gap-1 mb-2',
            isCollapsed ? 'justify-center' : 'justify-between px-2'
          )}>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={toggleDarkMode}
                    className="hover:bg-sidebar-accent"
                  >
                    {isDarkMode ? (
                      <Sun className="h-4 w-4" />
                    ) : (
                      <Moon className="h-4 w-4" />
                    )}
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  {isDarkMode ? 'Light Mode' : 'Dark Mode'}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>

            {!isCollapsed && (
              <>
                <TeamAccountNotifications
                  userId={user.id}
                  accountId={accountId}
                />
                
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="hover:bg-sidebar-accent"
                      >
                        <HelpCircle className="h-4 w-4" />
                      </Button>
                    </TooltipTrigger>
                    <TooltipContent>Help & Support</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              </>
            )}
          </div>

          {/* User Profile */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className={cn(
                  'w-full justify-start p-2 h-auto hover:bg-sidebar-accent',
                  isCollapsed && 'justify-center'
                )}
              >
                <Avatar className="h-8 w-8">
                  <AvatarImage src={user.user_metadata?.avatar_url} />
                  <AvatarFallback>
                    {user.email?.charAt(0).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
                {!isCollapsed && (
                  <div className="ml-3 text-left flex-1">
                    <p className="text-sm font-medium">
                      {user.user_metadata?.full_name || user.email?.split('@')[0]}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {user.email}
                    </p>
                  </div>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>My Account</DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem>
                <UserIcon className="mr-2 h-4 w-4" />
                Profile
              </DropdownMenuItem>
              <DropdownMenuItem>
                <Settings className="mr-2 h-4 w-4" />
                Settings
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive">
                <LogOut className="mr-2 h-4 w-4" />
                Sign Out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </SidebarFooter>
      </Sidebar>

      {/* Mobile Overlay */}
      {isMobile && !isCollapsed && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setIsCollapsed(true)}
        />
      )}
    </div>
  );
}
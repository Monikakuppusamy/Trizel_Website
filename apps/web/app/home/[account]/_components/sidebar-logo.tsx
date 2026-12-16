'use client';

import { useSidebar } from '@kit/ui/shadcn-sidebar';
import { AppLogo } from '~/components/app-logo';

export function SidebarLogo({ 
  accountPictureUrl 
}: { 
  accountPictureUrl?: string | null;
}) {
  const { state } = useSidebar();
  const isCollapsed = state === 'collapsed';

  return (
    <div className={'flex justify-center py-2 border-t pt-4'}>
      <AppLogo 
        companyLogo={accountPictureUrl} 
        className={isCollapsed ? "w-[40px] h-[40px]" : "w-[100px] lg:w-[120px]"}
        collapsed={isCollapsed}
        href={null}
      />
    </div>
  );
}
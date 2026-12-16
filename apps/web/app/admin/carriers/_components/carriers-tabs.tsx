'use client';

import { useRouter, useSearchParams } from 'next/navigation';

import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';

interface CarriersTabsProps {
  activeTab: string;
  pendingCount: number;
  children: {
    active: React.ReactNode;
    pending: React.ReactNode;
    rejected: React.ReactNode;
  };
}

export function CarriersTabs({
  activeTab,
  pendingCount,
  children,
}: CarriersTabsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleTabChange = (value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value === 'active') {
      params.delete('tab');
    } else {
      params.set('tab', value);
    }
    // Reset pagination when switching tabs
    params.delete('page');

    const queryString = params.toString();
    router.push(`/admin/carriers${queryString ? `?${queryString}` : ''}`);
  };

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
      <TabsList data-test="carriers-tabs">
        <TabsTrigger value="active" data-test="carriers-tab-active">
          Active Carriers
        </TabsTrigger>
        <TabsTrigger
          value="pending"
          className="flex items-center gap-2"
          data-test="carriers-tab-pending"
        >
          Pending Review
          {pendingCount > 0 && (
            <Badge
              variant="destructive"
              className="ml-1 h-5 min-w-[20px] px-1.5 text-xs"
              data-test="pending-tab-badge"
            >
              {pendingCount}
            </Badge>
          )}
        </TabsTrigger>
        <TabsTrigger value="rejected" data-test="carriers-tab-rejected">
          Rejected
        </TabsTrigger>
      </TabsList>

      <TabsContent value="active">{children.active}</TabsContent>
      <TabsContent value="pending">{children.pending}</TabsContent>
      <TabsContent value="rejected">{children.rejected}</TabsContent>
    </Tabs>
  );
}

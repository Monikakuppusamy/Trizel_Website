'use client';

import { Tabs, TabsList, TabsTrigger } from '@kit/ui/tabs';
import type { ShipmentPhaseTab } from '../_lib/server/shipment-queries';

const TAB_LABELS: Record<ShipmentPhaseTab, string> = {
  all: 'Active Shipments',
  at_risk: 'At Risk',
  origin: 'Origin',
  in_transit: 'In Transit',
  final_mile: 'Destination',
  delayed: 'Delayed',
  delivered: 'Delivered',
};

const TAB_ORDER: ShipmentPhaseTab[] = ['all', 'at_risk', 'origin', 'in_transit', 'final_mile', 'delayed', 'delivered'];

interface ShipmentPhaseTabsProps {
  activeTab: ShipmentPhaseTab;
  onTabChange: (tab: ShipmentPhaseTab) => void;
}

export function ShipmentPhaseTabs({ activeTab, onTabChange }: ShipmentPhaseTabsProps) {
  return (
    <Tabs value={activeTab} onValueChange={(v) => onTabChange(v as ShipmentPhaseTab)}>
      <TabsList>
        {TAB_ORDER.map((tab) => (
          <TabsTrigger key={tab} value={tab} data-test={`tab-${tab}`}>
            {TAB_LABELS[tab]}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  );
}

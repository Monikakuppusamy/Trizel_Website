'use client';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import type { ShipmentDetail } from '../_lib/server/shipment-detail-queries';
import { MilestoneTimeline } from './milestone-timeline';
import { AuditLogTab } from './audit-log-tab';
import { EtaHistoryTab } from './eta-history-tab';
import { ShipmentCommentsTab } from './shipment-comments-tab';

interface ShipmentDetailTabsProps {
  shipment: ShipmentDetail;
  accountId: string;
  accountSlug: string;
  canEditMilestones: boolean;
}

export function ShipmentDetailTabs({
  shipment,
  accountId,
  accountSlug,
  canEditMilestones,
}: ShipmentDetailTabsProps) {
  return (
    <Tabs defaultValue="timeline" data-test="shipment-detail-tabs">
      <TabsList className="mb-4">
        <TabsTrigger value="timeline">Timeline</TabsTrigger>
        <TabsTrigger value="eta-history">ETA History</TabsTrigger>
        <TabsTrigger value="audit-log">Audit Log</TabsTrigger>
        <TabsTrigger value="comments">Comments</TabsTrigger>
      </TabsList>

      <TabsContent value="timeline">
        <MilestoneTimeline
          milestones={shipment.milestones}
          shipmentId={shipment.id}
          accountId={accountId}
          accountSlug={accountSlug}
          canEditMilestones={canEditMilestones}
          mblNumber={shipment.mbl_number}
          masterBillId={shipment.master_bill_id}
        />
      </TabsContent>

      <TabsContent value="eta-history">
        <EtaHistoryTab shipmentId={shipment.id} accountId={accountId} />
      </TabsContent>

      <TabsContent value="audit-log">
        <AuditLogTab shipmentId={shipment.id} accountId={accountId} />
      </TabsContent>

      <TabsContent value="comments">
        <ShipmentCommentsTab shipmentId={shipment.id} accountId={accountId} />
      </TabsContent>
    </Tabs>
  );
}

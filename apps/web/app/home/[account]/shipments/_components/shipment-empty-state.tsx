import { Package, SearchX } from 'lucide-react';
import type { ShipmentPhaseTab } from '../_lib/server/shipment-queries';

const TAB_MESSAGES: Record<ShipmentPhaseTab, string> = {
  all: 'No active shipments — all shipments have been delivered or completed.',
  at_risk: 'No at-risk shipments — all active shipments are on track.',
  origin: 'No shipments in origin phase.',
  in_transit: 'No shipments currently in transit.',
  final_mile: 'No shipments in destination.',
  delayed: 'No delayed shipments — great news, everything is on schedule!',
  delivered: 'No delivered shipments yet.',
};

interface ShipmentEmptyStateProps {
  type: 'tab' | 'search';
  activeTab: ShipmentPhaseTab;
  searchTerm?: string;
}

export function ShipmentEmptyState({ type, activeTab, searchTerm }: ShipmentEmptyStateProps) {
  if (type === 'search') {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center">
        <SearchX className="text-muted-foreground mb-4 h-12 w-12" />
        <h3 className="mb-1 text-lg font-semibold">No results found</h3>
        <p className="text-muted-foreground text-sm">
          No results for &ldquo;{searchTerm}&rdquo; — try a different search term.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <Package className="text-muted-foreground mb-4 h-12 w-12" />
      <h3 className="mb-1 text-lg font-semibold">No shipments</h3>
      <p className="text-muted-foreground text-sm">{TAB_MESSAGES[activeTab]}</p>
    </div>
  );
}

'use client';

import { useState, useMemo } from 'react';
import { Check, Building2, ChevronDown, ChevronRight } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@kit/ui/card';
import { Checkbox } from '@kit/ui/checkbox';

import type { SelectableRateCard } from '../_lib/server/rate-comparison-filters';

interface RateCardSelectorProps {
  rateCards: SelectableRateCard[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function getStatusBadge(status: string) {
  switch (status) {
    case 'approved':
      return <Badge variant="default" className="text-[10px] px-1.5 py-0 h-4 bg-blue-600">Approved</Badge>;
    case 'submitted':
      return <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">Submitted</Badge>;
    case 'pending_approval':
      return <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4">Pending Approval</Badge>;
    default:
      return <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 capitalize">{status}</Badge>;
  }
}

export function RateCardSelector({ rateCards, selectedIds, onSelectionChange }: RateCardSelectorProps) {
  const [collapsedVendors, setCollapsedVendors] = useState<Set<string>>(new Set());

  // Group rate cards by vendor
  const grouped = useMemo(() => {
    const map = new Map<string, { vendorName: string; cards: SelectableRateCard[] }>();
    for (const rc of rateCards) {
      const key = rc.vendor_account_id || 'unknown';
      if (!map.has(key)) {
        map.set(key, { vendorName: rc.vendor_name || 'Unknown Vendor', cards: [] });
      }
      map.get(key)!.cards.push(rc);
    }
    // Sort cards within each vendor by effective_from descending (newest first)
    map.forEach(group => {
      group.cards.sort((a, b) => {
        if (!a.effective_from) return 1;
        if (!b.effective_from) return -1;
        return b.effective_from.localeCompare(a.effective_from);
      });
    });
    return map;
  }, [rateCards]);

  const toggleCard = (id: string) => {
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter(x => x !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  const toggleVendor = (vendorKey: string) => {
    setCollapsedVendors(prev => {
      const next = new Set(prev);
      if (next.has(vendorKey)) next.delete(vendorKey);
      else next.add(vendorKey);
      return next;
    });
  };

  const selectAll = () => onSelectionChange(rateCards.map(rc => rc.id));
  const clearAll = () => onSelectionChange([]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">Select Rate Cards to Compare</CardTitle>
            <CardDescription className="text-xs">
              {selectedIds.length} of {rateCards.length} selected
              {selectedIds.length >= 2 && ' — ready to compare'}
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={selectAll}>
              Select All
            </Button>
            <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={clearAll}>
              Clear
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="space-y-3">
          {Array.from(grouped.entries()).map(([vendorKey, { vendorName, cards }]) => {
            const isCollapsed = collapsedVendors.has(vendorKey);
            const selectedCount = cards.filter(c => selectedIds.includes(c.id)).length;

            return (
              <div key={vendorKey} className="border rounded-lg overflow-hidden">
                {/* Vendor header */}
                <button
                  type="button"
                  className="flex items-center justify-between w-full px-3 py-2 bg-muted/50 hover:bg-muted/80 transition-colors text-left"
                  onClick={() => toggleVendor(vendorKey)}
                >
                  <div className="flex items-center gap-2">
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                    <Building2 className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium text-sm">{vendorName}</span>
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                      {cards.length} {cards.length === 1 ? 'card' : 'cards'}
                    </Badge>
                  </div>
                  {selectedCount > 0 && (
                    <Badge variant="default" className="text-[10px] px-1.5 py-0 h-4">
                      {selectedCount} selected
                    </Badge>
                  )}
                </button>

                {/* Rate card list */}
                {!isCollapsed && (
                  <div className="divide-y">
                    {cards.map(rc => {
                      const isSelected = selectedIds.includes(rc.id);
                      return (
                        <label
                          key={rc.id}
                          className={`flex items-center gap-3 px-4 py-2.5 cursor-pointer transition-colors ${
                            isSelected ? 'bg-primary/5' : 'hover:bg-muted/30'
                          }`}
                        >
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleCard(rc.id)}
                          />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-medium truncate">
                                {rc.rate_card_name}
                              </span>
                              {getStatusBadge(rc.approval_status)}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              {formatDate(rc.effective_from)} → {formatDate(rc.effective_to)}
                              {' · '}
                              {rc.lane_pair_count} {rc.lane_pair_count === 1 ? 'lane' : 'lanes'}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

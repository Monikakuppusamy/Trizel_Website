'use client';

import { useMemo, useState } from 'react';

import { BadgeCheck, ChevronDown, ChevronUp, Clock, Ship, TrendingDown, Zap } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';
import { Spinner } from '@kit/ui/spinner';

import type { MatchedLaneOption } from '../_lib/server/po-assignment-queries';

type SortKey = 'cost' | 'transit';

interface VendorCompareTableProps {
  options: MatchedLaneOption[];
  actionLabel: string;
  onAction: (option: MatchedLaneOption) => void;
  busyLaneId?: string | null;
  disabled?: boolean;
}

function formatMoney(amount: number, currency: string | null) {
  const value = amount.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return currency ? `${currency} ${value}` : value;
}

/** Sortable vendor-lane comparison with "Lowest cost" / "Fastest" highlights. */
export function VendorCompareTable({
  options,
  actionLabel,
  onAction,
  busyLaneId,
  disabled,
}: VendorCompareTableProps) {
  const [sortBy, setSortBy] = useState<SortKey>('cost');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const cheapestId = useMemo(
    () =>
      options.reduce<MatchedLaneOption | null>(
        (best, o) => (!best || o.total_charge < best.total_charge ? o : best),
        null,
      )?.lane_pair_id,
    [options],
  );
  const fastestId = useMemo(
    () =>
      options.reduce<MatchedLaneOption | null>((best, o) => {
        if (o.transit_time_days == null) return best;
        if (!best || best.transit_time_days == null) return o;
        return o.transit_time_days < best.transit_time_days ? o : best;
      }, null)?.lane_pair_id,
    [options],
  );

  const sorted = useMemo(() => {
    const copy = [...options];
    copy.sort((a, b) =>
      sortBy === 'cost'
        ? a.total_charge - b.total_charge
        : (a.transit_time_days ?? Infinity) - (b.transit_time_days ?? Infinity),
    );
    return copy;
  }, [options, sortBy]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2 text-xs">
        <span className="text-muted-foreground">Sort by</span>
        <Button
          variant={sortBy === 'cost' ? 'secondary' : 'ghost'}
          size="sm"
          className="h-7"
          onClick={() => setSortBy('cost')}
        >
          <TrendingDown className="mr-1 h-3 w-3" /> Lowest cost
        </Button>
        <Button
          variant={sortBy === 'transit' ? 'secondary' : 'ghost'}
          size="sm"
          className="h-7"
          onClick={() => setSortBy('transit')}
        >
          <Zap className="mr-1 h-3 w-3" /> Fastest
        </Button>
      </div>

      {sorted.map((o) => {
        const isOpen = expanded.has(o.lane_pair_id);
        const busy = busyLaneId === o.lane_pair_id;
        return (
          <div key={o.lane_pair_id} className="rounded-lg border p-3" data-test="vendor-compare-row">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{o.lsp_name}</span>
                  <Badge variant="secondary" className="gap-1">
                    <BadgeCheck className="h-3 w-3" /> Matched
                  </Badge>
                  <If condition={o.lane_pair_id === cheapestId}>
                    <Badge variant="success" className="gap-1">
                      <TrendingDown className="h-3 w-3" /> Lowest cost
                    </Badge>
                  </If>
                  <If condition={o.lane_pair_id === fastestId}>
                    <Badge variant="default" className="gap-1">
                      <Zap className="h-3 w-3" /> Fastest
                    </Badge>
                  </If>
                </div>
                <p className="mt-1 text-sm">
                  {o.origin_label}
                  <span className="px-1 text-muted-foreground">→</span>
                  {o.destination_label}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <If condition={Boolean(o.carrier_name)}>
                    <span className="flex items-center gap-1">
                      <Ship className="h-3 w-3" />
                      {o.carrier_name}
                    </span>
                  </If>
                  <If condition={o.transit_time_days != null}>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {o.transit_time_days} days
                    </span>
                  </If>
                  <If condition={Boolean(o.transport_mode)}>
                    <span>{o.transport_mode}</span>
                  </If>
                  <If condition={Boolean(o.container_size)}>
                    <span>{o.container_size}</span>
                  </If>
                </div>
              </div>
              <div className="text-right">
                <p className="text-base font-semibold">{formatMoney(o.total_charge, o.currency)}</p>
                <p className="text-xs text-muted-foreground">total charges</p>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                onClick={() => toggle(o.lane_pair_id)}
              >
                {isOpen ? <ChevronUp className="mr-1 h-3 w-3" /> : <ChevronDown className="mr-1 h-3 w-3" />}
                {o.charges.length} charge{o.charges.length === 1 ? '' : 's'}
              </Button>
              <Button
                size="sm"
                disabled={disabled || busy}
                onClick={() => onAction(o)}
                data-test="vendor-compare-action"
              >
                <If condition={busy}>
                  <Spinner className="mr-2 h-4 w-4" />
                </If>
                {actionLabel}
              </Button>
            </div>

            <If condition={isOpen}>
              <table className="mt-3 w-full border-t pt-3 text-xs">
                <tbody>
                  {o.charges.map((c, i) => (
                    <tr key={i} className="border-b last:border-0">
                      <td className="py-1 pr-2">{c.name}</td>
                      <td className="py-1 pr-2 text-muted-foreground">{c.segment ?? ''}</td>
                      <td className="py-1 text-right">{formatMoney(c.amount, c.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </If>
          </div>
        );
      })}
    </div>
  );
}

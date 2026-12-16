'use client';

import { useState, useMemo } from 'react';
import { ChevronDown, ChevronRight, MapPin, Package, Search, Filter, Truck, Clock, Calendar, FileText, Layers, Info, ChevronUp, ArrowUpDown, LayoutTemplate, Unlink } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { cn } from '@kit/ui/cn';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@kit/ui/collapsible';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import {
  formatCurrencyWithCode,
  formatExchangeRate,
} from '../_lib/utils/currency-helpers';
import { formatUomCode } from '../_lib/uom-display';
import { useDisplayCurrency } from './display-currency-context';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

interface LanePair {
  id: string;
  origin_location_code: string;
  port_of_loading_code: string;
  port_of_discharge_code: string;
  delivery_location_code: string;
  service_scope: string;
  transit_time_days: number | null;
  container_type?: { container_type: string } | null;
  container_size?: { container_size: string } | null;
  lane_valid_from: string | Date | null;
  lane_valid_to: string | Date | null;
  carrier?: { carrier_name: string; carrier_code: string } | null;
  inco_term?: { incoterm_code: string } | null;
}

interface Charge {
  id: string;
  charge_code: {
    charge_code: string;
    charge_name: string;
  } | null;
  charge_amount: number;
  charge_currency: string;
  charge_name?: string;
  charge_description?: string;
  charge_segment?: string;
  uom?: string;
  unit_of_measure?: {
    abbreviation: string;
  } | null;
  rate_type?: string;
  lane_pair?: {
    id: string;
  };
  // Trizel charge code UUID — needed to match percentage charges to their
  // base charges via base_charge_code_ids.
  charge_code_id?: string | null;
  // For percentage (uom === 'percentage') charges: the Trizel charge code
  // UUIDs this percentage applies to. Populated by the upload preview's
  // PCT applies-to selector (see rate-card-preview.tsx).
  base_charge_code_ids?: string[] | null;
  // Currency conversion fields
  exchange_rate_to_base?: number | null;
  base_currency_amount?: number | null;
  // Template linking fields
  charge_template_id?: string | null;
  original_template_id?: string | null;
  is_template_linked?: boolean;
  template_snapshot?: {
    template_name?: string;
    template_id?: string;
    charge_code_id?: string;
    charge_code?: number;
    charge_name?: string;
    amount?: number;
    currency?: string;
    uom?: string;
    applied_at?: string;
    match_score?: number;
    match_details?: {
      origin?: boolean;
      pol?: boolean;
      pod?: boolean;
      destination?: boolean;
      container?: boolean;
    };
  };
}

// Template color palette - used to color-code charges from templates
// Using colors that work in both light and dark modes
const TEMPLATE_COLORS = [
  { bg: 'bg-emerald-50 dark:bg-emerald-950/30', border: 'border-l-4 border-l-emerald-500', text: 'text-emerald-700 dark:text-emerald-400' },
  { bg: 'bg-blue-50 dark:bg-blue-950/30', border: 'border-l-4 border-l-blue-500', text: 'text-blue-700 dark:text-blue-400' },
  { bg: 'bg-violet-50 dark:bg-violet-950/30', border: 'border-l-4 border-l-violet-500', text: 'text-violet-700 dark:text-violet-400' },
  { bg: 'bg-amber-50 dark:bg-amber-950/30', border: 'border-l-4 border-l-amber-500', text: 'text-amber-700 dark:text-amber-400' },
  { bg: 'bg-rose-50 dark:bg-rose-950/30', border: 'border-l-4 border-l-rose-500', text: 'text-rose-700 dark:text-rose-400' },
  { bg: 'bg-cyan-50 dark:bg-cyan-950/30', border: 'border-l-4 border-l-cyan-500', text: 'text-cyan-700 dark:text-cyan-400' },
  { bg: 'bg-fuchsia-50 dark:bg-fuchsia-950/30', border: 'border-l-4 border-l-fuchsia-500', text: 'text-fuchsia-700 dark:text-fuchsia-400' },
  { bg: 'bg-lime-50 dark:bg-lime-950/30', border: 'border-l-4 border-l-lime-500', text: 'text-lime-700 dark:text-lime-400' },
];

// Generate a consistent color index from a template ID
function getTemplateColorIndex(templateId: string): number {
  let hash = 0;
  for (let i = 0; i < templateId.length; i++) {
    const char = templateId.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash) % TEMPLATE_COLORS.length;
}

interface LanePairsAccordionProps {
  lanePairs: LanePair[];
  charges?: Charge[];
  showCharges?: boolean;
  uniqueRoutesCount?: number;
  baseCurrency?: string;
}

type ChargeSortColumn = 'code' | 'type' | 'amount' | 'unit';
type SortDirection = 'asc' | 'desc';

interface ChargeSortState {
  column: ChargeSortColumn;
  direction: SortDirection;
}

function formatDate(dateString: string | Date | null): string {
  if (!dateString) return 'N/A';
  // lane_valid_from/to are date-only ("YYYY-MM-DD"). Use parseDateFromDatabase
  // (builds the date from parts in local time) instead of `new Date(str)` (UTC
  // midnight), so the day doesn't shift for viewers behind UTC — which would
  // otherwise cause a hydration mismatch / wrong day for overseas users.
  const date = parseDateFromDatabase(dateString);
  if (!date || isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString('en-US', {
    year: '2-digit',
    month: 'short',
    day: 'numeric',
  });
}

function getServiceScopeLabel(scope: string): string {
  const scopeMap: Record<string, string> = {
    'door_to_door': 'DTD',
    'door_to_port': 'DTP',
    'port_to_port': 'PTP',
    'port_to_door': 'PTD',
    'cy_cy': 'CY-CY',
    'cy_door': 'CY-DOOR',
    'door_cy': 'DOOR-CY',
    'door_door': 'DOOR-DOOR'
  };
  return scopeMap[scope?.toLowerCase()] || scope?.replace('_', ' ').toUpperCase() || 'N/A';
}

// Generate consistent color for carrier based on name
function getCarrierColor(carrier: string): string {
  const colors = [
    'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-700',
    'bg-green-100 text-green-800 border-green-300 dark:bg-green-950/50 dark:text-green-300 dark:border-green-700',
    'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-700',
    'bg-yellow-100 text-yellow-800 border-yellow-300 dark:bg-yellow-950/50 dark:text-yellow-300 dark:border-yellow-700',
    'bg-pink-100 text-pink-800 border-pink-300 dark:bg-pink-950/50 dark:text-pink-300 dark:border-pink-700',
    'bg-indigo-100 text-indigo-800 border-indigo-300 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-700',
    'bg-red-100 text-red-800 border-red-300 dark:bg-red-950/50 dark:text-red-300 dark:border-red-700',
    'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-700',
  ];

  let hash = 0;
  for (let i = 0; i < carrier.length; i++) {
    hash = carrier.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length] ?? '';
}

// Get service scope color
function getServiceScopeColor(scope: string): string {
  const colorMap: Record<string, string> = {
    'door_to_door': 'bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-700',
    'door_to_port': 'bg-green-100 text-green-800 border-green-300 dark:bg-green-950/50 dark:text-green-300 dark:border-green-700',
    'port_to_port': 'bg-orange-100 text-orange-800 border-orange-300 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-700',
    'port_to_door': 'bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-700',
  };
  return colorMap[scope?.toLowerCase()] || '';
}

// Helper function to safely convert a value to a string for comparison
function toSortableString(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  return String(value);
}


/**
 * Renders a dual-currency amount display for a charge.
 * When the charge currency differs from the base currency and base_currency_amount is available,
 * shows: "CNY 2,185.00 (AUD 436.52)" with the base amount in muted parentheses.
 * When currencies match or no base_currency_amount, shows the charge amount only.
 *
 * Special case: percentage charges (uom === 'PCT') render the raw
 * percentage plus a computed amount derived from the base charges this %
 * applies to (looked up via base_charge_code_ids against allCharges on the
 * same lane). Example: "39% → 171.60 AUD" with the base-charge list and
 * calculation visible in a tooltip.
 */
function ChargeAmountDisplay({
  charge,
  baseCurrency,
  allCharges = [],
}: {
  charge: Charge;
  baseCurrency: string;
  // All charges on the same lane pair — needed so a percentage charge can
  // find its base charges and compute the actual monetary amount.
  allCharges?: Charge[];
}) {
  const chargeCurrency = charge.charge_currency || 'USD';
  const isPercentage = charge.uom === 'PCT';

  // Convert base-currency amounts to the user-selected display currency. When
  // the selected currency has no rate, `displayRate` is 1 and we show the base.
  const { displayCurrency, rate: displayRate, hasRate, chargeBaseAmount } =
    useDisplayCurrency(baseCurrency);
  const displayCode = hasRate ? displayCurrency : baseCurrency;

  // Percentage renderer: compute the derived amount on the fly from the
  // sibling charges on this lane. Works whether base_currency_amount in
  // the DB was back-computed correctly or still holds the raw % value.
  if (isPercentage) {
    const baseIds = Array.isArray(charge.base_charge_code_ids)
      ? charge.base_charge_code_ids
      : [];
    const baseCharges =
      baseIds.length > 0
        ? allCharges.filter(
            (c) => c.charge_code_id && baseIds.includes(c.charge_code_id),
          )
        : [];
    const baseSumInBase = baseCharges.reduce((sum, c) => {
      const v = Number(chargeBaseAmount(c));
      return sum + (Number.isFinite(v) ? v : 0);
    }, 0);
    const pct = Number(charge.charge_amount) || 0;
    const computed = (baseSumInBase * pct) / 100;

    const baseNames = baseCharges
      .map((c) => c.charge_code?.charge_name ?? c.charge_description ?? 'Unknown')
      .filter(Boolean);
    const baseLabel =
      baseNames.length === 0
        ? 'no base selected'
        : baseNames.length === 1
          ? baseNames[0]
          : `${baseNames.length} charges`;

    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex flex-col items-center">
              <span className="font-medium">
                {pct}% <span className="text-xs text-muted-foreground">of {baseLabel}</span>
              </span>
              {baseCharges.length > 0 ? (
                <span className="text-xs text-muted-foreground">
                  = {formatCurrencyWithCode(computed * displayRate, displayCode)}
                </span>
              ) : (
                <span className="text-xs text-destructive">base not linked</span>
              )}
            </div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {baseCharges.length === 0 ? (
              <p className="text-xs">
                This percentage charge has no base charge linked. Re-upload
                the rate card and pick an &ldquo;applies to&rdquo; in the
                preview, or edit the rate card to set it.
              </p>
            ) : (
              <div className="space-y-1 text-xs">
                <p className="font-medium">
                  {pct}% applied to:
                </p>
                <ul className="space-y-0.5">
                  {baseCharges.map((c) => (
                    <li key={c.id} className="font-mono">
                      {c.charge_code?.charge_code ?? '?'}{' '}
                      {c.charge_code?.charge_name ?? ''} ={' '}
                      {formatCurrencyWithCode(
                        Number(chargeBaseAmount(c)) * displayRate,
                        displayCode,
                      )}
                    </li>
                  ))}
                </ul>
                <p className="font-mono border-t pt-1 mt-1">
                  Sum × {pct}% = {formatCurrencyWithCode(computed * displayRate, displayCode)}
                </p>
              </div>
            )}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  // base amount per active rate mode (upload-time vs current); raw fallback when
  // the charge has no base info at all.
  const hasBase =
    charge.base_currency_amount != null || chargeCurrency === baseCurrency;
  const baseAmount = chargeBaseAmount(charge);

  // Primary = amount in the selected display currency (baseAmount × rate);
  // secondary (muted) = the original charge-currency amount for context.
  if (hasBase) {
    const showOriginal = chargeCurrency !== displayCode;
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex flex-col items-center">
              <span className="font-medium">
                {formatCurrencyWithCode(baseAmount * displayRate, displayCode)}
              </span>
              {showOriginal ? (
                <span className="text-xs text-muted-foreground">
                  ({formatCurrencyWithCode(charge.charge_amount, chargeCurrency)})
                </span>
              ) : null}
            </div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            <p className="text-xs font-mono">
              {formatExchangeRate(
                charge.charge_amount,
                charge.exchange_rate_to_base,
                baseAmount,
                chargeCurrency,
                baseCurrency,
              )}
            </p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  // No base amount on file — can't convert; show the raw charge amount.
  return (
    <span className="font-medium">
      {formatCurrencyWithCode(charge.charge_amount, chargeCurrency)}
    </span>
  );
}

export function LanePairsAccordion({ lanePairs, charges = [], showCharges = true, uniqueRoutesCount, baseCurrency = 'USD' }: LanePairsAccordionProps) {
  const [expandedLanes, setExpandedLanes] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [filterScope, setFilterScope] = useState<string>('all');
  const [groupByRoute, setGroupByRoute] = useState(true);
  const [expandedCarriers, setExpandedCarriers] = useState<Set<string>>(new Set());
  const [chargeSortState, setChargeSortState] = useState<Record<string, ChargeSortState>>({});
  const [chargeSegmentFilter, setChargeSegmentFilter] = useState<string>('all');

  const routesCount = uniqueRoutesCount ?? lanePairs.length;

  // Collect unique segments across all charges for the filter
  const availableSegments = useMemo(() => {
    const segments = new Set<string>();
    charges.forEach(c => {
      const seg = c.charge_segment || c.rate_type || 'GENERAL';
      segments.add(seg);
    });
    return Array.from(segments).sort();
  }, [charges]);

  // Build template color map for consistent coloring across all charges
  const templateColorMap = useMemo(() => {
    const map = new Map<string, typeof TEMPLATE_COLORS[0]>();
    charges.forEach(charge => {
      if (charge.is_template_linked && charge.charge_template_id && !map.has(charge.charge_template_id)) {
        const colorIndex = getTemplateColorIndex(charge.charge_template_id);
        map.set(charge.charge_template_id, TEMPLATE_COLORS[colorIndex]!);
      }
    });
    return map;
  }, [charges]);

  const getChargeTemplateColor = (charge: Charge) => {
    if (charge.is_template_linked && charge.charge_template_id) {
      return templateColorMap.get(charge.charge_template_id);
    }
    return undefined;
  };

  // Group charges by lane pair
  const chargesByLanePair = charges.reduce((acc, charge) => {
    const lanePairId = charge.lane_pair?.id;
    if (!lanePairId) return acc;
    if (!acc[lanePairId]) {
      acc[lanePairId] = [];
    }
    acc[lanePairId]!.push(charge);
    return acc;
  }, {} as Record<string, Charge[]>);

  // Filter lane pairs based on search and filter — space-separated AND
  // matching across location codes, carrier, container, incoterm, service scope.
  const filteredLanePairs = lanePairs.filter(lp => {
    // Scope filter
    const normalizeScope = (scope: string) => scope?.toLowerCase().replace(/_/g, '_');
    const matchesFilter = filterScope === 'all' ||
      normalizeScope(lp.service_scope) === normalizeScope(filterScope);
    if (!matchesFilter) return false;

    // Search filter — multi-keyword AND
    if (!searchTerm) return true;
    const tokens = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return true;

    const parts: string[] = [];
    if (lp.origin_location_code) parts.push(lp.origin_location_code);
    if (lp.port_of_loading_code) parts.push(lp.port_of_loading_code);
    if (lp.port_of_discharge_code) parts.push(lp.port_of_discharge_code);
    if (lp.delivery_location_code) parts.push(lp.delivery_location_code);
    if (lp.carrier?.carrier_code) parts.push(lp.carrier.carrier_code);
    if (lp.carrier?.carrier_name) parts.push(lp.carrier.carrier_name);
    if (lp.container_type?.container_type) parts.push(lp.container_type.container_type);
    if (lp.container_size?.container_size) parts.push(lp.container_size.container_size);
    if (lp.inco_term?.incoterm_code) parts.push(lp.inco_term.incoterm_code);
    if (lp.service_scope) parts.push(lp.service_scope);

    const haystack = parts.join(' ').toLowerCase();
    return tokens.every(token => haystack.includes(token));
  });

  // Group lane pairs by route if enabled
  const groupedLanePairs = groupByRoute ? (() => {
    const groups = new Map<string, typeof lanePairs>();

    filteredLanePairs.forEach(lp => {
      const transitGroup = lp.transit_time_days ? Math.floor(lp.transit_time_days / 3) * 3 : 0;
      const routeKey = `${lp.origin_location_code || 'UNECE'}-${lp.port_of_loading_code || 'POL'}-` +
                      `${lp.port_of_discharge_code || 'POD'}-${lp.delivery_location_code || 'UNECE'}-` +
                      `${lp.service_scope}-${transitGroup}`;

      if (!groups.has(routeKey)) {
        groups.set(routeKey, []);
      }
      groups.get(routeKey)!.push(lp);
    });

    return Array.from(groups.values());
  })() : filteredLanePairs.map(lp => [lp]);

  const toggleLane = (laneId: string) => {
    setExpandedLanes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(laneId)) {
        newSet.delete(laneId);
      } else {
        newSet.add(laneId);
      }
      return newSet;
    });
  };

  const expandAll = () => {
    setExpandedLanes(new Set(filteredLanePairs.map(lp => lp.id)));
  };

  const collapseAll = () => {
    setExpandedLanes(new Set());
  };

  const handleChargeSort = (lanePairId: string, column: ChargeSortColumn) => {
    setChargeSortState(prev => {
      const current = prev[lanePairId];
      const newDirection: SortDirection =
        current?.column === column && current.direction === 'asc' ? 'desc' : 'asc';
      return {
        ...prev,
        [lanePairId]: { column, direction: newDirection }
      };
    });
  };

  const sortCharges = (chargeList: Charge[], lanePairId: string): Charge[] => {
    const sortState = chargeSortState[lanePairId];
    if (!sortState) {
      return [...chargeList].sort((a, b) => {
        const codeA = toSortableString(a.charge_code?.charge_code);
        const codeB = toSortableString(b.charge_code?.charge_code);
        return codeA.localeCompare(codeB);
      });
    }

    return [...chargeList].sort((a, b) => {
      let comparison = 0;
      switch (sortState.column) {
        case 'code':
          comparison = toSortableString(a.charge_code?.charge_code).localeCompare(
            toSortableString(b.charge_code?.charge_code)
          );
          break;
        case 'type':
          comparison = toSortableString(a.charge_segment || a.rate_type).localeCompare(
            toSortableString(b.charge_segment || b.rate_type)
          );
          break;
        case 'amount':
          comparison = (Number(a.base_currency_amount ?? a.charge_amount) || 0) - (Number(b.base_currency_amount ?? b.charge_amount) || 0);
          break;
        case 'unit':
          comparison = toSortableString(formatUomCode(a.uom || a.unit_of_measure?.abbreviation)).localeCompare(
            toSortableString(formatUomCode(b.uom || b.unit_of_measure?.abbreviation))
          );
          break;
      }
      return sortState.direction === 'asc' ? comparison : -comparison;
    });
  };

  const SortableHeader = ({
    column,
    label,
    lanePairId,
    className
  }: {
    column: ChargeSortColumn;
    label: string;
    lanePairId: string;
    className?: string;
  }) => {
    const sortState = chargeSortState[lanePairId];
    const isActive = sortState?.column === column;

    return (
      <TableHead
        className={cn(
          "cursor-pointer hover:bg-muted/50 select-none transition-colors",
          className
        )}
        onClick={() => handleChargeSort(lanePairId, column)}
      >
        <div className={cn(
          "flex items-center gap-1",
          className?.includes('text-center') && "justify-center",
          className?.includes('text-right') && "justify-end"
        )}>
          {label}
          {isActive ? (
            sortState.direction === 'asc' ? (
              <ChevronUp className="h-3 w-3" />
            ) : (
              <ChevronDown className="h-3 w-3" />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 text-muted-foreground/50" />
          )}
        </div>
      </TableHead>
    );
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-lg">Lane Pairs</CardTitle>
            <CardDescription className="text-xs">
              {routesCount} routes &bull; {lanePairs.length} items &bull; {filteredLanePairs.length} shown
            </CardDescription>
          </div>
          <div className="flex gap-2">
            <Button
              variant={groupByRoute ? "default" : "outline"}
              size="sm"
              onClick={() => setGroupByRoute(!groupByRoute)}
            >
              <Layers className="h-3 w-3 mr-1" />
              {groupByRoute ? 'Ungroup' : 'Group Similar'}
            </Button>
            <Button variant="outline" size="sm" onClick={expandAll}>
              Expand All
            </Button>
            <Button variant="outline" size="sm" onClick={collapseAll}>
              Collapse All
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {/* Search and Filter Bar */}
        <div className="flex gap-4 mb-6">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by location, carrier, container, incoterm..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterScope} onValueChange={setFilterScope}>
            <SelectTrigger className="w-[180px]">
              <Filter className="mr-2 h-4 w-4" />
              <SelectValue placeholder="Filter by scope" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Scopes</SelectItem>
              <SelectItem value="door_to_door">Door to Door (DTD)</SelectItem>
              <SelectItem value="door_to_port">Door to Port (DTP)</SelectItem>
              <SelectItem value="port_to_port">Port to Port (PTP)</SelectItem>
              <SelectItem value="port_to_door">Port to Door (PTD)</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Lane Pairs List */}
        <div className="space-y-2">
          {filteredLanePairs.length === 0 ? (
            <div className="text-center py-8">
              <MapPin className="mx-auto h-12 w-12 text-muted-foreground" />
              <h3 className="mt-2 text-sm font-semibold">No lane pairs found</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                Try adjusting your search or filter criteria
              </p>
            </div>
          ) : (
            groupedLanePairs.map((lanePairGroup, groupIndex) => {
              const primaryLane = lanePairGroup[0];
              if (!primaryLane) return null;

              const groupKey = `group-${groupIndex}`;
              const isExpanded = expandedLanes.has(primaryLane.id);
              const showAllCarriers = expandedCarriers.has(groupKey);

              const carriers = Array.from(new Set(lanePairGroup.flatMap(lp =>
                lp.carrier?.carrier_code || []
              ).filter(Boolean)));

              const containerSizes = Array.from(new Set(lanePairGroup.map(lp =>
                lp.container_size?.container_size
              ).filter(Boolean)));

              const containerTypes = Array.from(new Set(lanePairGroup.map(lp =>
                lp.container_type?.container_type
              ).filter(Boolean)));

              const transitTimes = lanePairGroup.map(lp => lp.transit_time_days).filter(Boolean) as number[];
              const minTransit = transitTimes.length ? Math.min(...transitTimes) : null;
              const maxTransit = transitTimes.length ? Math.max(...transitTimes) : null;

              const isGrouped = groupByRoute && lanePairGroup.length > 1;

              return (
                <Collapsible
                  key={primaryLane.id}
                  open={isExpanded}
                  onOpenChange={() => toggleLane(primaryLane.id)}
                >
                  <CollapsibleTrigger asChild>
                    <div className={cn(
                      "flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
                      "hover:bg-muted/50",
                      isExpanded && "bg-muted/30"
                    )}>
                      <Button variant="ghost" size="sm" className="p-0 h-auto">
                        {isExpanded ? (
                          <ChevronDown className="h-3 w-3" />
                        ) : (
                          <ChevronRight className="h-3 w-3" />
                        )}
                      </Button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <MapPin className="h-3 w-3 text-muted-foreground flex-shrink-0" />
                          <span className="font-medium text-sm">
                            {primaryLane.origin_location_code || 'UNECE'} {'\u2192'} {primaryLane.delivery_location_code || 'UNECE'}
                          </span>
                          {(primaryLane.port_of_loading_code || primaryLane.port_of_discharge_code) && (
                            <span className="text-xs text-muted-foreground">
                              (via {primaryLane.port_of_loading_code || 'POL'} {'\u2192'} {primaryLane.port_of_discharge_code || 'POD'})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                          {carriers.length > 0 && (
                            <div className="flex items-center gap-1 flex-wrap">
                              <Truck className="h-3 w-3 flex-shrink-0" />
                              {(!isGrouped || showAllCarriers || carriers.length <= 3) ? (
                                carriers.map((carrier, idx) => (
                                  <Badge
                                    key={idx}
                                    variant="outline"
                                    className={cn("text-xs", getCarrierColor(carrier))}
                                  >
                                    {carrier}
                                  </Badge>
                                ))
                              ) : (
                                <>
                                  {carriers.slice(0, 2).map((carrier, idx) => (
                                    <Badge
                                      key={idx}
                                      variant="outline"
                                      className={cn("text-xs", getCarrierColor(carrier))}
                                    >
                                      {carrier}
                                    </Badge>
                                  ))}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-5 px-1 text-xs"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setExpandedCarriers(prev => {
                                        const next = new Set(prev);
                                        if (next.has(groupKey)) {
                                          next.delete(groupKey);
                                        } else {
                                          next.add(groupKey);
                                        }
                                        return next;
                                      });
                                    }}
                                  >
                                    +{carriers.length - 2} more
                                  </Button>
                                </>
                              )}
                            </div>
                          )}

                          {(minTransit || maxTransit) && (
                            <div className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              <span>
                                {minTransit === maxTransit ?
                                  `${minTransit} days` :
                                  `${minTransit}-${maxTransit} days`
                                }
                              </span>
                            </div>
                          )}

                          {primaryLane.inco_term && (
                            <div className="flex items-center gap-1">
                              <FileText className="h-3 w-3" />
                              <span>{primaryLane.inco_term.incoterm_code}</span>
                            </div>
                          )}

                          {(primaryLane.lane_valid_from || primaryLane.lane_valid_to) && (
                            <div className="flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              <span>
                                {primaryLane.lane_valid_from ? formatDate(primaryLane.lane_valid_from) : 'N/A'}
                                {' - '}
                                {primaryLane.lane_valid_to ? formatDate(primaryLane.lane_valid_to) : 'N/A'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {primaryLane.service_scope && (
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-xs",
                              getServiceScopeColor(primaryLane.service_scope)
                            )}
                          >
                            {getServiceScopeLabel(primaryLane.service_scope)}
                          </Badge>
                        )}

                        {(containerTypes.length > 0 || containerSizes.length > 0) && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <Package className="h-3 w-3" />
                            <span className="whitespace-nowrap">
                              {containerTypes.join('/') || 'Any'} &bull; {containerSizes.join(', ') || 'Any'}
                            </span>
                          </div>
                        )}

                        {isGrouped && (
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-5 w-5 p-0"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Info className="h-3 w-3" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent className="max-w-sm">
                                <div className="space-y-2 text-xs">
                                  <div>
                                    <strong>Grouped Lane Pairs:</strong> {lanePairGroup.length}
                                  </div>
                                  <div>
                                    <strong>Carriers:</strong> {carriers.join(', ')}
                                  </div>
                                  <div>
                                    <strong>Container Sizes:</strong> {containerSizes.join(', ')}
                                  </div>
                                  {minTransit && (
                                    <div>
                                      <strong>Transit Times:</strong> {minTransit === maxTransit ? `${minTransit} days` : `${minTransit}-${maxTransit} days`}
                                    </div>
                                  )}
                                </div>
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        )}
                      </div>
                    </div>
                  </CollapsibleTrigger>

                  <CollapsibleContent className="px-4">
                    <div className="mt-4 space-y-4 border border-muted rounded-lg p-6 ml-2">
                      {isGrouped && (
                        <div className="mb-4 p-3 bg-muted/30 rounded-lg">
                          <h5 className="text-xs font-medium mb-2">Carrier & Container Details:</h5>
                          <div className="space-y-2">
                            {lanePairGroup.map((lp, idx) => (
                              <div key={idx} className="flex items-center gap-2 text-xs">
                                <Badge
                                  variant="outline"
                                  className={cn("text-xs", getCarrierColor(lp.carrier?.carrier_code || ''))}
                                >
                                  {lp.carrier?.carrier_code || 'Unknown'}
                                </Badge>
                                <span className="text-muted-foreground">
                                  {lp.container_type?.container_type} &bull; {lp.container_size?.container_size} &bull;
                                  {lp.transit_time_days ? ` ${lp.transit_time_days} days` : ' N/A'}
                                  {lp.lane_valid_from && ` \u2022 Valid: ${formatDate(lp.lane_valid_from)}`}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="text-muted-foreground">Transit Time:</span>
                          <span className="ml-2 font-medium">
                            {minTransit ? (
                              minTransit === maxTransit ?
                                `${minTransit} days` :
                                `${minTransit}-${maxTransit} days`
                            ) : 'Not specified'}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground">Validity:</span>
                          <span className="ml-2 font-medium">
                            {formatDate(primaryLane.lane_valid_from)} - {formatDate(primaryLane.lane_valid_to)}
                          </span>
                        </div>
                      </div>

                      {/* Charges Table */}
                      {showCharges && (
                        <>
                        {/* Segment Filter */}
                        {availableSegments.length > 1 && (
                          <div className="mt-4 flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">Segment:</span>
                            <div className="flex gap-1 flex-wrap">
                              <button
                                onClick={() => setChargeSegmentFilter('all')}
                                className={cn(
                                  "px-2 py-0.5 rounded-full text-xs border transition-colors",
                                  chargeSegmentFilter === 'all'
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "bg-muted/50 text-muted-foreground border-transparent hover:border-muted-foreground/30"
                                )}
                              >
                                All
                              </button>
                              {availableSegments.map(seg => (
                                <button
                                  key={seg}
                                  onClick={() => setChargeSegmentFilter(seg)}
                                  className={cn(
                                    "px-2 py-0.5 rounded-full text-xs border transition-colors",
                                    chargeSegmentFilter === seg
                                      ? "bg-primary text-primary-foreground border-primary"
                                      : "bg-muted/50 text-muted-foreground border-transparent hover:border-muted-foreground/30"
                                  )}
                                >
                                  {seg}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                        {lanePairGroup.map((lp, lpIndex) => {
                          const laneCharges = lp.id ? chargesByLanePair[lp.id] || [] : [];
                          if (laneCharges.length === 0) return null;

                          const filteredCharges = chargeSegmentFilter === 'all'
                            ? laneCharges
                            : laneCharges.filter(c => (c.charge_segment || c.rate_type || 'GENERAL') === chargeSegmentFilter);
                          if (filteredCharges.length === 0) return null;

                          const sortedCharges = sortCharges(filteredCharges, lp.id);

                          return (
                            <div key={lpIndex} className="mt-4">
                              <h4 className="text-sm font-medium mb-2">
                                Charges {isGrouped && lanePairGroup.length > 1 ?
                                  `for ${lp.carrier?.carrier_code || 'Carrier'} - ${lp.container_size?.container_size || 'Container'}` :
                                  'for this lane'
                                }
                                {chargeSegmentFilter !== 'all' && (
                                  <span className="text-xs text-muted-foreground ml-2">
                                    ({filteredCharges.length} of {laneCharges.length})
                                  </span>
                                )}
                              </h4>
                              <div className="rounded-md border">
                                <Table>
                                  <TableHeader>
                                    <TableRow>
                                      <SortableHeader
                                        column="code"
                                        label="Charge"
                                        lanePairId={lp.id}
                                      />
                                      <SortableHeader
                                        column="type"
                                        label="Type"
                                        lanePairId={lp.id}
                                      />
                                      <SortableHeader
                                        column="amount"
                                        label="Amount"
                                        lanePairId={lp.id}
                                        className="text-center"
                                      />
                                      <SortableHeader
                                        column="unit"
                                        label="Unit"
                                        lanePairId={lp.id}
                                      />
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {sortedCharges.map((charge) => {
                                      const templateColor = getChargeTemplateColor(charge);
                                      return (
                                      <TableRow
                                        key={charge.id}
                                        className={cn(
                                          templateColor?.border,
                                          templateColor?.bg
                                        )}
                                      >
                                        <TableCell>
                                          <div>
                                            <div className="flex items-center gap-2">
                                              <span className="font-medium">
                                                {Number(charge.charge_code?.charge_code) === 9999 && charge.charge_description
                                                  ? `${charge.charge_code?.charge_name || 'Other Charge'} - ${charge.charge_description}`
                                                  : (charge.charge_code?.charge_code || charge.charge_name || 'Unknown Charge')}
                                              </span>
                                              {charge.is_template_linked && charge.template_snapshot?.template_name && (
                                                <TooltipProvider>
                                                  <Tooltip>
                                                    <TooltipTrigger asChild>
                                                      <Badge variant="outline" className="h-5 gap-1 px-1.5 py-0 text-[10px] font-normal text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30">
                                                        <LayoutTemplate className="h-3 w-3" />
                                                        {charge.template_snapshot.template_name}
                                                      </Badge>
                                                    </TooltipTrigger>
                                                    <TooltipContent className="max-w-xs">
                                                      <div className="space-y-1">
                                                        <p className="font-medium">From Template: {charge.template_snapshot.template_name}</p>
                                                        {charge.template_snapshot.match_score && (
                                                          <p className="text-xs text-muted-foreground">
                                                            Match Score: {charge.template_snapshot.match_score}/4
                                                          </p>
                                                        )}
                                                        {charge.template_snapshot.applied_at && (
                                                          <p className="text-xs text-muted-foreground">
                                                            Applied: {new Date(charge.template_snapshot.applied_at).toLocaleDateString('en-US', { timeZone: 'UTC' })}
                                                          </p>
                                                        )}
                                                      </div>
                                                    </TooltipContent>
                                                  </Tooltip>
                                                </TooltipProvider>
                                              )}
                                              {!charge.is_template_linked && charge.original_template_id && (
                                                <TooltipProvider>
                                                  <Tooltip>
                                                    <TooltipTrigger asChild>
                                                      <Badge variant="outline" className="h-5 gap-1 px-1.5 py-0 text-[10px] font-normal text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30">
                                                        <Unlink className="h-3 w-3" />
                                                        Modified
                                                      </Badge>
                                                    </TooltipTrigger>
                                                    <TooltipContent>
                                                      <p>Originally from template, modified locally</p>
                                                    </TooltipContent>
                                                  </Tooltip>
                                                </TooltipProvider>
                                              )}
                                            </div>
                                            <div className="text-sm text-muted-foreground">
                                              {Number(charge.charge_code?.charge_code) === 9999
                                                ? 'Code: 9999'
                                                : (charge.charge_code?.charge_name || charge.charge_description || 'No description')}
                                            </div>
                                          </div>
                                        </TableCell>
                                        <TableCell>
                                          <Badge variant="outline" className="text-xs">
                                            {charge.charge_segment || charge.rate_type || 'GENERAL'}
                                          </Badge>
                                        </TableCell>
                                        <TableCell className="text-center">
                                          <ChargeAmountDisplay
                                            charge={charge}
                                            baseCurrency={baseCurrency}
                                            allCharges={sortedCharges}
                                          />
                                        </TableCell>
                                        <TableCell>
                                          <Badge variant="outline" className="font-mono text-xs">
                                            {formatUomCode(charge.uom || charge.unit_of_measure?.abbreviation || 'per container')}
                                          </Badge>
                                        </TableCell>
                                      </TableRow>
                                      );
                                    })}
                                  </TableBody>
                                </Table>
                              </div>
                            </div>
                          );
                        })}
                        </>
                      )}
                    </div>
                    {groupIndex < groupedLanePairs.length - 1 && (
                      <div className="mt-6 border-b border-muted" />
                    )}
                  </CollapsibleContent>
                </Collapsible>
              );
            })
          )}
        </div>
      </CardContent>
    </Card>
  );
}

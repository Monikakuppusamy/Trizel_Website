'use client';

import { useState, useEffect, forwardRef, useImperativeHandle, useMemo } from 'react';
import { ChevronDown, ChevronRight, MapPin, Package, Search, Plus, Trash2, Edit2, Truck, Calendar, Clock, FileText, AlertCircle, Layers } from 'lucide-react';
import { parseDateFromDatabase } from '~/lib/utils/date-format';
import { UseFormReturn } from 'react-hook-form';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import {
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { cn } from '@kit/ui/cn';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@kit/ui/collapsible';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@kit/ui/alert-dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

interface ValidationWarning {
  rowIndex: number;
  field: string;
  value: string;
  message: string;
}

// Lookup maps for resolving IDs to display names in collapsed headers.
// Passed from the parent form which holds the reference data.
interface ReferenceLookups {
  carriers?: Array<{ id: string; carrier_name: string; carrier_code: string }>;
  containerTypes?: Array<{ id: string; container_type: string }>;
  containerSizes?: Array<{ id: string; container_size: string }>;
  incoterms?: Array<{ id: string; incoterm_code: string }>;
}

interface LanePairsEditAccordionProps {
  form: UseFormReturn<any>;
  onAddLanePair: () => void;
  onRemoveLanePair: (index: number) => void;
  renderLanePairFields: (index: number, groupIndices?: number[]) => React.ReactNode;
  renderChargesSection?: (index: number, groupIndices?: number[]) => React.ReactNode;
  isEditing?: boolean;
  showCharges?: boolean;
  validationWarnings?: ValidationWarning[];
  referenceLookups?: ReferenceLookups;
  // Callback for propagating charge edits across grouped lane pairs.
  // When in grouped mode, a charge edit on one lane pair should apply
  // to all lane pairs in the same group.
  onUpdateChargeGroup?: (
    lanePairIndices: number[],
    chargeIndex: number,
    field: string,
    value: unknown,
  ) => void;
}

/**
 * Build a fingerprint of a lane pair's charges for grouping.
 * Lane pairs with the same route AND same charge fingerprint are groupable.
 * If any charge differs (amount, code, currency, uom), the lane drops
 * out of the group and shows as an individual row.
 */
/**
 * Build a structural fingerprint of charges for grouping.
 * Uses charge_code_id, currency, and uom — NOT amount.
 * This way editing an amount doesn't cause the lane to drop out of
 * its group mid-edit (which would unmount the side panel).
 */
function chargeFingerprint(charges: any[]): string {
  if (!charges || charges.length === 0) return '[]';
  return charges
    .map((c: any) => `${c.charge_code_id || ''}|${c.charge_currency}|${c.uom || ''}`)
    .sort()
    .join(';;');
}

/**
 * Build a route key for grouping — same origin/POL/POD/destination/scope/container.
 * Carrier is intentionally excluded since we group across carriers.
 */
function routeKey(lp: any): string {
  return [
    lp.origin_location_code || '',
    lp.port_of_loading_code || '',
    lp.port_of_discharge_code || '',
    lp.delivery_location_code || '',
    lp.service_scope || '',
    lp.container_type_id || '',
    lp.container_size_id || '',
  ].join('|');
}

interface LanePairGroup {
  key: string;
  indices: number[];
  lanePairs: any[];
  primaryIndex: number;
  isGrouped: boolean;
  carrierNames: string[];
}

export interface LanePairsEditAccordionRef {
  expandLanePair: (index: number) => void;
  scrollToLanePair: (index: number) => void;
}

export const LanePairsEditAccordion = forwardRef<LanePairsEditAccordionRef, LanePairsEditAccordionProps>(({
  form,
  onAddLanePair,
  onRemoveLanePair,
  renderLanePairFields,
  renderChargesSection,
  isEditing = false,
  showCharges = false,
  validationWarnings = [],
  referenceLookups = {},
  onUpdateChargeGroup,
}, ref) => {
  // Build fast lookup maps from reference data
  const carrierMap = new Map(referenceLookups.carriers?.map(c => [c.id, c]) ?? []);
  const containerTypeMap = new Map(referenceLookups.containerTypes?.map(c => [c.id, c.container_type]) ?? []);
  const containerSizeMap = new Map(referenceLookups.containerSizes?.map(c => [c.id, c.container_size]) ?? []);
  const incotermMap = new Map(referenceLookups.incoterms?.map(c => [c.id, c.incoterm_code]) ?? []);
  const [expandedLanes, setExpandedLanes] = useState<Set<number>>(new Set([0])); // First lane expanded by default
  const [searchTerm, setSearchTerm] = useState('');
  const [deleteIndex, setDeleteIndex] = useState<number | null>(null);
  const [groupByRoute, setGroupByRoute] = useState(false);

  const lanePairs = form.watch('lane_pairs') || [];
  const errors = form.formState.errors;

  // Check if a lane pair has errors
  const hasLanePairErrors = (index: number): boolean => {
    return !!((errors.lane_pairs as any)?.[index]);
  };

  // Get error count for a lane pair
  const getLanePairErrorCount = (index: number): number => {
    const lanePairErrors = (errors.lane_pairs as any)?.[index];
    if (!lanePairErrors) return 0;

    let count = 0;
    const countErrors = (obj: any): void => {
      if (!obj) return;
      Object.keys(obj).forEach(key => {
        if (key === 'message' || key === 'type' || key === 'ref') return;
        if (obj[key]?.message) {
          count++;
        } else if (typeof obj[key] === 'object') {
          countErrors(obj[key]);
        }
      });
    };

    countErrors(lanePairErrors);
    return count;
  };

  // Get human-readable error messages for a lane pair
  const getLanePairErrorMessages = (index: number): string[] => {
    const lanePairErrors = (errors.lane_pairs as any)?.[index];
    if (!lanePairErrors) return [];

    const messages: string[] = [];
    const collectMessages = (obj: any): void => {
      if (!obj) return;
      Object.keys(obj).forEach(key => {
        if (key === 'message' || key === 'type' || key === 'ref') return;
        if (obj[key]?.message) {
          messages.push(obj[key].message as string);
        } else if (typeof obj[key] === 'object') {
          collectMessages(obj[key]);
        }
      });
    };

    collectMessages(lanePairErrors);
    return messages;
  };

  // Map validation warning fields to lane pair property names
  const fieldToLanePairProperty: Record<string, string> = {
    'originPort': 'port_of_loading_code',
    'destinationPort': 'port_of_discharge_code',
    'originLocation': 'origin_location_code',
    'destinationLocation': 'delivery_location_code',
    'incoterm': 'incoterms_id', // Note: this might need special handling
    'currency': 'charge_currency', // For charge-level currency warnings
    'shippingLine': 'carrier_id',
  };

  // Check if a warning matches a specific lane pair based on field values
  const doesWarningMatchLanePair = (warning: ValidationWarning, lanePair: any): boolean => {
    const lanePairProperty = fieldToLanePairProperty[warning.field];

    if (!lanePairProperty) {
      // If we don't have a mapping, fall back to checking all location fields
      const warningValue = warning.value?.toUpperCase?.() || '';
      return (
        lanePair.port_of_loading_code?.toUpperCase?.() === warningValue ||
        lanePair.port_of_discharge_code?.toUpperCase?.() === warningValue ||
        lanePair.origin_location_code?.toUpperCase?.() === warningValue ||
        lanePair.delivery_location_code?.toUpperCase?.() === warningValue
      );
    }

    // Compare the warning value with the lane pair's field value
    const lanePairValue = lanePair[lanePairProperty];
    const warningValue = warning.value;

    // Case-insensitive comparison for codes
    if (typeof lanePairValue === 'string' && typeof warningValue === 'string') {
      return lanePairValue.toUpperCase() === warningValue.toUpperCase();
    }

    return lanePairValue === warningValue;
  };

  // Check if a lane pair has upload validation warnings (match by field values)
  const hasLanePairWarnings = (index: number): boolean => {
    const lanePair = lanePairs[index];
    if (!lanePair) return false;
    return validationWarnings.some(w => doesWarningMatchLanePair(w, lanePair));
  };

  // Expose methods via ref
  useImperativeHandle(ref, () => ({
    expandLanePair: (index: number) => {
      setExpandedLanes(prev => new Set(prev).add(index));
    },
    scrollToLanePair: (index: number) => {
      const element = document.getElementById(`lane-pair-${index}`);
      if (element) {
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }));

  // Filter lane pairs based on search — space-separated AND matching.
  // Typing "COSU 40GP" shows only lanes that match BOTH "COSU" AND "40GP"
  // across any searchable field (location, carrier, container, incoterm,
  // service scope).
  const filteredIndices = lanePairs
    .map((lp: any, index: number) => ({ lp, index }))
    .filter(({ lp }: { lp: any; index: number }) => {
      if (!searchTerm) return true;

      const tokens = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) return true;

      // Build a searchable string from all fields for this lane pair
      const parts: string[] = [];

      // Location codes
      if (lp.origin_location_code) parts.push(lp.origin_location_code);
      if (lp.port_of_loading_code) parts.push(lp.port_of_loading_code);
      if (lp.port_of_discharge_code) parts.push(lp.port_of_discharge_code);
      if (lp.delivery_location_code) parts.push(lp.delivery_location_code);

      // Carrier (resolve from ID)
      const carrierIds = lp.selected_carrier_ids?.length > 0
        ? lp.selected_carrier_ids
        : lp.carrier_id ? [lp.carrier_id] : [];
      for (const id of carrierIds) {
        const c = carrierMap.get(id);
        if (c?.carrier_code) parts.push(c.carrier_code);
        if (c?.carrier_name) parts.push(c.carrier_name);
      }

      // Container type + size (resolve from ID)
      const ctName = containerTypeMap.get(lp.container_type_id);
      const csName = containerSizeMap.get(lp.container_size_id);
      if (ctName) parts.push(ctName);
      if (csName) parts.push(csName);

      // Incoterm (resolve from ID)
      const incotermCode = incotermMap.get(lp.incoterms_id);
      if (incotermCode) parts.push(incotermCode);

      // Service scope
      if (lp.service_scope) parts.push(lp.service_scope);

      const haystack = parts.join(' ').toLowerCase();
      return tokens.every(token => haystack.includes(token));
    })
    .map(({ index }: { lp: any; index: number }) => index);

  // Group filtered lane pairs by route + charge fingerprint.
  // Lane pairs with the same route and identical charges are merged into
  // one group. If any lane pair has a different charge set, it stays
  // as its own row so overrides aren't accidentally bulk-edited.
  const lanePairGroups: LanePairGroup[] = useMemo(() => {
    if (!groupByRoute) {
      // No grouping — each lane pair is its own "group" of 1
      return filteredIndices.map((idx: number) => {
        const lp = lanePairs[idx];
        const cIds = lp.selected_carrier_ids?.length > 0
          ? lp.selected_carrier_ids
          : lp.carrier_id ? [lp.carrier_id] : [];
        const names = cIds
          .map((id: string) => carrierMap.get(id))
          .filter(Boolean)
          .map((c: any) => c.carrier_code || c.carrier_name);
        return {
          key: String(idx),
          indices: [idx],
          lanePairs: [lp],
          primaryIndex: idx,
          isGrouped: false,
          carrierNames: names,
        };
      });
    }

    // Build groups by route key + charge fingerprint
    const groupMap = new Map<string, { indices: number[]; lanePairs: any[] }>();

    for (const idx of filteredIndices) {
      const lp = lanePairs[idx];
      const rk = routeKey(lp);
      const cf = chargeFingerprint(lp.charges || []);
      const gk = `${rk}__${cf}`;

      if (!groupMap.has(gk)) {
        groupMap.set(gk, { indices: [], lanePairs: [] });
      }
      groupMap.get(gk)!.indices.push(idx);
      groupMap.get(gk)!.lanePairs.push(lp);
    }

    return Array.from(groupMap.entries()).map(([key, group]) => {
      const allCarrierNames: string[] = [];
      for (const lp of group.lanePairs) {
        const cIds = lp.selected_carrier_ids?.length > 0
          ? lp.selected_carrier_ids
          : lp.carrier_id ? [lp.carrier_id] : [];
        for (const id of cIds) {
          const c = carrierMap.get(id);
          const name = c?.carrier_code || c?.carrier_name;
          if (name && !allCarrierNames.includes(name)) {
            allCarrierNames.push(name);
          }
        }
      }
      return {
        key,
        indices: group.indices,
        lanePairs: group.lanePairs,
        primaryIndex: group.indices[0]!,
        isGrouped: group.indices.length > 1,
        carrierNames: allCarrierNames,
      };
    });
  }, [groupByRoute, filteredIndices, lanePairs, carrierMap]);

  const toggleLane = (index: number) => {
    setExpandedLanes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(index)) {
        newSet.delete(index);
      } else {
        newSet.add(index);
      }
      return newSet;
    });
  };

  const expandAll = () => {
    setExpandedLanes(new Set(filteredIndices));
  };

  const collapseAll = () => {
    setExpandedLanes(new Set());
  };

  const handleDelete = (index: number) => {
    setDeleteIndex(index);
  };

  const confirmDelete = () => {
    if (deleteIndex !== null) {
      onRemoveLanePair(deleteIndex);
      // If we're deleting the expanded lane, collapse it
      setExpandedLanes(prev => {
        const newSet = new Set(prev);
        newSet.delete(deleteIndex);
        return newSet;
      });
      setDeleteIndex(null);
    }
  };

  const getLocationDisplay = (code: string | null | undefined, name: string | null | undefined) => {
    if (code) return code;
    if (name) return name;
    return 'UNECE';
  };

  const getLanePairSummary = (lanePair: any, index: number) => {
    if (!lanePair) return 'Lane pair data not available';
    
    const parts = [];
    
    // Use UNECE for empty locations
    const origin = getLocationDisplay(lanePair.origin_location_code, lanePair.origin_location);
    const destination = getLocationDisplay(lanePair.delivery_location_code, lanePair.delivery_location);
    
    parts.push(origin);
    parts.push(destination);
    
    if (parts.length === 0 && (lanePair.port_of_loading_code || lanePair.port_of_discharge_code)) {
      parts.push(lanePair.port_of_loading_code || 'POL');
      parts.push(lanePair.port_of_discharge_code || 'POD');
    }
    
    if (parts.length === 0) {
      return `Lane Pair #${index + 1}`;
    }
    
    return parts.join(' → ');
  };

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg">Lane Pairs</CardTitle>
              <CardDescription className="text-xs">
                {lanePairs.length} {lanePairs.length === 1 ? 'lane' : 'lanes'}
                {groupByRoute && ` • ${lanePairGroups.length} ${lanePairGroups.length === 1 ? 'group' : 'groups'}`}
                {` • ${filteredIndices.length} shown`}
              </CardDescription>
            </div>
            <div className="flex gap-2">
              {lanePairs.length > 3 && (
                <Button
                  type="button"
                  variant={groupByRoute ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setGroupByRoute(!groupByRoute)}
                >
                  <Layers className="mr-1 h-3 w-3" />
                  {groupByRoute ? 'Ungroup' : 'Group Similar'}
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={expandAll}
              >
                Expand All
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={collapseAll}
              >
                Collapse All
              </Button>
              <Button 
                type="button" 
                onClick={onAddLanePair}
                size="sm"
              >
                <Plus className="mr-2 h-4 w-4" />
                Add Lane Pair
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Search Bar */}
          {lanePairs.length > 3 && (
            <div className="mb-6">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by location, carrier, container, incoterm..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
          )}

          {/* Lane Pairs List */}
          <div className="space-y-2">
            {lanePairs.length === 0 ? (
              <div className="text-center py-8">
                <MapPin className="mx-auto h-12 w-12 text-muted-foreground" />
                <h3 className="mt-2 text-sm font-semibold">No lane pairs configured</h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Add lane pairs to define the routes covered by this rate card.
                </p>
                <Button 
                  type="button" 
                  onClick={onAddLanePair}
                  className="mt-4"
                  variant="outline"
                >
                  <Plus className="mr-2 h-4 w-4" />
                  Add First Lane Pair
                </Button>
              </div>
            ) : (
              lanePairGroups.map((group) => {
                const { primaryIndex, indices, isGrouped, carrierNames } = group;
                const lanePair = lanePairs[primaryIndex];
                if (!lanePair) return null;

                const isExpanded = expandedLanes.has(primaryIndex);
                const hasErrors = indices.some(i => hasLanePairErrors(i));
                const errorCount = indices.reduce((sum, i) => sum + getLanePairErrorCount(i), 0);
                const hasWarnings = indices.some(i => hasLanePairWarnings(i));

                return (
                  <Collapsible
                    key={`group-${primaryIndex}`}
                    id={`lane-pair-${primaryIndex}`}
                    open={isExpanded}
                    onOpenChange={() => toggleLane(primaryIndex)}
                  >
                    <CollapsibleTrigger asChild>
                      <div className={cn(
                        "flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-colors",
                        "hover:bg-muted/50",
                        isExpanded && "bg-muted/30",
                        hasErrors && "border-destructive",
                        !hasErrors && hasWarnings && "border-yellow-400 dark:border-yellow-600"
                      )}>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="p-0 h-auto"
                        >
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
                              {getLanePairSummary(lanePair, primaryIndex)}
                            </span>
                            {isGrouped && (
                              <Badge variant="secondary" className="text-xs">
                                {indices.length} lanes
                              </Badge>
                            )}
                            {hasErrors && (() => {
                              const errorMessages = indices.flatMap(i => getLanePairErrorMessages(i));
                              return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Badge variant="destructive" className="text-xs gap-1">
                                      <AlertCircle className="h-3 w-3" />
                                      {errorCount} error{errorCount > 1 ? 's' : ''}
                                    </Badge>
                                  </TooltipTrigger>
                                  <TooltipContent>
                                    {errorMessages.length > 0 ? (
                                      <ul className="list-disc pl-3 space-y-0.5">
                                        {errorMessages.slice(0, 5).map((msg, i) => (
                                          <li key={i} className="text-xs">{msg}</li>
                                        ))}
                                        {errorMessages.length > 5 && (
                                          <li className="text-xs text-muted-foreground">...and {errorMessages.length - 5} more</li>
                                        )}
                                      </ul>
                                    ) : (
                                      <p>This lane pair has validation errors</p>
                                    )}
                                    <p className="text-xs mt-1 text-muted-foreground">Click to expand and fix</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                              );
                            })()}
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground flex-wrap">
                            {(lanePair.port_of_loading_code || lanePair.port_of_discharge_code) && (
                              <span>
                                via {lanePair.port_of_loading_code || 'POL'} → {lanePair.port_of_discharge_code || 'POD'}
                              </span>
                            )}
                            {carrierNames.length > 0 && (
                              <div className="flex items-center gap-1">
                                <Truck className="h-3 w-3" />
                                <span>{carrierNames.length <= 4 ? carrierNames.join(' / ') : `${carrierNames.slice(0, 3).join(' / ')} +${carrierNames.length - 3}`}</span>
                              </div>
                            )}
                            {(() => {
                              const ctName = containerTypeMap.get(lanePair.container_type_id);
                              const csName = containerSizeMap.get(lanePair.container_size_id);
                              return (ctName || csName) ? (
                                <div className="flex items-center gap-1">
                                  <Package className="h-3 w-3" />
                                  <span>{ctName || 'Any'} / {csName || 'Any'}</span>
                                </div>
                              ) : null;
                            })()}
                            {(() => {
                              const incotermCode = incotermMap.get(lanePair.incoterms_id);
                              return incotermCode ? (
                                <div className="flex items-center gap-1">
                                  <FileText className="h-3 w-3" />
                                  <span>{incotermCode}</span>
                                </div>
                              ) : null;
                            })()}
                            {lanePair.transit_time_days && (
                              <div className="flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                <span>{lanePair.transit_time_days}d</span>
                              </div>
                            )}
                            {(lanePair.effective_from || lanePair.effective_to) && (
                              <div className="flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                <span>
                                  {lanePair.effective_from ? (parseDateFromDatabase(lanePair.effective_from as string) || new Date()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : 'N/A'}
                                  {' - '}
                                  {lanePair.effective_to ? (parseDateFromDatabase(lanePair.effective_to as string) || new Date()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' }) : 'N/A'}
                                </span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-shrink-0">
                          {lanePair.service_scope && (
                            <Badge variant="outline" className="text-xs">
                              {lanePair.service_scope.replace('_', ' ').toUpperCase()}
                            </Badge>
                          )}
                          {showCharges && lanePair.charges && lanePair.charges.length > 0 && (
                            <Badge variant="secondary" className="text-xs">
                              {lanePair.charges.length} {lanePair.charges.length === 1 ? 'charge' : 'charges'}
                            </Badge>
                          )}
                        </div>

                        {!isGrouped && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(primaryIndex);
                            }}
                            className="text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </CollapsibleTrigger>

                    <CollapsibleContent className="px-4">
                      {isGrouped && (
                        <div className="mt-3 ml-2 p-2 bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-md text-xs text-blue-700 dark:text-blue-300">
                          <strong>Grouped edit:</strong> Changes to charges will apply to all {indices.length} lane pairs in this group ({carrierNames.join(', ')}).
                        </div>
                      )}
                      <div className="mt-4 border border-muted rounded-lg p-6 ml-2">
                        {renderLanePairFields(primaryIndex, isGrouped ? indices : undefined)}
                        {showCharges && renderChargesSection && (
                          <div className="mt-6">
                            {renderChargesSection(primaryIndex, isGrouped ? indices : undefined)}
                          </div>
                        )}
                      </div>
                    </CollapsibleContent>
                  </Collapsible>
                );
              })
            )}
          </div>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <AlertDialog open={deleteIndex !== null} onOpenChange={() => setDeleteIndex(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Lane Pair</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove this lane pair? This action cannot be undone.
            </AlertDialogDescription>
            {deleteIndex !== null && lanePairs[deleteIndex] && (
              <div className="mt-2 font-medium text-sm text-muted-foreground">
                {getLanePairSummary(lanePairs[deleteIndex], deleteIndex)}
              </div>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
});

LanePairsEditAccordion.displayName = 'LanePairsEditAccordion';
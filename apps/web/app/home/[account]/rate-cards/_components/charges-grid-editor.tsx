'use client';

import { useState, useMemo } from 'react';
import { Trash2, Plus, Copy, Edit2, X, LayoutTemplate, Unlink } from 'lucide-react';
import { toUomCode } from '../_lib/uom-display';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@kit/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { ChargeCodeSelect } from './charge-code-select';
import type { ChargeCode, Currency, RateCardChargeFormData } from '../_lib/types';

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

interface ChargesGridEditorProps {
  charges: RateCardChargeFormData[];
  chargeCodes: ChargeCode[];
  currencies: Currency[];
  transportModeId: string | null;
  containerTypeId?: string;
  onAddCharge: () => void;
  onRemoveCharge: (index: number) => void;
  onUpdateCharge: (index: number, field: keyof RateCardChargeFormData, value: any) => void;
  getUOMOptions?: (transportModeId: string | null, containerTypeId?: string) => Array<{ value: string; label: string }>;
}

export function ChargesGridEditor({
  charges,
  chargeCodes,
  currencies,
  transportModeId,
  containerTypeId,
  onAddCharge,
  onRemoveCharge,
  onUpdateCharge,
  getUOMOptions,
}: ChargesGridEditorProps) {
  const [selectedChargeIndex, setSelectedChargeIndex] = useState<number | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);

  // Draft state for the side panel — edits are buffered here and only
  // committed to the form when the user clicks Save. This prevents
  // live updates from re-computing groups and closing the panel mid-edit.
  const [draftCharge, setDraftCharge] = useState<Record<string, any> | null>(null);

  const handleEditCharge = (index: number) => {
    setSelectedChargeIndex(index);
    // Copy the charge into draft state
    setDraftCharge({ ...charges[index] });
    setIsPanelOpen(true);
  };

  const handleClosePanel = () => {
    setIsPanelOpen(false);
    setSelectedChargeIndex(null);
    setDraftCharge(null);
  };

  const handleSavePanel = () => {
    if (selectedChargeIndex !== null && draftCharge) {
      // Commit all draft fields to the real charge
      const original = charges[selectedChargeIndex];
      for (const [key, value] of Object.entries(draftCharge)) {
        if (value !== (original as any)?.[key]) {
          onUpdateCharge(selectedChargeIndex, key as any, value);
        }
      }
    }
    handleClosePanel();
  };

  const updateDraft = (field: string, value: any) => {
    setDraftCharge(prev => prev ? { ...prev, [field]: value } : null);
  };

  const selectedCharge = draftCharge;

  const uomOptions = getUOMOptions ? getUOMOptions(transportModeId, containerTypeId) : [
    { value: 'CNTR', label: 'CNTR' },
    { value: 'SHPT', label: 'SHPT' },
    { value: 'KG', label: 'KG' },
    { value: 'MT', label: 'MT' },
    { value: 'CBM', label: 'CBM' },
    { value: 'LS', label: 'LS' },
    { value: 'PCT', label: 'PCT' },
  ];

  const getChargeCodeDisplay = (chargeCodeId?: string) => {
    if (!chargeCodeId) return 'Select code';
    const code = chargeCodes.find(c => c.id === chargeCodeId);
    return code ? `${code.charge_code}` : 'Unknown';
  };

  const getSegmentColor = (segment?: string) => {
    switch (segment) {
      case 'ORG': return 'text-blue-600 bg-blue-50 dark:text-blue-400 dark:bg-blue-950/50';
      case 'PTP': return 'text-green-600 bg-green-50 dark:text-green-400 dark:bg-green-950/50';
      case 'DEST': return 'text-orange-600 bg-orange-50 dark:text-orange-400 dark:bg-orange-950/50';
      case 'MGMT': return 'text-purple-600 bg-purple-50 dark:text-purple-400 dark:bg-purple-950/50';
      default: return 'text-muted-foreground bg-muted';
    }
  };

  // Build template color map for consistent coloring across all charges
  const templateColorMap = useMemo(() => {
    const map = new Map<string, typeof TEMPLATE_COLORS[0]>();
    charges.forEach(charge => {
      // Only color-code if charge is still linked to template
      if (charge.is_template_linked && charge.charge_template_id && !map.has(charge.charge_template_id)) {
        const colorIndex = getTemplateColorIndex(charge.charge_template_id);
        map.set(charge.charge_template_id, TEMPLATE_COLORS[colorIndex]!);
      }
    });
    return map;
  }, [charges]);

  // Get the template color for a charge (or undefined if not from template or modified)
  const getChargeTemplateColor = (charge: RateCardChargeFormData) => {
    // Only return color if charge is still linked (not modified)
    if (charge.is_template_linked && charge.charge_template_id) {
      return templateColorMap.get(charge.charge_template_id);
    }
    return undefined;
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Charges</CardTitle>
            <Button type="button" onClick={onAddCharge} size="sm">
              <Plus className="mr-2 h-4 w-4" />
              Add Charge
            </Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {charges.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              <p>No charges added yet</p>
              <Button type="button" onClick={onAddCharge} variant="outline" className="mt-4">
                <Plus className="mr-2 h-4 w-4" />
                Add First Charge
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-[100px]">Code</TableHead>
                    <TableHead>Charge Name</TableHead>
                    <TableHead className="w-[120px]">Amount</TableHead>
                    <TableHead className="w-[80px]">Currency</TableHead>
                    <TableHead className="w-[140px]">UOM</TableHead>
                    <TableHead className="w-[100px]">Segment</TableHead>
                    <TableHead className="w-[80px] text-center">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {charges.map((charge, index) => {
                    const templateColor = getChargeTemplateColor(charge);
                    return (
                    <TableRow
                      key={charge.id || index}
                      className={cn(
                        "group",
                        templateColor?.border,
                        templateColor?.bg
                      )}
                    >
                      <TableCell className="font-mono text-sm">
                        <div className="flex items-center gap-2">
                          {getChargeCodeDisplay(charge.charge_code_id)}
                          {/* Template indicator badges */}
                          {charge.is_template_linked && charge.template_snapshot?.template_name && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Badge variant="outline" className="h-5 gap-1 px-1.5 py-0 text-[10px] font-normal text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30">
                                    <LayoutTemplate className="h-3 w-3" />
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
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                          {/* Modified from template indicator */}
                          {!charge.is_template_linked && charge.original_template_id && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Badge variant="outline" className="h-5 gap-1 px-1.5 py-0 text-[10px] font-normal text-amber-600 dark:text-amber-400 border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30">
                                    <Unlink className="h-3 w-3" />
                                  </Badge>
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Originally from template, modified locally</p>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Input
                          value={charge.charge_name || ''}
                          onChange={(e) => onUpdateCharge(index, 'charge_name', e.target.value)}
                          className="border-0 h-8 px-2 focus:border focus:border-primary"
                          placeholder="Enter charge name"
                        />
                      </TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          value={charge.charge_amount || ''}
                          onChange={(e) => onUpdateCharge(index, 'charge_amount', Number(e.target.value))}
                          className="border-0 h-8 px-2 focus:border focus:border-primary"
                          placeholder="0"
                        />
                      </TableCell>
                      <TableCell>
                        <Select
                          value={charge.charge_currency || ''}
                          onValueChange={(value) => onUpdateCharge(index, 'charge_currency', value)}
                        >
                          <SelectTrigger className="border-0 h-8 focus:border focus:border-primary">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {currencies
                              .filter(c => c.currency_code && c.currency_code.trim() !== '')
                              .map((currency) => (
                                <SelectItem key={currency.currency_code} value={currency.currency_code}>
                                  {currency.currency_code}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Select
                          value={toUomCode(charge.uom, '')}
                          onValueChange={(value) => onUpdateCharge(index, 'uom', value)}
                        >
                          <SelectTrigger className="border-0 h-8 focus:border focus:border-primary">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {uomOptions.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                      <TableCell>
                        <Badge className={cn("text-xs", getSegmentColor(charge.charge_segment))}>
                          {charge.charge_segment || 'PTP'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditCharge(index)}
                            className="h-7 w-7 p-0"
                          >
                            <Edit2 className="h-3 w-3" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onRemoveCharge(index)}
                            className="h-7 w-7 p-0 text-destructive hover:text-destructive"
                          >
                            <Trash2 className="h-3 w-3" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Side Panel for Advanced Editing */}
      <Sheet open={isPanelOpen} onOpenChange={setIsPanelOpen}>
        <SheetContent className="w-[400px] sm:w-[540px]">
          <SheetHeader>
            <SheetTitle>Edit Charge Details</SheetTitle>
            <SheetDescription>
              Configure advanced settings for this charge
            </SheetDescription>
          </SheetHeader>

          {selectedCharge && selectedChargeIndex !== null && (
            <div className="mt-6 space-y-4">
              {/* Charge Code Selection */}
              <div>
                <Label>Charge Code</Label>
                <ChargeCodeSelect
                  chargeCodes={chargeCodes}
                  selectedChargeCodeId={selectedCharge.charge_code_id}
                  existingCharges={charges
                    .filter((_, idx) => idx !== selectedChargeIndex)
                    .map(c => ({
                      chargeCodeId: c.charge_code_id || '',
                      uom: toUomCode(c.uom, 'CNTR'),
                      chargeName: c.charge_name
                    }))
                    .filter(c => c.chargeCodeId)}
                  currentUom={toUomCode(selectedCharge.uom, 'CNTR')}
                  onSelect={(selectedCode) => {
                    if (selectedCode) {
                      updateDraft('charge_code_id', selectedCode.id);
                      updateDraft('charge_name', selectedCode.charge_name);
                      updateDraft('charge_segment', selectedCode.segment);
                    }
                  }}
                  placeholder="Select charge code"
                />
              </div>

              {/* UOM */}
              <div>
                <Label>UOM (Unit of Measurement) *</Label>
                <Select
                  value={toUomCode(selectedCharge.uom, '')}
                  onValueChange={(value) => updateDraft('uom', value)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select UOM" />
                  </SelectTrigger>
                  <SelectContent>
                    {uomOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Charge Amount and Currency — adapts for PCT */}
              <div className={`grid gap-4 ${toUomCode(selectedCharge.uom, '') === 'PCT' ? 'grid-cols-1' : 'grid-cols-2'}`}>
                <div>
                  <Label>{toUomCode(selectedCharge.uom, '') === 'PCT' ? 'Percentage (%) *' : 'Amount *'}</Label>
                  <Input
                    type="number"
                    placeholder={toUomCode(selectedCharge.uom, '') === 'PCT' ? 'e.g. 39' : '0'}
                    value={selectedCharge.charge_amount || ''}
                    onChange={(e) => updateDraft('charge_amount', Number(e.target.value))}
                  />
                </div>
                {toUomCode(selectedCharge.uom, '') !== 'PCT' && (
                  <div>
                    <Label>Currency *</Label>
                    <Select
                      value={selectedCharge.charge_currency || ''}
                      onValueChange={(value) => updateDraft('charge_currency', value)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select currency" />
                      </SelectTrigger>
                      <SelectContent>
                        {currencies
                          .filter(c => c.currency_code && c.currency_code.trim() !== '')
                          .map((currency) => (
                            <SelectItem key={currency.currency_code} value={currency.currency_code}>
                              {currency.currency_code}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>

              {/* Charge Segment */}
              <div>
                <Label>Segment *</Label>
                <Select
                  value={selectedCharge.charge_segment || ''}
                  onValueChange={(value) => updateDraft('charge_segment', value)}
                  disabled={!!selectedCharge.charge_code_id}
                >
                  <SelectTrigger className={selectedCharge.charge_code_id ? 'bg-muted' : ''}>
                    <SelectValue placeholder="Select segment" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ORG">Origin</SelectItem>
                    <SelectItem value="PTP">Port to Port</SelectItem>
                    <SelectItem value="DEST">Destination</SelectItem>
                    <SelectItem value="MGMT">Management</SelectItem>
                  </SelectContent>
                </Select>
                {selectedCharge.charge_code_id && (
                  <p className="text-muted-foreground mt-1 text-xs">
                    Segment auto-set from selected charge code
                  </p>
                )}
              </div>

              {/* Charge Description - only additional field that was in original */}
              <div>
                <Label>Description</Label>
                <Input
                  placeholder="Optional description"
                  value={selectedCharge.charge_description || ''}
                  onChange={(e) => updateDraft('charge_description', e.target.value)}
                />
              </div>

              {/* PCT Applies-To — visible only for percentage charges */}
              {toUomCode(selectedCharge.uom, '') === 'PCT' && (
                <div>
                  <Label>Applies to (base charges)</Label>
                  <p className="text-xs text-muted-foreground mb-2">
                    Select the charge code(s) this percentage is calculated from.
                  </p>
                  {/* Selected bases as removable pills */}
                  {(selectedCharge.base_charge_code_ids?.length ?? 0) > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {selectedCharge.base_charge_code_ids!.map((id: string) => {
                        const cc = chargeCodes.find((c) => c.id === id);
                        return (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 rounded-md border bg-accent px-2 py-1 text-xs"
                          >
                            <code className="font-mono">{cc?.charge_code ?? '?'}</code>
                            <span className="max-w-[10rem] truncate">
                              {cc?.charge_name ?? 'Unknown'}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = selectedCharge.base_charge_code_ids!.filter((x: string) => x !== id);
                                updateDraft('base_charge_code_ids', updated.length > 0 ? updated : null);
                              }}
                              className="ml-1 rounded-sm hover:bg-muted"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                  <div className="max-w-sm">
                    <ChargeCodeSelect
                      chargeCodes={chargeCodes}
                      selectedChargeCodeId=""
                      existingCharges={[]}
                      onSelect={(cc) => {
                        if (cc?.id) {
                          const existing = selectedCharge.base_charge_code_ids ?? [];
                          if (!existing.includes(cc.id)) {
                            updateDraft('base_charge_code_ids', [...existing, cc.id]);
                          }
                        }
                      }}
                      placeholder="Search charge code..."
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 mt-6 pt-4 border-t">
                <Button variant="outline" onClick={handleClosePanel}>
                  Cancel
                </Button>
                <Button onClick={handleSavePanel}>
                  Save Changes
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
'use client';

import { useMemo } from 'react';
import { ChevronDown, Package, Trash2, DollarSign, Link, LayoutTemplate, Unlink } from 'lucide-react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@kit/ui/accordion';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import type { RateCardChargeFormData, ChargeCode } from '../_lib/types';
import {
  formatCurrencyWithCode,
  formatExchangeRate,
} from '../_lib/utils/currency-helpers';
import { formatUomCode } from '../_lib/uom-display';

// Template color palette - used to color-code charges from templates
// Using colors that work in both light and dark modes
const TEMPLATE_COLORS = [
  { border: 'border-l-4 border-l-emerald-500', bg: 'bg-emerald-50/50 dark:bg-emerald-950/30' },
  { border: 'border-l-4 border-l-blue-500', bg: 'bg-blue-50/50 dark:bg-blue-950/30' },
  { border: 'border-l-4 border-l-violet-500', bg: 'bg-violet-50/50 dark:bg-violet-950/30' },
  { border: 'border-l-4 border-l-amber-500', bg: 'bg-amber-50/50 dark:bg-amber-950/30' },
  { border: 'border-l-4 border-l-rose-500', bg: 'bg-rose-50/50 dark:bg-rose-950/30' },
  { border: 'border-l-4 border-l-cyan-500', bg: 'bg-cyan-50/50 dark:bg-cyan-950/30' },
  { border: 'border-l-4 border-l-fuchsia-500', bg: 'bg-fuchsia-50/50 dark:bg-fuchsia-950/30' },
  { border: 'border-l-4 border-l-lime-500', bg: 'bg-lime-50/50 dark:bg-lime-950/30' },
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

interface ChargesAccordionProps {
  charges: RateCardChargeFormData[];
  chargeCodes: ChargeCode[];
  onAddCharge: () => void;
  onRemoveCharge: (index: number) => void;
  onRenderCharge: (charge: RateCardChargeFormData, index: number) => React.ReactNode;
  baseCurrency?: string;
}

export function ChargesAccordion({
  charges,
  chargeCodes,
  onAddCharge,
  onRemoveCharge,
  onRenderCharge,
  baseCurrency = 'USD',
}: ChargesAccordionProps) {
  // Group charges by segment for better organization
  const chargesBySegment = charges.reduce((acc, charge, index) => {
    const segment = charge.charge_segment || 'MGMT';
    if (!acc[segment]) {
      acc[segment] = [];
    }
    acc[segment]!.push({ charge, index });
    return acc;
  }, {} as Record<string, { charge: RateCardChargeFormData; index: number }[]>);

  const segmentLabels = {
    ORG: 'Origin',
    PTP: 'Port to Port',
    DEST: 'Destination',
    MGMT: 'Management',
  };

  const segmentColors = {
    ORG: 'bg-blue-100 text-blue-800 dark:bg-blue-950/50 dark:text-blue-300',
    PTP: 'bg-green-100 text-green-800 dark:bg-green-950/50 dark:text-green-300',
    DEST: 'bg-purple-100 text-purple-800 dark:bg-purple-950/50 dark:text-purple-300',
    MGMT: 'bg-orange-100 text-orange-800 dark:bg-orange-950/50 dark:text-orange-300',
  };

  const getChargeLabel = (charge: RateCardChargeFormData) => {
    if (charge.charge_name) {
      return charge.charge_name;
    }
    if (charge.charge_code_id) {
      const chargeCode = chargeCodes.find(cc => cc.id === charge.charge_code_id);
      return chargeCode?.charge_name || 'Unknown Charge';
    }
    return 'New Charge';
  };

  const getChargeSubtitle = (charge: RateCardChargeFormData) => {
    const parts = [];
    if (charge.charge_amount) {
      const chargeCurrency = charge.charge_currency || 'USD';
      const amountDisplay = formatCurrencyWithCode(charge.charge_amount, chargeCurrency);

      // Show dual-currency when charge currency differs from base and base amount is available
      const baseAmount = (charge as any).base_currency_amount as number | null | undefined;
      if (chargeCurrency !== baseCurrency && baseAmount != null) {
        parts.push(`${amountDisplay} (${formatCurrencyWithCode(baseAmount, baseCurrency)})`);
      } else {
        parts.push(amountDisplay);
      }
    }
    if (charge.uom) {
      parts.push(formatUomCode(charge.uom));
    }
    return parts.join(' \u2022 ');
  };

  // Build a map of template IDs to colors for consistent coloring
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

  const getChargeTemplateColor = (charge: RateCardChargeFormData) => {
    if (charge.is_template_linked && charge.charge_template_id) {
      return templateColorMap.get(charge.charge_template_id);
    }
    return undefined;
  };

  return (
    <div className="space-y-4">
      {/* Sticky Add Charge Button at the top */}
      <div className="sticky top-0 z-10 bg-background pb-2">
        <Button
          type="button"
          variant="outline"
          onClick={onAddCharge}
          className="w-full"
        >
          <Package className="mr-2 h-4 w-4" />
          Add New Charge
        </Button>
      </div>

      {/* Charges Summary */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <div className="flex items-center gap-3">
          <span>Total Charges: {charges.length}</span>
          {charges.filter(c => c.is_template_linked || c.original_template_id).length > 0 && (
            <Badge variant="outline" className="text-xs text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30">
              <LayoutTemplate className="mr-1 h-3 w-3" />
              {charges.filter(c => c.is_template_linked).length} from template
            </Badge>
          )}
        </div>
        <div className="flex gap-2">
          {Object.entries(chargesBySegment).map(([segment, items]) => (
            <Badge key={segment} variant="secondary" className={cn('text-xs', segmentColors[segment as keyof typeof segmentColors])}>
              {segmentLabels[segment as keyof typeof segmentLabels]}: {items.length}
            </Badge>
          ))}
        </div>
      </div>

      {/* Charges Accordion */}
      {charges.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground">
          <Package className="mx-auto h-12 w-12 mb-2 opacity-50" />
          <p>No charges added yet</p>
          <p className="text-sm">Click &quot;Add New Charge&quot; to get started</p>
        </div>
      ) : (
        <Accordion type="single" collapsible className="space-y-2">
          {charges.map((charge, index) => {
            const templateColor = getChargeTemplateColor(charge);
            return (
            <AccordionItem
              key={charge.id || `charge-${index}`}
              value={`charge-${index}`}
              className={cn(
                "border rounded-lg overflow-hidden",
                templateColor?.border,
                templateColor?.bg
              )}
            >
              <div className="flex items-center">
                <AccordionTrigger className="px-4 hover:no-underline flex-1">
                  <div className="flex items-center justify-between w-full pr-4">
                    <div className="flex items-center gap-3">
                      <DollarSign className="h-4 w-4 text-muted-foreground" />
                      <div className="text-left">
                        <div className="flex items-center gap-2">
                          <span className="font-medium">{getChargeLabel(charge)}</span>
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
                                        Applied: {new Date(charge.template_snapshot.applied_at).toLocaleDateString()}
                                      </p>
                                    )}
                                  </div>
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                          {charge.is_template_linked && !charge.template_snapshot?.template_name && (
                            <TooltipProvider>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Link className="h-3 w-3 text-blue-600" />
                                </TooltipTrigger>
                                <TooltipContent>
                                  <p>Linked to charge template</p>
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
                          {getChargeSubtitle(charge)}
                        </div>
                      </div>
                    </div>
                    <Badge
                      variant="secondary"
                      className={cn('text-xs', segmentColors[charge.charge_segment as keyof typeof segmentColors])}
                    >
                      {segmentLabels[charge.charge_segment as keyof typeof segmentLabels]}
                    </Badge>
                  </div>
                </AccordionTrigger>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveCharge(index);
                  }}
                  className="h-8 w-8 p-0 mr-2"
                >
                  <Trash2 className="h-4 w-4 text-destructive" />
                </Button>
              </div>
              <AccordionContent className="px-4 pb-4">
                {onRenderCharge(charge, index)}
              </AccordionContent>
            </AccordionItem>
            );
          })}
        </Accordion>
      )}
    </div>
  );
}

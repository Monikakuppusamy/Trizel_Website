'use client';

import { useTransition, useEffect, useCallback, useState, useMemo } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Trash2,
  GripVertical,
  ArrowUp,
  ArrowDown,
  Receipt,
  X,
  FileText,
  MapPin,
  Package,
  History,
} from 'lucide-react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Switch } from '@kit/ui/switch';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Separator } from '@kit/ui/separator';
import { Badge } from '@kit/ui/badge';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { Checkbox } from '@kit/ui/checkbox';

import {
  createChargeTemplateAction,
  updateChargeTemplateAction,
  getNextVersionNumberAction,
  getAffectedRateCardsAction,
  getAffectedUsersCountAction,
  saveTemplateWithVersionAction,
} from '../_lib/server/charge-template-actions';
import { useTransportModes } from '~/lib/hooks/use-transport-modes';
import { useChargeCodes } from '~/lib/hooks/use-charge-codes';
import { useTransportModeContainerOptions } from '~/lib/hooks/use-transport-mode-container-options';
import { useUOMOptions } from '~/lib/hooks/use-units-of-measurement';
import { useCurrencyOptions, getCurrencySymbol } from '~/lib/hooks/use-currencies';
import { LocationSearchSelect } from '../../rate-cards/_components/location-search-select';
import { CountrySelect } from '../../rate-cards/_components/country-select';
import { ChargeCodeSelect } from '../../rate-cards/_components/charge-code-select';
import { ContainerMultiSelect } from './container-multi-select';
import { TemplateUpdateImpactDialog } from './template-update-impact-dialog';
import { TemplateVersionHistory } from './template-version-history';
import { getAvailableTaxTypes } from '../../settings/tax-rates/_lib/tax-rate-actions';

// Tax type interface
interface TaxType {
  id: string;
  code: string;
  name: string;
  default_rate: number | null;
  jurisdiction: {
    id: string;
    code: string;
    name: string;
  } | null;
}

// Tax configuration schema for charges
const ChargeTaxSchema = z.object({
  tax_type_id: z.string().uuid(),
  override_rate: z.number().min(0).max(100).nullable().optional(),
});

const ChargeSchema = z.object({
  id: z.string().optional(),
  charge_code_id: z.string().uuid('Please select a charge code').nullable(),
  uom: z.string().min(1, 'UOM is required'),
  currency: z.string().length(3, 'Currency must be 3 characters'),
  amount: z.coerce.number().min(0, 'Amount must be positive'),
  description: z.string().nullable(),
  taxes: z.array(ChargeTaxSchema).optional(),
});

const ChargeTemplateFormSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  origin_country_code: z.string().nullable(), // Filters Origin + POL
  origin_location_code: z.string().nullable(),
  pol_code: z.string().nullable(),
  destination_country_code: z.string().nullable(), // Filters POD + Destination
  pod_code: z.string().nullable(),
  destination_location_code: z.string().nullable(),
  transport_modes: z.array(z.enum(['air', 'sea', 'road', 'rail', 'multimodal'])).min(1, 'At least one transport mode is required'),
  container_type_ids: z.array(z.string().uuid()).optional(),
  container_size_ids: z.array(z.string().uuid()).optional(),
  is_active: z.boolean(),
  charges: z.array(ChargeSchema).min(1, 'At least one charge is required'),
}).refine(
  (data) => data.origin_location_code || data.pol_code || data.pod_code || data.destination_location_code || data.origin_country_code || data.destination_country_code,
  {
    message: 'At least one location (Origin, POL, POD, Destination, or Country) must be specified',
    path: ['origin_location_code'],
  }
);

type FormData = z.infer<typeof ChargeTemplateFormSchema>;

interface ChargeTemplateFormDialogProps {
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
  mode: 'create' | 'edit';
  template?: {
    id: string;
    name: string;
    origin_country_code: string | null;
    origin_location_code: string | null;
    pol_code: string | null;
    destination_country_code: string | null;
    pod_code: string | null;
    destination_location_code: string | null;
    transport_modes: string[];
    container_type_ids: string[];
    container_size_ids: string[];
    is_active: boolean;
    current_version_number: number;
    charges: Array<{
      id?: string;
      charge_code_id: string | null;
      uom: string;
      currency: string;
      amount: number;
      description: string | null;
      taxes?: Array<{ tax_type_id: string; override_rate?: number | null }>;
    }>;
  };
}

const TRANSPORT_MODE_OPTIONS = [
  { value: 'sea', label: 'Sea' },
  { value: 'air', label: 'Air' },
  { value: 'road', label: 'Road' },
  { value: 'rail', label: 'Rail' },
  { value: 'multimodal', label: 'Multimodal' },
] as const;

const DEFAULT_CHARGE = {
  charge_code_id: null,
  uom: 'CNTR',
  currency: 'USD',
  amount: 0,
  description: null,
  taxes: [],
};

export function ChargeTemplateFormDialog({
  accountId,
  open,
  onOpenChange,
  onSuccess,
  mode,
  template,
}: ChargeTemplateFormDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [availableTaxTypes, setAvailableTaxTypes] = useState<TaxType[]>([]);
  const [showImpactDialog, setShowImpactDialog] = useState(false);
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);
  const [impactData, setImpactData] = useState<{
    affectedRateCards: any[];
    affectedUsersCount: number;
    nextVersionNumber: number;
    changeSummary: string;
  } | null>(null);
  const queryClient = useQueryClient();
  const { data: transportModes } = useTransportModes();
  const { groupedOptions: uomGroupedOptions, isLoading: isLoadingUOMs } = useUOMOptions();
  const { options: currencyOptions, isLoading: isLoadingCurrencies } = useCurrencyOptions();

  // Load available tax types
  useEffect(() => {
    if (open) {
      getAvailableTaxTypes().then(setAvailableTaxTypes).catch(console.error);
    }
  }, [open]);

  const defaultValues: FormData = useMemo(() => {
    if (mode === 'edit' && template) {
      return {
        name: template.name,
        origin_country_code: template.origin_country_code ?? null,
        origin_location_code: template.origin_location_code,
        pol_code: template.pol_code,
        destination_country_code: template.destination_country_code ?? null,
        pod_code: template.pod_code,
        destination_location_code: template.destination_location_code,
        transport_modes: template.transport_modes as FormData['transport_modes'],
        container_type_ids: template.container_type_ids || [],
        container_size_ids: template.container_size_ids || [],
        is_active: template.is_active,
        charges: template.charges.map(c => ({
          id: c.id,
          charge_code_id: c.charge_code_id,
          uom: c.uom,
          currency: c.currency,
          amount: c.amount,
          description: c.description,
          taxes: c.taxes || [],
        })),
      };
    }
    return {
      name: '',
      origin_country_code: null, // Country filter for Origin + POL
      origin_location_code: null,
      pol_code: null,
      destination_country_code: null, // Country filter for POD + Destination
      pod_code: null,
      destination_location_code: null,
      transport_modes: ['sea'],
      container_type_ids: [],
      container_size_ids: [],
      is_active: true,
      charges: [{ ...DEFAULT_CHARGE }],
    };
  }, [mode, template]);

  const form = useForm<FormData>({
    resolver: zodResolver(ChargeTemplateFormSchema),
    defaultValues,
  });

  const { fields, append, remove, move } = useFieldArray({
    control: form.control,
    name: 'charges',
  });

  // Reset form when dialog opens or template changes
  useEffect(() => {
    if (open) {
      form.reset(defaultValues);
    }
  }, [open, defaultValues, form]);

  // Drag and drop handler
  const handleDragEnd = useCallback((result: DropResult) => {
    if (!result.destination) return;
    const sourceIndex = result.source.index;
    const destinationIndex = result.destination.index;
    if (sourceIndex !== destinationIndex) {
      move(sourceIndex, destinationIndex);
    }
  }, [move]);

  // Sort charges by amount
  const sortCharges = useCallback((direction: 'asc' | 'desc') => {
    const charges = form.getValues('charges');
    const sortedIndices = charges
      .map((charge, index) => ({ charge, index }))
      .sort((a, b) => {
        const amountA = Number(a.charge.amount) || 0;
        const amountB = Number(b.charge.amount) || 0;
        return direction === 'asc' ? amountA - amountB : amountB - amountA;
      })
      .map(item => item.index);

    const newCharges = sortedIndices.map(i => charges[i]);
    form.setValue('charges', newCharges as FormData['charges']);
  }, [form]);

  const selectedTransportModes = form.watch('transport_modes');
  const selectedContainerTypeIds = form.watch('container_type_ids') || [];
  const selectedContainerSizeIds = form.watch('container_size_ids') || [];
  // Origin country filters BOTH Origin and POL (same origin region)
  const originCountryCode = form.watch('origin_country_code');
  // Destination country filters BOTH POD and Destination (same destination region)
  const destinationCountryCode = form.watch('destination_country_code');

  // Determine if container fields should be shown
  const showContainerFields = selectedTransportModes.some(mode =>
    ['sea', 'rail', 'multimodal'].includes(mode)
  );

  // Get first transport mode ID for container options query
  const firstTransportMode = transportModes?.find(m =>
    selectedTransportModes.includes(m.transport_mode as typeof selectedTransportModes[number])
  );
  const transportModeId = firstTransportMode?.id;

  const { data: containerOptions } = useTransportModeContainerOptions(transportModeId || '');
  const { data: chargeCodes } = useChargeCodes(transportModeId || '');

  // Reset container fields when transport mode changes to non-container modes
  useEffect(() => {
    if (!showContainerFields) {
      form.setValue('container_type_ids', []);
      form.setValue('container_size_ids', []);
    }
  }, [showContainerFields, form]);

  // Toggle transport mode selection
  const toggleTransportMode = (mode: typeof TRANSPORT_MODE_OPTIONS[number]['value']) => {
    const current = form.getValues('transport_modes');
    if (current.includes(mode)) {
      if (current.length > 1) {
        form.setValue('transport_modes', current.filter(m => m !== mode));
      }
    } else {
      form.setValue('transport_modes', [...current, mode]);
    }
  };

  // Add a new blank charge at the end (for inline quick-add)
  const addCharge = useCallback(() => {
    append({ ...DEFAULT_CHARGE });
  }, [append]);

  // Toggle tax for a charge
  const toggleChargeTax = (chargeIndex: number, taxTypeId: string) => {
    const charges = form.getValues('charges');
    const charge = charges[chargeIndex];
    if (!charge) return;

    const currentTaxes = charge.taxes || [];
    const hasTax = currentTaxes.some(t => t.tax_type_id === taxTypeId);

    if (hasTax) {
      form.setValue(`charges.${chargeIndex}.taxes`, currentTaxes.filter(t => t.tax_type_id !== taxTypeId));
    } else {
      form.setValue(`charges.${chargeIndex}.taxes`, [...currentTaxes, { tax_type_id: taxTypeId, override_rate: null }]);
    }
  };

  // Generate change summary for versioning
  const generateChangeSummary = useCallback((newCharges: FormData['charges'], oldCharges?: FormData['charges']): string => {
    if (!oldCharges) return 'Initial version';

    const oldCodes = new Set(oldCharges.map(c => c.charge_code_id).filter(Boolean));
    const newCodes = new Set(newCharges.map(c => c.charge_code_id).filter(Boolean));

    const added = newCharges.filter(c => c.charge_code_id && !oldCodes.has(c.charge_code_id)).length;
    const removed = oldCharges.filter(c => c.charge_code_id && !newCodes.has(c.charge_code_id)).length;
    const modified = newCharges.filter(c => {
      if (!c.charge_code_id) return false;
      const oldCharge = oldCharges.find(oc => oc.charge_code_id === c.charge_code_id);
      if (!oldCharge) return false;
      return c.amount !== oldCharge.amount || c.currency !== oldCharge.currency || c.uom !== oldCharge.uom;
    }).length;

    const parts: string[] = [];
    if (added > 0) parts.push(`Added ${added} charge${added > 1 ? 's' : ''}`);
    if (modified > 0) parts.push(`modified ${modified} charge${modified > 1 ? 's' : ''}`);
    if (removed > 0) parts.push(`removed ${removed} charge${removed > 1 ? 's' : ''}`);

    return parts.length > 0 ? parts.join(', ') : 'No charge changes';
  }, []);

  const performSave = useCallback(async (data: FormData, notify: boolean) => {
    const chargesPayload = data.charges.map((charge, index) => ({
      id: charge.id,
      charge_code_id: charge.charge_code_id,
      uom: charge.uom,
      currency: charge.currency,
      amount: charge.amount,
      description: charge.description,
      sort_order: index,
      taxes: charge.taxes,
      base_charge_code_ids: (charge.uom === '%' || charge.uom === 'PCT') ? ((charge as any).base_charge_code_ids ?? []) : [],
    }));

    if (mode === 'create') {
      await createChargeTemplateAction({
        accountId,
        name: data.name,
        origin_country_code: data.origin_country_code,
        origin_location_code: data.origin_location_code,
        pol_code: data.pol_code,
        destination_country_code: data.destination_country_code,
        pod_code: data.pod_code,
        destination_location_code: data.destination_location_code,
        transport_modes: data.transport_modes,
        container_type_ids: data.container_type_ids,
        container_size_ids: data.container_size_ids,
        is_active: data.is_active,
        charges: chargesPayload,
      });
      toast.success('Charge template created successfully');
    } else if (template) {
      const changeSummary = generateChangeSummary(data.charges, template.charges);
      await saveTemplateWithVersionAction({
        templateId: template.id,
        accountId,
        templateUpdates: {
          name: data.name,
          origin_country_code: data.origin_country_code,
          origin_location_code: data.origin_location_code,
          pol_code: data.pol_code,
          destination_country_code: data.destination_country_code,
          pod_code: data.pod_code,
          destination_location_code: data.destination_location_code,
          is_active: data.is_active,
        },
        transport_modes: data.transport_modes,
        container_type_ids: data.container_type_ids,
        container_size_ids: data.container_size_ids,
        charges: chargesPayload,
        changeSummary,
        notifyUsers: notify,
      });
      toast.success(notify ? 'Template updated and users notified' : 'Template updated successfully');
    }

    queryClient.invalidateQueries({ queryKey: ['charge-templates', accountId] });
    form.reset();
    onOpenChange(false);
    onSuccess?.();
  }, [mode, template, accountId, queryClient, form, onOpenChange, onSuccess, generateChangeSummary]);

  const onSubmit = async (data: FormData) => {
    startTransition(async () => {
      try {
        // For edit mode, check if there are affected rate cards
        if (mode === 'edit' && template) {
          const [affectedResult, usersResult, versionResult] = await Promise.all([
            getAffectedRateCardsAction({ templateId: template.id, accountId }),
            getAffectedUsersCountAction({ templateId: template.id, accountId }),
            getNextVersionNumberAction({ templateId: template.id, accountId }),
          ]);

          if (affectedResult.data.total > 0) {
            // Show impact dialog
            setImpactData({
              affectedRateCards: affectedResult.data.rateCards,
              affectedUsersCount: usersResult.data.count,
              nextVersionNumber: versionResult.data.nextVersionNumber,
              changeSummary: generateChangeSummary(data.charges, template.charges),
            });
            setPendingFormData(data);
            setShowImpactDialog(true);
            return;
          }
        }

        // No affected rate cards or create mode - save directly
        await performSave(data, false);
      } catch (error) {
        console.error('Error saving charge template:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to save charge template');
      }
    });
  };

  const handleSaveWithNotify = useCallback(() => {
    if (pendingFormData) {
      startTransition(async () => {
        try {
          await performSave(pendingFormData, true);
        } catch (error) {
          toast.error('Failed to save template');
        }
      });
    }
    setShowImpactDialog(false);
    setPendingFormData(null);
    setImpactData(null);
  }, [pendingFormData, performSave]);

  const handleSaveWithoutNotify = useCallback(() => {
    if (pendingFormData) {
      startTransition(async () => {
        try {
          await performSave(pendingFormData, false);
        } catch (error) {
          toast.error('Failed to save template');
        }
      });
    }
    setShowImpactDialog(false);
    setPendingFormData(null);
    setImpactData(null);
  }, [pendingFormData, performSave]);

  // UOM type labels
  const uomTypeLabels: Record<string, string> = {
    CONTAINER: 'Container Units',
    VOLUME: 'Volume',
    WEIGHT: 'Weight',
    DIMENSION: 'Dimension',
    PIECE: 'Piece/Count',
    TIME: 'Time',
    PERCENTAGE: 'Percentage',
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-[95vw] h-[90vh] flex flex-col p-0">
          <DialogHeader className="px-6 py-4 border-b shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-primary" />
                <div>
                  <DialogTitle>
                    {mode === 'create' ? 'Create Charge Template' : 'Edit Charge Template'}
                  </DialogTitle>
                  <DialogDescription>
                    {mode === 'create'
                      ? 'Create a location-based template that auto-applies charges when matching lanes.'
                      : 'Update the template configuration and charges.'}
                  </DialogDescription>
                </div>
              </div>
              {mode === 'edit' && template && (
                <div className="flex items-center gap-2">
                  <Badge variant="secondary">v{template.current_version_number}</Badge>
                  <TemplateVersionHistory
                    templateId={template.id}
                    templateName={template.name}
                  />
                </div>
              )}
            </div>
          </DialogHeader>

          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden">
              <div className="flex-1 overflow-hidden">
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-0 h-full">
                  {/* Left Column - Template Configuration */}
                  <div className="border-r overflow-hidden flex flex-col">
                    <div className="px-4 py-3 bg-muted/30 border-b">
                      <h3 className="font-medium text-sm flex items-center gap-2">
                        <MapPin className="h-4 w-4" />
                        Template Configuration
                      </h3>
                    </div>
                    <ScrollArea className="flex-1 px-4">
                      <div className="space-y-6 py-4">
                        {/* Basic Info */}
                        <div className="space-y-4">
                          <FormField
                            control={form.control}
                            name="name"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Template Name *</FormLabel>
                                <FormControl>
                                  <Input {...field} placeholder="e.g., Shanghai to LA Ocean Charges" />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />

                          <div className="grid grid-cols-2 gap-4">
                            {/* Transport Modes */}
                            <FormField
                              control={form.control}
                              name="transport_modes"
                              render={() => (
                                <FormItem>
                                  <FormLabel>Transport Modes *</FormLabel>
                                  <div className="flex flex-wrap gap-1.5 p-2 border rounded-md min-h-[40px]">
                                    {TRANSPORT_MODE_OPTIONS.map((option) => (
                                      <Badge
                                        key={option.value}
                                        variant={selectedTransportModes.includes(option.value) ? 'default' : 'outline'}
                                        className="cursor-pointer text-xs"
                                        onClick={() => toggleTransportMode(option.value)}
                                      >
                                        {option.label}
                                        {selectedTransportModes.includes(option.value) && (
                                          <X className="h-3 w-3 ml-1" />
                                        )}
                                      </Badge>
                                    ))}
                                  </div>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />

                            <FormField
                              control={form.control}
                              name="is_active"
                              render={({ field }) => (
                                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                                  <div className="space-y-0.5">
                                    <FormLabel>Active</FormLabel>
                                    <FormDescription className="text-xs">
                                      Available for matching
                                    </FormDescription>
                                  </div>
                                  <FormControl>
                                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                                  </FormControl>
                                </FormItem>
                              )}
                            />
                          </div>
                        </div>

                        <Separator />

                        {/* Location Combination with Country Filters */}
                        <div className="space-y-4">
                          <div>
                            <h4 className="text-sm font-medium mb-1">Location Combination</h4>
                            <p className="text-xs text-muted-foreground">
                              Country filters apply to all locations in that region.
                            </p>
                          </div>

                          {/* ORIGIN REGION */}
                          <Card className="border-dashed">
                            <CardHeader className="py-2 px-3">
                              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-2">
                                <span className="text-green-600">●</span>
                                Origin Region
                              </CardTitle>
                            </CardHeader>
                            <CardContent className="py-3 px-3 space-y-3">
                              {/* Origin Country - filters both Origin and POL */}
                              <FormField
                                control={form.control}
                                name="origin_country_code"
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="text-xs">Origin Country (filters all origin locations)</FormLabel>
                                    <FormControl>
                                      <CountrySelect
                                        value={field.value || undefined}
                                        onChange={(value) => {
                                          field.onChange(value);
                                          // Clear both Origin and POL when country changes
                                          if (value !== originCountryCode) {
                                            form.setValue('origin_location_code', null);
                                            form.setValue('pol_code', null);
                                          }
                                        }}
                                        placeholder="Select origin country..."
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />

                              <div className="grid grid-cols-2 gap-3">
                                {/* Origin Location */}
                                <FormField
                                  control={form.control}
                                  name="origin_location_code"
                                  render={({ field }) => (
                                    <FormItem>
                                      <FormLabel className="text-xs">Origin</FormLabel>
                                      <FormControl>
                                        <LocationSearchSelect
                                          value={field.value || ''}
                                          onChange={(value) => field.onChange(value || null)}
                                          placeholder="Origin location..."
                                          accountId={accountId}
                                          countryCode={originCountryCode || undefined}
                                        />
                                      </FormControl>
                                      <FormMessage />
                                    </FormItem>
                                  )}
                                />

                                {/* POL */}
                                <FormField
                                  control={form.control}
                                  name="pol_code"
                                  render={({ field }) => (
                                    <FormItem>
                                      <FormLabel className="text-xs">Port of Loading (POL)</FormLabel>
                                      <FormControl>
                                        <LocationSearchSelect
                                          value={field.value || ''}
                                          onChange={(value) => field.onChange(value || null)}
                                          placeholder="Select port..."
                                          locationType="PORT"
                                          accountId={accountId}
                                          countryCode={originCountryCode || undefined}
                                        />
                                      </FormControl>
                                      <FormMessage />
                                    </FormItem>
                                  )}
                                />
                              </div>
                            </CardContent>
                          </Card>

                          {/* DESTINATION REGION */}
                          <Card className="border-dashed">
                            <CardHeader className="py-2 px-3">
                              <CardTitle className="text-xs font-medium text-muted-foreground uppercase tracking-wide flex items-center gap-2">
                                <span className="text-red-600">●</span>
                                Destination Region
                              </CardTitle>
                            </CardHeader>
                            <CardContent className="py-3 px-3 space-y-3">
                              {/* Destination Country - filters both POD and Destination */}
                              <FormField
                                control={form.control}
                                name="destination_country_code"
                                render={({ field }) => (
                                  <FormItem>
                                    <FormLabel className="text-xs">Destination Country (filters all destination locations)</FormLabel>
                                    <FormControl>
                                      <CountrySelect
                                        value={field.value || undefined}
                                        onChange={(value) => {
                                          field.onChange(value);
                                          // Clear both POD and Destination when country changes
                                          if (value !== destinationCountryCode) {
                                            form.setValue('pod_code', null);
                                            form.setValue('destination_location_code', null);
                                          }
                                        }}
                                        placeholder="Select destination country..."
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />

                              <div className="grid grid-cols-2 gap-3">
                                {/* POD */}
                                <FormField
                                  control={form.control}
                                  name="pod_code"
                                  render={({ field }) => (
                                    <FormItem>
                                      <FormLabel className="text-xs">Port of Discharge (POD)</FormLabel>
                                      <FormControl>
                                        <LocationSearchSelect
                                          value={field.value || ''}
                                          onChange={(value) => field.onChange(value || null)}
                                          placeholder="Select port..."
                                          locationType="PORT"
                                          accountId={accountId}
                                          countryCode={destinationCountryCode || undefined}
                                        />
                                      </FormControl>
                                      <FormMessage />
                                    </FormItem>
                                  )}
                                />

                                {/* Destination Location */}
                                <FormField
                                  control={form.control}
                                  name="destination_location_code"
                                  render={({ field }) => (
                                    <FormItem>
                                      <FormLabel className="text-xs">Destination</FormLabel>
                                      <FormControl>
                                        <LocationSearchSelect
                                          value={field.value || ''}
                                          onChange={(value) => field.onChange(value || null)}
                                          placeholder="Destination location..."
                                          accountId={accountId}
                                          countryCode={destinationCountryCode || undefined}
                                        />
                                      </FormControl>
                                      <FormMessage />
                                    </FormItem>
                                  )}
                                />
                              </div>
                            </CardContent>
                          </Card>
                        </div>

                        {/* Container Options */}
                        {showContainerFields && (
                          <>
                            <Separator />
                            <div className="space-y-4">
                              <div>
                                <h4 className="text-sm font-medium mb-1 flex items-center gap-2">
                                  <Package className="h-4 w-4" />
                                  Container Options
                                </h4>
                                <p className="text-xs text-muted-foreground">
                                  Optional: Select container types and sizes for this template
                                </p>
                              </div>

                              <ContainerMultiSelect
                                containerTypes={containerOptions?.containerTypes || []}
                                containerSizes={containerOptions?.containerSizes || []}
                                selectedTypeIds={selectedContainerTypeIds}
                                selectedSizeIds={selectedContainerSizeIds}
                                onTypeChange={(ids) => form.setValue('container_type_ids', ids)}
                                onSizeChange={(ids) => form.setValue('container_size_ids', ids)}
                              />
                            </div>
                          </>
                        )}
                      </div>
                    </ScrollArea>
                  </div>

                  {/* Right Column - Charges */}
                  <div className="overflow-hidden flex flex-col">
                    <div className="px-4 py-3 bg-muted/30 border-b flex items-center justify-between">
                      <h3 className="font-medium text-sm flex items-center gap-2">
                        <Receipt className="h-4 w-4" />
                        Template Charges
                        <Badge variant="secondary" className="ml-1">{fields.length}</Badge>
                      </h3>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => sortCharges('asc')}
                          title="Sort by amount (low to high)"
                          disabled={fields.length < 2}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => sortCharges('desc')}
                          title="Sort by amount (high to low)"
                          disabled={fields.length < 2}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    <ScrollArea className="flex-1 px-4">
                      <div className="space-y-3 py-4">
                        {form.formState.errors.charges?.root && (
                          <p className="text-sm text-destructive">{form.formState.errors.charges.root.message}</p>
                        )}

                        <DragDropContext onDragEnd={handleDragEnd}>
                          <Droppable droppableId="charges">
                            {(provided) => (
                              <div
                                ref={provided.innerRef}
                                {...provided.droppableProps}
                                className="space-y-2"
                              >
                                {fields.map((field, index) => (
                                  <Draggable key={field.id} draggableId={field.id} index={index}>
                                    {(provided, snapshot) => (
                                      <div
                                        ref={provided.innerRef}
                                        {...provided.draggableProps}
                                      >
                                        <Card className={`${snapshot.isDragging ? 'shadow-lg ring-2 ring-primary' : ''}`}>
                                          <CardContent className="pt-3 pb-2 px-3">
                                            <div className="flex items-start gap-2">
                                              <div
                                                {...provided.dragHandleProps}
                                                className="flex items-center justify-center w-5 h-5 rounded bg-muted text-muted-foreground hover:bg-muted/80 cursor-grab active:cursor-grabbing mt-1"
                                              >
                                                <GripVertical className="h-3 w-3" />
                                              </div>

                                              <div className="flex-1 space-y-2">
                                                {/* Row 1: Charge Code and Delete */}
                                                <div className="flex items-start gap-2">
                                                  <FormField
                                                    control={form.control}
                                                    name={`charges.${index}.charge_code_id`}
                                                    render={({ field }) => (
                                                      <FormItem className="flex-1">
                                                        <FormControl>
                                                          <ChargeCodeSelect
                                                            chargeCodes={chargeCodes as any || []}
                                                            selectedChargeCodeId={field.value || ''}
                                                            existingCharges={[]}
                                                            onSelect={(chargeCode: any) => field.onChange(chargeCode?.id || null)}
                                                            placeholder="Select charge code..."
                                                          />
                                                        </FormControl>
                                                        <FormMessage />
                                                      </FormItem>
                                                    )}
                                                  />
                                                  <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    className="h-8 w-8 shrink-0"
                                                    onClick={() => remove(index)}
                                                    disabled={fields.length <= 1}
                                                  >
                                                    <Trash2 className="h-4 w-4" />
                                                  </Button>
                                                </div>

                                                {/* Row 2: UOM, Currency, Amount */}
                                                <div className="grid grid-cols-4 gap-2">
                                                  <FormField
                                                    control={form.control}
                                                    name={`charges.${index}.uom`}
                                                    render={({ field }) => (
                                                      <FormItem>
                                                        <Select onValueChange={field.onChange} value={field.value}>
                                                          <FormControl>
                                                            <SelectTrigger className="h-8 text-xs">
                                                              <SelectValue placeholder="UOM" />
                                                            </SelectTrigger>
                                                          </FormControl>
                                                          <SelectContent>
                                                            {Object.entries(uomGroupedOptions).map(([type, options]) => (
                                                              <SelectGroup key={type}>
                                                                <SelectLabel className="text-xs">{uomTypeLabels[type] || type}</SelectLabel>
                                                                {options.map((option) => (
                                                                  <SelectItem key={option.value} value={option.value} className="text-xs">
                                                                    {option.value}
                                                                  </SelectItem>
                                                                ))}
                                                              </SelectGroup>
                                                            ))}
                                                          </SelectContent>
                                                        </Select>
                                                      </FormItem>
                                                    )}
                                                  />

                                                  <FormField
                                                    control={form.control}
                                                    name={`charges.${index}.currency`}
                                                    render={({ field }) => (
                                                      <FormItem>
                                                        <Select onValueChange={field.onChange} value={field.value}>
                                                          <FormControl>
                                                            <SelectTrigger className="h-8 text-xs">
                                                              <SelectValue placeholder="Currency" />
                                                            </SelectTrigger>
                                                          </FormControl>
                                                          <SelectContent>
                                                            {currencyOptions.map((option) => (
                                                              <SelectItem key={option.value} value={option.value} className="text-xs">
                                                                {option.symbol} {option.value}
                                                              </SelectItem>
                                                            ))}
                                                          </SelectContent>
                                                        </Select>
                                                      </FormItem>
                                                    )}
                                                  />

                                                  <FormField
                                                    control={form.control}
                                                    name={`charges.${index}.amount`}
                                                    render={({ field }) => {
                                                      const currency = form.watch(`charges.${index}.currency`);
                                                      const symbol = getCurrencySymbol(currency || 'USD');
                                                      return (
                                                        <FormItem className="col-span-2">
                                                          <FormControl>
                                                            <div className="relative">
                                                              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
                                                                {symbol}
                                                              </span>
                                                              <Input
                                                                {...field}
                                                                type="number"
                                                                step="0.01"
                                                                placeholder="0.00"
                                                                className="h-8 text-xs pl-6"
                                                              />
                                                            </div>
                                                          </FormControl>
                                                        </FormItem>
                                                      );
                                                    }}
                                                  />
                                                </div>

                                                {/* Row 3: Description and Tax Button */}
                                                <div className="flex items-center gap-2">
                                                  <FormField
                                                    control={form.control}
                                                    name={`charges.${index}.description`}
                                                    render={({ field }) => (
                                                      <FormItem className="flex-1">
                                                        <FormControl>
                                                          <Input
                                                            {...field}
                                                            value={field.value || ''}
                                                            placeholder="Description (optional)"
                                                            className="h-8 text-xs"
                                                          />
                                                        </FormControl>
                                                      </FormItem>
                                                    )}
                                                  />

                                                  {/* Tax Button */}
                                                  {availableTaxTypes.length > 0 && (
                                                    <Popover>
                                                      <PopoverTrigger asChild>
                                                        <Button
                                                          type="button"
                                                          variant="outline"
                                                          size="sm"
                                                          className="h-8 gap-1 text-xs shrink-0"
                                                        >
                                                          <Receipt className="h-3 w-3" />
                                                          {(form.watch(`charges.${index}.taxes`) || []).length > 0 ? (
                                                            <Badge variant="secondary" className="h-4 px-1 text-[10px]">
                                                              {form.watch(`charges.${index}.taxes`)?.length}
                                                            </Badge>
                                                          ) : (
                                                            '+ Tax'
                                                          )}
                                                        </Button>
                                                      </PopoverTrigger>
                                                      <PopoverContent className="w-64 p-3" align="end">
                                                        <div className="space-y-2">
                                                          <h4 className="font-medium text-sm">Apply Taxes</h4>
                                                          <div className="space-y-2">
                                                            {availableTaxTypes.map((tax) => {
                                                              const chargeTaxes = form.watch(`charges.${index}.taxes`) || [];
                                                              const isSelected = chargeTaxes.some(t => t.tax_type_id === tax.id);
                                                              const displayName = tax.jurisdiction
                                                                ? `${tax.name} (${tax.jurisdiction.name})`
                                                                : tax.name;
                                                              return (
                                                                <div
                                                                  key={tax.id}
                                                                  className="flex items-center gap-2 p-2 rounded hover:bg-muted cursor-pointer"
                                                                  onClick={() => toggleChargeTax(index, tax.id)}
                                                                >
                                                                  <Checkbox checked={isSelected} />
                                                                  <div className="flex-1 min-w-0">
                                                                    <div className="flex items-center gap-2">
                                                                      <span className="text-sm font-medium">{tax.code}</span>
                                                                      <span className="text-xs text-muted-foreground">
                                                                        ({tax.default_rate}%)
                                                                      </span>
                                                                    </div>
                                                                    <div className="text-xs text-muted-foreground truncate">
                                                                      {displayName}
                                                                    </div>
                                                                  </div>
                                                                </div>
                                                              );
                                                            })}
                                                          </div>
                                                        </div>
                                                      </PopoverContent>
                                                    </Popover>
                                                  )}
                                                </div>
                                              </div>
                                            </div>
                                          </CardContent>
                                        </Card>
                                      </div>
                                    )}
                                  </Draggable>
                                ))}
                                {provided.placeholder}
                              </div>
                            )}
                          </Droppable>
                        </DragDropContext>

                        {/* Inline Quick Add Row */}
                        <Card
                          className="border-dashed border-2 hover:border-primary/50 transition-colors cursor-pointer"
                          onClick={addCharge}
                        >
                          <CardContent className="py-4 flex items-center justify-center gap-2 text-muted-foreground hover:text-foreground">
                            <Plus className="h-4 w-4" />
                            <span className="text-sm">Add another charge</span>
                          </CardContent>
                        </Card>
                      </div>
                    </ScrollArea>
                  </div>
                </div>
              </div>

              <DialogFooter className="px-6 py-4 border-t shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                  disabled={isPending}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isPending}>
                  {isPending ? (
                    <>
                      <Spinner className="mr-2 h-4 w-4" />
                      Saving...
                    </>
                  ) : mode === 'create' ? (
                    'Create Template'
                  ) : (
                    'Save Changes'
                  )}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Impact Dialog for Edit Mode */}
      {impactData && (
        <TemplateUpdateImpactDialog
          open={showImpactDialog}
          onOpenChange={setShowImpactDialog}
          templateName={form.getValues('name')}
          nextVersionNumber={impactData.nextVersionNumber}
          changeSummary={impactData.changeSummary}
          affectedRateCards={impactData.affectedRateCards}
          affectedUsersCount={impactData.affectedUsersCount}
          onSaveWithNotify={handleSaveWithNotify}
          onSaveWithoutNotify={handleSaveWithoutNotify}
          onCancel={() => {
            setShowImpactDialog(false);
            setPendingFormData(null);
            setImpactData(null);
          }}
          isPending={isPending}
        />
      )}
    </>
  );
}

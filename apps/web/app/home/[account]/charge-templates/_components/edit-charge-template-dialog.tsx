'use client';

import { useState, useTransition, useEffect, useCallback } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, GripVertical, ArrowUp, ArrowDown, ChevronDown, ChevronUp, X } from 'lucide-react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@kit/ui/sheet';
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
import { Card, CardContent } from '@kit/ui/card';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Separator } from '@kit/ui/separator';
import { Badge } from '@kit/ui/badge';
import { Checkbox } from '@kit/ui/checkbox';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';

import {
  updateChargeTemplateAction,
  addTemplateChargeAction,
  removeTemplateChargeAction,
  updateTemplateChargeAction,
  getAffectedRateCardsAction,
  getAffectedUsersCountAction,
  getNextVersionNumberAction,
  saveTemplateWithVersionAction,
} from '../_lib/server/charge-template-actions';
import { TemplateVersionHistory } from './template-version-history';
import { TemplateUpdateImpactDialog, type AffectedRateCard } from './template-update-impact-dialog';
import { useTransportModes } from '~/lib/hooks/use-transport-modes';
import { useChargeCodes } from '~/lib/hooks/use-charge-codes';
import { useTransportModeContainerOptions } from '~/lib/hooks/use-transport-mode-container-options';
import { useUOMOptions } from '~/lib/hooks/use-units-of-measurement';
import { useCurrencyOptions, getCurrencySymbol } from '~/lib/hooks/use-currencies';
import { LocationTagMultiSelect } from './location-tag-multi-select';
import { CountryTagMultiSelect } from './country-tag-multi-select';
import { ChargeCodeSelect } from '../../rate-cards/_components/charge-code-select';

// Schema for tax configuration on a charge
const ChargeTaxSchema = z.object({
  tax_type_id: z.string().uuid(),
  override_rate: z.number().min(0).max(100).nullable().optional(),
});

const ChargeSchema = z.object({
  id: z.string().uuid().optional(),
  charge_code_id: z.string().uuid('Please select a charge code').optional().nullable(),
  uom: z.string().min(1, 'UOM is required'),
  currency: z.string().length(3, 'Currency must be 3 characters'),
  amount: z.coerce.number().min(0, 'Amount must be positive'),
  description: z.string().optional().nullable(),
  sort_order: z.number().optional(),
  taxes: z.array(ChargeTaxSchema).optional(),
});

const TRANSPORT_MODE_OPTIONS = [
  { value: 'sea', label: 'Sea' },
  { value: 'air', label: 'Air' },
  { value: 'road', label: 'Road' },
  { value: 'rail', label: 'Rail' },
  { value: 'multimodal', label: 'Multimodal' },
] as const;

const UpdateChargeTemplateSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  // Phase 1: Multi-select location arrays
  origin_location_codes: z.array(z.string()).max(50).default([]),
  pol_codes: z.array(z.string()).max(50).default([]),
  pod_codes: z.array(z.string()).max(50).default([]),
  destination_location_codes: z.array(z.string()).max(50).default([]),
  origin_country_codes: z.array(z.string().max(3)).max(50).default([]),
  destination_country_codes: z.array(z.string().max(3)).max(50).default([]),
  // Multi-select transport modes
  transport_modes: z.array(z.enum(['air', 'sea', 'road', 'rail', 'multimodal'])).min(1, 'At least one transport mode is required'),
  // Multi-select container options
  container_type_ids: z.array(z.string().uuid()).optional(),
  container_size_ids: z.array(z.string().uuid()).optional(),
  is_active: z.boolean(),
  charges: z.array(ChargeSchema).min(1, 'At least one charge is required'),
}).refine(
  (data) =>
    data.origin_location_codes.length > 0 ||
    data.pol_codes.length > 0 ||
    data.pod_codes.length > 0 ||
    data.destination_location_codes.length > 0 ||
    data.origin_country_codes.length > 0 ||
    data.destination_country_codes.length > 0,
  {
    message: 'At least one location or country must be specified',
    path: ['origin_location_codes'],
  }
);

type FormData = z.input<typeof UpdateChargeTemplateSchema>;

interface ChargeTemplate {
  id: string;
  name: string;
  origin_location_code: string | null;
  pol_code: string | null;
  pod_code: string | null;
  destination_location_code: string | null;
  transport_mode: string;
  container_size_id: string | null;
  container_type_id: string | null;
  is_active: boolean;
  // Multi-select junction table data
  transport_modes?: Array<{ transport_mode: string }>;
  container_types?: Array<{
    container_type_id: string;
    container_type: { id: string; container_type: string } | null;
  }>;
  container_sizes?: Array<{
    container_size_id: string;
    container_size: { id: string; size_code: string; description: string | null } | null;
  }>;
  // Phase 1: Multi-select location junction data
  origins?: Array<{ location_code: string }>;
  pols?: Array<{ port_code: string }>;
  pods?: Array<{ port_code: string }>;
  destinations?: Array<{ location_code: string }>;
  origin_countries?: Array<{ country_code: string }>;
  destination_countries?: Array<{ country_code: string }>;
}

interface EditChargeTemplateDialogProps {
  template: ChargeTemplate;
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function EditChargeTemplateDialog({
  template,
  accountId,
  open,
  onOpenChange,
  onSuccess,
}: EditChargeTemplateDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [isInitialized, setIsInitialized] = useState(false);
  const [showImpactDialog, setShowImpactDialog] = useState(false);
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);
  const [impactData, setImpactData] = useState<{
    affectedRateCards: AffectedRateCard[];
    affectedUsersCount: number;
    nextVersionNumber: number;
    changeSummary: string;
  } | null>(null);
  const queryClient = useQueryClient();
  const { data: transportModes } = useTransportModes();
  const { groupedOptions: uomGroupedOptions, isLoading: isLoadingUOMs } = useUOMOptions();
  const { options: currencyOptions, isLoading: isLoadingCurrencies } = useCurrencyOptions();

  // Fetch full template with charges
  const { data: templateWithCharges, isLoading: isLoadingCharges } = useQuery({
    queryKey: ['charge-template', template.id, 'full'],
    queryFn: async () => {
      const response = await fetch(`/api/charge-templates/${template.id}?include_charges=true`);
      if (!response.ok) throw new Error('Failed to fetch template');
      const result = await response.json();
      return result.data;
    },
    enabled: open,
  });

  // Extract initial multi-select values from junction table data if available
  const initialTransportModes = template.transport_modes && template.transport_modes.length > 0
    ? template.transport_modes.map(tm => tm.transport_mode as 'air' | 'sea' | 'road' | 'rail' | 'multimodal')
    : template.transport_mode
      ? [template.transport_mode as 'air' | 'sea' | 'road' | 'rail' | 'multimodal']
      : ['sea' as const];

  const initialContainerTypeIds = template.container_types && template.container_types.length > 0
    ? template.container_types.map(ct => ct.container_type_id)
    : template.container_type_id
      ? [template.container_type_id]
      : [];

  const initialContainerSizeIds = template.container_sizes && template.container_sizes.length > 0
    ? template.container_sizes.map(cs => cs.container_size_id)
    : template.container_size_id
      ? [template.container_size_id]
      : [];

  // Phase 1: Extract multi-select location data from junction tables (fallback to legacy single columns)
  const initialOriginCodes = template.origins?.map(o => o.location_code) ?? (template.origin_location_code ? [template.origin_location_code] : []);
  const initialPolCodes = template.pols?.map(p => p.port_code) ?? (template.pol_code ? [template.pol_code] : []);
  const initialPodCodes = template.pods?.map(p => p.port_code) ?? (template.pod_code ? [template.pod_code] : []);
  const initialDestinationCodes = template.destinations?.map(d => d.location_code) ?? (template.destination_location_code ? [template.destination_location_code] : []);
  const initialOriginCountryCodes = template.origin_countries?.map(c => c.country_code) ?? [];
  const initialDestinationCountryCodes = template.destination_countries?.map(c => c.country_code) ?? [];

  const form = useForm<FormData>({
    resolver: zodResolver(UpdateChargeTemplateSchema),
    defaultValues: {
      name: template.name,
      origin_location_codes: initialOriginCodes,
      pol_codes: initialPolCodes,
      pod_codes: initialPodCodes,
      destination_location_codes: initialDestinationCodes,
      origin_country_codes: initialOriginCountryCodes,
      destination_country_codes: initialDestinationCountryCodes,
      transport_modes: initialTransportModes,
      container_type_ids: initialContainerTypeIds,
      container_size_ids: initialContainerSizeIds,
      is_active: template.is_active,
      charges: [],
    },
  });

  const { fields, append, remove, replace, move } = useFieldArray({
    control: form.control,
    name: 'charges',
  });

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
    form.setValue('charges', newCharges as any);
  }, [form]);

  // Initialize charges when template data loads
  useEffect(() => {
    if (templateWithCharges?.charges && !isInitialized) {
      const charges = templateWithCharges.charges.map((c: any) => ({
        id: c.id,
        charge_code_id: c.charge_code_id,
        uom: c.uom,
        currency: c.currency,
        amount: Number(c.amount),
        description: c.description,
        sort_order: c.sort_order,
      }));
      replace(charges.length > 0 ? charges : [{
        charge_code_id: null,
        uom: 'CNTR',
        currency: 'USD',
        amount: 0,
        description: null,
      }]);
      setIsInitialized(true);
    }
  }, [templateWithCharges, replace, isInitialized]);

  // Reset initialization when dialog opens with new template
  useEffect(() => {
    if (!open) {
      setIsInitialized(false);
    }
  }, [open]);

  const watchedTransportModes = form.watch('transport_modes');
  const watchedContainerTypeIds = form.watch('container_type_ids');

  // Find the first transport mode for container/charge code lookups
  const primaryTransportMode = watchedTransportModes?.[0] || 'sea';
  const selectedTransportMode = transportModes?.find(m => m.transport_mode === primaryTransportMode);
  const transportModeId = selectedTransportMode?.id;

  // Show container fields if any selected transport mode supports containers
  const showContainerFields = watchedTransportModes?.some(mode =>
    ['sea', 'rail', 'multimodal'].includes(mode)
  ) ?? false;

  const { data: containerOptions } = useTransportModeContainerOptions(transportModeId || '');
  const { data: chargeCodes } = useChargeCodes(transportModeId || '');

  // Toggle functions for multi-select
  const toggleTransportMode = (mode: typeof TRANSPORT_MODE_OPTIONS[number]['value']) => {
    const current = form.getValues('transport_modes');
    if (current.includes(mode)) {
      // Don't allow removing the last transport mode
      if (current.length > 1) {
        form.setValue('transport_modes', current.filter(m => m !== mode));
      }
    } else {
      form.setValue('transport_modes', [...current, mode]);
    }
  };

  const toggleContainerType = (typeId: string) => {
    const current = form.getValues('container_type_ids') || [];
    if (current.includes(typeId)) {
      form.setValue('container_type_ids', current.filter(id => id !== typeId));
    } else {
      form.setValue('container_type_ids', [...current, typeId]);
    }
  };

  const toggleContainerSize = (sizeId: string) => {
    const current = form.getValues('container_size_ids') || [];
    if (current.includes(sizeId)) {
      form.setValue('container_size_ids', current.filter(id => id !== sizeId));
    } else {
      form.setValue('container_size_ids', [...current, sizeId]);
    }
  };

  const addCharge = () => {
    append({
      charge_code_id: null,
      uom: 'CNTR',
      currency: 'USD',
      amount: 0,
      description: null,
    });
  };

  // Generate a change summary based on form differences
  const generateChangeSummary = (data: FormData): string => {
    const changes: string[] = [];
    const oldCharges = templateWithCharges?.charges || [];
    const newCharges = data.charges;

    const addedCount = newCharges.filter(c => !c.id).length;
    const removedCount = oldCharges.filter((old: any) =>
      !newCharges.some(n => n.id === old.id)
    ).length;
    const modifiedCount = newCharges.filter(c => {
      if (!c.id) return false;
      const old = oldCharges.find((o: any) => o.id === c.id);
      return old && (old.amount !== c.amount || old.currency !== c.currency);
    }).length;

    if (addedCount > 0) changes.push(`Added ${addedCount} charge${addedCount > 1 ? 's' : ''}`);
    if (modifiedCount > 0) changes.push(`modified ${modifiedCount} charge${modifiedCount > 1 ? 's' : ''}`);
    if (removedCount > 0) changes.push(`removed ${removedCount} charge${removedCount > 1 ? 's' : ''}`);

    return changes.length > 0 ? changes.join(', ') : 'Template metadata updated';
  };

  const onSubmit = (data: FormData) => {
    startTransition(async () => {
      try {
        // Check for affected rate cards before saving
        const [rateCardsResult, usersResult, versionResult] = await Promise.all([
          getAffectedRateCardsAction({ templateId: template.id, accountId }),
          getAffectedUsersCountAction({ templateId: template.id, accountId }),
          getNextVersionNumberAction({ templateId: template.id, accountId }),
        ]);

        const affectedRateCards = rateCardsResult.data?.rateCards || [];
        const affectedUsersCount = usersResult.data?.count || 0;
        const nextVersionNumber = versionResult.data?.nextVersionNumber || 1;
        const changeSummary = generateChangeSummary(data);

        // If there are affected rate cards or users, show impact dialog
        if (affectedRateCards.length > 0 || affectedUsersCount > 0) {
          setImpactData({
            affectedRateCards,
            affectedUsersCount,
            nextVersionNumber,
            changeSummary,
          });
          setPendingFormData(data);
          setShowImpactDialog(true);
          return;
        }

        // No impact, save directly
        await performSave(data, changeSummary, false);
      } catch (error) {
        console.error('Error checking template impact:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to check template impact');
      }
    });
  };

  const performSave = async (data: FormData, changeSummary: string, notifyUsers: boolean) => {
    try {
      // Use the versioned save action
      await saveTemplateWithVersionAction({
        templateId: template.id,
        accountId,
        changeSummary,
        notifyUsers,
        templateUpdates: {
          name: data.name,
          is_active: data.is_active,
        },
        // Phase 1: Multi-select locations
        origin_location_codes: data.origin_location_codes,
        pol_codes: data.pol_codes,
        pod_codes: data.pod_codes,
        destination_location_codes: data.destination_location_codes,
        origin_country_codes: data.origin_country_codes,
        destination_country_codes: data.destination_country_codes,
        transport_modes: data.transport_modes,
        container_type_ids: data.container_type_ids,
        container_size_ids: data.container_size_ids,
        charges: data.charges.map((charge, index) => ({
          charge_code_id: charge.charge_code_id ?? null,
          uom: charge.uom,
          currency: charge.currency,
          amount: charge.amount,
          description: charge.description ?? null,
          sort_order: index,
          taxes: charge.taxes,
        })),
      });

      queryClient.invalidateQueries({ queryKey: ['charge-templates', accountId] });
      queryClient.invalidateQueries({ queryKey: ['charge-template', template.id] });
      queryClient.invalidateQueries({ queryKey: ['template-versions', template.id] });
      toast.success('Charge template updated successfully');
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error('Error updating charge template:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to update charge template');
    }
  };

  const handleSaveWithNotify = () => {
    if (pendingFormData && impactData) {
      startTransition(async () => {
        await performSave(pendingFormData, impactData.changeSummary, true);
        setShowImpactDialog(false);
        setPendingFormData(null);
        setImpactData(null);
      });
    }
  };

  const handleSaveWithoutNotify = () => {
    if (pendingFormData && impactData) {
      startTransition(async () => {
        await performSave(pendingFormData, impactData.changeSummary, false);
        setShowImpactDialog(false);
        setPendingFormData(null);
        setImpactData(null);
      });
    }
  };

  const handleCancelImpact = () => {
    setShowImpactDialog(false);
    setPendingFormData(null);
    setImpactData(null);
  };

  // Get UOM type labels for display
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
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent className="w-full sm:max-w-2xl flex flex-col p-0">
          <SheetHeader className="px-6 py-4 border-b">
            <div className="flex items-center justify-between">
              <div>
                <SheetTitle>Edit Charge Template</SheetTitle>
                <SheetDescription>
                  Update the location-based template and its charges
                </SheetDescription>
              </div>
              <TemplateVersionHistory
                templateId={template.id}
                templateName={template.name}
              />
            </div>
          </SheetHeader>

        {isLoadingCharges ? (
          <div className="flex items-center justify-center py-12 flex-1">
            <Spinner />
            <span className="ml-2">Loading template...</span>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col flex-1 overflow-hidden">
              <ScrollArea className="flex-1 px-6">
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

                    {/* Transport Modes Multi-Select */}
                    <FormField
                      control={form.control}
                      name="transport_modes"
                      render={() => (
                        <FormItem>
                          <FormLabel>Transport Modes *</FormLabel>
                          <FormDescription className="text-xs">
                            Select one or more transport modes for this template
                          </FormDescription>
                          <div className="flex flex-wrap gap-2 mt-2">
                            {TRANSPORT_MODE_OPTIONS.map((option) => {
                              const isSelected = watchedTransportModes?.includes(option.value);
                              return (
                                <Badge
                                  key={option.value}
                                  variant={isSelected ? 'default' : 'outline'}
                                  className={`cursor-pointer capitalize ${
                                    isSelected ? '' : 'opacity-50 hover:opacity-100'
                                  }`}
                                  onClick={() => toggleTransportMode(option.value)}
                                >
                                  {option.label}
                                  {isSelected && <X className="ml-1 h-3 w-3" />}
                                </Badge>
                              );
                            })}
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

                  <Separator />

                  {/* Location Scope — Phase 1 Multi-Select */}
                  <div className="space-y-4">
                    <div>
                      <h4 className="text-sm font-medium mb-1">Location Scope</h4>
                      <p className="text-xs text-muted-foreground">
                        Select one or more locations per dimension. Leave empty to match all.
                      </p>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="origin_location_codes"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <LocationTagMultiSelect
                                values={field.value ?? []}
                                onChange={field.onChange}
                                label="Origins"
                                placeholder="Search origins..."
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="pol_codes"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <LocationTagMultiSelect
                                values={field.value ?? []}
                                onChange={field.onChange}
                                label="Ports of Loading (POL)"
                                placeholder="Search POLs..."
                                locationType="PORT"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="pod_codes"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <LocationTagMultiSelect
                                values={field.value ?? []}
                                onChange={field.onChange}
                                label="Ports of Discharge (POD)"
                                placeholder="Search PODs..."
                                locationType="PORT"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="destination_location_codes"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <LocationTagMultiSelect
                                values={field.value ?? []}
                                onChange={field.onChange}
                                label="Destinations"
                                placeholder="Search destinations..."
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Country-level scope */}
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="origin_country_codes"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <CountryTagMultiSelect
                                values={field.value ?? []}
                                onChange={field.onChange}
                                label="Origin Countries"
                                placeholder="Search countries..."
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="destination_country_codes"
                        render={({ field }) => (
                          <FormItem>
                            <FormControl>
                              <CountryTagMultiSelect
                                values={field.value ?? []}
                                onChange={field.onChange}
                                label="Destination Countries"
                                placeholder="Search countries..."
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>

                  {/* Container Options Multi-Select */}
                  {showContainerFields && (
                    <>
                      <Separator />
                      <div className="space-y-4">
                        <div>
                          <h4 className="text-sm font-medium mb-1">Container Options</h4>
                          <p className="text-xs text-muted-foreground">
                            Optional: Select multiple container types and sizes for this template
                          </p>
                        </div>

                        {/* Container Types Multi-Select */}
                        <FormField
                          control={form.control}
                          name="container_type_ids"
                          render={() => (
                            <FormItem>
                              <FormLabel>Container Types</FormLabel>
                              <div className="flex flex-wrap gap-2 mt-2">
                                {containerOptions?.containerTypes?.map((type) => {
                                  const isSelected = watchedContainerTypeIds?.includes(type.id);
                                  return (
                                    <Badge
                                      key={type.id}
                                      variant={isSelected ? 'default' : 'outline'}
                                      className={`cursor-pointer uppercase ${
                                        isSelected ? '' : 'opacity-50 hover:opacity-100'
                                      }`}
                                      onClick={() => toggleContainerType(type.id)}
                                    >
                                      {type.container_type}
                                      {isSelected && <X className="ml-1 h-3 w-3" />}
                                    </Badge>
                                  );
                                })}
                                {(!containerOptions?.containerTypes || containerOptions.containerTypes.length === 0) && (
                                  <span className="text-xs text-muted-foreground">
                                    No container types available
                                  </span>
                                )}
                              </div>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        {/* Container Sizes Multi-Select */}
                        <FormField
                          control={form.control}
                          name="container_size_ids"
                          render={() => (
                            <FormItem>
                              <FormLabel>Container Sizes</FormLabel>
                              <div className="flex flex-wrap gap-2 mt-2">
                                {containerOptions?.containerSizes?.map((size: any) => {
                                  const isSelected = form.watch('container_size_ids')?.includes(size.id);
                                  return (
                                    <Badge
                                      key={size.id}
                                      variant={isSelected ? 'secondary' : 'outline'}
                                      className={`cursor-pointer ${
                                        isSelected ? '' : 'opacity-50 hover:opacity-100'
                                      }`}
                                      onClick={() => toggleContainerSize(size.id)}
                                    >
                                      {size.size_code}
                                      {isSelected && <X className="ml-1 h-3 w-3" />}
                                    </Badge>
                                  );
                                })}
                                {(!containerOptions?.containerSizes || containerOptions.containerSizes.length === 0) && (
                                  <span className="text-xs text-muted-foreground">
                                    No container sizes available
                                  </span>
                                )}
                              </div>
                              <FormMessage />
                            </FormItem>
                          )}
                        />
                      </div>
                    </>
                  )}

                  <Separator />

                  {/* Template Charges */}
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-medium mb-1">Template Charges *</h4>
                        <p className="text-xs text-muted-foreground">
                          Drag to reorder. These charges apply when the template matches.
                        </p>
                      </div>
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

                    {form.formState.errors.charges?.root && (
                      <p className="text-sm text-destructive">{form.formState.errors.charges.root.message}</p>
                    )}

                    <DragDropContext onDragEnd={handleDragEnd}>
                      <Droppable droppableId="charges">
                        {(provided) => (
                          <div
                            ref={provided.innerRef}
                            {...provided.droppableProps}
                            className="space-y-3"
                          >
                            {fields.map((field, index) => (
                              <Draggable key={field.id} draggableId={field.id} index={index}>
                                {(provided, snapshot) => (
                                  <div
                                    ref={provided.innerRef}
                                    {...provided.draggableProps}
                                  >
                                    <Card className={`relative ${snapshot.isDragging ? 'shadow-lg ring-2 ring-primary' : ''}`}>
                                      <CardContent className="pt-4 pb-3">
                                        <div className="flex items-start gap-2">
                                          <div
                                            {...provided.dragHandleProps}
                                            className="flex items-center justify-center w-6 h-6 rounded bg-muted text-muted-foreground hover:bg-muted/80 cursor-grab active:cursor-grabbing mt-1"
                                          >
                                            <GripVertical className="h-4 w-4" />
                                          </div>

                              <div className="flex-1 space-y-3">
                                {/* Row 1: Charge Code and UOM */}
                                <div className="grid grid-cols-3 gap-3">
                                  <FormField
                                    control={form.control}
                                    name={`charges.${index}.charge_code_id`}
                                    render={({ field }) => (
                                      <FormItem className="col-span-2">
                                        <FormLabel className="text-xs">Charge Code</FormLabel>
                                        <FormControl>
                                          <ChargeCodeSelect
                                            chargeCodes={chargeCodes as any || []}
                                            selectedChargeCodeId={field.value || ''}
                                            existingCharges={[]}
                                            onSelect={(chargeCode: any) => field.onChange(chargeCode?.id || null)}
                                            placeholder="Select charge code"
                                          />
                                        </FormControl>
                                        <FormMessage />
                                      </FormItem>
                                    )}
                                  />

                                  <FormField
                                    control={form.control}
                                    name={`charges.${index}.uom`}
                                    render={({ field }) => (
                                      <FormItem>
                                        <FormLabel className="text-xs">UOM</FormLabel>
                                        <Select onValueChange={field.onChange} value={field.value}>
                                          <FormControl>
                                            <SelectTrigger>
                                              <SelectValue placeholder="Select UOM" />
                                            </SelectTrigger>
                                          </FormControl>
                                          <SelectContent>
                                            {isLoadingUOMs ? (
                                              <SelectItem value="" disabled>Loading...</SelectItem>
                                            ) : (
                                              Object.entries(uomGroupedOptions).map(([type, options]) => (
                                                <SelectGroup key={type}>
                                                  <SelectLabel>{uomTypeLabels[type] || type}</SelectLabel>
                                                  {options.map((option) => (
                                                    <SelectItem key={option.value} value={option.value}>
                                                      {option.value}
                                                    </SelectItem>
                                                  ))}
                                                </SelectGroup>
                                              ))
                                            )}
                                          </SelectContent>
                                        </Select>
                                        <FormMessage />
                                      </FormItem>
                                    )}
                                  />
                                </div>

                                {/* Row 2: Currency and Amount */}
                                <div className="grid grid-cols-3 gap-3">
                                  <FormField
                                    control={form.control}
                                    name={`charges.${index}.currency`}
                                    render={({ field }) => (
                                      <FormItem>
                                        <FormLabel className="text-xs">Currency</FormLabel>
                                        <Select onValueChange={field.onChange} value={field.value}>
                                          <FormControl>
                                            <SelectTrigger>
                                              <SelectValue placeholder="Select" />
                                            </SelectTrigger>
                                          </FormControl>
                                          <SelectContent>
                                            {isLoadingCurrencies ? (
                                              <SelectItem value="" disabled>Loading...</SelectItem>
                                            ) : (
                                              currencyOptions.map((option) => (
                                                <SelectItem key={option.value} value={option.value}>
                                                  {option.symbol} {option.value}
                                                </SelectItem>
                                              ))
                                            )}
                                          </SelectContent>
                                        </Select>
                                        <FormMessage />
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
                                          <FormLabel className="text-xs">Amount</FormLabel>
                                          <FormControl>
                                            <div className="relative">
                                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm">
                                                {symbol}
                                              </span>
                                              <Input
                                                {...field}
                                                type="number"
                                                step="0.01"
                                                placeholder="0.00"
                                                className="pl-8"
                                              />
                                            </div>
                                          </FormControl>
                                          <FormMessage />
                                        </FormItem>
                                      );
                                    }}
                                  />
                                </div>
                              </div>

                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 mt-6"
                                onClick={() => remove(index)}
                                disabled={fields.length <= 1}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>

                            <div className="ml-8 mt-2">
                              <FormField
                                control={form.control}
                                name={`charges.${index}.description`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormControl>
                                      <Input
                                        {...field}
                                        value={field.value || ''}
                                        placeholder="Optional description"
                                        className="text-sm"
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
                                  )}
                                </Draggable>
                              ))}
                              {provided.placeholder}
                            </div>
                          )}
                        </Droppable>
                      </DragDropContext>
                    </div>
                  </div>
                </ScrollArea>

              <SheetFooter className="px-6 py-4 border-t flex justify-between">
                <Button type="button" variant="outline" size="sm" onClick={addCharge}>
                  <Plus className="h-4 w-4 mr-1" />
                  Add Charge
                </Button>
                <div className="flex gap-2">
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
                        Updating...
                      </>
                    ) : (
                      'Update Template'
                    )}
                  </Button>
                </div>
              </SheetFooter>
            </form>
          </Form>
        )}
        </SheetContent>
      </Sheet>

      {/* Update Impact Dialog */}
      {impactData && (
        <TemplateUpdateImpactDialog
          open={showImpactDialog}
          onOpenChange={setShowImpactDialog}
          templateName={template.name}
          nextVersionNumber={impactData.nextVersionNumber}
          changeSummary={impactData.changeSummary}
          affectedRateCards={impactData.affectedRateCards}
          affectedUsersCount={impactData.affectedUsersCount}
          onSaveWithNotify={handleSaveWithNotify}
          onSaveWithoutNotify={handleSaveWithoutNotify}
          onCancel={handleCancelImpact}
          isPending={isPending}
        />
      )}
    </>
  );
}

'use client';

import { useTransition, useEffect, useCallback, useState } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2, GripVertical, ArrowUp, ArrowDown, Receipt } from 'lucide-react';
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
import { Checkbox } from '@kit/ui/checkbox';
import { Badge } from '@kit/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';

import { createChargeTemplateAction } from '../_lib/server/charge-template-actions';
import { useTransportModes } from '~/lib/hooks/use-transport-modes';
import { useChargeCodes } from '~/lib/hooks/use-charge-codes';
import { useTransportModeContainerOptions } from '~/lib/hooks/use-transport-mode-container-options';
import { useUOMOptions } from '~/lib/hooks/use-units-of-measurement';
import { useCurrencyOptions, getCurrencySymbol } from '~/lib/hooks/use-currencies';
import { LocationTagMultiSelect } from './location-tag-multi-select';
import { CountryTagMultiSelect } from './country-tag-multi-select';
import { ChargeCodeSelect } from '../../rate-cards/_components/charge-code-select';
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
  charge_code_id: z.string().uuid('Please select a charge code').nullable(),
  uom: z.string().min(1, 'UOM is required'),
  currency: z.string().length(3, 'Currency must be 3 characters'),
  amount: z.coerce.number().min(0, 'Amount must be positive'),
  description: z.string().nullable(),
  taxes: z.array(ChargeTaxSchema).optional(),
});

const CreateChargeTemplateSchema = z.object({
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
  // Multi-select container types and sizes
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

type FormData = z.input<typeof CreateChargeTemplateSchema>;

interface CreateChargeTemplateDialogProps {
  accountId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

const TRANSPORT_MODE_OPTIONS = [
  { value: 'sea', label: 'Sea' },
  { value: 'air', label: 'Air' },
  { value: 'road', label: 'Road' },
  { value: 'rail', label: 'Rail' },
  { value: 'multimodal', label: 'Multimodal' },
] as const;

export function CreateChargeTemplateDialog({
  accountId,
  open,
  onOpenChange,
  onSuccess,
}: CreateChargeTemplateDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [availableTaxTypes, setAvailableTaxTypes] = useState<TaxType[]>([]);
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

  const form = useForm<FormData>({
    resolver: zodResolver(CreateChargeTemplateSchema),
    defaultValues: {
      name: '',
      origin_location_codes: [],
      pol_codes: [],
      pod_codes: [],
      destination_location_codes: [],
      origin_country_codes: [],
      destination_country_codes: [],
      transport_modes: ['sea'],
      container_type_ids: [],
      container_size_ids: [],
      is_active: true,
      charges: [
        {
          charge_code_id: null,
          uom: 'CNTR',
          currency: 'USD',
          amount: 0,
          description: null,
          taxes: [],
        },
      ],
    },
  });

  const { fields, append, remove, move } = useFieldArray({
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
    form.setValue('charges', newCharges as FormData['charges']);
  }, [form]);

  const selectedTransportModes = form.watch('transport_modes');
  const selectedContainerTypeIds = form.watch('container_type_ids') || [];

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

  // Get all available container sizes based on selected types
  const availableContainerSizes = containerOptions?.containerSizes || [];

  // Reset container fields when transport mode changes to non-container modes
  useEffect(() => {
    if (!showContainerFields) {
      form.setValue('container_type_ids', []);
      form.setValue('container_size_ids', []);
    }
  }, [showContainerFields, form]);

  // Reset form when panel opens
  useEffect(() => {
    if (open) {
      form.reset();
    }
  }, [open, form]);

  const addCharge = () => {
    append({
      charge_code_id: null,
      uom: 'CNTR',
      currency: 'USD',
      amount: 0,
      description: null,
      taxes: [],
    });
  };

  // Toggle transport mode selection
  const toggleTransportMode = (mode: typeof TRANSPORT_MODE_OPTIONS[number]['value']) => {
    const current = form.getValues('transport_modes');
    if (current.includes(mode)) {
      // Don't allow removing last mode
      if (current.length > 1) {
        form.setValue('transport_modes', current.filter(m => m !== mode));
      }
    } else {
      form.setValue('transport_modes', [...current, mode]);
    }
  };

  // Toggle container type selection
  const toggleContainerType = (typeId: string) => {
    const current = form.getValues('container_type_ids') || [];
    if (current.includes(typeId)) {
      form.setValue('container_type_ids', current.filter(id => id !== typeId));
    } else {
      form.setValue('container_type_ids', [...current, typeId]);
    }
  };

  // Toggle container size selection
  const toggleContainerSize = (sizeId: string) => {
    const current = form.getValues('container_size_ids') || [];
    if (current.includes(sizeId)) {
      form.setValue('container_size_ids', current.filter(id => id !== sizeId));
    } else {
      form.setValue('container_size_ids', [...current, sizeId]);
    }
  };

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

  const onSubmit = (data: FormData) => {
    startTransition(async () => {
      try {
        await createChargeTemplateAction({
          accountId,
          name: data.name,
          origin_location_codes: data.origin_location_codes,
          pol_codes: data.pol_codes,
          pod_codes: data.pod_codes,
          destination_location_codes: data.destination_location_codes,
          origin_country_codes: data.origin_country_codes,
          destination_country_codes: data.destination_country_codes,
          transport_modes: data.transport_modes,
          container_type_ids: data.container_type_ids,
          container_size_ids: data.container_size_ids,
          is_active: data.is_active,
          charges: data.charges.map((charge, index) => ({
            charge_code_id: charge.charge_code_id,
            uom: charge.uom,
            currency: charge.currency,
            amount: charge.amount,
            description: charge.description,
            sort_order: index,
            taxes: charge.taxes,
            base_charge_code_ids: (charge.uom === '%' || charge.uom === 'PCT') ? ((charge as any).base_charge_code_ids ?? []) : [],
          })),
        });

        queryClient.invalidateQueries({ queryKey: ['charge-templates', accountId] });
        toast.success('Charge template created successfully');
        form.reset();
        onOpenChange(false);
        onSuccess?.();
      } catch (error) {
        console.error('Error creating charge template:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to create charge template');
      }
    });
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
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-2xl flex flex-col p-0">
        <SheetHeader className="px-6 py-4 border-b">
          <SheetTitle>Create Charge Template</SheetTitle>
          <SheetDescription>
            Create a location-based template that auto-applies charges when matching lanes.
          </SheetDescription>
        </SheetHeader>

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
                        <FormDescription>
                          A descriptive name for this location-based template
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <div className="grid grid-cols-2 gap-4">
                    {/* Multi-select Transport Modes */}
                    <FormField
                      control={form.control}
                      name="transport_modes"
                      render={() => (
                        <FormItem>
                          <FormLabel>Transport Modes *</FormLabel>
                          <div className="flex flex-wrap gap-2 p-3 border rounded-md">
                            {TRANSPORT_MODE_OPTIONS.map((option) => (
                              <Badge
                                key={option.value}
                                variant={selectedTransportModes.includes(option.value) ? 'default' : 'outline'}
                                className="cursor-pointer"
                                onClick={() => toggleTransportMode(option.value)}
                              >
                                {option.label}
                              </Badge>
                            ))}
                          </div>
                          <FormDescription className="text-xs">
                            Select one or more transport modes
                          </FormDescription>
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

                {/* Location Combination — Phase 1 Multi-Select */}
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-medium mb-1">Location Scope</h4>
                    <p className="text-xs text-muted-foreground">
                      Select one or more locations per dimension. Templates match lanes with the most specific combination. Leave a field empty to match all values for that dimension.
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

                {/* Container Options (for sea/rail/multimodal) */}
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

                      <div className="space-y-4">
                        {/* Multi-select Container Types */}
                        <FormField
                          control={form.control}
                          name="container_type_ids"
                          render={() => (
                            <FormItem>
                              <FormLabel>Container Types</FormLabel>
                              <div className="flex flex-wrap gap-2 p-3 border rounded-md min-h-[44px]">
                                {containerOptions?.containerTypes?.length ? (
                                  containerOptions.containerTypes.map((type) => (
                                    <Badge
                                      key={type.id}
                                      variant={selectedContainerTypeIds.includes(type.id) ? 'default' : 'outline'}
                                      className="cursor-pointer"
                                      onClick={() => toggleContainerType(type.id)}
                                    >
                                      {type.container_type.toUpperCase()}
                                    </Badge>
                                  ))
                                ) : (
                                  <span className="text-muted-foreground text-sm">Any type</span>
                                )}
                              </div>
                              <FormDescription className="text-xs">
                                Leave empty for any container type
                              </FormDescription>
                            </FormItem>
                          )}
                        />

                        {/* Multi-select Container Sizes */}
                        <FormField
                          control={form.control}
                          name="container_size_ids"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Container Sizes</FormLabel>
                              <div className="flex flex-wrap gap-2 p-3 border rounded-md min-h-[44px]">
                                {availableContainerSizes?.length ? (
                                  availableContainerSizes.map((size: { id: string; size_code: string; container_size: string }) => (
                                    <Badge
                                      key={size.id}
                                      variant={(field.value || []).includes(size.id) ? 'default' : 'outline'}
                                      className="cursor-pointer"
                                      onClick={() => toggleContainerSize(size.id)}
                                    >
                                      {size.size_code}
                                    </Badge>
                                  ))
                                ) : (
                                  <span className="text-muted-foreground text-sm">Any size</span>
                                )}
                              </div>
                              <FormDescription className="text-xs">
                                Leave empty for any container size
                              </FormDescription>
                            </FormItem>
                          )}
                        />
                      </div>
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

                                          {/* Tax Configuration */}
                                          {availableTaxTypes.length > 0 && (
                                            <Collapsible>
                                              <CollapsibleTrigger asChild>
                                                <Button variant="ghost" size="sm" type="button" className="gap-1 text-xs p-0 h-auto">
                                                  <Receipt className="h-3 w-3" />
                                                  Tax Configuration
                                                  {(form.watch(`charges.${index}.taxes`) || []).length > 0 && (
                                                    <Badge variant="secondary" className="ml-1 text-xs">
                                                      {form.watch(`charges.${index}.taxes`)?.length}
                                                    </Badge>
                                                  )}
                                                </Button>
                                              </CollapsibleTrigger>
                                              <CollapsibleContent className="pt-2">
                                                <div className="flex flex-wrap gap-2 p-2 bg-muted/50 rounded-md">
                                                  {availableTaxTypes.map((tax) => {
                                                    const chargeTaxes = form.watch(`charges.${index}.taxes`) || [];
                                                    const isSelected = chargeTaxes.some(t => t.tax_type_id === tax.id);
                                                    return (
                                                      <div
                                                        key={tax.id}
                                                        className="flex items-center gap-1.5"
                                                      >
                                                        <Checkbox
                                                          id={`charge-${index}-tax-${tax.id}`}
                                                          checked={isSelected}
                                                          onCheckedChange={() => toggleChargeTax(index, tax.id)}
                                                        />
                                                        <label
                                                          htmlFor={`charge-${index}-tax-${tax.id}`}
                                                          className="text-xs cursor-pointer"
                                                        >
                                                          {tax.code} ({tax.default_rate}%)
                                                        </label>
                                                      </div>
                                                    );
                                                  })}
                                                </div>
                                              </CollapsibleContent>
                                            </Collapsible>
                                          )}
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
                      Creating...
                    </>
                  ) : (
                    'Create Template'
                  )}
                </Button>
              </div>
            </SheetFooter>
          </form>
        </Form>
      </SheetContent>
    </Sheet>
  );
}

'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useFieldArray } from 'react-hook-form';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { Plus, Trash2, ArrowLeft, Loader2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Input } from '@kit/ui/input';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Checkbox } from '@kit/ui/checkbox';
import { Separator } from '@kit/ui/separator';
import { Switch } from '@kit/ui/switch';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

import { LocationTagMultiSelect } from '../../_components/location-tag-multi-select';
import { CountryTagMultiSelect } from '../../_components/country-tag-multi-select';
import { ContainerMultiSelect } from '../../_components/container-multi-select';
import { ChargeCodeSelect } from '../../../rate-cards/_components/charge-code-select';
import { saveTemplateWithVersionAction, checkTemplateOverlapAction } from '../../_lib/server/charge-template-actions';
import { OverlapWarningDialog } from '../../_components/overlap-warning-dialog';
import type { OverlapConflict } from '../../_lib/server/template-overlap.service';
import { useUOMOptions } from '~/lib/hooks/use-units-of-measurement';
import { useCurrencyOptions } from '~/lib/hooks/use-currencies';
import { useChargeCodes } from '~/lib/hooks/use-charge-codes';

const ChargeTaxSchema = z.object({
  tax_type_id: z.string().uuid(),
  override_rate: z.number().min(0).max(100).nullable().optional(),
});

const ChargeSchema = z.object({
  id: z.string().uuid().optional(),
  charge_code_id: z.string().uuid().optional().nullable(),
  uom: z.string().min(1, 'UOM is required'),
  currency: z.string().length(3),
  amount: z.coerce.number().min(0),
  description: z.string().nullable().optional(),
  taxes: z.array(ChargeTaxSchema).optional(),
  base_charge_code_ids: z.array(z.string().uuid()).optional().default([]),
});

const EditTemplateSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  origin_location_codes: z.array(z.string()).max(50).default([]),
  pol_codes: z.array(z.string()).max(50).default([]),
  pod_codes: z.array(z.string()).max(50).default([]),
  destination_location_codes: z.array(z.string()).max(50).default([]),
  origin_country_codes: z.array(z.string().max(3)).max(50).default([]),
  destination_country_codes: z.array(z.string().max(3)).max(50).default([]),
  transport_modes: z.array(z.enum(['air', 'sea', 'road', 'rail', 'multimodal'])).min(1),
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
  { message: 'At least one location or country must be specified', path: ['origin_location_codes'] }
);

type FormData = z.input<typeof EditTemplateSchema>;

const TRANSPORT_MODE_OPTIONS = [
  { value: 'sea', label: 'Sea' },
  { value: 'air', label: 'Air' },
  { value: 'road', label: 'Road' },
  { value: 'rail', label: 'Rail' },
  { value: 'multimodal', label: 'Multimodal' },
] as const;

export default function EditChargeTemplatePage() {
  const router = useRouter();
  const params = useParams();
  const accountSlug = params.account as string;
  const templateId = params.templateId as string;
  const { account } = useTeamAccountWorkspace();
  const [isPending, startTransition] = useTransition();
  const [overlapConflicts, setOverlapConflicts] = useState<OverlapConflict[]>([]);
  const [showOverlapDialog, setShowOverlapDialog] = useState(false);
  const [pendingFormData, setPendingFormData] = useState<FormData | null>(null);
  const supabase = useSupabase();

  const { groupedOptions: uomGroupedOptions } = useUOMOptions();
  const { options: currencyOptions } = useCurrencyOptions();
  const { data: chargeCodes } = useChargeCodes('');
  const [containerTypes, setContainerTypes] = useState<Array<{ id: string; container_type: string }>>([]);
  const [containerSizes, setContainerSizes] = useState<Array<{ id: string; size_code: string; container_size: string }>>([]);

  useEffect(() => {
    supabase.from('container_types').select('id, container_type').order('container_type').then(({ data }) => {
      if (data) setContainerTypes(data);
    });
    supabase.from('container_sizes').select('id, size_code, description').order('size_code').then(({ data }) => {
      if (data) setContainerSizes(data.map(s => ({ id: s.id, size_code: s.size_code, container_size: s.description || s.size_code })));
    });
  }, [supabase]);

  // Fetch template data
  const { data: template, isLoading } = useQuery({
    queryKey: ['charge-template', templateId],
    queryFn: async () => {
      const res = await fetch(`/api/charge-templates/${templateId}`);
      if (!res.ok) throw new Error('Failed to fetch template');
      const json = await res.json();
      return json.data;
    },
  });

  const form = useForm<FormData>({
    resolver: zodResolver(EditTemplateSchema),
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
      charges: [],
    },
  });

  // Populate form when template loads
  useEffect(() => {
    if (!template) return;

    const origins = template.origins?.map((o: any) => o.location_code) ?? (template.origin_location_code ? [template.origin_location_code] : []);
    const pols = template.pols?.map((p: any) => p.port_code) ?? (template.pol_code ? [template.pol_code] : []);
    const pods = template.pods?.map((p: any) => p.port_code) ?? (template.pod_code ? [template.pod_code] : []);
    const dests = template.destinations?.map((d: any) => d.location_code) ?? (template.destination_location_code ? [template.destination_location_code] : []);
    const originCountries = template.origin_countries?.map((c: any) => c.country_code) ?? (template.origin_country_code ? [template.origin_country_code] : []);
    const destCountries = template.destination_countries?.map((c: any) => c.country_code) ?? (template.destination_country_code ? [template.destination_country_code] : []);

    const modes = template.transport_modes?.map((tm: any) => tm.transport_mode) ??
      (template.transport_mode ? [template.transport_mode] : ['sea']);

    const typeIds = template.container_types?.map((ct: any) => ct.container_type_id) ??
      (template.container_type_id ? [template.container_type_id] : []);

    const sizeIds = template.container_sizes?.map((cs: any) => cs.container_size_id) ??
      (template.container_size_id ? [template.container_size_id] : []);

    const charges = template.charges?.map((c: any) => ({
      id: c.id,
      charge_code_id: c.charge_code_id,
      uom: c.uom,
      currency: c.currency,
      amount: c.amount,
      description: c.description,
      taxes: c.taxes?.map((t: any) => ({ tax_type_id: t.tax_type_id, override_rate: t.override_rate })) ?? [],
      base_charge_code_ids: c.base_charge_code_ids ?? [],
    })) ?? [];

    form.reset({
      name: template.name,
      origin_location_codes: origins,
      pol_codes: pols,
      pod_codes: pods,
      destination_location_codes: dests,
      origin_country_codes: originCountries,
      destination_country_codes: destCountries,
      transport_modes: modes,
      container_type_ids: typeIds,
      container_size_ids: sizeIds,
      is_active: template.is_active,
      charges: charges.length > 0 ? charges : [{ charge_code_id: null, uom: 'CNTR', currency: 'USD', amount: 0, description: null }],
    });
  }, [template, form]);

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: 'charges',
  });

  const selectedModes = form.watch('transport_modes') ?? [];
  const showContainerFields = selectedModes.some((m: string) => ['sea', 'rail', 'multimodal'].includes(m));
  const originCountries = form.watch('origin_country_codes');
  const destCountries = form.watch('destination_country_codes');

  const performSave = async (data: FormData) => {
    await saveTemplateWithVersionAction({
      templateId,
      accountId: account.id,
      changeSummary: 'Updated via edit page',
      notifyUsers: false,
      templateUpdates: {
        name: data.name,
        is_active: data.is_active,
      },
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
        base_charge_code_ids: (charge.uom === '%' || charge.uom === 'PCT') ? (charge.base_charge_code_ids ?? []) : [],
      })),
    });

    toast.success('Template updated successfully');
    router.push(`/home/${accountSlug}/charge-templates`);
  };

  const onSubmit = (data: FormData) => {
    startTransition(async () => {
      try {
        // Phase 2: Check for overlaps before saving
        const overlapResult = await checkTemplateOverlapAction({
          templateId,
          accountId: account.id,
          origin_location_codes: data.origin_location_codes,
          pol_codes: data.pol_codes,
          pod_codes: data.pod_codes,
          destination_location_codes: data.destination_location_codes,
          origin_country_codes: data.origin_country_codes,
          destination_country_codes: data.destination_country_codes,
          container_type_ids: data.container_type_ids,
          container_size_ids: data.container_size_ids,
          charges: data.charges.map((c) => ({
            charge_code_id: c.charge_code_id,
            currency: c.currency,
            uom: c.uom,
            base_charge_code_ids: (c.uom === '%' || c.uom === 'PCT') ? (c.base_charge_code_ids ?? []) : [],
          })),
        });

        if (overlapResult.hasErrors || overlapResult.hasWarnings) {
          setOverlapConflicts(overlapResult.conflicts);
          setPendingFormData(data);
          setShowOverlapDialog(true);
          return;
        }

        await performSave(data);
      } catch (error) {
        console.error('Error updating template:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to update template');
      }
    });
  };

  const handleOverlapConfirm = () => {
    if (!pendingFormData) return;
    startTransition(async () => {
      try {
        await performSave(pendingFormData);
        setShowOverlapDialog(false);
        setPendingFormData(null);
      } catch (error) {
        console.error('Error updating template:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to update template');
      }
    });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="container max-w-4xl py-6 space-y-6">
      <div className="flex items-center gap-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/home/${accountSlug}/charge-templates`)}
          type="button"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Edit Charge Template</h1>
          <p className="text-sm text-muted-foreground">{template?.name}</p>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">

          <Card>
            <CardHeader><CardTitle className="text-lg">Template Details</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="name" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Template Name</FormLabel>
                    <FormControl><Input {...field} /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="is_active" render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 mt-6">
                    <FormLabel>Active</FormLabel>
                    <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                  </FormItem>
                )} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Location Scope</CardTitle>
              <CardDescription>Select one or more locations per dimension. Leave empty to match all.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="origin_country_codes" render={({ field }) => (
                  <FormItem><FormControl><CountryTagMultiSelect values={field.value ?? []} onChange={field.onChange} label="Origin Countries" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="destination_country_codes" render={({ field }) => (
                  <FormItem><FormControl><CountryTagMultiSelect values={field.value ?? []} onChange={field.onChange} label="Destination Countries" /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <Separator />
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="origin_location_codes" render={({ field }) => (
                  <FormItem><FormControl><LocationTagMultiSelect values={field.value ?? []} onChange={field.onChange} label="Origin Locations" countryCode={originCountries?.[0]} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="destination_location_codes" render={({ field }) => (
                  <FormItem><FormControl><LocationTagMultiSelect values={field.value ?? []} onChange={field.onChange} label="Destination Locations" countryCode={destCountries?.[0]} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="pol_codes" render={({ field }) => (
                  <FormItem><FormControl><LocationTagMultiSelect values={field.value ?? []} onChange={field.onChange} label="Ports of Loading (POL)" locationType="PORT" countryCode={originCountries?.[0]} /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="pod_codes" render={({ field }) => (
                  <FormItem><FormControl><LocationTagMultiSelect values={field.value ?? []} onChange={field.onChange} label="Ports of Discharge (POD)" locationType="PORT" countryCode={destCountries?.[0]} /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-lg">Transport & Container</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <FormField control={form.control} name="transport_modes" render={({ field }) => (
                <FormItem>
                  <FormLabel>Transport Modes</FormLabel>
                  <div className="flex flex-wrap gap-3 mt-2">
                    {TRANSPORT_MODE_OPTIONS.map((option) => (
                      <label key={option.value} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={(field.value ?? []).includes(option.value)}
                          onCheckedChange={(checked) => {
                            const current = field.value ?? [];
                            field.onChange(checked ? [...current, option.value] : current.filter((v: string) => v !== option.value));
                          }}
                        />
                        <span className="text-sm">{option.label}</span>
                      </label>
                    ))}
                  </div>
                  <FormMessage />
                </FormItem>
              )} />
              {showContainerFields && (
                <ContainerMultiSelect
                  containerTypes={containerTypes}
                  containerSizes={containerSizes}
                  selectedTypeIds={form.watch('container_type_ids') ?? []}
                  selectedSizeIds={form.watch('container_size_ids') ?? []}
                  onTypeChange={(ids) => form.setValue('container_type_ids', ids)}
                  onSizeChange={(ids) => form.setValue('container_size_ids', ids)}
                />
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex justify-between items-center">
                <div><CardTitle className="text-lg">Charges</CardTitle><CardDescription>Add one or more charges</CardDescription></div>
                <Button type="button" variant="outline" size="sm" onClick={() => append({ charge_code_id: null, uom: 'CNTR', currency: 'USD', amount: 0, description: null, base_charge_code_ids: [] })}>
                  <Plus className="h-4 w-4 mr-1" /> Add Charge
                </Button>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {fields.map((field, index) => {
                const chargeUom = form.watch(`charges.${index}.uom`);
                const isPercentage = chargeUom === '%' || chargeUom === 'PCT';
                const otherCharges = fields
                  .map((f, i) => ({ index: i, chargeCodeId: form.watch(`charges.${i}.charge_code_id`) }))
                  .filter((c) => c.index !== index && c.chargeCodeId);

                return (
                <div key={field.id} className="space-y-2 p-3 rounded-lg border bg-muted/30">
                  <div className="flex items-start gap-3">
                    <div className="flex-1 grid grid-cols-4 gap-3">
                      <FormField control={form.control} name={`charges.${index}.charge_code_id`} render={({ field: cf }) => (
                        <FormItem>
                          {index === 0 && <FormLabel className="text-xs">Charge Code</FormLabel>}
                          <FormControl>
                            <ChargeCodeSelect chargeCodes={(chargeCodes as any) || []} selectedChargeCodeId={cf.value || ''} existingCharges={[]} onSelect={(cc: any) => cf.onChange(cc?.id || null)} placeholder="Select..." />
                          </FormControl>
                        </FormItem>
                      )} />
                      <FormField control={form.control} name={`charges.${index}.amount`} render={({ field: af }) => (
                        <FormItem>
                          {index === 0 && <FormLabel className="text-xs">{isPercentage ? 'Rate (%)' : 'Amount'}</FormLabel>}
                          <FormControl><Input type="number" step="0.01" min="0" {...af} /></FormControl>
                        </FormItem>
                      )} />
                      <FormField control={form.control} name={`charges.${index}.currency`} render={({ field: cf }) => (
                        <FormItem>
                          {index === 0 && <FormLabel className="text-xs">Currency</FormLabel>}
                          <Select value={cf.value} onValueChange={cf.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent>{currencyOptions.map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select>
                        </FormItem>
                      )} />
                      <FormField control={form.control} name={`charges.${index}.uom`} render={({ field: uf }) => (
                        <FormItem>
                          {index === 0 && <FormLabel className="text-xs">UOM</FormLabel>}
                          <Select value={uf.value} onValueChange={uf.onChange}><FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl><SelectContent>{Object.entries(uomGroupedOptions).map(([, options]) => (options as any[]).map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>))}</SelectContent></Select>
                        </FormItem>
                      )} />
                    </div>
                    {fields.length > 1 && (
                      <Button type="button" variant="ghost" size="icon" className="mt-6 shrink-0" onClick={() => remove(index)}>
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>

                  {isPercentage && (
                    <FormField
                      control={form.control}
                      name={`charges.${index}.base_charge_code_ids`}
                      render={({ field: baseField }) => {
                        const selectedIds: string[] = baseField.value ?? [];
                        const currentChargeCodeId = form.watch(`charges.${index}.charge_code_id`);
                        // Show all charge codes from library (excluding self), not just sibling template charges
                        const availableCodes = ((chargeCodes as any[]) || []).filter(
                          (cc: any) => cc.id !== currentChargeCodeId && cc.is_active !== false
                        );
                        return (
                        <FormItem>
                          <FormLabel className="text-xs">Apply % to (base charges)</FormLabel>
                          <FormDescription className="text-xs">
                            Search and select charge codes this percentage applies to
                          </FormDescription>
                          {selectedIds.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mb-2">
                              {selectedIds.map((ccId) => {
                                const cc = availableCodes.find((c: any) => c.id === ccId);
                                return (
                                  <span key={ccId} className="inline-flex items-center gap-1 text-xs border rounded-md px-2 py-1 bg-accent">
                                    {cc ? `${cc.charge_code} — ${cc.charge_name}` : ccId}
                                    <button type="button" className="text-muted-foreground hover:text-destructive" onClick={() => baseField.onChange(selectedIds.filter((id: string) => id !== ccId))}>×</button>
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          <ChargeCodeSelect
                            chargeCodes={availableCodes}
                            selectedChargeCodeId=""
                            existingCharges={[]}
                            onSelect={(cc: any) => {
                              if (cc?.id && !selectedIds.includes(cc.id)) {
                                baseField.onChange([...selectedIds, cc.id]);
                              }
                            }}
                            placeholder="Search charge codes..."
                          />
                          <FormMessage />
                        </FormItem>
                        );
                      }}
                    />
                  )}
                </div>
                );
              })}
            </CardContent>
          </Card>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => router.push(`/home/${accountSlug}/charge-templates`)}>Cancel</Button>
            <Button type="submit" disabled={isPending}>{isPending ? 'Saving...' : 'Save Template'}</Button>
          </div>
        </form>
      </Form>

      <OverlapWarningDialog
        open={showOverlapDialog}
        onOpenChange={setShowOverlapDialog}
        conflicts={overlapConflicts}
        onConfirm={handleOverlapConfirm}
        isPending={isPending}
      />
    </div>
  );
}

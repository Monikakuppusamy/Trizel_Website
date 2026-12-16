'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';

import { useRouter } from 'next/navigation';
import Link from 'next/link';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  DollarSign,
  Loader2,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Trash2,
  Calendar,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { format } from 'date-fns';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@kit/ui/form';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Separator } from '@kit/ui/separator';
import { Textarea } from '@kit/ui/textarea';
import { Calendar as CalendarComponent } from '@kit/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

import {
  createRateCard,
  getAccountIdBySlug,
  getCarriers,
  getChargeCodes,
  getContainerSizes,
  getContainerTypes,
  getCurrencies,
  getIncoterms,
  getServiceTypes,
  getTransportModes,
  getTransportModeContainerOptions,
  updateRateCard,
  getAgreementTypes,
} from '../_lib/server/rate-card-actions';
import type {
  ChargeCode,
  ContainerSize,
  ContainerType,
  Currency,
  Incoterm,
  PickerCarrier,
  RateCard,
  RateCardChargeFormData,
  RateCardFormData,
  RateCardLanePairFormData,
  ServiceScope,
  ServiceType,
} from '../_lib/types';
import { getEnabledFields, validateServiceScope } from '../_lib/types';
import { IncotermsSelect } from './incoterms-select';
import { SimpleLaneValidityFields } from './lane-validity-fields-simple';
import { LanePairsEditAccordion, type LanePairsEditAccordionRef } from './lane-pairs-edit-accordion';
import { ChargeCodeSelect } from './charge-code-select';
import { ChargesAccordion } from './charges-accordion';
import { ChargesGridEditor } from './charges-grid-editor';
import { ChargeTemplateSelector } from './charge-template-selector';
import { CarrierMultiSelect } from './carrier-multi-select';
import { CarrierSearchSelect } from './carrier-search-select';
import { LocationSearchSelect } from './location-search-select';
import { LanePairBillingInfo } from './lane-pair-billing-info';
import { ValidationErrorSummary } from './validation-error-summary';
import { TemplateMatchDialog } from './template-match-dialog';
import { useDynamicTemplateMatching, normalizeUOM } from '../_hooks/use-dynamic-template-matching';
import { useUOMOptions } from '~/lib/hooks/use-units-of-measurement';
import { toUomCode, getRelevantUomTypes } from '../_lib/uom-display';

// Format a Date to YYYY-MM-DD string on the CLIENT side (user's local timezone).
// This prevents timezone shift when Date objects are serialized to the server
// (where "local" timezone is UTC, causing dates to shift back a day for AEST users).
function formatDateForClient(date: Date | string | undefined | null): string | undefined {
  if (!date) return undefined;
  if (typeof date === 'string') return date;
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Define Zod schemas for the redesigned structure
const chargeFormDataSchema = z.object({
  id: z.string().optional(),
  charge_code_id: z.string().optional(),
  charge_name: z.string().min(1, 'Charge name is required'),
  charge_description: z.string().optional(),
  charge_amount: z.number().min(0, 'Amount must be positive'),
  charge_currency: z.string().min(1, 'Currency is required'),
  unit_of_measurement_id: z.string().optional(),
  uom: z.string().optional(),
  charge_segment: z.enum(['ORG', 'PTP', 'DEST', 'MGMT'], {
    errorMap: () => ({ message: 'Invalid charge segment. Must be Origin (ORG), Port-to-Port (PTP), Destination (DEST), or Management (MGMT).' }),
  }),
  exchange_rate_to_base: z.number().optional(),
  minimum_charge: z.number().optional(),
  maximum_charge: z.number().optional(),
  apply_per_container: z.boolean().optional(),
  is_mandatory: z.boolean().optional(),
  sort_order: z.number().optional(),
});

const lanePairSchema = z.object({
  id: z.string().optional(),
  service_scope: z.enum([
    'DOOR_TO_DOOR',
    'DOOR_TO_PORT',
    'PORT_TO_PORT',
    'PORT_TO_DOOR',
  ]),
  origin_location_code: z.string().optional(),
  port_of_loading_code: z.string(),
  port_of_discharge_code: z.string(),
  delivery_location_code: z.string().optional(),
  carrier_id: z.string().optional(),
  selected_carrier_ids: z.array(z.string()).optional(), // For multi-carrier selection
  transport_mode_id: z.string().optional(),
  container_type_id: z.string(),
  container_size_id: z.string().optional(),
  effective_from: z.date({ required_error: 'Effective from date is required' }),
  effective_to: z.date().optional(),
  transit_time_days: z.number().optional(),
  frequency: z.string().optional(),
  demurrage_origin_days: z.number().optional(),
  detention_origin_days: z.number().optional(),
  demurrage_destination_days: z.number().optional(),
  detention_destination_days: z.number().optional(),
  notes: z.string().optional(),
  charges: z.array(chargeFormDataSchema),
  incoterms_id: z.string().optional(),
}).superRefine((data, ctx) => {
  // Validate required fields based on service scope
  const scope = data.service_scope;
  if (!data.port_of_loading_code) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'POL is required', path: ['port_of_loading_code'] });
  }
  if (!data.port_of_discharge_code) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'POD is required', path: ['port_of_discharge_code'] });
  }
  if (scope === 'DOOR_TO_DOOR' || scope === 'DOOR_TO_PORT') {
    if (!data.origin_location_code) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Origin location is required', path: ['origin_location_code'] });
    }
  }
  if (scope === 'DOOR_TO_DOOR' || scope === 'PORT_TO_DOOR') {
    if (!data.delivery_location_code) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Delivery location is required', path: ['delivery_location_code'] });
    }
  }
});

const rateCardSchema = z.object({
  transport_mode_id: z.string().min(1, 'Transport mode is required'),
  rate_card_id: z.string().min(1, 'Rate card ID is required'),
  rate_card_name: z.string().min(1, 'Rate card name is required'),
  base_currency: z.string().min(1, 'Base currency is required'),
  comments: z.string().optional(),
  vendor_relationship_id: z.string().optional(),
  agreement_type: z.enum(['spot_rate', 'contract', 'tender', 'master_agreement']).optional(),
  lane_pairs: z
    .array(lanePairSchema)
    .min(1, 'At least one lane pair is required')
    .transform((lanePairs) =>
      lanePairs.map((lanePair) => ({
        ...lanePair,
        service_scope: lanePair.service_scope as ServiceScope,
      }))
    ),
});

interface RateCardCreationFormProps {
  accountSlug: string;
  accountId?: string;
  initialData?: RateCard & {
    customer?: {
      id: string;
      name: string;
      slug: string;
    } | null;
  };
  initialLanePairs?: RateCardLanePairFormData[];
  isEditing?: boolean;
  vendorRelationships?: Array<{
    id: string;
    vendor_name: string;
    shipper_account: {
      id: string;
      name: string;
    };
  }>;
  partnerRelationshipId?: string;
  validationWarnings?: Array<{
    rowIndex: number;
    field: string;
    value: string;
    message: string;
  }>;
}

export function RateCardCreationForm({
  accountSlug,
  accountId: providedAccountId,
  initialData,
  initialLanePairs,
  isEditing = false,
  vendorRelationships = [],
  partnerRelationshipId,
  validationWarnings = [],
}: RateCardCreationFormProps) {
  const router = useRouter();
  const { account } = useTeamAccountWorkspace();
  const accountType = account.account_type as 'lsp' | 'shipper';
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [isLoadingData, setIsLoadingData] = useState(true);
  const lanePairsAccordionRef = useRef<LanePairsEditAccordionRef>(null);

  // Reference data state
  const [carriers, setCarriers] = useState<PickerCarrier[]>([]);
  const [serviceTypes, setServiceTypes] = useState<ServiceType[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [containerTypes, setContainerTypes] = useState<ContainerType[]>([]);
  const [containerSizes, setContainerSizes] = useState<ContainerSize[]>([]);
  const [chargeCodes, setChargeCodes] = useState<ChargeCode[]>([]);
  const [_incoterms, setIncoterms] = useState<Incoterm[]>([]);
  const [transportModes, setTransportModes] = useState<{ id: string; transport_mode: string; description: string | null }[]>([]);
  const [agreementTypes, setAgreementTypes] = useState<{ id: string; agreement_type: string; description: string | null }[]>([]);
  
  // Filtered container options based on transport mode
  const [filteredContainerTypes, setFilteredContainerTypes] = useState<(ContainerType & { requiresSize?: boolean })[]>([]);
  const [filteredContainerSizes, setFilteredContainerSizes] = useState<ContainerSize[]>([]);
  const [weightBreaks, setWeightBreaks] = useState<{ id: string; name: string; weight_kg: number }[]>([]);
  
  // Store the container type mapping to filter sizes by container type
  const [containerTypeMapping, setContainerTypeMapping] = useState<Record<string, { sizes: ContainerSize[]; weightBreaks?: any[] }>>({});

  // Dynamic UOM options from units_of_measurement table (same source as charge templates)
  const { options: allUomOptions } = useUOMOptions();

  // Load reference data
  useEffect(() => {
    const loadData = async () => {
      try {
        setIsLoadingData(true);
        const [
          carriers,
          serviceTypes,
          currencies,
          containerTypes,
          containerSizes,
          chargeCodes,
          incoterms,
          transportModes,
          agreementTypes,
        ] = await Promise.all([
          // When editing, pass the carrier IDs from lane pairs to ensure they're included
          getCarriers(isEditing && initialLanePairs ? 
            initialLanePairs
              .map(lp => lp.carrier_id)
              .filter((id): id is string => !!id) : undefined
          ),
          getServiceTypes(),
          getCurrencies(),
          getContainerTypes(),
          getContainerSizes(),
          getChargeCodes(),
          getIncoterms(),
          getTransportModes(),
          getAgreementTypes(),
        ]);

        setCarriers(carriers);
        setServiceTypes(serviceTypes);
        setCurrencies(currencies);
        setContainerTypes(containerTypes);
        setContainerSizes(containerSizes);
        setChargeCodes(chargeCodes);
        setIncoterms(incoterms);
        setTransportModes(transportModes);
        setAgreementTypes(agreementTypes);
      } catch (_error) {
        console.error('Error loading reference data:', _error);
      } finally {
        setIsLoadingData(false);
      }
    };

    loadData();
  }, []);

  // Create default charge - memoized to prevent recreation
  const createDefaultCharge = useCallback((): RateCardChargeFormData => ({
    id: crypto.randomUUID(),
    charge_code_id: '',
    charge_name: '',
    charge_description: '',
    charge_amount: 0,
    charge_currency: 'USD',
    unit_of_measurement_id: '',
    uom: '', // No default — forces user to pick; validation catches if missing
    charge_segment: 'PTP',
    exchange_rate_to_base: undefined,
    minimum_charge: undefined,
    maximum_charge: undefined,
    apply_per_container: false,
    is_mandatory: false,
    sort_order: 1,
  }), []);

  // Create default lane pair - memoized to prevent recreation
  const createDefaultLanePair = useCallback((): RateCardLanePairFormData => {
    // Generate a unique ID for the new lane pair
    const id = crypto.randomUUID();

    // Create a valid lane pair with all required fields
    const lanePair: RateCardLanePairFormData = {
      id,
      // Always set a default service scope
      service_scope: 'PORT_TO_PORT',
      // Required fields for PORT_TO_PORT scope
      port_of_loading_code: '',
      port_of_discharge_code: '',
      // Required container fields
      container_type_id: '',
      container_size_id: '',
      // Required date field
      effective_from: new Date(),
      // Initialize with one default charge
      charges: [createDefaultCharge()],
      // Optional fields
      origin_location_code: undefined,
      delivery_location_code: undefined,
      carrier_id: undefined,
      selected_carrier_ids: [],
      transport_mode_id: undefined,
      effective_to: undefined,
      transit_time_days: undefined,
      frequency: undefined,
      demurrage_origin_days: undefined,
      detention_origin_days: undefined,
      demurrage_destination_days: undefined,
      detention_destination_days: undefined,
      notes: undefined,
      incoterms_id: undefined,
    };

    return lanePair;
  }, [createDefaultCharge]);

  // Lane pairs state - initialize with existing data when editing
  const [lanePairs, setLanePairs] = useState<RateCardLanePairFormData[]>(() => {
    if (isEditing && initialLanePairs && initialLanePairs.length > 0) {
      return initialLanePairs;
    }
    return [createDefaultLanePair()];
  });
  
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);
  const [templateSelectorLanePairIndex, setTemplateSelectorLanePairIndex] = useState<number | null>(null);

  const form = useForm({
    resolver: zodResolver(rateCardSchema) as any,
    mode: 'onSubmit',
    defaultValues: {
      transport_mode_id: (initialData as any)?.transport_mode_id || '',
      rate_card_id: initialData?.rate_card_id || '',
      rate_card_name: (initialData as any)?.rate_card_name || '',
      base_currency: (initialData as any)?.base_currency || 'AUD',
      comments: (initialData as any)?.comments || '',
      agreement_type: (initialData as any)?.agreement_type || 'spot_rate',
      vendor_relationship_id: initialData?.vendor_relationship_id || undefined,
      lane_pairs: lanePairs, // Use lane_pairs to match the schema
    },
    // Keep values when fields are unmounted (important for multi-step forms)
    shouldUnregister: false,
  });

  // Sync state arrays with form values
  useEffect(() => {
    form.setValue('lane_pairs', lanePairs);
  }, [lanePairs]); // Remove form from dependencies to prevent infinite loop

  // Add debugging state
  const [debugInfo, _setDebugInfo] = useState<{
    chargeCodesLoaded: boolean;
    chargeCodesCount: number;
    loadingErrors: string[];
  }>({ chargeCodesLoaded: false, chargeCodesCount: 0, loadingErrors: [] });

  // Watch transport mode changes
  const transportModeId = form.watch('transport_mode_id');

  // Dynamic template matching hook
  const {
    dialogState: templateDialogState,
    isChecking: isCheckingTemplate,
    checkTemplateMatch,
    applyTemplateCharges,
    removeTemplateCharges,
    unlinkTemplateCharges,
    closeDialog: closeTemplateDialog,
    initializePreviousLocations,
  } = useDynamicTemplateMatching({
    accountId: account.id,
    accountType,
    transportModeId,
    chargeCodes,
    transportModes,
  });

  // Initialize previous locations when editing (after lane pairs are loaded)
  useEffect(() => {
    if (isEditing && initialLanePairs && initialLanePairs.length > 0) {
      initializePreviousLocations(initialLanePairs);
    }
  }, [isEditing, initialLanePairs, initializePreviousLocations]);

  // Handle template dialog actions
  const handleApplyTemplate = useCallback((options: { replaceExisting: boolean }) => {
    setLanePairs(prev => applyTemplateCharges(prev, options.replaceExisting));
    closeTemplateDialog();
  }, [applyTemplateCharges, closeTemplateDialog]);

  const handleRemoveTemplateCharges = useCallback(() => {
    setLanePairs(prev => removeTemplateCharges(prev));
    closeTemplateDialog();
  }, [removeTemplateCharges, closeTemplateDialog]);

  const handleSkipTemplate = useCallback(() => {
    // For "skip" when mode is 'remove', we unlink instead of removing
    if (templateDialogState.mode === 'remove') {
      setLanePairs(prev => unlinkTemplateCharges(prev));
    }
    closeTemplateDialog();
  }, [templateDialogState.mode, unlinkTemplateCharges, closeTemplateDialog]);

  // Load container options when transport mode changes
  useEffect(() => {
    const loadContainerOptions = async () => {
      if (!transportModeId) {
        setFilteredContainerTypes([]);
        setFilteredContainerSizes([]);
        setWeightBreaks([]);
        setContainerTypeMapping({});
        return;
      }

      try {
        const options = await getTransportModeContainerOptions(transportModeId);
        setFilteredContainerTypes(options.containerTypes);
        setFilteredContainerSizes(options.containerSizes);
        setWeightBreaks(options.weightBreaks);
        // Store container type mapping for filtering
        setContainerTypeMapping(options.containerTypeMapping || {});
        
        // Debug logging
        // Debug logs removed
      } catch (error) {
        console.error('Error loading container options:', error);
      }
    };

    loadContainerOptions();
  }, [transportModeId]);
  
  // Dynamic UOM options filtered by transport mode and container type.
  // Uses the units_of_measurement table (same source as charge templates)
  // so the edit form stores short codes (CNTR, PCT, SHPT) consistently.
  const getUOMOptionsForTransportMode = useCallback((transportModeId: string | null, containerTypeId?: string): Array<{ value: string; label: string }> => {
    const transportMode = transportModes.find(tm => tm.id === transportModeId);
    const containerType = containerTypeId ? filteredContainerTypes.find(ct => ct.id === containerTypeId) : null;

    const relevantTypes = getRelevantUomTypes(
      transportMode?.transport_mode ?? null,
      containerType?.container_type ?? null,
    );

    const filtered = allUomOptions
      .filter(opt => relevantTypes.includes(opt.type))
      .map(opt => ({ value: opt.value, label: opt.value }));

    // If the hook hasn't loaded yet, return a minimal hardcoded fallback
    // so the dropdown isn't empty during the initial render.
    if (filtered.length === 0) {
      return [
        { value: 'CNTR', label: 'CNTR' },
        { value: 'SHPT', label: 'SHPT' },
        { value: 'PCT', label: 'PCT' },
      ];
    }

    return filtered;
  }, [transportModes, filteredContainerTypes, allUomOptions]);

  // Memoize container sizes by type to prevent recalculation
  const containerSizesByType = useMemo(() => {
    const cache: Record<string, ContainerSize[]> = {};
    
    filteredContainerTypes.forEach(containerType => {
      const containerMapping = containerTypeMapping[containerType.id];
      
      if (!containerType.requiresSize) {
        const naSize = filteredContainerSizes.find(s => s.container_size === 'NA');
        cache[containerType.id] = naSize ? [naSize] : [];
      } else if (containerType.container_type === 'air_cargo' && containerMapping?.weightBreaks) {
        // For air freight, convert weight breaks to container size format
        cache[containerType.id] = containerMapping.weightBreaks.map((wb: any) => ({
          id: wb.id,
          container_size: wb.name,
          description: `${wb.weight_kg}kg`,
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }));
      } else if (containerMapping && containerMapping.sizes && containerMapping.sizes.length > 0) {
        cache[containerType.id] = containerMapping.sizes;
      } else {
        cache[containerType.id] = [];
      }
    });
    
    return cache;
  }, [filteredContainerTypes, containerTypeMapping, filteredContainerSizes]);

  // Helper function to get container sizes for a specific container type
  const getContainerSizesForType = useCallback((containerTypeId: string): ContainerSize[] => {
    return containerSizesByType[containerTypeId] || [];
  }, [containerSizesByType]);

  // Helper function to check if a field should be disabled based on service scope
  const isFieldDisabled = (
    lanePairIndex: number,
    fieldName: string,
  ): boolean => {
    const lanePair = lanePairs[lanePairIndex];
    if (!lanePair || !lanePair.service_scope) return true;
    const enabledFields = getEnabledFields(lanePair.service_scope);
    return !enabledFields.includes(fieldName);
  };

  // Helper function to get field requirements based on service scope
  const isFieldRequired = (
    lanePairIndex: number,
    fieldName: string,
  ): boolean => {
    const lanePair = lanePairs[lanePairIndex];
    if (!lanePair || !lanePair.service_scope) return false;
    const enabledFields = getEnabledFields(lanePair.service_scope);
    return enabledFields.includes(fieldName);
  };

  // Helper to get inline error message for a lane pair field
  const getLanePairFieldError = (
    lanePairIndex: number,
    fieldName: string,
  ): string | undefined => {
    const fieldError = form.formState.errors.lane_pairs?.[lanePairIndex] as any;
    return fieldError?.[fieldName]?.message as string | undefined;
  };

  // Lane pair functions
  const addLanePair = useCallback(() => {
    setLanePairs(prev => [...prev, createDefaultLanePair()]);
  }, [createDefaultLanePair]);

  const removeLanePair = useCallback((index: number) => {
    setLanePairs(prev => {
      if (prev.length > 1) {
        return prev.filter((_, i) => i !== index);
      }
      return prev;
    });
  }, []);

  // Fields that trigger template matching (locations + container type + container size)
  const templateMatchTriggerFields = ['origin_location_code', 'port_of_loading_code', 'port_of_discharge_code', 'delivery_location_code', 'container_type_id', 'container_size_id'];

  const updateLanePair = useCallback(<K extends keyof RateCardLanePairFormData>(
    index: number,
    field: K,
    value: RateCardLanePairFormData[K],
  ) => {
    // Track if this is a field change that should trigger template matching
    const shouldTriggerTemplateMatch = templateMatchTriggerFields.includes(field as string);

    setLanePairs(prev => {
      const updatedLanePairs = [...prev];
      const currentLanePair = updatedLanePairs[index];

      if (!currentLanePair) {
        console.error('Lane pair not found at index:', index);
        return prev;
      }

      // Simply update the field directly instead of reconstructing the entire object
      const lanePair: RateCardLanePairFormData = {
        ...currentLanePair,
        [field]: value,
      };

      // Update enabled fields based on service scope
      const enabledFields = getEnabledFields(lanePair.service_scope);

      // Clear fields that are not enabled for the current service scope
      if (!enabledFields.includes('origin_location_code')) {
        lanePair.origin_location_code = undefined;
      }
      if (!enabledFields.includes('delivery_location_code')) {
        lanePair.delivery_location_code = undefined;
      }

      updatedLanePairs[index] = lanePair;

      // Trigger template matching if a relevant field changed (locations or container type)
      if (shouldTriggerTemplateMatch) {
        const hasLocation = lanePair.origin_location_code || lanePair.port_of_loading_code ||
                           lanePair.port_of_discharge_code || lanePair.delivery_location_code;

        if (hasLocation) {
          // Use setTimeout to allow React to complete the state update first
          setTimeout(() => {
            checkTemplateMatch(lanePair, index);
          }, 0);
        }
      }

      return updatedLanePairs;
    });
  }, [checkTemplateMatch]);

  // Charge functions for specific lane pairs
  const addChargeToLanePair = useCallback((lanePairIndex: number) => {
    // For LSP accounts, show template selector
    if (accountType === 'lsp') {
      setTemplateSelectorLanePairIndex(lanePairIndex);
      setShowTemplateSelector(true);
    } else {
      // For non-LSP accounts, add charge directly
      setLanePairs(prev => {
        const updated = [...prev];
        const currentLanePair = updated[lanePairIndex];
        if (currentLanePair) {
          updated[lanePairIndex] = {
            ...currentLanePair,
            charges: [...currentLanePair.charges, createDefaultCharge()],
          } as RateCardLanePairFormData;
        }
        return updated;
      });
    }
  }, [createDefaultCharge]);

  const removeChargeFromLanePair = useCallback((
    lanePairIndex: number,
    chargeIndex: number,
  ) => {
    setLanePairs(prev => {
      const updated = [...prev];
      const currentLanePair = updated[lanePairIndex];
      if (currentLanePair && currentLanePair.charges.length > 1) {
        updated[lanePairIndex] = {
          ...currentLanePair,
          charges: currentLanePair.charges.filter((_, i) => i !== chargeIndex),
        } as RateCardLanePairFormData;
      }
      return updated;
    });
  }, []);

  // Handle template selection - applies all charges from a multi-charge template
  const handleTemplateSelect = useCallback((template: any) => {
    if (templateSelectorLanePairIndex === null) return;

    const templateCharges = template.charges || [];
    if (templateCharges.length === 0) {
      toast.error('This template has no charges');
      setShowTemplateSelector(false);
      setTemplateSelectorLanePairIndex(null);
      return;
    }

    const currentLanePair = lanePairs[templateSelectorLanePairIndex];
    if (!currentLanePair) return;

    // Convert all template charges to form charges
    const newCharges: RateCardChargeFormData[] = templateCharges.map((tc: any, index: number) => {
      const chargeCode = chargeCodes.find(cc => cc.id === tc.charge_code_id);
      return {
        id: crypto.randomUUID(),
        charge_code_id: tc.charge_code_id || undefined,
        charge_name: chargeCode?.charge_name || tc.charge_code?.charge_name || '',
        charge_description: tc.description || undefined,
        charge_amount: Number(tc.amount) || 0,
        charge_currency: tc.currency || 'USD',
        uom: normalizeUOM(tc.uom),
        charge_segment: (chargeCode?.segment || tc.charge_code?.segment || 'PTP') as 'ORG' | 'PTP' | 'DEST' | 'MGMT',
        sort_order: tc.sort_order ?? index,
        charge_template_id: template.id,
        original_template_id: template.id,
        is_template_linked: true,
        template_snapshot: {
          template_name: template.name,
          template_id: template.id,
          charge_code_id: tc.charge_code_id,
          charge_code: tc.charge_code?.charge_code,
          charge_name: chargeCode?.charge_name || tc.charge_code?.charge_name,
          amount: Number(tc.amount),
          currency: tc.currency,
          uom: tc.uom,
          applied_at: new Date().toISOString(),
        },
      };
    });

    // Filter out charges that already exist in the lane pair (by charge_code_id + uom)
    const existingChargeKeys = new Set(
      currentLanePair.charges.map(c => `${c.charge_code_id}_${normalizeUOM(c.uom)}`)
    );
    const uniqueNewCharges = newCharges.filter(
      c => !existingChargeKeys.has(`${c.charge_code_id}_${normalizeUOM(c.uom)}`)
    );

    if (uniqueNewCharges.length === 0) {
      toast.error('All charges from this template already exist in this lane pair');
      setShowTemplateSelector(false);
      setTemplateSelectorLanePairIndex(null);
      return;
    }

    setLanePairs(prev => {
      const updated = [...prev];
      const lp = updated[templateSelectorLanePairIndex];
      if (lp) {
        updated[templateSelectorLanePairIndex] = {
          ...lp,
          charges: [...lp.charges, ...uniqueNewCharges],
        } as RateCardLanePairFormData;
      }
      return updated;
    });

    setShowTemplateSelector(false);
    setTemplateSelectorLanePairIndex(null);
    toast.success(`Applied ${uniqueNewCharges.length} charges from template: ${template.name}`);
  }, [templateSelectorLanePairIndex, chargeCodes, lanePairs]);

  // Handle manual charge creation from template selector
  const handleCreateManualCharge = useCallback(() => {
    if (templateSelectorLanePairIndex === null) return;

    setLanePairs(prev => {
      const updated = [...prev];
      const currentLanePair = updated[templateSelectorLanePairIndex];
      if (currentLanePair) {
        updated[templateSelectorLanePairIndex] = {
          ...currentLanePair,
          charges: [...currentLanePair.charges, createDefaultCharge()],
        } as RateCardLanePairFormData;
      }
      return updated;
    });

    setShowTemplateSelector(false);
    setTemplateSelectorLanePairIndex(null);
  }, [templateSelectorLanePairIndex, createDefaultCharge]);

  const updateCharge = useCallback((
    lanePairIndex: number,
    chargeIndex: number,
    field: keyof RateCardChargeFormData,
    value: unknown,
  ) => {
    setLanePairs((prev) => {
      const updated = [...prev];
      const lanePair = { ...updated[lanePairIndex] };
      // Always ensure charges is an array
      const charges = Array.isArray(lanePair.charges) ? [...lanePair.charges] : [];
      const charge = { ...charges[chargeIndex], [field]: value ?? (field === 'charge_name' ? '' : undefined) };
      // Always ensure charge_name is set
      if (!charge.charge_name) {
        charge.charge_name = '';
      }
      charges[chargeIndex] = charge as RateCardChargeFormData;
      lanePair.charges = charges;
      updated[lanePairIndex] = lanePair as any;
      // Debug
      // Debug log removed
      return updated;
    });
  }, []);

  // Get validation errors for display
  const validationErrors = useMemo(() => {
    const errors = form.formState.errors;
    const validationErrorsList: Array<{
      lanePairIndex: number;
      field: string;
      message: string;
      chargeIndex?: number;
    }> = [];

    // Check lane pair errors
    if (errors.lane_pairs && Array.isArray(errors.lane_pairs)) {
      errors.lane_pairs.forEach((lanePairError: any, index: number) => {
        if (!lanePairError) return;
        
        // Check each field in the lane pair
        Object.keys(lanePairError).forEach(field => {
          if (field === 'charges' && Array.isArray(lanePairError.charges)) {
            // Handle charge errors
            lanePairError.charges.forEach((chargeError: any, chargeIndex: number) => {
              if (chargeError) {
                Object.keys(chargeError).forEach(chargeField => {
                  if (chargeError[chargeField]?.message) {
                    validationErrorsList.push({
                      lanePairIndex: index,
                      field: `charge_${chargeField}`,
                      message: chargeError[chargeField].message,
                      chargeIndex
                    });
                  }
                });
              }
            });
          } else if (lanePairError[field]?.message) {
            validationErrorsList.push({
              lanePairIndex: index,
              field,
              message: lanePairError[field].message
            });
          }
        });
      });
    }

    return validationErrorsList;
  }, [form.formState.errors]);

  // Navigate to error
  const handleNavigateToError = useCallback((lanePairIndex: number, chargeIndex?: number) => {
    // Expand the lane pair
    if (lanePairsAccordionRef.current) {
      lanePairsAccordionRef.current.expandLanePair(lanePairIndex);
      // Scroll to the lane pair
      setTimeout(() => {
        lanePairsAccordionRef.current?.scrollToLanePair(lanePairIndex);
      }, 100);
    }
  }, []);

  // Step navigation
  const nextStep = async () => {
    // Trigger validation for step 2 to show errors
    if (currentStep === 2) {
      // Set form values to trigger validation
      const values = form.getValues();
      const result = await form.trigger('lane_pairs');
      
      if (!result) {
        // Validation failed, errors will be shown
        return;
      }
    }
    
    if (currentStep < 3) {
      setCurrentStep(currentStep + 1);
    }
  };

  const prevStep = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1);
    }
  };

  // Get detailed validation errors for step 2
  const getStep2ValidationErrors = useCallback((): Array<{
    lanePairIndex: number;
    field: string;
    message: string;
    chargeIndex?: number;
  }> => {
    const errors: Array<{
      lanePairIndex: number;
      field: string;
      message: string;
      chargeIndex?: number;
    }> = [];

    if (lanePairs.length === 0) {
      errors.push({
        lanePairIndex: 0,
        field: 'lane_pairs',
        message: 'At least one lane pair is required',
      });
      return errors;
    }

    lanePairs.forEach((lp, index) => {
      const validation = validateServiceScope(lp);
      const selectedType = filteredContainerTypes.find(t => t.id === lp.container_type_id);
      const requiresSize = selectedType ? selectedType.requiresSize : true;

      // Check service scope validation
      if (!validation.isValid) {
        validation.errors.forEach(err => {
          errors.push({
            lanePairIndex: index,
            field: err.field || 'service_scope',
            message: err.message || 'Invalid service scope configuration',
          });
        });
      }

      // Check container type
      if (!lp.container_type_id) {
        errors.push({
          lanePairIndex: index,
          field: 'container_type_id',
          message: 'Container type is required',
        });
      }

      // Check container size if required
      if (requiresSize && !lp.container_size_id) {
        errors.push({
          lanePairIndex: index,
          field: 'container_size_id',
          message: 'Container size is required for this container type',
        });
      }

      // Check charges
      if (lp.charges.length === 0) {
        errors.push({
          lanePairIndex: index,
          field: 'charges',
          message: 'At least one charge is required',
        });
      } else {
        lp.charges.forEach((c, chargeIndex) => {
          if (!c.charge_name) {
            errors.push({
              lanePairIndex: index,
              field: 'charge_name',
              message: 'Charge name is required',
              chargeIndex,
            });
          }
          if (!c.charge_amount || c.charge_amount <= 0) {
            errors.push({
              lanePairIndex: index,
              field: 'charge_amount',
              message: 'Charge amount must be greater than 0',
              chargeIndex,
            });
          }
          if (!c.charge_segment) {
            errors.push({
              lanePairIndex: index,
              field: 'charge_segment',
              message: 'Charge segment is required',
              chargeIndex,
            });
          }
        });
      }
    });

    return errors;
  }, [lanePairs, filteredContainerTypes]);

  // Validation for step completion
  const canProceedToNextStep = (): boolean => {
    const values = form.getValues();

    switch (currentStep) {
      case 1:
        return !!(
          values.rate_card_name &&
          values.base_currency
        );
      case 2:
        return getStep2ValidationErrors().length === 0;
      default:
        return true;
    }
  };

  // Combined validation errors (form + business logic)
  const allValidationErrors = useMemo(() => {
    // Start with form validation errors
    const formErrors = [...validationErrors];

    // Add business logic validation errors for step 2
    if (currentStep === 2) {
      const businessErrors = getStep2ValidationErrors();
      // Only add business errors that aren't already in form errors
      businessErrors.forEach(bErr => {
        const exists = formErrors.some(
          fErr => fErr.lanePairIndex === bErr.lanePairIndex &&
                  fErr.field === bErr.field &&
                  fErr.chargeIndex === bErr.chargeIndex
        );
        if (!exists) {
          formErrors.push(bErr);
        }
      });
    }

    return formErrors;
  }, [validationErrors, currentStep, getStep2ValidationErrors]);

  // Form submission
  const onSubmit = async (data: RateCardFormData) => {
    // Debug logs removed for cleaner console
    setIsSubmitting(true);

    try {
      const accountId = providedAccountId || await getAccountIdBySlug(accountSlug);

      // Use the current lanePairs state instead of form data which might be stale
      const currentLanePairs = lanePairs;

      // Process lane pairs to handle multi-carrier selection
      const processedLanePairs = currentLanePairs.flatMap(lanePair => {
        // Get selected carrier IDs or fall back to single carrier_id
        const selectedCarrierIds = (lanePair as any).selected_carrier_ids || 
                                 (lanePair.carrier_id ? [lanePair.carrier_id] : []);
        
        // Processing multi-carrier selection
        
        if (selectedCarrierIds.length === 0) {
          // If no carriers selected, return the lane pair as is
          return [lanePair];
        }
        
        // Create a separate lane pair for each selected carrier
        const expandedLanePairs = selectedCarrierIds.map((carrierId: any, index: number) => {
          // For the first carrier, keep the original ID (if editing)
          // For additional carriers, remove the ID so they're created as new
          const shouldKeepId = index === 0 && lanePair.id;
          
          // For new lane pairs, we need to create new charges without IDs
          const charges = shouldKeepId 
            ? lanePair.charges 
            : lanePair.charges.map(charge => ({
                ...charge,
                id: undefined, // Remove charge ID for new lane pairs
              }));
          
          return {
            ...lanePair,
            id: shouldKeepId ? lanePair.id : undefined,
            carrier_id: carrierId,
            charges: charges,
            // Remove the temporary selected_carrier_ids field
            selected_carrier_ids: undefined,
          };
        });
        
        // Expanded lane pairs created
        return expandedLanePairs;
      });
      
      // Lane pairs processed

      // Pre-format all dates to YYYY-MM-DD strings on the CLIENT side.
      // This prevents timezone shift when Date objects cross the client→server boundary
      // (server runs in UTC, so Date objects created at midnight AEST become previous day in UTC).
      const processedLanePairsWithDates = processedLanePairs.map(lp => ({
        ...lp,
        effective_from: formatDateForClient(lp.effective_from) || lp.effective_from,
        effective_to: formatDateForClient(lp.effective_to),
        lane_valid_from: formatDateForClient(lp.lane_valid_from),
        lane_valid_to: formatDateForClient(lp.lane_valid_to),
      }));

      // Ensure lane_pairs is included in the form data
      const formDataWithLanePairs = {
        ...data,
        transport_mode_id: data.transport_mode_id || form.getValues('transport_mode_id'),
        agreement_type: data.agreement_type || form.getValues('agreement_type'),
        lane_pairs: processedLanePairsWithDates, // Use the processed array with pre-formatted dates
        ...(partnerRelationshipId && { partner_relationship_id: partnerRelationshipId }),
      };
      // Debug logs removed

      let result;
      if (isEditing && initialData?.id) {
        result = await updateRateCard(
          initialData.id,
          accountId,
          formDataWithLanePairs as any,
        );
      } else {
        result = await createRateCard(accountId, formDataWithLanePairs as any);
      }

      if (result.success) {
        router.push(`/home/${accountSlug}/rate-cards`);
      } else {
        console.error('Form submission error:', result.error);
        // Handle error display to user
      }
    } catch (error) {
      console.error('Form submission error:', error);
      // Handle error display to user
    } finally {
      setIsSubmitting(false);
    }
  };

  // Watch form values to trigger re-renders for button state
  const _watchedValues = form.watch([
    'rate_card_name' as any,
    'carrier_id' as any,
    'base_currency' as any,
  ]);

  // Calculate billable lane pairs
  const calculateBillingInfo = useMemo(() => {
    // Group lane pairs by unique routes
    const routeGroups = lanePairs.reduce((acc, lp) => {
      const routeKey = `${lp.origin_location_code || 'ANY'}-${lp.port_of_loading_code || 'ANY'}-${lp.port_of_discharge_code || 'ANY'}-${lp.delivery_location_code || 'ANY'}`;
      
      if (!acc[routeKey]) {
        acc[routeKey] = {
          route: {
            origin: lp.origin_location_code || null,
            pol: lp.port_of_loading_code || null,
            pod: lp.port_of_discharge_code || null,
            destination: lp.delivery_location_code || null
          },
          carriers: [],
          lanePairIds: []
        };
      }
      
      // Get carrier info
      const carrier = carriers.find(c => c.id === lp.carrier_id);
      if (carrier) {
        acc[routeKey].carriers.push({
          id: carrier.id,
          name: carrier.carrier_name
        });
      }
      
      if (lp.id) {
        acc[routeKey].lanePairIds.push(lp.id);
      }
      
      return acc;
    }, {} as Record<string, any>);

    return {
      totalStoredLanePairs: lanePairs.length,
      billableLanePairs: Object.keys(routeGroups).length,
      lanePairGroups: Object.values(routeGroups)
    };
  }, [lanePairs, carriers]);

  if (isLoadingData) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="text-center">
          <div className="border-primary mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-b-2"></div>
          <p>Loading form data...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-6">
      {isSubmitting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-muted-foreground text-sm">
              {isEditing ? 'Updating rate card...' : 'Creating rate card...'}
            </p>
          </div>
        </div>
      )}
      {/* Progress indicator */}
      <div className="mb-8">
        <div className="flex items-center justify-between">
          {[1, 2, 3].map((step) => (
            <div
              key={step}
              className={`flex items-center ${step !== 3 ? 'flex-1' : ''}`}
            >
              <div
                className={`flex h-8 w-8 items-center justify-center rounded-full text-sm font-medium ${
                  step <= currentStep
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {step < currentStep ? (
                  <CheckCircle className="h-4 w-4" />
                ) : (
                  step
                )}
              </div>
              {step !== 3 && (
                <div
                  className={`mx-2 h-1 flex-1 rounded ${
                    step < currentStep ? 'bg-primary' : 'bg-muted'
                  }`}
                />
              )}
            </div>
          ))}
        </div>
        <div className="text-muted-foreground mt-2 flex justify-between text-sm">
          <span>Basic Info</span>
          <span>Lane Pairs & Charges</span>
          <span>Review</span>
        </div>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit as any)} className="space-y-6">
          {/* Step 1: Basic Information */}
          {currentStep === 1 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Package className="h-5 w-5" />
                  Rate Card Information
                </CardTitle>
                <CardDescription>
                  Enter the basic details for your rate card
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Primary Rate Card Information */}
                <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-6 xl:grid-cols-6">
                  <FormField
                    control={form.control}
                    name="rate_card_id"
                    render={({ field }) => (
                      <FormItem className="col-span-1 md:col-span-1 lg:col-span-2">
                        <FormLabel className="text-sm font-semibold flex items-center gap-1">
                          <DollarSign className="h-4 w-4 text-muted-foreground" />
                          Rate Card ID *
                        </FormLabel>
                        <div className="flex gap-2">
                          <FormControl>
                            <Input
                              placeholder="e.g., RC-2024-001"
                              {...field}
                              className="h-10"
                            />
                          </FormControl>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-10 px-3 whitespace-nowrap"
                            onClick={() => {
                              // Generate rate card ID: RC-<SLUG>-<TIMESTAMP>
                              const shortCode = (account.slug || account.name || 'LSP')
                                .toUpperCase()
                                .replace(/[^A-Z0-9]/g, '')
                                .slice(0, 6);
                              const timestamp = Date.now().toString(36).toUpperCase();
                              const generatedId = `RC-${shortCode}-${timestamp}`;
                              field.onChange(generatedId);
                            }}
                          >
                            <RefreshCw className="h-4 w-4 mr-1" />
                            Generate
                          </Button>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />

                  <FormField
                    control={form.control}
                    name="rate_card_name"
                    render={({ field }) => (
                      <FormItem className="col-span-1 md:col-span-1 lg:col-span-4">
                        <FormLabel className="text-sm font-semibold">Rate Card Name *</FormLabel>
                        <FormControl>
                          <Input
                            placeholder="e.g., Asia-US East Coast Q1 2024"
                            {...field}
                            className="h-10"
                          />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Transport & Agreement Information */}
                <div className="border-t pt-6">
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <Package className="h-4 w-4" />
                      Transport & Agreement Details
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1">Configure transportation mode and agreement type</p>
                  </div>
                  <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4">
                    {/* Transport Mode Selection */}
                    <FormField
                      control={form.control}
                      name="transport_mode_id"
                      render={({ field }) => (
                        <FormItem className="col-span-1 md:col-span-1 lg:col-span-2">
                          <FormLabel className="text-sm font-medium">Transport Mode *</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value ?? ''}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select transport mode" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {transportModes.map((mode) => (
                              <SelectItem key={mode.id} value={mode.id}>
                                {mode.transport_mode.charAt(0).toUpperCase() + mode.transport_mode.slice(1)}
                                {mode.description && ` - ${mode.description}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />

                    {/* Agreement Type Selection */}
                    <FormField
                      control={form.control}
                      name="agreement_type"
                      render={({ field }) => (
                        <FormItem className="col-span-1 md:col-span-1 lg:col-span-2">
                          <FormLabel className="text-sm font-medium">Agreement Type</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value ?? ''}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select agreement type (optional)" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {agreementTypes.map((type) => (
                              <SelectItem key={type.agreement_type} value={type.agreement_type}>
                                {type.agreement_type.split('_').map(word => 
                                  word.charAt(0).toUpperCase() + word.slice(1)
                                ).join(' ')}
                                {type.description && ` - ${type.description}`}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>

                {/* Customer Assignment Section */}
                {vendorRelationships.length > 0 && !isEditing && (
                  <div className="border-t pt-6">
                    <div className="mb-4">
                      <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <MapPin className="h-4 w-4" />
                        Customer Assignment
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">Select which customer this rate card is for (optional)</p>
                    </div>
                    <FormField
                      control={form.control}
                      name="vendor_relationship_id"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-sm font-medium">Target Customer</FormLabel>
                          <Select
                            onValueChange={field.onChange}
                            value={field.value ?? ''}
                          >
                            <FormControl>
                              <SelectTrigger>
                                <SelectValue placeholder="Select customer (optional)" />
                              </SelectTrigger>
                            </FormControl>
                            <SelectContent>
                              <SelectItem value="INTERNAL">Internal Rate Card</SelectItem>
                              {vendorRelationships.map((relationship) => (
                                <SelectItem
                                  key={relationship.id}
                                  value={relationship.id}
                                >
                                  {relationship.shipper_account.name} ({(relationship as any).vendor_code})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                  </div>
                )}

                {/* Assignment Status Section */}
                {isEditing && (
                  <div className="border-t pt-6">
                    <div className="mb-4">
                      <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                        <CheckCircle className="h-4 w-4" />
                        Rate Card Status
                      </h3>
                      <p className="text-xs text-muted-foreground mt-1">Current assignment and usage information</p>
                    </div>

                    {/* Warning for template rate cards when editing */}
                    {!initialData?.customer && !initialData?.vendor_relationship_id && vendorRelationships.length > 0 && (
                      <div className="p-4 border rounded-lg bg-amber-50 border-amber-200">
                        <div className="flex items-center gap-2 mb-2">
                          <Badge variant="outline" className="bg-amber-100 text-amber-700 border-amber-300">
                            Template Protection
                          </Badge>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          This is your master template. To assign it to customers, use the &quot;Assign to Customers&quot; button from the rate card list.
                          Editing this template will not automatically assign it to new customers.
                        </p>
                      </div>
                    )}


                    {/* Template Rate Card (LSP's master rate card) */}
                    {!initialData?.customer && !initialData?.vendor_relationship_id && (
                      <div className="space-y-3">
                        <div className="flex items-center space-x-3 p-4 border rounded-lg bg-green-50 border-green-200">
                          <Badge variant="outline" className="bg-green-100 text-green-700 border-green-300">
                            Template
                          </Badge>
                          <div>
                            <span className="font-semibold text-green-800">LSP Master Rate Card</span>
                            <p className="text-sm text-green-700 mt-1">
                              This is your master template. Changes here can be applied to all customer assignments.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Assigned Rate Card (Copy given to customer) */}
                    {initialData?.customer && (
                      <div className="space-y-3">
                        <div className="flex items-center space-x-3 p-4 border rounded-lg bg-blue-50 border-blue-200">
                          <Badge variant="outline" className="bg-blue-100 text-blue-700 border-blue-300">
                            Assignment
                          </Badge>
                          <div>
                            <span className="font-semibold text-blue-800">{initialData.customer.name}</span>
                            <p className="text-sm text-blue-700 mt-1">
                              This rate card is assigned to the customer above. Changes will only affect this specific assignment.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Vendor Rate Card (Traditional vendor submission) */}
                    {initialData?.vendor_relationship_id && !initialData?.customer && (
                      <div className="space-y-3">
                        <div className="flex items-center space-x-3 p-4 border rounded-lg bg-purple-50 border-purple-200">
                          <Badge variant="outline" className="bg-purple-100 text-purple-700 border-purple-300">
                            Vendor
                          </Badge>
                          <div>
                            <span className="font-semibold text-purple-800">
                              {(initialData as any).vendor_relationship?.vendor_name || 'Vendor'}
                            </span>
                            <p className="text-sm text-purple-700 mt-1">
                              This rate card was submitted by a vendor for approval.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Additional Settings */}
                <div className="border-t pt-6">
                  <div className="mb-4">
                    <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                      <DollarSign className="h-4 w-4" />
                      Currency & Comments
                    </h3>
                    <p className="text-xs text-muted-foreground mt-1">Set the base currency and add optional comments</p>
                  </div>
                  <div className="grid gap-4 grid-cols-1 md:grid-cols-3 lg:grid-cols-4">
                    <FormField
                      control={form.control}
                      name="base_currency"
                      render={({ field }) => (
                        <FormItem className="col-span-1">
                          <FormLabel className="text-sm font-medium">Base Currency *</FormLabel>
                        <Select
                          onValueChange={field.onChange}
                          value={field.value ?? ''}
                        >
                          <FormControl>
                            <SelectTrigger>
                              <SelectValue placeholder="Select currency" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {currencies
                              .filter(
                                (currency) =>
                                  currency.currency_code &&
                                  currency.currency_code.trim() !== '',
                              )
                              .map((currency) => (
                                <SelectItem
                                  key={currency.currency_code}
                                  value={currency.currency_code}
                                >
                                  {currency.currency_code} -{' '}
                                  {currency.description}
                                </SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>

                  <div className="mt-4">
                    <FormField
                      control={form.control}
                      name="comments"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-sm font-medium">Comments</FormLabel>
                          <FormControl>
                            <Textarea
                              placeholder="Optional comments about this rate card"
                              {...field}
                              value={field.value ?? ''}
                              className="min-h-[80px] resize-none"
                            />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 2: Lane Pairs & Charges */}
          {currentStep === 2 && (
            <>
              <LanePairsEditAccordion
                ref={lanePairsAccordionRef}
                form={form}
                onAddLanePair={addLanePair}
                onRemoveLanePair={removeLanePair}
                isEditing={isEditing}
                showCharges={true}
                validationWarnings={validationWarnings}
                referenceLookups={{
                  carriers: carriers as any,
                  containerTypes: containerTypes as any,
                  containerSizes: containerSizes as any,
                  incoterms: _incoterms as any,
                }}
                onUpdateChargeGroup={(lanePairIndices, chargeIndex, field, value) => {
                  // Propagate charge edit to all lane pairs in the group
                  for (const idx of lanePairIndices) {
                    updateCharge(idx, chargeIndex, field as keyof RateCardChargeFormData, value);
                  }
                }}
                renderLanePairFields={(lanePairIndex, groupIndices) => {
                  const lanePair = lanePairs[lanePairIndex];
                
                // Safety check for undefined lane pair
                if (!lanePair) {
                  return <div className="text-muted-foreground">Lane pair data not available</div>;
                }
                
                return (
                  <div className="grid gap-6 xl:grid-cols-2">
                    {/* Left Column - Lane Pair Fields */}
                    <div className="space-y-4">
                      {/* Service Scope Selection */}
                      <div>
                        <Label>Service Scope *</Label>
                        <Select
                        value={lanePair.service_scope ?? ''}
                        onValueChange={(value) =>
                          updateLanePair(
                            lanePairIndex,
                            'service_scope',
                            value as ServiceScope,
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="DOOR_TO_DOOR">
                            Door to Door
                          </SelectItem>
                          <SelectItem value="DOOR_TO_PORT">
                            Door to Port
                          </SelectItem>
                          <SelectItem value="PORT_TO_PORT">
                            Port to Port
                          </SelectItem>
                          <SelectItem value="PORT_TO_DOOR">
                            Port to Door
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Location Fields with Service Scope Logic */}
                    <div className="grid gap-4 grid-cols-2">
                      <div>
                        <Label>
                          Origin Location{' '}
                          {isFieldRequired(
                            lanePairIndex,
                            'origin_location_code',
                          )
                            ? '*'
                            : ''}
                        </Label>
                        <LocationSearchSelect
                          value={lanePair.origin_location_code}
                          onChange={(value) =>
                            updateLanePair(
                              lanePairIndex,
                              'origin_location_code',
                              value,
                            )
                          }
                          placeholder={
                            isFieldDisabled(
                              lanePairIndex,
                              'origin_location_code',
                            )
                              ? 'Disabled for this scope'
                              : 'Search origin location...'
                          }
                          disabled={isFieldDisabled(
                            lanePairIndex,
                            'origin_location_code',
                          )}
                          required={isFieldRequired(lanePairIndex, 'origin_location_code')}
                          accountId={account.id}
                        />
                        {getLanePairFieldError(lanePairIndex, 'origin_location_code') && (
                          <p className="text-sm text-destructive mt-1">{getLanePairFieldError(lanePairIndex, 'origin_location_code')}</p>
                        )}
                      </div>

                      <div>
                        <Label>
                          Delivery Location{' '}
                          {isFieldRequired(
                            lanePairIndex,
                            'delivery_location_code',
                          )
                            ? '*'
                            : ''}
                        </Label>
                        <LocationSearchSelect
                          value={lanePair.delivery_location_code}
                          onChange={(value) =>
                            updateLanePair(
                              lanePairIndex,
                              'delivery_location_code',
                              value,
                            )
                          }
                          placeholder={
                            isFieldDisabled(
                              lanePairIndex,
                              'delivery_location_code',
                            )
                              ? 'Disabled for this scope'
                              : 'Search delivery location...'
                          }
                          disabled={isFieldDisabled(
                            lanePairIndex,
                            'delivery_location_code',
                          )}
                          required={isFieldRequired(
                            lanePairIndex,
                            'delivery_location_code',
                          )}
                          accountId={account.id}
                        />
                        {getLanePairFieldError(lanePairIndex, 'delivery_location_code') && (
                          <p className="text-sm text-destructive mt-1">{getLanePairFieldError(lanePairIndex, 'delivery_location_code')}</p>
                        )}
                      </div>

                      <div>
                        <Label>Port of Loading *</Label>
                        <LocationSearchSelect
                          value={lanePair.port_of_loading_code}
                          onChange={(value) =>
                            updateLanePair(
                              lanePairIndex,
                              'port_of_loading_code',
                              value,
                            )
                          }
                          placeholder="Search port of loading..."
                          locationType="PORT"
                          required
                          accountId={account.id}
                        />
                        {getLanePairFieldError(lanePairIndex, 'port_of_loading_code') && (
                          <p className="text-sm text-destructive mt-1">{getLanePairFieldError(lanePairIndex, 'port_of_loading_code')}</p>
                        )}
                      </div>

                      <div>
                        <Label>Port of Discharge *</Label>
                        <LocationSearchSelect
                          value={lanePair.port_of_discharge_code}
                          onChange={(value) =>
                            updateLanePair(
                              lanePairIndex,
                              'port_of_discharge_code',
                              value,
                            )
                          }
                          placeholder="Search port of discharge..."
                          locationType="PORT"
                          required
                          accountId={account.id}
                        />
                        {getLanePairFieldError(lanePairIndex, 'port_of_discharge_code') && (
                          <p className="text-sm text-destructive mt-1">{getLanePairFieldError(lanePairIndex, 'port_of_discharge_code')}</p>
                        )}
                      </div>
                    </div>

                    {/* Container Information - Now at Lane Pair Level */}
                    <div className="grid gap-4 grid-cols-2">
                      <div>
                        <Label>Container Type *</Label>
                        <Select
                          value={lanePair.container_type_id ?? ''}
                          onValueChange={(value) => {
                            const selectedType = filteredContainerTypes.find(t => t.id === value);

                            // First update the container type
                            updateLanePair(lanePairIndex, 'container_type_id', value);

                            // Then handle container size based on type
                            if (selectedType && !selectedType.requiresSize) {
                              // For types that don't require size selection, auto-set to NA
                              const naSize = filteredContainerSizes.find(s => s.container_size === 'NA');
                              if (naSize) {
                                updateLanePair(lanePairIndex, 'container_size_id', naSize.id);
                              }
                            } else {
                              // Clear container size for types that require selection
                              updateLanePair(lanePairIndex, 'container_size_id', '');
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select container type" />
                          </SelectTrigger>
                          <SelectContent>
                            {filteredContainerTypes.map((type) => (
                              <SelectItem key={type.id} value={type.id}>
                                {type.container_type}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {getLanePairFieldError(lanePairIndex, 'container_type_id') && (
                          <p className="text-sm text-destructive mt-1">{getLanePairFieldError(lanePairIndex, 'container_type_id')}</p>
                        )}
                      </div>

                      <div>
                        <Label>
                          {(() => {
                            const selectedType = filteredContainerTypes.find(
                              t => t.id === lanePair.container_type_id
                            );
                            if (selectedType && !selectedType.requiresSize) {
                              // For air freight, show weight break
                              if (selectedType.container_type === 'air_cargo') {
                                return 'Weight Break *';
                              }
                              // For LCL and other non-size types, show container size but auto-fill
                              return 'Container Size';
                            }
                            return 'Container Size *';
                          })()}
                        </Label>
                        <Select
                          value={lanePair.container_size_id ?? ''}
                          onValueChange={(value) =>
                            updateLanePair(
                              lanePairIndex,
                              'container_size_id',
                              value,
                            )
                          }
                          disabled={!lanePair.container_type_id || getContainerSizesForType(lanePair.container_type_id).length === 0}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder={
                              !lanePair.container_type_id 
                                ? "Select container type first" 
                                : (() => {
                                    const selectedType = filteredContainerTypes.find(
                                      t => t.id === lanePair.container_type_id
                                    );
                                    if (selectedType && !selectedType.requiresSize) {
                                      if (selectedType.container_type === 'air_cargo') {
                                        return "Select weight break";
                                      }
                                      return "Not Applicable";
                                    }
                                    return "Select container size";
                                  })()
                            } />
                          </SelectTrigger>
                          <SelectContent>
                            {(() => {
                              const sizes = getContainerSizesForType(lanePair.container_type_id);
                              // Debug log removed
                              return sizes.map((size) => (
                                <SelectItem key={size.id} value={size.id}>
                                  {size.container_size}
                                  {size.description && size.container_size !== size.description && ` - ${size.description}`}
                                </SelectItem>
                              ));
                            })()}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Lane Validity Fields */}
                    <div className="mt-4">
                      <SimpleLaneValidityFields
                        effectiveFrom={lanePair.lane_valid_from || lanePair.effective_from}
                        effectiveTo={lanePair.lane_valid_to || lanePair.effective_to}
                        onEffectiveFromChange={(date: Date | undefined) =>
                          updateLanePair(
                            lanePairIndex,
                            'lane_valid_from',
                            date,
                          )
                        }
                        onEffectiveToChange={(date: Date | undefined) =>
                          updateLanePair(
                            lanePairIndex,
                            'lane_valid_to',
                            date,
                          )
                        }
                        rateCardDates={{
                          effectiveFrom: form.getValues('effective_from' as any),
                          effectiveTo: form.getValues('effective_to' as any),
                        }}
                      />
                    </div>

                    {/* Additional Lane Pair Details */}
                    <div className="grid gap-4 grid-cols-2">
                      <div>
                        <Label>Transit Time (Days)</Label>
                        <Input
                          type="number"
                          placeholder="e.g., 18"
                          value={lanePair.transit_time_days ?? ''}
                          onChange={(e) =>
                            updateLanePair(
                              lanePairIndex,
                              'transit_time_days',
                              e.target.value
                                ? parseInt(e.target.value)
                                : undefined,
                            )
                          }
                        />
                      </div>

                      <div>
                        <Label>Frequency</Label>
                        <Input
                          placeholder="e.g., Weekly"
                          value={lanePair.frequency ?? ''}
                          onChange={(e) =>
                            updateLanePair(
                              lanePairIndex,
                              'frequency',
                              e.target.value,
                            )
                          }
                        />
                      </div>
                    </div>

                    {/* Demurrage and Detention */}
                    <div className="">
                      <Label className="text-base font-semibold">Demurrage & Detention (D&D)</Label>
                      <div className="grid gap-4 grid-cols-2 mt-2">
                        <div>
                          <Label>Demurrage Days (Origin)</Label>
                          <Input
                            type="number"
                            placeholder="e.g., 7"
                            value={lanePair.demurrage_origin_days ?? ''}
                            onChange={(e) =>
                              updateLanePair(
                                lanePairIndex,
                                'demurrage_origin_days',
                                e.target.value
                                  ? parseInt(e.target.value)
                                  : undefined,
                              )
                            }
                          />
                        </div>

                        <div>
                          <Label>Detention Days (Origin)</Label>
                          <Input
                            type="number"
                            placeholder="e.g., 10"
                            value={lanePair.detention_origin_days ?? ''}
                            onChange={(e) =>
                              updateLanePair(
                                lanePairIndex,
                                'detention_origin_days',
                                e.target.value
                                  ? parseInt(e.target.value)
                                  : undefined,
                              )
                            }
                          />
                        </div>

                        <div>
                          <Label>Demurrage Days (Destination)</Label>
                          <Input
                            type="number"
                            placeholder="e.g., 7"
                            value={lanePair.demurrage_destination_days ?? ''}
                            onChange={(e) =>
                              updateLanePair(
                                lanePairIndex,
                                'demurrage_destination_days',
                                e.target.value
                                  ? parseInt(e.target.value)
                                  : undefined,
                              )
                            }
                          />
                        </div>

                        <div>
                          <Label>Detention Days (Destination)</Label>
                          <Input
                            type="number"
                            placeholder="e.g., 10"
                            value={lanePair.detention_destination_days ?? ''}
                            onChange={(e) =>
                              updateLanePair(
                                lanePairIndex,
                                'detention_destination_days',
                                e.target.value
                                  ? parseInt(e.target.value)
                                  : undefined,
                              )
                            }
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <Label>Notes</Label>
                      <Textarea
                        placeholder="Additional notes for this lane pair"
                        value={lanePair.notes ?? ''}
                        onChange={(e) =>
                          updateLanePair(lanePairIndex, 'notes', e.target.value)
                        }
                      />
                    </div>

                    {/* Carrier and Incoterms */}
                    <div className="grid gap-4 lg:grid-cols-2">
                      <div>
                        <Label>Carriers (Select Multiple)</Label>
                        <CarrierSearchSelect
                          initialCarriers={carriers}
                          selectedCarrierIds={
                            groupIndices && groupIndices.length > 1
                              ? // Grouped mode — collect all carriers from all lanes in the group
                                Array.from(new Set(groupIndices.flatMap(idx => {
                                  const lp = lanePairs[idx];
                                  return (lp as any)?.selected_carrier_ids?.length > 0
                                    ? (lp as any).selected_carrier_ids
                                    : lp?.carrier_id ? [lp.carrier_id] : [];
                                })))
                              : (lanePair as any).selected_carrier_ids || (lanePair.carrier_id ? [lanePair.carrier_id] : [])
                          }
                          onSelectionChange={(carrierIds) => {
                            // Store all selected carrier IDs
                            updateLanePair(lanePairIndex, 'selected_carrier_ids' as any, carrierIds);
                            // Also update the carrier_id field with the first selected carrier for compatibility
                            updateLanePair(lanePairIndex, 'carrier_id', carrierIds[0] || '');
                          }}
                          placeholder="Search and select carriers..."
                          disabled={!!(groupIndices && groupIndices.length > 1)}
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          {groupIndices && groupIndices.length > 1
                            ? `Showing all ${groupIndices.length} carriers in this group (read-only in grouped mode)`
                            : 'Each selected carrier will create a separate lane pair with identical details'
                          }
                        </p>
                      </div>
                      
                      <div>
                        <IncotermsSelect
                          value={lanePair.incoterms_id}
                          onChange={(value) => updateLanePair(lanePairIndex, 'incoterms_id', value)}
                        />
                      </div>
                    </div>
                    </div>
                    
                    {/* Right Column - Charges */}
                    <div>
                      <ChargesGridEditor
                        charges={lanePair.charges}
                        chargeCodes={chargeCodes}
                        currencies={currencies}
                        transportModeId={form.getValues('transport_mode_id')}
                        containerTypeId={lanePair.container_type_id}
                        onAddCharge={() => addChargeToLanePair(lanePairIndex)}
                        onRemoveCharge={(chargeIndex) => removeChargeFromLanePair(lanePairIndex, chargeIndex)}
                        onUpdateCharge={(chargeIndex, field, value) => {
                          if (groupIndices && groupIndices.length > 1) {
                            // Grouped edit — propagate to all lanes in the group
                            for (const idx of groupIndices) {
                              updateCharge(idx, chargeIndex, field, value);
                            }
                          } else {
                            updateCharge(lanePairIndex, chargeIndex, field, value);
                          }
                        }}
                        getUOMOptions={getUOMOptionsForTransportMode}
                      />
                    </div>
                  </div>
                );
              }}
              renderChargesSection={(lanePairIndex) => {
                // This is now handled in the main renderLanePairFields
                return null;
              }}
            />
            
            {/* Validation Error Summary */}
            {allValidationErrors.length > 0 && (
              <ValidationErrorSummary
                errors={allValidationErrors}
                onNavigateToError={handleNavigateToError}
                lanePairs={lanePairs}
              />
            )}
            </>
          )}

          {/* Step 3: Charges - Now combined with Lane Pairs in Step 2 */}
          {/* {currentStep === 3 && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <DollarSign className="h-5 w-5" />
                  Charges by Lane Pair
                </CardTitle>
                <CardDescription>
                  Define charges for each lane pair individually
                </CardDescription>
                {process.env.NODE_ENV === 'development' && (
                  <div className="mt-2 p-2 bg-muted rounded text-xs space-y-1 border">
                    <div className="font-medium">Debug Info:</div>
                    <div>Charge codes loaded: {chargeCodes.length}</div>
                    <div>Status: {debugInfo.chargeCodesLoaded ? '✅ Loaded' : '❌ Failed'}</div>
                    {debugInfo.loadingErrors.length > 0 && (
                      <div className="text-red-600">Errors: {debugInfo.loadingErrors.join(', ')}</div>
                    )}
                    <div>Sample IDs: {chargeCodes.slice(0, 3).map(c => c.id?.substring(0, 8)).join(', ')}</div>
                  </div>
                )}
              </CardHeader>
              <CardContent className="space-y-6">
                {lanePairs.map((lanePair, lanePairIndex) => (
                  <Card key={lanePair.id} className="border-2 p-4">
                    <div className="mb-4">
                      <h4 className="text-lg font-medium">
                        Lane Pair {lanePairIndex + 1} -{' '}
                        {lanePair.port_of_loading_code} →{' '}
                        {lanePair.port_of_discharge_code}
                      </h4>
                      <p className="text-muted-foreground text-sm">
                        {lanePair.service_scope} |{' '}
                        {
                          containerTypes.find(
                            (t) => t.id === lanePair.container_type_id,
                          )?.container_type
                        }{' '}
                        {
                          containerSizes.find(
                            (s) => s.id === lanePair.container_size_id,
                          )?.container_size
                        }
                      </p>
                    </div>

                    {process.env.NODE_ENV === 'development' && (
                      <div className="text-xs text-muted-foreground mb-2">
                        Charges count: {lanePair.charges?.length || 0}
                      </div>
                    )}

                    {lanePair.charges.map((charge, chargeIndex) => (
                      <Card key={charge.id} className="bg-muted/30 mb-3 p-3">
                        <div className="mb-3 flex items-center justify-between">
                          <h5 className="font-medium">
                            Charge {chargeIndex + 1}
                          </h5>
                          {lanePair.charges.length > 1 && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                removeChargeFromLanePair(
                                  lanePairIndex,
                                  chargeIndex,
                                )
                              }
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>

                        <div className="grid gap-3 md:grid-cols-2">
                          <div>
                            <div className="flex items-center justify-between">
                              <Label>Charge Code</Label>
                              {charge.charge_code_id && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    // Debug log removed
                                    updateCharge(
                                      lanePairIndex,
                                      chargeIndex,
                                      'charge_code_id',
                                      '',
                                    );
                                    updateCharge(
                                      lanePairIndex,
                                      chargeIndex,
                                      'charge_name',
                                      '',
                                    );
                                    updateCharge(
                                      lanePairIndex,
                                      chargeIndex,
                                      'charge_segment',
                                      'PTP',
                                    );
                                  }}
                                  className="text-xs h-6 px-2"
                                >
                                  Clear
                                </Button>
                              )}
                            </div>
                            
                            <Select
                              value={charge.charge_code_id || ''}
                              onValueChange={(value) => {
                                // Debug
                                // Debug log removed
                                updateCharge(lanePairIndex, chargeIndex, 'charge_code_id', value);
                                const selectedCode = chargeCodes.find((c) => c.id === value);
                                if (selectedCode) {
                                  updateCharge(lanePairIndex, chargeIndex, 'charge_name', selectedCode.charge_name);
                                  updateCharge(lanePairIndex, chargeIndex, 'charge_segment', selectedCode.segment);
                                }
                              }}
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select charge code" />
                              </SelectTrigger>
                              <SelectContent>
                                {chargeCodes.map((code) => (
                                  <SelectItem key={code.id} value={code.id}>
                                    {code.charge_code} - {code.charge_name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            {chargeCodes.length === 0 && (
                              <p className="text-xs text-yellow-600 mt-1">
                                No charge codes loaded. Check database connection.
                              </p>
                            )}
                          </div>

                          <div>
                            <Label>Charge Name *</Label>
                            <Input
                              placeholder={
                                charge.charge_code_id && 
                                chargeCodes.find(c => c.id === charge.charge_code_id)?.charge_code === 9999
                                  ? "Enter custom charge name (e.g., Pick and Pack Charges)"
                                  : "e.g., Ocean Freight"
                              }
                              value={charge.charge_name ?? ''}
                              onChange={(e) => {
                                updateCharge(lanePairIndex, chargeIndex, 'charge_name', e.target.value);
                                // For "Other" charges, also update the description field
                                if (charge.charge_code_id && 
                                    chargeCodes.find(c => c.id === charge.charge_code_id)?.charge_code === 9999) {
                                  updateCharge(lanePairIndex, chargeIndex, 'charge_description', e.target.value);
                                }
                              }}
                              readOnly={
                                !!charge.charge_code_id && 
                                chargeCodes.find(c => c.id === charge.charge_code_id)?.charge_code !== 9999
                              }
                            />
                            {charge.charge_code_id && (
                              <p className="text-muted-foreground mt-1 text-xs">
                                {chargeCodes.find(c => c.id === charge.charge_code_id)?.charge_code === 9999
                                  ? "Enter a custom name for this charge"
                                  : "Name auto-populated from selected charge code"}
                              </p>
                            )}
                          </div>

                          <div>
                            <Label>Amount *</Label>
                            <Input
                              type="number"
                              placeholder="e.g., 1000"
                              value={charge.charge_amount ?? 0}
                              onChange={(e) =>
                                updateCharge(
                                  lanePairIndex,
                                  chargeIndex,
                                  'charge_amount',
                                  Number(e.target.value),
                                )
                              }
                            />
                          </div>

                          <div>
                            <Label>Currency *</Label>
                            <Select
                              value={charge.charge_currency ?? ''}
                              onValueChange={(value) =>
                                updateCharge(
                                  lanePairIndex,
                                  chargeIndex,
                                  'charge_currency',
                                  value,
                                )
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select currency" />
                              </SelectTrigger>
                              <SelectContent>
                                {currencies
                                  .filter(
                                    (currency) =>
                                      currency.currency_code &&
                                      currency.currency_code.trim() !== '',
                                  )
                                  .map((currency) => (
                                    <SelectItem
                                      key={currency.currency_code}
                                      value={currency.currency_code}
                                    >
                                      {currency.currency_code}
                                    </SelectItem>
                                  ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <Label>UOM (Unit of Measurement)</Label>
                            <Select
                              value={toUomCode(charge.uom, '')}
                              onValueChange={(value) =>
                                updateCharge(
                                  lanePairIndex,
                                  chargeIndex,
                                  'uom',
                                  value,
                                )
                              }
                            >
                              <SelectTrigger>
                                <SelectValue placeholder="Select UOM" />
                              </SelectTrigger>
                              <SelectContent>
                                {getUOMOptionsForTransportMode(
                                  form.getValues('transport_mode_id'),
                                  lanePair.container_type_id
                                ).map((option) => (
                                  <SelectItem key={option.value} value={option.value}>
                                    {option.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>

                          <div>
                            <Label>Segment *</Label>
                            <Select
                              value={charge.charge_segment ?? ''}
                              onValueChange={(value) =>
                                updateCharge(
                                  lanePairIndex,
                                  chargeIndex,
                                  'charge_segment',
                                  value,
                                )
                              }
                              disabled={!!charge.charge_code_id} // Disable if charge code is selected
                            >
                              <SelectTrigger
                                className={
                                  charge.charge_code_id ? 'bg-muted' : ''
                                }
                              >
                                <SelectValue placeholder="Select segment" />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="ORG">Origin</SelectItem>
                                <SelectItem value="PTP">
                                  Port to Port
                                </SelectItem>
                                <SelectItem value="DEST">
                                  Destination
                                </SelectItem>
                                <SelectItem value="MGMT">Management</SelectItem>
                              </SelectContent>
                            </Select>
                            {charge.charge_code_id && (
                              <p className="text-muted-foreground mt-1 text-xs">
                                Segment auto-set from selected charge code
                              </p>
                            )}
                          </div>

                          <div>
                            <Label>Description</Label>
                            <Input
                              placeholder="Optional description"
                              value={charge.charge_description ?? ''}
                              onChange={(e) =>
                                updateCharge(
                                  lanePairIndex,
                                  chargeIndex,
                                  'charge_description',
                                  e.target.value,
                                )
                              }
                            />
                          </div>
                        </div>
                      </Card>
                    ))}

                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => addChargeToLanePair(lanePairIndex)}
                      className="w-full"
                    >
                      <Plus className="mr-2 h-4 w-4" />
                      Add Charge to this Lane Pair
                    </Button>
                  </Card>
                ))}
              </CardContent>
            </Card>
          )} */}

          {/* Step 3: Review */}
          {currentStep === 3 && (
            <Card>
              <CardHeader>
                <CardTitle>Review & Submit</CardTitle>
                <CardDescription>
                  Review all details before submitting the rate card.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <h4 className="mb-2 font-medium">Basic Info</h4>
                  <div>ID: {form.getValues('rate_card_id') || ''}</div>
                  <div>Name: {form.getValues('rate_card_name') || ''}</div>
                  <div>
                    Base Currency: {form.getValues('base_currency') || '-'}
                  </div>
                  <div>Comments: {form.getValues('comments') || '-'}</div>
                </div>
                <Separator />
                <div>
                  <h4 className="mb-2 font-medium">
                    Lane Pairs ({lanePairs.length})
                  </h4>
                  {lanePairs.map((lp, index) => (
                    <div key={index} className="mb-4 rounded border p-3">
                      <div className="mb-2 flex items-center gap-2">
                        <Badge variant="outline">Lane {index + 1}</Badge>
                        <span className="font-medium">{lp.service_scope}</span>
                      </div>
                      <div className="text-muted-foreground text-sm">
                        {lp.origin_location_code &&
                          `Origin: ${lp.origin_location_code} | `}
                        POL: {lp.port_of_loading_code} | POD:{' '}
                        {lp.port_of_discharge_code}
                        {lp.delivery_location_code &&
                          ` | Delivery: ${lp.delivery_location_code}`}
                      </div>
                      <div className="text-muted-foreground text-sm">
                        Container:{' '}
                        {
                          containerTypes.find(
                            (t) => t.id === lp.container_type_id,
                          )?.container_type
                        }{' '}
                        {
                          containerSizes.find(
                            (s) => s.id === lp.container_size_id,
                          )?.container_size
                        }
                      </div>
                      <div className="text-muted-foreground text-sm">
                        Charges: {lp.charges.length} | Total:{' '}
                        {lp.charges.reduce(
                          (sum, c) => sum + c.charge_amount,
                          0,
                        )}{' '}
                        {lp.charges[0]?.charge_currency || 'USD'}
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Sticky Navigation Bar at Bottom - within content area */}
          <div className="sticky bottom-0 z-40 -mx-4 mt-6 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:-mx-6 sm:px-6">
            <div className="flex items-center justify-between gap-4">
              {/* Left side - Cancel */}
              <Button type="button" variant="ghost" size="sm" asChild>
                <Link href={`/home/${accountSlug}/rate-cards`}>Cancel</Link>
              </Button>

              {/* Center - Step indicator */}
              <div className="text-sm text-muted-foreground">
                Step {currentStep} of 3: {currentStep === 1 ? 'Basic Info' : currentStep === 2 ? 'Lane Pairs & Charges' : 'Review'}
              </div>

              {/* Right side - Navigation */}
              <div className="flex items-center gap-2">
                {currentStep > 1 && (
                  <Button type="button" variant="outline" size="sm" onClick={prevStep}>
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back
                  </Button>
                )}
                {currentStep < 3 && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={async () => {
                      // If button would be disabled, trigger validation to show errors
                      if (!canProceedToNextStep() && currentStep === 2) {
                        await form.trigger('lane_pairs');
                        const errors = getStep2ValidationErrors();
                        if (errors.length > 0) {
                          // Group errors by lane pair for a cleaner message
                          const lanePairIndexes = [...new Set(errors.map(e => e.lanePairIndex))];
                          const lanePairMessages = lanePairIndexes.map(idx => {
                            const lp = lanePairs[idx];
                            const route = lp ? `${lp.port_of_loading_code || 'N/A'} → ${lp.port_of_discharge_code || 'N/A'}` : `Lane ${idx + 1}`;
                            const lanePairErrors = errors.filter(e => e.lanePairIndex === idx);
                            return `Lane ${idx + 1} (${route}): ${lanePairErrors.length} error(s)`;
                          });
                          toast.error(
                            <div className="space-y-1">
                              <div className="font-medium">Please fix validation errors:</div>
                              {lanePairMessages.map((msg, i) => (
                                <div key={i} className="text-sm">{msg}</div>
                              ))}
                              <div className="text-xs text-muted-foreground mt-2">See error panel above</div>
                            </div>,
                            { duration: 5000 }
                          );
                        } else {
                          toast.error('Please fix the validation errors before proceeding');
                        }
                        return;
                      }
                      await nextStep();
                    }}
                    disabled={!canProceedToNextStep()}
                  >
                    Next
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                )}
                {currentStep === 3 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isSubmitting}
                    onClick={form.handleSubmit(onSubmit)}
                  >
                    {isSubmitting
                      ? 'Submitting...'
                      : isEditing
                        ? 'Update Rate Card'
                        : 'Create Rate Card'}
                  </Button>
                )}
              </div>
            </div>
          </div>
        </form>
      </Form>

      {/* Charge Template Selector Dialog */}
      {accountType === 'lsp' && (
        <ChargeTemplateSelector
          accountId={account.id}
          transportMode={templateSelectorLanePairIndex !== null && lanePairs[templateSelectorLanePairIndex]?.transport_mode_id
            ? transportModes.find(tm => tm.id === lanePairs[templateSelectorLanePairIndex]!.transport_mode_id)?.transport_mode
            : undefined}
          containerTypeId={templateSelectorLanePairIndex !== null
            ? lanePairs[templateSelectorLanePairIndex]?.container_type_id
            : undefined}
          containerSizeId={templateSelectorLanePairIndex !== null
            ? lanePairs[templateSelectorLanePairIndex]?.container_size_id
            : undefined}
          open={showTemplateSelector}
          onOpenChange={setShowTemplateSelector}
          onSelectTemplate={handleTemplateSelect}
          onCreateManual={handleCreateManualCharge}
        />
      )}

      {/* Dynamic Template Match Dialog */}
      {accountType === 'lsp' && (
        <TemplateMatchDialog
          open={templateDialogState.isOpen}
          onOpenChange={(open) => !open && closeTemplateDialog()}
          matchData={templateDialogState.matchData}
          existingTemplateChargesCount={templateDialogState.existingTemplateChargesCount}
          onApplyTemplate={handleApplyTemplate}
          onRemoveTemplateCharges={handleRemoveTemplateCharges}
          onSkip={handleSkipTemplate}
          mode={templateDialogState.mode}
        />
      )}
    </div>
  );
}

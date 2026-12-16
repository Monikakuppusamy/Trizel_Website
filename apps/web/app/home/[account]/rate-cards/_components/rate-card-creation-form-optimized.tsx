'use client';

import { useEffect, useState, useCallback, useMemo, memo, lazy } from 'react';

import type { RateCardLanePairFormData, RateCardChargeFormData, ContainerSize } from '../_lib/types';

// ... other imports remain the same ...

// Memoized charge form component to prevent re-renders
const ChargeFormFields = memo(({
  charge,
  chargeIndex,
  lanePairIndex,
  updateCharge,
  removeCharge,
  chargeCodes,
  currencies,
  transportModeId,
  containerTypeId,
  getUOMOptionsForTransportMode
}: any) => {
  // Component code for individual charge fields
  // This prevents the entire form from re-rendering when one charge changes
  return (
    <div>
      {/* Charge fields JSX */}
    </div>
  );
});

ChargeFormFields.displayName = 'ChargeFormFields';

// 5. Split form into smaller components
const LanePairCard = memo(({
  lanePair,
  lanePairIndex,
  /* ... other props */
}: any) => {
  // Lane pair card component
  return <div>{/* Lane pair JSX */}</div>;
});

LanePairCard.displayName = 'LanePairCard';

/**
 * Key performance optimizations to apply to rate-card-creation-form.tsx.
 * This is a reference/example function showing optimization patterns.
 * It is NOT called directly - these patterns should be applied to the actual form component.
 */
function useOptimizationExamples(
  form: any,
  setLanePairs: any,
  containerTypeMapping: Record<string, any>,
  filteredContainerTypes: any[],
  filteredContainerSizes: ContainerSize[],
  chargeCodes: any[],
  debounce: any,
) {
  // 1. Replace setState calls with functional updates to prevent stale closures
  const updateLanePair = useCallback(<K extends keyof RateCardLanePairFormData>(
    index: number,
    field: K,
    value: RateCardLanePairFormData[K],
  ) => {
    setLanePairs((prev: RateCardLanePairFormData[]) => {
      const updated = [...prev];
      updated[index] = { ...updated[index]!, [field]: value };
      return updated;
    });
  }, []); // No dependencies needed with functional update

  // 2. Replace updateCharge to use functional updates
  const updateCharge = useCallback((
    lanePairIndex: number,
    chargeIndex: number,
    field: keyof RateCardChargeFormData,
    value: any,
  ) => {
    setLanePairs((prev: RateCardLanePairFormData[]) => {
      const updated = [...prev];
      const lanePair = { ...updated[lanePairIndex]! };
      const charges = Array.isArray(lanePair.charges) ? [...lanePair.charges] : [];
      const charge = { ...charges[chargeIndex], [field]: value ?? (field === 'charge_name' ? '' : undefined) };
      if (!charge.charge_name) {
        charge.charge_name = '';
      }
      charges[chargeIndex] = charge as RateCardChargeFormData;
      lanePair.charges = charges;
      updated[lanePairIndex] = lanePair;
      return updated;
    });
  }, []); // No dependencies needed

  // 3. Memoize container sizes more efficiently
  const containerSizesByType = useMemo(() => {
    const cache: Record<string, ContainerSize[]> = {};

    Object.entries(containerTypeMapping).forEach(([typeId, mapping]: [string, any]) => {
      const containerType = filteredContainerTypes.find((t: any) => t.id === typeId);
      if (!containerType) {
        cache[typeId] = [];
        return;
      }

      if (!containerType.requiresSize) {
        const naSize = filteredContainerSizes.find((s: ContainerSize) => s.container_size === 'NA');
        cache[typeId] = naSize ? [naSize] : [];
      } else if (mapping.sizes && mapping.sizes.length > 0) {
        cache[typeId] = mapping.sizes;
      } else {
        cache[typeId] = [];
      }
    });

    return cache;
  }, [containerTypeMapping, filteredContainerTypes, filteredContainerSizes]);

  const getContainerSizesForType = useCallback((containerTypeId: string): ContainerSize[] => {
    return containerSizesByType[containerTypeId] || [];
  }, [containerSizesByType]);

  // 4. Memoize expensive calculations
  const availableChargeCodes = useMemo(() => {
    // Calculate available charge codes once
    return chargeCodes.filter((code: any) => code && code.id);
  }, [chargeCodes]);

  // 6. Use React Hook Form's watch selectively
  const transportModeId = form.watch('transport_mode_id');
  // Don't watch the entire form or frequently changing fields

  // 7. Debounce expensive operations
  const debouncedUpdateCharge = useMemo(
    () => debounce(updateCharge, 300),
    [updateCharge]
  );

  // 8. Remove the problematic useEffect that syncs with form
  // Instead, pass lanePairs directly to form.handleSubmit

  // 9. Use uncontrolled components where possible
  // For inputs that don't need immediate validation

  // 10. Lazy load heavy components
  const ChargeCodeSelect = lazy(() => import('./charge-code-select').then(m => ({ default: m.ChargeCodeSelect })));

  return {
    updateLanePair,
    updateCharge,
    containerSizesByType,
    getContainerSizesForType,
    availableChargeCodes,
    transportModeId,
    debouncedUpdateCharge,
    ChargeCodeSelect,
  };
}

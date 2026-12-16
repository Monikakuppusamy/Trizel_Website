'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { findMatchingTemplateAction } from '../../charge-templates/_lib/server/charge-template-actions';
import type { RateCardChargeFormData, RateCardLanePairFormData } from '../_lib/types';
import type { TemplateMatchData } from '../_components/template-match-dialog';

// UOM normalization — maps any UOM value to its canonical short code
// from the units_of_measurement table, consistent with charge templates.
// Used when comparing form charges against template charges for dedup.
import { toUomCode } from '../_lib/uom-display';

export function normalizeUOM(uom: string | null | undefined): string {
  return toUomCode(uom, 'UNIT');
}

interface PreviousFieldState {
  origin: string | null | undefined;
  pol: string | null | undefined;
  pod: string | null | undefined;
  destination: string | null | undefined;
  containerTypeId: string | null | undefined;
  containerSizeId: string | null | undefined;
}

interface UseTemplateMatchingOptions {
  accountId: string;
  accountType: 'lsp' | 'shipper';
  transportModeId: string | undefined;
  chargeCodes: Array<{
    id: string;
    charge_code: number;
    charge_name: string;
    segment: string;
  }>;
  transportModes: Array<{ id: string; transport_mode: string }>;
}

interface TemplateMatchState {
  isOpen: boolean;
  lanePairIndex: number | null;
  matchData: TemplateMatchData | null;
  mode: 'apply' | 'remove' | 'replace';
  existingTemplateChargesCount: number;
}

export function useDynamicTemplateMatching(options: UseTemplateMatchingOptions) {
  const { accountId, accountType, transportModeId, chargeCodes, transportModes } = options;

  // Store previous field state for each lane pair to detect changes
  const previousFieldStateRef = useRef<Map<number, PreviousFieldState>>(new Map());

  // Dialog state
  const [dialogState, setDialogState] = useState<TemplateMatchState>({
    isOpen: false,
    lanePairIndex: null,
    matchData: null,
    mode: 'apply',
    existingTemplateChargesCount: 0,
  });

  // Track if we're currently checking for templates (to debounce)
  const [isChecking, setIsChecking] = useState(false);
  const checkTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  /**
   * Check if relevant fields have changed for a lane pair
   */
  const hasFieldsChanged = useCallback((
    lanePairIndex: number,
    currentState: PreviousFieldState
  ): boolean => {
    const previous = previousFieldStateRef.current.get(lanePairIndex);
    if (!previous) return true; // First time, consider it changed

    return (
      previous.origin !== currentState.origin ||
      previous.pol !== currentState.pol ||
      previous.pod !== currentState.pod ||
      previous.destination !== currentState.destination ||
      previous.containerTypeId !== currentState.containerTypeId ||
      previous.containerSizeId !== currentState.containerSizeId
    );
  }, []);

  /**
   * Store current field state as previous
   */
  const updatePreviousFieldState = useCallback((
    lanePairIndex: number,
    state: PreviousFieldState
  ) => {
    previousFieldStateRef.current.set(lanePairIndex, { ...state });
  }, []);

  /**
   * Find matching template for a lane pair
   */
  const findMatchingTemplate = useCallback(async (
    lanePair: RateCardLanePairFormData,
    lanePairIndex: number
  ): Promise<void> => {
    // Only for LSP accounts
    if (accountType !== 'lsp') {
      return;
    }

    const currentState: PreviousFieldState = {
      origin: lanePair.origin_location_code,
      pol: lanePair.port_of_loading_code,
      pod: lanePair.port_of_discharge_code,
      destination: lanePair.delivery_location_code,
      containerTypeId: lanePair.container_type_id,
      containerSizeId: lanePair.container_size_id,
    };

    // Check if relevant fields actually changed
    if (!hasFieldsChanged(lanePairIndex, currentState)) {
      return;
    }

    // At least one location must be set
    if (!currentState.origin && !currentState.pol && !currentState.pod && !currentState.destination) {
      updatePreviousFieldState(lanePairIndex, currentState);
      return;
    }

    // Get existing template-linked charges count
    const existingTemplateCharges = lanePair.charges.filter(
      c => c.is_template_linked && c.charge_template_id
    );

    setIsChecking(true);

    try {
      // Resolve transport mode name from lane pair or form-level ID
      const resolvedTransportModeId = lanePair.transport_mode_id || transportModeId;
      const resolvedTransportMode = resolvedTransportModeId
        ? transportModes.find(tm => tm.id === resolvedTransportModeId)?.transport_mode
        : undefined;

      const result = await findMatchingTemplateAction({
        accountId,
        origin: currentState.origin || null,
        pol: currentState.pol || null,
        pod: currentState.pod || null,
        destination: currentState.destination || null,
        transportMode: (resolvedTransportMode as 'sea' | 'air' | 'road' | 'rail' | 'multimodal') || undefined,
        containerTypeId: currentState.containerTypeId || null,
        containerSizeId: currentState.containerSizeId || null,
      });

      if (!result.success) {
        console.error('[TemplateMatching] Template matching failed');
        updatePreviousFieldState(lanePairIndex, currentState);
        return;
      }

      const matchData = result.data as TemplateMatchData | null;

      // Determine dialog mode
      if (!matchData && existingTemplateCharges.length > 0) {
        // No template found but has existing template charges - ask to remove
        setDialogState({
          isOpen: true,
          lanePairIndex,
          matchData: null,
          mode: 'remove',
          existingTemplateChargesCount: existingTemplateCharges.length,
        });
      } else if (matchData && existingTemplateCharges.length > 0) {
        // Check if it's a different template
        const currentTemplateId = existingTemplateCharges[0]?.charge_template_id;
        if (currentTemplateId !== matchData.matchDetails.templateId) {
          // Different template - ask to replace
          setDialogState({
            isOpen: true,
            lanePairIndex,
            matchData,
            mode: 'replace',
            existingTemplateChargesCount: existingTemplateCharges.length,
          });
        }
        // Same template - no action needed
      } else if (matchData && existingTemplateCharges.length === 0) {
        // New template found with no existing template charges - ask to apply
        setDialogState({
          isOpen: true,
          lanePairIndex,
          matchData,
          mode: 'apply',
          existingTemplateChargesCount: 0,
        });
      }

      // Update previous field state
      updatePreviousFieldState(lanePairIndex, currentState);
    } catch (error) {
      console.error('Error finding matching template:', error);
    } finally {
      setIsChecking(false);
    }
  }, [accountId, accountType, transportModeId, transportModes, hasFieldsChanged, updatePreviousFieldState]);

  /**
   * Debounced check for template matching
   */
  const checkTemplateMatch = useCallback((
    lanePair: RateCardLanePairFormData,
    lanePairIndex: number
  ) => {
    // Clear any pending check
    if (checkTimeoutRef.current) {
      clearTimeout(checkTimeoutRef.current);
    }

    // Debounce the check by 500ms
    checkTimeoutRef.current = setTimeout(() => {
      findMatchingTemplate(lanePair, lanePairIndex);
    }, 500);
  }, [findMatchingTemplate]);

  /**
   * Convert template charges to form charges
   */
  const convertTemplateChargesToFormCharges = useCallback((
    templateCharges: TemplateMatchData['template']['charges'],
    templateId: string,
    templateName: string,
    matchScore: number
  ): RateCardChargeFormData[] => {
    return templateCharges.map((tc, index) => {
      // Find charge code details
      const chargeCode = chargeCodes.find(cc => cc.id === tc.charge_code_id);

      return {
        id: crypto.randomUUID(),
        charge_code_id: tc.charge_code_id || undefined,
        charge_name: chargeCode?.charge_name || tc.charge_code?.charge_name || '',
        charge_description: tc.description || undefined,
        charge_amount: tc.amount,
        charge_currency: tc.currency,
        uom: normalizeUOM(tc.uom),
        charge_segment: (chargeCode?.segment || tc.charge_code?.segment || 'PTP') as 'ORG' | 'PTP' | 'DEST' | 'MGMT',
        sort_order: tc.sort_order || index,
        charge_template_id: templateId,
        original_template_id: templateId,
        is_template_linked: true,
        template_snapshot: {
          template_name: templateName,
          template_id: templateId,
          match_score: matchScore,
          applied_at: new Date().toISOString(),
          original_values: {
            charge_amount: tc.amount,
            charge_currency: tc.currency,
            uom: normalizeUOM(tc.uom),
            charge_segment: chargeCode?.segment || tc.charge_code?.segment || 'PTP',
          },
        },
      };
    });
  }, [chargeCodes]);

  /**
   * Apply template charges to a lane pair
   */
  const applyTemplateCharges = useCallback((
    lanePairs: RateCardLanePairFormData[],
    replaceExisting: boolean
  ): RateCardLanePairFormData[] => {
    if (dialogState.lanePairIndex === null || !dialogState.matchData) {
      return lanePairs;
    }

    const lanePairIndex = dialogState.lanePairIndex;
    const matchData = dialogState.matchData;

    const newCharges = convertTemplateChargesToFormCharges(
      matchData.template.charges,
      matchData.matchDetails.templateId,
      matchData.matchDetails.templateName,
      matchData.matchDetails.matchScore
    );

    const updatedLanePairs = [...lanePairs];
    const currentLanePair = updatedLanePairs[lanePairIndex];

    if (!currentLanePair) return lanePairs;

    let finalCharges: RateCardChargeFormData[];

    if (replaceExisting) {
      // Remove template-linked charges, keep manual charges, add new template charges
      const manualCharges = currentLanePair.charges.filter(
        c => !c.is_template_linked && !c.charge_template_id
      );
      finalCharges = [...manualCharges, ...newCharges];
    } else {
      // Add template charges to existing charges (skip duplicates)
      const existingChargeKeys = new Set(
        currentLanePair.charges.map(c => `${c.charge_code_id}_${normalizeUOM(c.uom)}`)
      );
      const uniqueNewCharges = newCharges.filter(
        c => !existingChargeKeys.has(`${c.charge_code_id}_${normalizeUOM(c.uom)}`)
      );
      finalCharges = [...currentLanePair.charges, ...uniqueNewCharges];
    }

    updatedLanePairs[lanePairIndex] = {
      ...currentLanePair,
      charges: finalCharges,
    };

    return updatedLanePairs;
  }, [dialogState, convertTemplateChargesToFormCharges]);

  /**
   * Remove template charges from a lane pair
   */
  const removeTemplateCharges = useCallback((
    lanePairs: RateCardLanePairFormData[]
  ): RateCardLanePairFormData[] => {
    if (dialogState.lanePairIndex === null) {
      return lanePairs;
    }

    const lanePairIndex = dialogState.lanePairIndex;
    const updatedLanePairs = [...lanePairs];
    const currentLanePair = updatedLanePairs[lanePairIndex];

    if (!currentLanePair) return lanePairs;

    // Remove all template-linked charges
    const filteredCharges = currentLanePair.charges.filter(
      c => !c.is_template_linked && !c.charge_template_id
    );

    // Ensure at least one charge remains
    if (filteredCharges.length === 0) {
      filteredCharges.push({
        id: crypto.randomUUID(),
        charge_name: '',
        charge_amount: 0,
        charge_currency: 'USD',
        charge_segment: 'PTP',
        uom: 'per container',
        sort_order: 1,
      });
    }

    updatedLanePairs[lanePairIndex] = {
      ...currentLanePair,
      charges: filteredCharges,
    };

    return updatedLanePairs;
  }, [dialogState]);

  /**
   * Unlink template charges (keep them but remove template link)
   */
  const unlinkTemplateCharges = useCallback((
    lanePairs: RateCardLanePairFormData[]
  ): RateCardLanePairFormData[] => {
    if (dialogState.lanePairIndex === null) {
      return lanePairs;
    }

    const lanePairIndex = dialogState.lanePairIndex;
    const updatedLanePairs = [...lanePairs];
    const currentLanePair = updatedLanePairs[lanePairIndex];

    if (!currentLanePair) return lanePairs;

    // Unlink all template charges
    const unlinkedCharges = currentLanePair.charges.map(charge => {
      if (charge.is_template_linked) {
        return {
          ...charge,
          is_template_linked: false,
          // Keep original_template_id for reference
        };
      }
      return charge;
    });

    updatedLanePairs[lanePairIndex] = {
      ...currentLanePair,
      charges: unlinkedCharges,
    };

    return updatedLanePairs;
  }, [dialogState]);

  /**
   * Close the dialog
   */
  const closeDialog = useCallback(() => {
    setDialogState(prev => ({
      ...prev,
      isOpen: false,
    }));
  }, []);

  /**
   * Initialize previous field state for existing lane pairs
   */
  const initializePreviousLocations = useCallback((lanePairs: RateCardLanePairFormData[]) => {
    lanePairs.forEach((lp, index) => {
      previousFieldStateRef.current.set(index, {
        origin: lp.origin_location_code,
        pol: lp.port_of_loading_code,
        pod: lp.port_of_discharge_code,
        destination: lp.delivery_location_code,
        containerTypeId: lp.container_type_id,
        containerSizeId: lp.container_size_id,
      });
    });
  }, []);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (checkTimeoutRef.current) {
        clearTimeout(checkTimeoutRef.current);
      }
    };
  }, []);

  return {
    dialogState,
    isChecking,
    checkTemplateMatch,
    applyTemplateCharges,
    removeTemplateCharges,
    unlinkTemplateCharges,
    closeDialog,
    initializePreviousLocations,
  };
}

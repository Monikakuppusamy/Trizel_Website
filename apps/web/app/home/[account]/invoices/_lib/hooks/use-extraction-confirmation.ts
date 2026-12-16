'use client';

import { useState, useCallback } from 'react';

export interface ConfirmationState {
  isOpen: boolean;
  invoiceId: string | null;
  status: 'pending' | 'confirmed' | 'validation-ready' | 'draft';
}

/**
 * Custom hook for managing extraction confirmation state
 * Tracks which invoice is being confirmed and its confirmation status
 */
export function useExtractionConfirmation() {
  const [confirmationState, setConfirmationState] = useState<ConfirmationState>({
    isOpen: false,
    invoiceId: null,
    status: 'pending',
  });

  const openConfirmation = useCallback((invoiceId: string) => {
    setConfirmationState({
      isOpen: true,
      invoiceId,
      status: 'pending',
    });
  }, []);

  const closeConfirmation = useCallback(() => {
    setConfirmationState({
      isOpen: false,
      invoiceId: null,
      status: 'pending',
    });
  }, []);

  const updateStatus = useCallback((status: ConfirmationState['status']) => {
    setConfirmationState((prev) => ({
      ...prev,
      status,
    }));
  }, []);

  const confirmComplete = useCallback(() => {
    setConfirmationState((prev) => ({
      ...prev,
      status: 'confirmed',
    }));
  }, []);

  const markValidationReady = useCallback(() => {
    setConfirmationState((prev) => ({
      ...prev,
      status: 'validation-ready',
    }));
  }, []);

  const saveDraft = useCallback(() => {
    setConfirmationState((prev) => ({
      ...prev,
      status: 'draft',
    }));
  }, []);

  return {
    confirmationState,
    openConfirmation,
    closeConfirmation,
    updateStatus,
    confirmComplete,
    markValidationReady,
    saveDraft,
  };
}

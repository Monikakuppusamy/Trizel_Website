'use client';

import { useState, useCallback, useMemo } from 'react';

interface UseBulkSelectionOptions {
  items: Array<{ id: string }>;
  maxSelection?: number;
}

/**
 * Custom hook for managing bulk selection of items
 * Provides selection state management and utility functions
 */
export function useBulkSelection({ items, maxSelection = 100 }: UseBulkSelectionOptions) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Toggle selection for a single item
  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(id)) {
        newSet.delete(id);
      } else {
        if (maxSelection && newSet.size >= maxSelection) {
          return prev; // Don't add if max reached
        }
        newSet.add(id);
      }
      return newSet;
    });
  }, [maxSelection]);

  // Check if an item is selected
  const isSelected = useCallback(
    (id: string) => {
      return selectedIds.has(id);
    },
    [selectedIds]
  );

  // Select all items
  const selectAll = useCallback(() => {
    const itemsToSelect = items.slice(0, maxSelection || items.length);
    setSelectedIds(new Set(itemsToSelect.map(item => item.id)));
  }, [items, maxSelection]);

  // Deselect all items
  const deselectAll = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  // Toggle all items (select all if none selected, deselect all otherwise)
  const toggleAll = useCallback(() => {
    if (selectedIds.size > 0) {
      deselectAll();
    } else {
      selectAll();
    }
  }, [selectedIds.size, selectAll, deselectAll]);

  // Select multiple items
  const selectMultiple = useCallback((ids: string[]) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      ids.forEach(id => {
        if (maxSelection && newSet.size >= maxSelection) {
          return;
        }
        newSet.add(id);
      });
      return newSet;
    });
  }, [maxSelection]);

  // Deselect multiple items
  const deselectMultiple = useCallback((ids: string[]) => {
    setSelectedIds((prev) => {
      const newSet = new Set(prev);
      ids.forEach(id => newSet.delete(id));
      return newSet;
    });
  }, []);

  // Get array of selected IDs
  const selectedIdsArray = useMemo(() => {
    return Array.from(selectedIds);
  }, [selectedIds]);

  // Check if all items are selected
  const allSelected = useMemo(() => {
    if (items.length === 0) return false;
    const itemsToCheck = items.slice(0, maxSelection || items.length);
    return itemsToCheck.every(item => selectedIds.has(item.id));
  }, [items, selectedIds, maxSelection]);

  // Check if some (but not all) items are selected
  const someSelected = useMemo(() => {
    return selectedIds.size > 0 && !allSelected;
  }, [selectedIds.size, allSelected]);

  // Get count of selected items
  const selectedCount = selectedIds.size;

  // Check if max selection reached
  const maxReached = useMemo(() => {
    return maxSelection !== undefined && selectedIds.size >= maxSelection;
  }, [selectedIds.size, maxSelection]);

  return {
    selectedIds: selectedIdsArray,
    selectedCount,
    isSelected,
    toggleSelection,
    selectAll,
    deselectAll,
    toggleAll,
    selectMultiple,
    deselectMultiple,
    allSelected,
    someSelected,
    maxReached,
  };
}

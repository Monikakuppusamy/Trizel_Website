'use client';

import { useCallback, useMemo, useState } from 'react';

import type { AssignableVendorsMap } from './server/po-assignable-vendors';

/**
 * Multi-select state for the PO list, with route-equality awareness for bulk
 * assignment. Two POs can be bulk-assigned only when they share a route_key.
 */
export function usePoSelection(assignable: AssignableVendorsMap) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const toggle = useCallback((id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const setSelection = useCallback((ids: string[]) => {
    setSelected(new Set(ids));
  }, []);

  const clear = useCallback(() => setSelected(new Set()), []);

  const selectedIds = useMemo(() => [...selected], [selected]);

  const { sameRoute, sharedOptions } = useMemo(() => {
    const keys = new Set(
      selectedIds.map((id) => assignable[id]?.route_key).filter(Boolean),
    );
    const same = keys.size <= 1;
    // Same route => identical vendor options; take the first selected PO's options.
    const options =
      same && selectedIds.length > 0
        ? (assignable[selectedIds[0]!]?.options ?? [])
        : [];
    return { sameRoute: same, sharedOptions: options };
  }, [selectedIds, assignable]);

  return {
    selected,
    selectedIds,
    count: selected.size,
    isSelected: (id: string) => selected.has(id),
    toggle,
    setSelection,
    clear,
    sameRoute,
    sharedOptions,
  };
}

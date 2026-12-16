'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X, ChevronRight } from 'lucide-react';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';

import { hierarchySearchAction } from '../_lib/server/shipment-actions';
import type { HierarchySearchResult, HierarchyEntityType } from '../_lib/server/hierarchy-search';

const MIN_QUERY_LENGTH = 2;
const DEBOUNCE_MS = 300;

const BADGE_STYLES: Record<HierarchyEntityType, string> = {
  mbl: 'bg-purple-500/20 text-purple-400',
  hbl: 'bg-blue-500/20 text-blue-400',
  container: 'bg-gray-500/20 text-gray-400',
  po: 'bg-green-500/20 text-green-400',
};

const BADGE_LABELS: Record<HierarchyEntityType, string> = {
  mbl: 'MBL',
  hbl: 'HBL',
  container: 'Container',
  po: 'PO',
};

interface GlobalSearchBarProps {
  accountId: string;
  accountSlug: string;
}

export function GlobalSearchBar({ accountId, accountSlug }: GlobalSearchBarProps) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<HierarchySearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  // Platform of the shortcut hint. Defaults to false so the server and the first
  // client render agree (both show "Ctrl+K"); the real platform is detected
  // post-mount to avoid a hydration mismatch.
  const [isMac, setIsMac] = useState(false);

  // Detect the platform after hydration.
  useEffect(() => {
    if (typeof navigator !== 'undefined' && /Mac/.test(navigator.userAgent)) {
      setIsMac(true);
    }
  }, []);

  // Debounced search
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < MIN_QUERY_LENGTH) {
      setResults([]);
      setIsOpen(false);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    const timer = setTimeout(async () => {
      try {
        const data = await hierarchySearchAction({
          query: trimmed,
          accountId,
          accountSlug,
        });
        setResults(data);
        setIsOpen(true);
        setHighlightedIndex(-1);
      } catch {
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [query, accountId, accountSlug]);

  // Cmd+K global shortcut
  useEffect(() => {
    const handleGlobalKeydown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener('keydown', handleGlobalKeydown);
    return () => document.removeEventListener('keydown', handleGlobalKeydown);
  }, []);

  // Click outside to close
  useEffect(() => {
    const handleMousedown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleMousedown);
    return () => document.removeEventListener('mousedown', handleMousedown);
  }, []);

  const navigateToResult = useCallback(
    (result: HierarchySearchResult) => {
      setIsOpen(false);
      setQuery('');
      setResults([]);
      router.push(result.href);
    },
    [router],
  );

  const handleKeydown = useCallback(
    (e: React.KeyboardEvent) => {
      if (!isOpen || results.length === 0) {
        if (e.key === 'Escape') {
          setIsOpen(false);
          setResults([]);
        }
        return;
      }

      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setHighlightedIndex((prev) =>
            prev < results.length - 1 ? prev + 1 : 0,
          );
          break;
        case 'ArrowUp':
          e.preventDefault();
          setHighlightedIndex((prev) =>
            prev > 0 ? prev - 1 : results.length - 1,
          );
          break;
        case 'Enter':
          e.preventDefault();
          if (highlightedIndex >= 0 && highlightedIndex < results.length) {
            navigateToResult(results[highlightedIndex]!);
          }
          break;
        case 'Escape':
          e.preventDefault();
          setIsOpen(false);
          setResults([]);
          break;
      }
    },
    [isOpen, results, highlightedIndex, navigateToResult],
  );

  const handleClear = () => {
    setQuery('');
    setResults([]);
    setIsOpen(false);
    inputRef.current?.focus();
  };

  const showNoResults =
    !isLoading &&
    isOpen &&
    results.length === 0 &&
    query.trim().length >= MIN_QUERY_LENGTH;

  return (
    <div ref={containerRef} className="relative flex-1">
      <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
      <Input
        ref={inputRef}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={handleKeydown}
        onFocus={() => {
          if (results.length > 0) setIsOpen(true);
        }}
        placeholder="Search by PO #, shipment #, MBL #, or container..."
        className="pl-9 pr-20"
        data-test="global-search-input"
      />

      {/* Cmd+K hint or clear button */}
      {query ? (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0"
          onClick={handleClear}
          data-test="global-search-clear"
        >
          <X className="h-3 w-3" />
        </Button>
      ) : (
        <kbd className="text-muted-foreground bg-muted absolute right-2 top-1/2 -translate-y-1/2 rounded border px-1.5 py-0.5 text-[10px] font-mono">
          {isMac ? '\u2318K' : 'Ctrl+K'}
        </kbd>
      )}

      {/* Dropdown */}
      {(isOpen || isLoading) && query.trim().length >= MIN_QUERY_LENGTH && (
        <div
          className="bg-popover border rounded-md shadow-lg mt-1 max-h-80 overflow-y-auto z-50 absolute w-full"
          data-test="global-search-dropdown"
        >
          {isLoading && results.length === 0 ? (
            <div className="flex items-center justify-center py-6">
              <Spinner className="h-5 w-5" />
            </div>
          ) : showNoResults ? (
            <div className="px-4 py-6 text-center">
              <p className="text-sm font-medium">No results found</p>
              <p className="text-muted-foreground mt-1 text-xs">
                Try searching by MBL #, shipment #, container #, or PO #
              </p>
            </div>
          ) : (
            results.map((result, index) => (
              <button
                key={`${result.type}-${result.id}`}
                type="button"
                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors ${
                  index === highlightedIndex ? 'bg-accent' : 'hover:bg-accent/50'
                }`}
                onClick={() => navigateToResult(result)}
                onMouseEnter={() => setHighlightedIndex(index)}
                data-test={`search-result-${result.type}-${result.id}`}
              >
                {/* Entity badge */}
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_STYLES[result.type]}`}
                >
                  {BADGE_LABELS[result.type]}
                </span>

                {/* Label + subtitle */}
                <div className="flex-1 min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {result.label}
                  </span>
                  <span className="text-muted-foreground block truncate text-xs">
                    {result.subtitle}
                  </span>
                </div>

                {/* Chevron */}
                <ChevronRight className="text-muted-foreground h-4 w-4 shrink-0" />
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

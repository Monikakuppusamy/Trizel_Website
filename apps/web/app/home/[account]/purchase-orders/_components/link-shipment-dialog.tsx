'use client';

import { useEffect, useState } from 'react';

import { Loader2 } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@kit/ui/command';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { toast } from '@kit/ui/sonner';
import { useDebounce } from '@kit/ui/use-debounce';

import type { LinkedShipment } from '../_lib/po-schemas';
import { linkShipmentToPo, searchShipmentsForLinkAction } from '../_lib/server/po-actions';

type ShipmentSearchResult = {
  id: string;
  shipment_number: string | null;
  po_number: string;
  status: string;
  eta: string | null;
  destination_location: string | null;
  already_linked: boolean;
};

interface LinkShipmentDialogProps {
  purchaseOrderId: string;
  accountId: string;
  accountSlug: string;
  onLinked: (shipment: LinkedShipment) => void;
}

export function LinkShipmentDialog({
  purchaseOrderId,
  accountId,
  onLinked,
}: LinkShipmentDialogProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<ShipmentSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [linkingId, setLinkingId] = useState<string | null>(null);

  const debouncedSearch = useDebounce(search, 300);

  useEffect(() => {
    if (debouncedSearch.length < 2) {
      setResults([]);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    searchShipmentsForLinkAction({
      accountId,
      query: debouncedSearch,
      excludePoId: purchaseOrderId,
    })
      .then((data) => {
        if (!cancelled) {
          setResults(data ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          toast.error('Failed to search shipments. Please try again.');
          setResults([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, accountId, purchaseOrderId]);

  const handleLink = async (shipment: ShipmentSearchResult) => {
    setLinkingId(shipment.id);
    try {
      const result = await linkShipmentToPo({
        accountId,
        purchaseOrderId,
        shipmentId: shipment.id,
      });

      const newLinkedShipment: LinkedShipment = {
        link_id: result.data.id,
        shipment_id: shipment.id,
        shipment_number: shipment.shipment_number,
        status: shipment.status,
        eta: shipment.eta,
        container_count: 0,
      };

      toast.success('Shipment linked successfully');
      onLinked(newLinkedShipment);

      // Mark as linked in local results so button becomes disabled
      setResults((prev) =>
        prev.map((r) => (r.id === shipment.id ? { ...r, already_linked: true } : r)),
      );
    } catch {
      toast.error('Failed to link shipment. Please try again.');
    } finally {
      setLinkingId(null);
    }
  };

  const handleOpenChange = (value: boolean) => {
    setOpen(value);
    if (!value) {
      setSearch('');
      setResults([]);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" data-test="link-shipment-button">
          Link Shipment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Link Shipment</DialogTitle>
          <DialogDescription>
            Search existing shipments to link to this PO.
          </DialogDescription>
        </DialogHeader>

        <div className="py-2">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Search by shipment number..."
              value={search}
              onValueChange={setSearch}
            />
            {search.length > 0 && search.length < 2 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Type at least 2 characters to search
              </p>
            ) : isLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
            ) : (
              <CommandList>
                <CommandEmpty>
                  {debouncedSearch.length >= 2
                    ? `No shipments found for '${debouncedSearch}'`
                    : 'Search for a shipment above.'}
                </CommandEmpty>
                <CommandGroup>
                  {results.map((shipment) => (
                    <CommandItem
                      key={shipment.id}
                      value={shipment.id}
                      className="flex items-center justify-between"
                      onSelect={() => {
                        // Prevent default Command selection — we use the Link button
                      }}
                    >
                      <span className="flex-1 text-sm">
                        {shipment.shipment_number ?? '—'} — {shipment.po_number} —{' '}
                        {shipment.status}
                      </span>
                      <div className="ml-2 flex items-center gap-2">
                        {shipment.already_linked ? (
                          <Badge variant="secondary">Already linked</Badge>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={linkingId === shipment.id}
                            onClick={(e) => {
                              e.preventDefault();
                              handleLink(shipment);
                            }}
                          >
                            {linkingId === shipment.id ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              'Link to PO'
                            )}
                          </Button>
                        )}
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            )}
          </Command>
        </div>

        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ChevronsUpDown, Users, AlertCircle } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from '@kit/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Spinner } from '@kit/ui/spinner';

interface Customer {
  id: string;
  name: string;
  slug: string;
}

interface AssignCustomersDialogProps {
  isOpen: boolean;
  onClose: () => void;
  rateCardIds: string[];
  rateCardNames?: string[];
  lspAccountId: string;
  onSuccess?: () => void;
}

export function AssignCustomersDialog({
  isOpen,
  onClose,
  rateCardIds,
  rateCardNames = [],
  lspAccountId,
  onSuccess,
}: AssignCustomersDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(true);

  // Load available customers when dialog opens
  useEffect(() => {
    if (isOpen) {
      loadCustomers();
    }
  }, [isOpen, lspAccountId]);

  const loadCustomers = async () => {
    try {
      setIsLoadingCustomers(true);
      // This would call your API to get customers associated with the LSP
      const response = await fetch(`/api/lsp/${lspAccountId}/customers`);
      const data = await response.json();
      setCustomers(data.customers || []);
    } catch (error) {
      console.error('Failed to load customers:', error);
      toast.error('Failed to load customers');
    } finally {
      setIsLoadingCustomers(false);
    }
  };

  const handleAssign = () => {
    if (selectedCustomers.length === 0) {
      toast.error('Please select at least one customer');
      return;
    }

    startTransition(async () => {
      try {
        const { assignRateCardsToCustomersAction } = await import('../_lib/server/lsp-rate-card-actions');
        
        const result = await assignRateCardsToCustomersAction({
          rateCardIds,
          customerIds: selectedCustomers,
          lspAccountId,
        });

        if (result.success) {
          toast.success(
            `Successfully assigned ${result.successCount} rate card(s) to ${selectedCustomers.length} customer(s)`
          );
          
          if (result.errorCount > 0) {
            toast.warning(`${result.errorCount} assignments failed. Check the logs for details.`);
          }
          
          onSuccess?.();
          onClose();
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to assign rate cards');
        }
      } catch (error) {
        console.error('Assignment error:', error);
        console.error('Error details:', {
          error,
          message: error instanceof Error ? error.message : 'Unknown error',
          stack: error instanceof Error ? error.stack : undefined
        });
        toast.error(error instanceof Error ? error.message : 'Failed to assign rate cards to customers');
      }
    });
  };

  const toggleCustomer = (customerId: string) => {
    setSelectedCustomers(prev =>
      prev.includes(customerId)
        ? prev.filter(id => id !== customerId)
        : [...prev, customerId]
    );
  };

  const selectedCustomerNames = customers
    .filter(c => selectedCustomers.includes(c.id))
    .map(c => c.name);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Assign Rate Cards to Customers
          </DialogTitle>
          <DialogDescription>
            Select customers to assign the selected rate card(s) to. Each customer will receive their own copy.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Selected Rate Cards Summary */}
          <div className="rounded-lg border p-3 space-y-2">
            <p className="text-sm font-medium">Selected Rate Cards:</p>
            <div className="flex flex-wrap gap-2">
              {rateCardNames.length > 0 ? (
                rateCardNames.map((name, idx) => (
                  <Badge key={idx} variant="secondary">
                    {name}
                  </Badge>
                ))
              ) : (
                <Badge variant="secondary">
                  {rateCardIds.length} rate card(s) selected
                </Badge>
              )}
            </div>
          </div>

          {/* Customer Selection */}
          <div className="space-y-2">
            <label className="text-sm font-medium">Select Customers</label>
            {isLoadingCustomers ? (
              <div className="flex items-center justify-center py-8">
                <Spinner className="h-6 w-6" />
              </div>
            ) : customers.length === 0 ? (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  No customers found. Customers need to be connected to your LSP account first.
                </AlertDescription>
              </Alert>
            ) : (
              <Popover open={open} onOpenChange={setOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={open}
                    className="w-full justify-between"
                    disabled={isPending}
                  >
                    <span className="truncate">
                      {selectedCustomers.length === 0
                        ? "Select customers..."
                        : `${selectedCustomers.length} customer(s) selected`}
                    </span>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Search customers..." />
                    <CommandEmpty>No customers found.</CommandEmpty>
                    <CommandGroup className="max-h-64 overflow-auto">
                      {customers.map((customer) => (
                        <CommandItem
                          key={customer.id}
                          value={customer.name}
                          onSelect={() => toggleCustomer(customer.id)}
                        >
                          <Check
                            className={cn(
                              "mr-2 h-4 w-4",
                              selectedCustomers.includes(customer.id)
                                ? "opacity-100"
                                : "opacity-0"
                            )}
                          />
                          <div className="flex-1">
                            <p className="font-medium">{customer.name}</p>
                            {customer.slug && !customer.slug.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i) && (
                              <p className="text-xs text-muted-foreground">
                                {customer.slug}
                              </p>
                            )}
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </Command>
                </PopoverContent>
              </Popover>
            )}
          </div>

          {/* Selected Customers Display */}
          {selectedCustomerNames.length > 0 && (
            <div className="rounded-lg bg-muted p-3 space-y-2">
              <p className="text-sm font-medium">Selected Customers:</p>
              <div className="flex flex-wrap gap-2">
                {selectedCustomerNames.map((name, idx) => (
                  <Badge key={idx} variant="default">
                    {name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {/* Assignment Summary */}
          {selectedCustomers.length > 0 && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                This will create {rateCardIds.length * selectedCustomers.length} rate card assignment(s).
                Each customer will receive their own copy that can be independently managed and approved.
              </AlertDescription>
            </Alert>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleAssign}
            disabled={isPending || selectedCustomers.length === 0}
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Assigning...
              </>
            ) : (
              `Assign to ${selectedCustomers.length} Customer(s)`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Also export a trigger button component for convenience
export function AssignCustomersButton({
  rateCardIds,
  rateCardNames,
  lspAccountId,
  disabled = false,
  className,
}: {
  rateCardIds: string[];
  rateCardNames?: string[];
  lspAccountId: string;
  disabled?: boolean;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button
        onClick={() => setIsOpen(true)}
        disabled={disabled || rateCardIds.length === 0}
        className={className}
        variant="outline"
      >
        <Users className="mr-2 h-4 w-4" />
        Assign to Customers
      </Button>
      
      <AssignCustomersDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        rateCardIds={rateCardIds}
        rateCardNames={rateCardNames}
        lspAccountId={lspAccountId}
      />
    </>
  );
}
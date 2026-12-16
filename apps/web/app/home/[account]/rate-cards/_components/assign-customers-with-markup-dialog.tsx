'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Users, AlertCircle, Calculator } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

import { AssignCustomersDialog } from './assign-customers-dialog';
import { ChargeMarkupDialog } from './charge-markup-dialog';

interface Customer {
  id: string;
  name: string;
  slug: string;
}

interface ChargeCode {
  id: string;
  charge_code: string;
  charge_name: string;
  amount: number;
  currency: string;
}

interface RateCard {
  id: string;
  rate_card_name: string;
  partner_relationship_id?: string;
  vendor_relationship_id?: string;
}

interface ChargeMarkup {
  chargeCodeId: string;
  originalAmount: number;
  markupType: 'percentage' | 'fixed' | 'none';
  markupValue: number;
  finalAmount: number;
}

interface AssignCustomersWithMarkupDialogProps {
  isOpen: boolean;
  onClose: () => void;
  rateCards: RateCard[];
  lspAccountId: string;
  onSuccess?: () => void;
}

export function AssignCustomersWithMarkupDialog({
  isOpen,
  onClose,
  rateCards,
  lspAccountId,
  onSuccess,
}: AssignCustomersWithMarkupDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showMarkupDialog, setShowMarkupDialog] = useState(false);
  const [showAssignDialog, setShowAssignDialog] = useState(false);
  const [charges, setCharges] = useState<ChargeCode[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(false);
  
  // Store markup configuration to pass to assignment action
  const [markupConfig, setMarkupConfig] = useState<Map<string, ChargeMarkup> | null>(null);
  const [selectedCustomers, setSelectedCustomers] = useState<string[]>([]);

  // Check if any rate cards are from partners
  const hasPartnerRateCards = rateCards.some(rc => rc.partner_relationship_id);
  const partnerRateCards = rateCards.filter(rc => rc.partner_relationship_id);
  const nonPartnerRateCards = rateCards.filter(rc => !rc.partner_relationship_id);

  useEffect(() => {
    if (isOpen && hasPartnerRateCards) {
      loadDataForMarkup();
    } else if (isOpen) {
      // If no partner cards, just show regular assign dialog
      setShowAssignDialog(true);
    }
  }, [isOpen, hasPartnerRateCards]);

  const loadDataForMarkup = async () => {
    try {
      setIsLoadingData(true);
      
      // Load charges for the first partner rate card (assuming single selection for now)
      if (partnerRateCards.length > 0) {
        const rateCardId = partnerRateCards[0]!.id;
        
        // Fetch charges for the rate card
        const chargesResponse = await fetch(`/api/rate-cards/${rateCardId}/charges`);
        const chargesData = await chargesResponse.json();
        setCharges(chargesData.charges || []);
        
        // Fetch customers
        const customersResponse = await fetch(`/api/lsp/${lspAccountId}/customers`);
        const customersData = await customersResponse.json();
        setCustomers(customersData.customers || []);
      }
      
      // Show markup dialog first for partner cards
      setShowMarkupDialog(true);
    } catch (error) {
      console.error('Failed to load data:', error);
      toast.error('Failed to load rate card data');
      onClose();
    } finally {
      setIsLoadingData(false);
    }
  };

  const handleMarkupConfirm = (
    markups: Map<string, ChargeMarkup>,
    customers: string[]
  ) => {
    setMarkupConfig(markups);
    setSelectedCustomers(customers);
    setShowMarkupDialog(false);
    
    // Now proceed with assignment
    handleAssignWithMarkup(markups, customers);
  };

  const handleAssignWithMarkup = async (
    markups: Map<string, ChargeMarkup>,
    customerIds: string[]
  ) => {
    startTransition(async () => {
      try {
        const { assignRateCardsToCustomersWithMarkupAction } = await import(
          '../_lib/server/lsp-rate-card-actions'
        );
        
        // Convert markup map to array for easier handling
        const chargeMarkups = Array.from(markups.values());
        
        const result = await assignRateCardsToCustomersWithMarkupAction({
          rateCardIds: rateCards.map(rc => rc.id),
          customerIds,
          lspAccountId,
          bulkMarkup: calculateBulkMarkup(chargeMarkups),
          chargeOverrides: markups,
        });

        if (result.success) {
          toast.success(
            `Successfully assigned ${result.successCount} rate card(s) with markup to ${customerIds.length} customer(s)`
          );
          
          if (result.errorCount > 0) {
            toast.warning(`${result.errorCount} assignments failed. Check the logs for details.`);
          }
          
          onSuccess?.();
          onClose();
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to assign rate cards with markup');
        }
      } catch (error) {
        console.error('Assignment with markup error:', error);
        toast.error(
          error instanceof Error 
            ? error.message 
            : 'Failed to assign rate cards with markup'
        );
      }
    });
  };

  const calculateBulkMarkup = (markups: ChargeMarkup[]) => {
    // Check if all markups are the same percentage
    const percentageMarkups = markups.filter(m => m.markupType === 'percentage');
    
    if (percentageMarkups.length === markups.length) {
      const firstValue = percentageMarkups[0]!.markupValue;
      if (percentageMarkups.every(m => m.markupValue === firstValue)) {
        return {
          type: 'percentage' as const,
          value: firstValue,
        };
      }
    }
    
    return undefined;
  };

  if (isLoadingData) {
    return (
      <div className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50 flex items-center justify-center">
        <div className="bg-background rounded-lg p-6 flex flex-col items-center gap-4">
          <Spinner className="h-8 w-8" />
          <p className="text-sm text-muted-foreground">Loading rate card data...</p>
        </div>
      </div>
    );
  }

  // For non-partner rate cards, use regular assignment
  if (!hasPartnerRateCards && showAssignDialog) {
    return (
      <AssignCustomersDialog
        isOpen={showAssignDialog}
        onClose={() => {
          setShowAssignDialog(false);
          onClose();
        }}
        rateCardIds={rateCards.map(rc => rc.id)}
        rateCardNames={rateCards.map(rc => rc.rate_card_name)}
        lspAccountId={lspAccountId}
        onSuccess={onSuccess}
      />
    );
  }

  // For partner rate cards, show markup dialog
  if (showMarkupDialog && partnerRateCards.length > 0) {
    return (
      <ChargeMarkupDialog
        isOpen={showMarkupDialog}
        onClose={() => {
          setShowMarkupDialog(false);
          onClose();
        }}
        rateCardName={partnerRateCards[0]?.rate_card_name ?? ''}
        charges={charges}
        customers={customers}
        onConfirm={handleMarkupConfirm}
      />
    );
  }

  return null;
}

// Enhanced button that detects partner cards and shows appropriate dialog
export function AssignCustomersWithMarkupButton({
  rateCards,
  lspAccountId,
  disabled = false,
  className,
}: {
  rateCards: RateCard[];
  lspAccountId: string;
  disabled?: boolean;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);
  
  const hasPartnerCards = rateCards.some(rc => rc.partner_relationship_id);

  return (
    <>
      <Button
        onClick={() => setIsOpen(true)}
        disabled={disabled || rateCards.length === 0}
        className={className}
        variant="outline"
      >
        {hasPartnerCards ? (
          <>
            <Calculator className="mr-2 h-4 w-4" />
            Assign with Markup
          </>
        ) : (
          <>
            <Users className="mr-2 h-4 w-4" />
            Assign to Customers
          </>
        )}
      </Button>
      
      <AssignCustomersWithMarkupDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        rateCards={rateCards}
        lspAccountId={lspAccountId}
      />
    </>
  );
}
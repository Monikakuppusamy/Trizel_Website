'use client';

import { useState, useTransition } from 'react';
import { Building2, FileText, TrendingUp } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Card, CardContent } from '@kit/ui/card';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { formatCurrency } from '~/lib/utils/format';
import { getSupabaseClient } from '@kit/supabase/client';

interface PartnerRelationship {
  id: string;
  partner_user: {
    id: string;
    name: string;
  };
  markup_percentage: number;
  markup_type: string;
}

interface CreatePartnerInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: {
    id: string;
    invoice_number: string;
    total_amount: number;
    currency_code: string;
  };
  partners: PartnerRelationship[];
  onSuccess?: (newInvoiceId: string) => void;
}

export function CreatePartnerInvoiceDialog({
  open,
  onOpenChange,
  invoice,
  partners,
  onSuccess,
}: CreatePartnerInvoiceDialogProps) {
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string>('');
  const [isPending, startTransition] = useTransition();

  const selectedRelationship = partners.find(
    (rel) => rel.id === selectedRelationshipId
  );

  const calculateMarkup = () => {
    if (!selectedRelationship) return 0;
    
    if (selectedRelationship.markup_type === 'percentage') {
      return invoice.total_amount * selectedRelationship.markup_percentage;
    } else {
      return selectedRelationship.markup_percentage;
    }
  };

  const markedUpAmount = invoice.total_amount + calculateMarkup();

  const handleCreateInvoice = async () => {
    if (!selectedRelationshipId) {
      toast.error('Please select a partner');
      return;
    }

    startTransition(async () => {
      try {
        const supabase = getSupabaseClient();
        
        const { data, error } = await supabase
          .rpc('create_partner_invoice', {
            p_parent_invoice_id: invoice.id,
            p_partner_relationship_id: selectedRelationshipId,
          });

        if (error) throw error;

        toast.success('Partner invoice created successfully');
        onSuccess?.(data);
        onOpenChange(false);
      } catch (error) {
        console.error('Error creating subcontractor invoice:', error);
        toast.error('Failed to create partner invoice');
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Create Partner Invoice
          </DialogTitle>
          <DialogDescription>
            Create a new invoice for a partner based on this invoice
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div>
            <p className="text-sm text-muted-foreground mb-2">Parent Invoice</p>
            <Card>
              <CardContent className="py-3">
                <div className="flex justify-between items-center">
                  <span className="font-medium">{invoice.invoice_number}</span>
                  <span className="text-sm">
                    {formatCurrency(invoice.total_amount, invoice.currency_code)}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>

          <div>
            <label className="text-sm font-medium mb-2 block">
              Select Partner
            </label>
            <Select value={selectedRelationshipId} onValueChange={setSelectedRelationshipId}>
              <SelectTrigger>
                <SelectValue placeholder="Choose a partner" />
              </SelectTrigger>
              <SelectContent>
                {partners.map((rel) => (
                  <SelectItem key={rel.id} value={rel.id}>
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4" />
                      <span>{rel.partner_user.name}</span>
                      <span className="text-xs text-muted-foreground ml-auto">
                        {rel.markup_type === 'percentage'
                          ? `${(rel.markup_percentage * 100).toFixed(0)}%`
                          : formatCurrency(rel.markup_percentage, invoice.currency_code)
                        } markup
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedRelationship && (
            <Card className="bg-muted/50">
              <CardContent className="py-4">
                <h4 className="font-medium text-sm mb-3 flex items-center gap-2">
                  <TrendingUp className="h-4 w-4" />
                  Invoice Preview
                </h4>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Original Amount:</span>
                    <span>{formatCurrency(invoice.total_amount, invoice.currency_code)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Markup Applied:</span>
                    <span className="text-green-600">
                      +{formatCurrency(calculateMarkup(), invoice.currency_code)}
                      <span className="text-xs text-muted-foreground ml-1">
                        ({selectedRelationship.markup_type === 'percentage'
                          ? `${(selectedRelationship.markup_percentage * 100).toFixed(0)}%`
                          : 'fixed'
                        })
                      </span>
                    </span>
                  </div>
                  <div className="border-t pt-2 flex justify-between font-medium">
                    <span>Partner Invoice Total:</span>
                    <span className="text-primary">
                      {formatCurrency(markedUpAmount, invoice.currency_code)}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={handleCreateInvoice}
            disabled={!selectedRelationshipId || isPending}
          >
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Creating...
              </>
            ) : (
              'Create Invoice'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
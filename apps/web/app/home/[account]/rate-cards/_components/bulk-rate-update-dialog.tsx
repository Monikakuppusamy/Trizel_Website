'use client';

import { useState, useTransition, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Edit3, Users, AlertCircle, CheckCircle2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Label } from '@kit/ui/label';
import { Textarea } from '@kit/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

interface BulkRateUpdateDialogProps {
  isOpen: boolean;
  onClose: () => void;
  templateId: string;
  templateName: string;
  lspAccountId: string;
  onSuccess?: () => void;
}

interface ChargeUpdate {
  chargeId: string;
  chargeName: string;
  currentRate: number;
  newRate: number;
  percentageChange: number;
}

interface AffectedCustomer {
  customerId: string;
  customerName: string;
  rateCardId: string;
  currentStatus: string;
}

export function BulkRateUpdateDialog({
  isOpen,
  onClose,
  templateId,
  templateName,
  lspAccountId,
  onSuccess,
}: BulkRateUpdateDialogProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(false);
  const [updateDescription, setUpdateDescription] = useState('');
  const [chargeUpdates, setChargeUpdates] = useState<ChargeUpdate[]>([]);
  const [affectedCustomers, setAffectedCustomers] = useState<AffectedCustomer[]>([]);
  const [step, setStep] = useState<'edit' | 'review' | 'confirm'>('edit');

  // Load affected customers when dialog opens
  useEffect(() => {
    if (isOpen && templateId) {
      loadAffectedCustomers();
    }
  }, [isOpen, templateId]);

  const loadAffectedCustomers = async () => {
    try {
      setIsLoadingCustomers(true);
      // This would call your API to get customers using this template
      const response = await fetch(`/api/rate-card-templates/${templateId}/customers`);
      const data = await response.json();
      setAffectedCustomers(data.customers || []);
    } catch (error) {
      console.error('Failed to load affected customers:', error);
      toast.error('Failed to load affected customers');
    } finally {
      setIsLoadingCustomers(false);
    }
  };

  const handleSubmitUpdate = () => {
    if (!updateDescription.trim()) {
      toast.error('Please provide an update description');
      return;
    }

    if (chargeUpdates.length === 0) {
      toast.error('No rate changes have been made');
      return;
    }

    startTransition(async () => {
      try {
        const { createBulkRateUpdateAction } = await import('../_lib/server/lsp-rate-card-actions') as any;
        
        const result = await createBulkRateUpdateAction({
          templateId,
          lspAccountId,
          updateDescription,
          chargeUpdates: chargeUpdates.map(update => ({
            chargeId: update.chargeId,
            newRate: update.newRate,
          })),
        });

        if (result.success) {
          toast.success(
            `Bulk update created. Approval requests sent to ${result.affectedCustomersCount} customer(s).`
          );
          
          onSuccess?.();
          onClose();
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to create bulk update');
        }
      } catch (error) {
        console.error('Bulk update error:', error);
        toast.error('Failed to create bulk rate update');
      }
    });
  };

  const renderStepContent = () => {
    switch (step) {
      case 'edit':
        return (
          <>
            <div className="space-y-4">
              <div>
                <Label htmlFor="description">Update Description</Label>
                <Textarea
                  id="description"
                  placeholder="Describe the reason for this rate update (e.g., Fuel surcharge adjustment Q2 2025)"
                  value={updateDescription}
                  onChange={(e) => setUpdateDescription(e.target.value)}
                  className="mt-1"
                  rows={3}
                />
              </div>

              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  Rate editing interface would go here. For now, this is a placeholder
                  showing the concept of bulk updates.
                </AlertDescription>
              </Alert>

              {/* Placeholder for rate editing table */}
              <div className="border rounded-lg p-4">
                <p className="text-sm text-muted-foreground">
                  Rate editing table with inline editing capabilities would be displayed here.
                  LSPs could modify base rates, surcharges, and other charges.
                </p>
              </div>
            </div>
          </>
        );

      case 'review':
        return (
          <div className="space-y-4">
            <div>
              <h4 className="font-medium mb-2">Affected Customers</h4>
              {isLoadingCustomers ? (
                <div className="flex items-center justify-center py-4">
                  <Spinner className="h-6 w-6" />
                </div>
              ) : (
                <div className="border rounded-lg">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Customer</TableHead>
                        <TableHead>Rate Card Status</TableHead>
                        <TableHead>Action Required</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {affectedCustomers.map((customer) => (
                        <TableRow key={customer.customerId}>
                          <TableCell>{customer.customerName}</TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                customer.currentStatus === 'approved'
                                  ? 'default'
                                  : 'secondary'
                              }
                            >
                              {customer.currentStatus}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">
                              <CheckCircle2 className="mr-1 h-3 w-3" />
                              Approval Required
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>

            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                {affectedCustomers.length} customer(s) will receive approval requests for this rate update.
                Each customer can independently approve or reject the changes.
              </AlertDescription>
            </Alert>
          </div>
        );

      case 'confirm':
        return (
          <div className="space-y-4">
            <Alert variant="default">
              <CheckCircle2 className="h-4 w-4" />
              <AlertTitle>Ready to Submit</AlertTitle>
              <AlertDescription>
                This bulk update will be sent for approval to all affected customers.
                You&apos;ll be notified as customers respond to the approval requests.
              </AlertDescription>
            </Alert>

            <div className="rounded-lg bg-muted p-4 space-y-2">
              <p className="text-sm">
                <strong>Update Description:</strong> {updateDescription}
              </p>
              <p className="text-sm">
                <strong>Affected Customers:</strong> {affectedCustomers.length}
              </p>
              <p className="text-sm">
                <strong>Rate Changes:</strong> {chargeUpdates.length || 'Multiple'} modifications
              </p>
            </div>
          </div>
        );
    }
  };

  const getStepButtons = () => {
    switch (step) {
      case 'edit':
        return (
          <>
            <Button variant="outline" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button
              onClick={() => setStep('review')}
              disabled={!updateDescription.trim()}
            >
              Review Changes
            </Button>
          </>
        );

      case 'review':
        return (
          <>
            <Button
              variant="outline"
              onClick={() => setStep('edit')}
              disabled={isPending}
            >
              Back
            </Button>
            <Button onClick={() => setStep('confirm')}>
              Continue
            </Button>
          </>
        );

      case 'confirm':
        return (
          <>
            <Button
              variant="outline"
              onClick={() => setStep('review')}
              disabled={isPending}
            >
              Back
            </Button>
            <Button onClick={handleSubmitUpdate} disabled={isPending}>
              {isPending ? (
                <>
                  <Spinner className="mr-2 h-4 w-4" />
                  Submitting...
                </>
              ) : (
                'Submit for Approval'
              )}
            </Button>
          </>
        );
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[700px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Edit3 className="h-5 w-5" />
            Bulk Rate Update
          </DialogTitle>
          <DialogDescription>
            Update rates for all customers using the &quot;{templateName}&quot; rate card template.
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          {/* Step indicator */}
          <div className="flex items-center justify-center space-x-4 mb-6">
            {['edit', 'review', 'confirm'].map((s, idx) => (
              <div
                key={s}
                className={`flex items-center ${
                  idx < 2 ? 'flex-1' : ''
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${
                    step === s
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {idx + 1}
                </div>
                {idx < 2 && (
                  <div
                    className={`flex-1 h-1 mx-2 ${
                      ['review', 'confirm'].includes(step) && idx === 0
                        ? 'bg-primary'
                        : step === 'confirm' && idx === 1
                        ? 'bg-primary'
                        : 'bg-muted'
                    }`}
                  />
                )}
              </div>
            ))}
          </div>

          {renderStepContent()}
        </div>

        <DialogFooter>{getStepButtons()}</DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Export a button component for triggering bulk updates
export function BulkRateUpdateButton({
  templateId,
  templateName,
  lspAccountId,
  disabled = false,
  className,
}: {
  templateId: string;
  templateName: string;
  lspAccountId: string;
  disabled?: boolean;
  className?: string;
}) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <>
      <Button
        onClick={() => setIsOpen(true)}
        disabled={disabled}
        className={className}
        variant="outline"
        size="sm"
      >
        <Edit3 className="mr-2 h-4 w-4" />
        Bulk Update Rates
      </Button>
      
      <BulkRateUpdateDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        templateId={templateId}
        templateName={templateName}
        lspAccountId={lspAccountId}
      />
    </>
  );
}
'use client';

import { useState, useTransition } from 'react';
import { AlertCircle, ArrowRight, Building2, Package } from 'lucide-react';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';

interface VendorRelationship {
  relationship_id: string;
  shipper_id: string;
  shipper_name: string;
  vendor_code: string;
  status: string;
}

interface VendorLSPMergeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  vendorAccountId: string;
  vendorAccountName: string;
  lspAccountId: string;
  lspAccountName: string;
  vendorRelationships: VendorRelationship[];
  rateCardCount: number;
}

export function VendorLSPMergeDialog({
  isOpen,
  onClose,
  vendorAccountId,
  vendorAccountName,
  lspAccountId,
  lspAccountName,
  vendorRelationships,
  rateCardCount,
}: VendorLSPMergeDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const handleMerge = async () => {
    setError(null);
    
    startTransition(async () => {
      try {
        const { mergeVendorToLSPAction } = await import('../_lib/server/lsp-merge-actions');
        
        const result = await mergeVendorToLSPAction({
          vendorAccountId,
          lspAccountId,
        });
        
        if (result.success) {
          toast.success(`Successfully merged ${result.mergedRateCards} rate cards to your LSP account`);
          onClose();
          // Refresh the page to show updated data
          window.location.reload();
        } else {
          setError(result.error || 'Failed to merge accounts');
        }
      } catch (err: any) {
        setError(err.message || 'An unexpected error occurred');
      }
    });
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Merge Vendor Account to LSP</DialogTitle>
          <DialogDescription>
            Transfer your existing vendor rate cards and relationships to your LSP account
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Package className="h-5 w-5 text-muted-foreground" />
                  <CardTitle className="text-base">Vendor Account</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <p className="font-medium">{vendorAccountName}</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {rateCardCount} rate card{rateCardCount !== 1 ? 's' : ''}
                </p>
              </CardContent>
            </Card>

            <div className="flex justify-center">
              <ArrowRight className="h-8 w-8 text-muted-foreground" />
            </div>

            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-primary" />
                  <CardTitle className="text-base">LSP Account</CardTitle>
                </div>
              </CardHeader>
              <CardContent>
                <p className="font-medium">{lspAccountName}</p>
                <Badge variant="secondary" className="mt-1">Primary</Badge>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4">
            <div>
              <h4 className="font-medium mb-2">What will happen:</h4>
              <ul className="list-disc list-inside space-y-1 text-sm text-muted-foreground">
                <li>All {rateCardCount} rate cards will be transferred to your LSP account</li>
                <li>Vendor relationships with shippers will be updated</li>
                <li>Your vendor account will remain but without rate cards</li>
                <li>This action cannot be undone</li>
              </ul>
            </div>

            {vendorRelationships.length > 0 && (
              <div>
                <h4 className="font-medium mb-2">Affected Shipper Relationships:</h4>
                <div className="space-y-2">
                  {vendorRelationships.map((rel) => (
                    <div
                      key={rel.relationship_id}
                      className="flex items-center justify-between p-2 bg-muted/50 rounded"
                    >
                      <div>
                        <p className="font-medium text-sm">{rel.shipper_name}</p>
                        <p className="text-xs text-muted-foreground">
                          Vendor Code: {rel.vendor_code}
                        </p>
                      </div>
                      <Badge variant={rel.status === 'active' ? 'default' : 'secondary'}>
                        {rel.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleMerge} disabled={isPending}>
            {isPending ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Merging...
              </>
            ) : (
              <>Merge to LSP Account</>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
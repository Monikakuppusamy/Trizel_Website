'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { ArrowRight, Info, Package2 } from 'lucide-react';
import { Badge } from '@kit/ui/badge';

import { mergeVendorRateCardsAction } from '../_lib/server/merge-vendor-rate-cards-action';

interface VendorRateCardInfo {
  vendor_account_id: string;
  vendor_name: string;
  rate_card_count: number;
  shipper_names: string[];
}

interface MergeVendorRateCardsProps {
  lspAccountId: string;
  vendorInfo: VendorRateCardInfo | null;
}

export function MergeVendorRateCards({ lspAccountId, vendorInfo }: MergeVendorRateCardsProps) {
  const [loading, setLoading] = useState(false);
  const [merged, setMerged] = useState(false);
  const router = useRouter();

  if (!vendorInfo || vendorInfo.rate_card_count === 0) {
    return null;
  }

  const handleMerge = async () => {
    setLoading(true);

    try {
      const result = await mergeVendorRateCardsAction({
        vendorAccountId: vendorInfo.vendor_account_id,
        lspAccountId,
      });

      if (result.error) {
        toast.error(result.message || 'Failed to merge rate cards');
        setLoading(false);
        return;
      }

      toast.success(`Successfully merged ${result.mergedCount} rate cards to your LSP account!`);
      setMerged(true);
      
      // Refresh the page to show the merged rate cards
      setTimeout(() => {
        router.refresh();
      }, 1500);
    } catch (error) {
      console.error('Error merging rate cards:', error);
      toast.error('An unexpected error occurred');
      setLoading(false);
    }
  };

  if (merged) {
    return (
      <Alert className="mb-6 border-green-200 bg-green-50/50 dark:border-green-800 dark:bg-green-950/30">
        <Package2 className="h-4 w-4" />
        <AlertDescription>
          <strong>Rate cards merged successfully!</strong> Your vendor rate cards are now available in your LSP account.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Card className="mb-6 border-2 border-blue-200 dark:border-blue-800">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Package2 className="h-5 w-5" />
          Import Rate Cards from Vendor Account
        </CardTitle>
        <CardDescription>
          We found rate cards from your vendor account that can be transferred to your LSP account
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert className="border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/30">
          <Info className="h-4 w-4" />
          <AlertDescription>
            <strong>Vendor Account:</strong> {vendorInfo.vendor_name}
            <br />
            <strong>Available Rate Cards:</strong> {vendorInfo.rate_card_count}
            <br />
            <strong>From Shippers:</strong> {vendorInfo.shipper_names.join(', ')}
          </AlertDescription>
        </Alert>

        <div className="bg-muted rounded-lg p-4 space-y-2">
          <h4 className="text-sm font-medium mb-2">What will happen:</h4>
          <ul className="text-sm text-muted-foreground space-y-1">
            <li>• Your vendor rate cards will be copied to this LSP account</li>
            <li>• Original rate cards remain with the shipper for vendor use</li>
            <li>• You can manage these rate cards independently as an LSP</li>
            <li>• All versions and history will be preserved</li>
          </ul>
        </div>

        <div className="flex justify-end gap-3">
          <Button
            variant="outline"
            onClick={() => router.refresh()}
            disabled={loading}
          >
            Skip for Now
          </Button>
          <Button
            onClick={handleMerge}
            disabled={loading}
            className="min-w-[150px]"
          >
            {loading ? (
              <>
                <Spinner className="mr-2 h-4 w-4" />
                Merging...
              </>
            ) : (
              <>
                Merge Rate Cards
                <ArrowRight className="ml-2 h-4 w-4" />
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
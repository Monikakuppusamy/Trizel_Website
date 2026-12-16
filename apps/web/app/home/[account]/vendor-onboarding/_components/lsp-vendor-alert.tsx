'use client';

import { useEffect, useState } from 'react';
import { Building2, Link } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Skeleton } from '@kit/ui/skeleton';
import { getSupabaseClient } from '@kit/supabase/client';

interface LspVendorAlertProps {
  vendorRelationshipId: string;
}

interface LspAccountInfo {
  lsp_account_id: string;
  lsp_account_name: string;
  lsp_account_slug: string;
  has_lsp_profile: boolean;
}

export function LspVendorAlert({ vendorRelationshipId }: LspVendorAlertProps) {
  const [lspInfo, setLspInfo] = useState<LspAccountInfo | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkLspAccount() {
      try {
        const client = getSupabaseClient();
        
        // Check if vendor has linked LSP account
        const { data: shouldShow, error: checkError } = await client.rpc(
          'vendor_should_show_lsp_profile',
          { p_vendor_relationship_id: vendorRelationshipId }
        );

        if (checkError || !shouldShow) {
          setLoading(false);
          return;
        }

        // Get LSP account info
        const { data, error: infoError } = await client.rpc(
          'get_vendor_lsp_account_info',
          { p_vendor_relationship_id: vendorRelationshipId }
        );

        if (!infoError && data && data.length > 0) {
          setLspInfo(data[0] as unknown as LspAccountInfo);
        }
      } catch (err) {
        console.error('Error checking LSP account:', err);
      } finally {
        setLoading(false);
      }
    }

    checkLspAccount();
  }, [vendorRelationshipId]);

  if (loading) {
    return (
      <div className="mb-6">
        <Skeleton className="h-20 w-full" />
      </div>
    );
  }

  if (!lspInfo) {
    return null;
  }

  return (
    <Alert className="mb-6 border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950">
      <Building2 className="h-4 w-4" />
      <AlertTitle>LSP Account Detected</AlertTitle>
      <AlertDescription className="space-y-2">
        <p>
          We&apos;ve detected that you already have an LSP account: <strong>{lspInfo.lsp_account_name}</strong>
        </p>
        {lspInfo.has_lsp_profile ? (
          <p className="text-sm">
            Your LSP profile information will be automatically linked to this vendor relationship.
            The shipper will be able to see your LSP capabilities and services.
          </p>
        ) : (
          <p className="text-sm">
            Complete your vendor profile below. Once approved, your LSP account will be linked
            for easy access by the shipper.
          </p>
        )}
        {lspInfo.has_lsp_profile && (
          <div className="pt-2">
            <Button variant="outline" size="sm" asChild>
              <a href={`/home/${lspInfo.lsp_account_slug}`} target="_blank" rel="noopener noreferrer">
                <Link className="mr-2 h-4 w-4" />
                View Your LSP Profile
              </a>
            </Button>
          </div>
        )}
      </AlertDescription>
    </Alert>
  );
}
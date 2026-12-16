'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, Building2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Skeleton } from '@kit/ui/skeleton';
import { getSupabaseClient } from '@kit/supabase/client';

interface VendorLspProfileLinkProps {
  vendorRelationshipId: string;
}

interface LspAccountInfo {
  lsp_account_id: string;
  lsp_account_name: string;
  lsp_account_slug: string;
  has_lsp_profile: boolean;
}

export function VendorLspProfileLink({ vendorRelationshipId }: VendorLspProfileLinkProps) {
  const [lspInfo, setLspInfo] = useState<LspAccountInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchLspInfo() {
      try {
        const client = getSupabaseClient();
        
        // First check if vendor has linked LSP account
        const { data: shouldShow, error: checkError } = await client.rpc(
          'vendor_should_show_lsp_profile',
          { p_vendor_relationship_id: vendorRelationshipId }
        );

        if (checkError) throw checkError;
        
        if (!shouldShow) {
          setLoading(false);
          return;
        }

        // Get LSP account info
        const { data, error: infoError } = await client.rpc(
          'get_vendor_lsp_account_info',
          { p_vendor_relationship_id: vendorRelationshipId }
        );

        if (infoError) throw infoError;
        
        if (data && data.length > 0) {
          setLspInfo(data[0] as unknown as LspAccountInfo);
        }
      } catch (err) {
        console.error('Error fetching LSP info:', err);
        setError('Failed to load LSP profile information');
      } finally {
        setLoading(false);
      }
    }

    fetchLspInfo();
  }, [vendorRelationshipId]);

  if (loading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (!lspInfo) {
    return null;
  }

  return (
    <div className="space-y-4">
      <Alert className="border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950">
        <Building2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        <AlertDescription className="text-blue-900 dark:text-blue-100">
          This vendor is also a registered LSP: <strong>{lspInfo.lsp_account_name}</strong>
        </AlertDescription>
      </Alert>
      
      {lspInfo.has_lsp_profile && (
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/home/${lspInfo.lsp_account_slug}`} target="_blank">
              <ExternalLink className="mr-2 h-4 w-4" />
              View LSP Profile
            </Link>
          </Button>
        </div>
      )}
    </div>
  );
}
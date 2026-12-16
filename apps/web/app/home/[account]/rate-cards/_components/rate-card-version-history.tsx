'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { GitBranch, FileText, Clock, User, XCircle } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Skeleton } from '@kit/ui/skeleton';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface RateCardVersion {
  id: string;
  rate_card_id: string;
  rate_card_name: string;
  version_number: number;
  parent_rate_card_id: string | null;
  is_latest_version: boolean;
  approval_status: string;
  created_at: string;
  versioned_at: string | null;
  version_notes: string | null;
  created_by: string;
  created_by_email: string;
  original_rate_card_name: string;
}

interface RateCardVersionHistoryProps {
  rateCardId: string;
  accountSlug: string;
}

export function RateCardVersionHistory({ rateCardId, accountSlug }: RateCardVersionHistoryProps) {
  const client = useSupabase();
  const [versions, setVersions] = useState<RateCardVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchVersionHistory() {
      try {
        
        // Get the current rate card to find its parent
        const { data: currentCard, error: cardError } = await client
          .from('rate_cards')
          .select('parent_rate_card_id, id')
          .eq('id', rateCardId)
          .single();
          
        if (cardError) throw cardError;
        
        // Find the root parent ID
        const rootId = currentCard.parent_rate_card_id || currentCard.id;
        
        // Get all versions
        const { data, error } = await (client
          .from('rate_card_version_history' as any) as any)
          .select('*')
          .or(`id.eq.${rootId},parent_rate_card_id.eq.${rootId}`)
          .order('version_number', { ascending: false });

        if (error) throw error;

        setVersions((data || []) as any);
      } catch (err) {
        console.error('Error fetching version history:', err);
        setError('Failed to load version history');
      } finally {
        setLoading(false);
      }
    }
    
    fetchVersionHistory();
  }, [rateCardId, client]);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Version History</CardTitle>
          <CardDescription>Loading version history...</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error || !versions.length) {
    return null;
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';
    // Pin to UTC so the rendered value is timezone-stable (avoids a server/client
    // hydration mismatch for overseas viewers and keeps version timestamps
    // consistent regardless of where they're viewed).
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    });
  };

  const getStatusBadge = (status: string) => {
    if (status === 'rejected') {
      return (
        <Badge variant="destructive" className="gap-1">
          <XCircle className="h-3 w-3" />
          Rejected
        </Badge>
      );
    }
    const variants: Record<string, any> = {
      draft: { variant: 'secondary', label: 'Draft' },
      submitted: { variant: 'default', label: 'Submitted' },
      approved: { variant: 'success', label: 'Approved' },
    };

    const config = variants[status] || { variant: 'outline', label: status };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <GitBranch className="h-5 w-5" />
          Version History
        </CardTitle>
        <CardDescription>
          Track all versions and changes to this rate card
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {versions.map((version, index) => {
            const isCurrent = version.id === rateCardId;
            
            return (
              <div
                key={version.id}
                className={`flex items-start gap-4 p-4 rounded-lg border ${
                  isCurrent ? 'bg-muted/50 border-primary' : 'border-border'
                }`}
              >
                <div className="flex-shrink-0">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    version.is_latest_version ? 'bg-primary text-primary-foreground' : 'bg-muted'
                  }`}>
                    <FileText className="h-5 w-5" />
                  </div>
                </div>
                
                <div className="flex-1 space-y-2">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Link
                          href={`/home/${accountSlug}/rate-cards/${version.id}`}
                          className="font-medium text-primary hover:underline"
                        >
                          {version.rate_card_name}
                        </Link>
                        {isCurrent && (
                          <Badge variant="outline" className="text-xs">
                            Current
                          </Badge>
                        )}
                        {version.is_latest_version && (
                          <Badge variant="default" className="text-xs">
                            Latest
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-sm text-muted-foreground mt-1">
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {formatDate(version.created_at)}
                        </span>
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {version.created_by_email}
                        </span>
                      </div>
                      {version.version_notes && (
                        <p className="text-sm mt-2 text-muted-foreground">
                          {version.version_notes}
                        </p>
                      )}
                    </div>
                    
                    <div className="flex items-center gap-2">
                      {getStatusBadge(version.approval_status)}
                      {!isCurrent && (
                        <Link href={`/home/${accountSlug}/rate-cards/${version.id}`}>
                          <Button variant="ghost" size="sm">
                            View
                          </Button>
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
import Link from 'next/link';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { 
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Eye, Edit, CheckCircle, Clock, XCircle, FileText, Plus, AlertTriangle } from 'lucide-react';

import { getRateCards } from '../_lib/server/rate-card-actions';
import { RateCardStatusBadge } from './rate-card-status-badge';
import { RateCardApprovalBadge } from './rate-card-approval-badge';

interface RateCardListProps {
  accountId: string;
  accountSlug: string;
  searchParams: Record<string, string | undefined>;
}

export async function RateCardList({
  accountId,
  accountSlug,
  searchParams
}: RateCardListProps) {
  const filters = {
    search: searchParams.search,
    status: searchParams.status,
    customer: searchParams.customer,
    service_type_id: searchParams.service_type,
    currency_id: searchParams.currency,
    date_from: searchParams.date_from,
    date_to: searchParams.date_to,
    page: searchParams.page ? parseInt(searchParams.page) : 1,
    page_size: 25
  };

  let rate_cards: Awaited<ReturnType<typeof getRateCards>>['rate_cards'];
  let total_count: number;

  try {
    const result = await getRateCards(accountId, filters as any);
    rate_cards = result.rate_cards;
    total_count = result.total_count;
  } catch {
    // Error loading rate cards
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rate Cards</CardTitle>
          <CardDescription>Error loading rate cards</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <AlertTriangle className="mx-auto h-12 w-12 text-red-500 mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">
              Unable to load rate cards
            </h3>
            <p className="text-sm text-muted-foreground mb-6">
              There was an error loading the rate cards. Please try again.
            </p>
            <Button
              onClick={() => window.location.reload()}
              variant="outline"
            >
              Try Again
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (rate_cards.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rate Cards</CardTitle>
          <CardDescription>
            No rate cards found {Object.values(searchParams).some(v => v) ? 'matching your filters' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">
              {Object.values(searchParams).some(v => v) ? 'No rate cards match your filters' : 'No rate cards yet'}
            </h3>
            <p className="text-sm text-muted-foreground mb-6">
              {Object.values(searchParams).some(v => v)
                ? 'Try adjusting your search criteria or filters to find rate cards.'
                : 'Get started by creating your first rate card or importing from Excel.'
              }
            </p>
            {!Object.values(searchParams).some(v => v) && (
              <div className="flex gap-2 justify-center">
                <Link href={`/home/${accountSlug}/rate-cards/new`}>
                  <Button>
                    <Plus className="mr-2 h-4 w-4" />
                    Create Rate Card
                  </Button>
                </Link>
                <Link href={`/home/${accountSlug}/rate-cards?tab=import`}>
                  <Button variant="outline">
                    <FileText className="mr-2 h-4 w-4" />
                    Import from Excel
                  </Button>
                </Link>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rate Cards</CardTitle>
        <CardDescription>
          Showing {rate_cards.length} of {total_count.toLocaleString()} rate cards
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rate Card ID</TableHead>
                <TableHead>Lane Pairs</TableHead>
                <TableHead>Currency</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rate_cards.map((rateCard) => (
                <TableRow key={rateCard.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}
                      className="text-primary hover:underline"
                    >
                      {rateCard.rate_card_id}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="font-medium">
                        {rateCard.lane_pairs_count || 0}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        lane{rateCard.lane_pairs_count !== 1 ? 's' : ''}
                      </span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {(rateCard as any).currency?.currency_code || 'N/A'}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col gap-1">
                      <RateCardApprovalBadge
                        approvalStatus={(rateCard as any).approval_status}
                        approvalMetadata={(rateCard as any).approval_metadata as { needs_review?: boolean; needs_review_reason?: string; flagged_at?: string } | null}
                      />
                      <RateCardStatusBadge rateCard={rateCard as any} />
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="text-sm text-muted-foreground">
                      {formatDate(rateCard.created_at)}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}>
                        <Button variant="ghost" size="sm" title="View Details">
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Link>
                      <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}/edit`}>
                        <Button variant="ghost" size="sm" title="Edit Rate Card">
                          <Edit className="h-4 w-4" />
                        </Button>
                      </Link>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  const day = date.getDate().toString().padStart(2, '0');
  const month = (date.getMonth() + 1).toString().padStart(2, '0');
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

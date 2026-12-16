'use client';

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
import { 
  Eye, 
  CheckCircle, 
  Clock, 
  XCircle, 
  FileText, 
  Building2,
  Globe,
  Package,
  Calendar
} from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { format } from 'date-fns';
import { isEffectiveToExpired } from '~/lib/utils/date-format';

type RateCard = {
  id: string;
  rate_card_id: string;
  rate_card_name: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean | null;
  base_currency: string | null;
  approval_status: string | null;
  lsp_account_id: string;
  lsp_name: string;
  lsp_slug: string | null;
  assigned_at: string | null;
  lane_pairs_count: number;
};

type MyRateCardsTableViewProps = {
  rateCards: RateCard[];
  accountSlug: string;
};

export function MyRateCardsTableView({ rateCards, accountSlug }: MyRateCardsTableViewProps) {
  const getStatusBadge = (rateCard: RateCard) => {
    const now = new Date();
    
    // Check if expired — effective_to is a whole calendar day, so the card
    // stays valid through 23:59:59 of that day, not from its 00:00 start.
    if (rateCard.effective_to && isEffectiveToExpired(rateCard.effective_to)) {
      return (
        <Badge variant="destructive">
          <XCircle className="mr-1 h-3 w-3" />
          Expired
        </Badge>
      );
    }

    // Check if active (approved and effective)
    if (
      rateCard.approval_status === 'approved' &&
      rateCard.effective_from &&
      new Date(rateCard.effective_from) <= now &&
      (!rateCard.effective_to || !isEffectiveToExpired(rateCard.effective_to))
    ) {
      return (
        <Badge variant="default" className="bg-green-600 hover:bg-green-700">
          <CheckCircle className="mr-1 h-3 w-3" />
          Active
        </Badge>
      );
    }
    
    // Check if future
    if (rateCard.effective_from && new Date(rateCard.effective_from) > now) {
      return (
        <Badge variant="secondary" className="bg-blue-100 text-blue-800 hover:bg-blue-200">
          <Clock className="mr-1 h-3 w-3" />
          Future
        </Badge>
      );
    }
    
    // Default to pending
    return (
      <Badge variant="secondary" className="bg-yellow-100 text-yellow-800 hover:bg-yellow-200">
        <Clock className="mr-1 h-3 w-3" />
        Pending
      </Badge>
    );
  };

  const getApprovalBadge = (approvalStatus: string | null) => {
    switch (approvalStatus) {
      case 'approved':
        return <Badge variant="default">Approved</Badge>;
      case 'submitted':
      case 'pending':
        return <Badge variant="outline">In Review</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      case 'draft':
        return <Badge variant="secondary">Draft</Badge>;
      default:
        return <Badge variant="secondary">Unknown</Badge>;
    }
  };

  if (rateCards.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12">
          <Package className="h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-lg font-medium text-muted-foreground">No Rate Cards Found</p>
          <p className="text-sm text-muted-foreground mt-2">
            Try adjusting your filters or search criteria.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Assigned Rate Cards</CardTitle>
        <CardDescription>
          Showing {rateCards.length} rate card{rateCards.length !== 1 ? 's' : ''} assigned to your account
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <TooltipProvider>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rate Card</TableHead>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Lane Pairs</TableHead>
                  <TableHead>Currency</TableHead>
                  <TableHead>Effective Period</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Approval</TableHead>
                  <TableHead>Assigned</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rateCards.map((rateCard) => (
                  <TableRow key={rateCard.id}>
                    <TableCell>
                      <div className="flex flex-col">
                        <div className="font-medium">
                          {rateCard.rate_card_name || `Rate Card ${rateCard.rate_card_id}`}
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {rateCard.rate_card_id}
                        </span>
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                        <div className="flex flex-col">
                          <span className="font-medium">{rateCard.lsp_name}</span>
                          {rateCard.lsp_slug && (
                            <span className="text-xs text-muted-foreground">
                              @{rateCard.lsp_slug}
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Package className="h-4 w-4 text-muted-foreground" />
                        <span className="font-medium">
                          {rateCard.lane_pairs_count}
                        </span>
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Globe className="h-3 w-3 text-muted-foreground" />
                        <Badge variant="outline">
                          {rateCard.base_currency || 'AUD'}
                        </Badge>
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex flex-col text-sm">
                        <span>
                          {rateCard.effective_from 
                            ? format(new Date(rateCard.effective_from), 'MMM d, yyyy')
                            : 'Not specified'
                          }
                        </span>
                        {rateCard.effective_to && (
                          <span className="text-muted-foreground">
                            to {format(new Date(rateCard.effective_to), 'MMM d, yyyy')}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    
                    <TableCell>
                      {getStatusBadge(rateCard)}
                    </TableCell>
                    
                    <TableCell>
                      {getApprovalBadge(rateCard.approval_status)}
                    </TableCell>
                    
                    <TableCell>
                      <div className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Calendar className="h-3 w-3" />
                        <span>
                          {rateCard.assigned_at 
                            ? format(new Date(rateCard.assigned_at), 'MMM d, yyyy')
                            : 'N/A'
                          }
                        </span>
                      </div>
                    </TableCell>
                    
                    <TableCell className="text-right">
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Link 
                            href={`/home/${rateCard.lsp_slug}/rate-cards/${rateCard.rate_card_id}`}
                          >
                            <Button variant="ghost" size="sm">
                              <Eye className="h-4 w-4" />
                            </Button>
                          </Link>
                        </TooltipTrigger>
                        <TooltipContent>View Details</TooltipContent>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TooltipProvider>
        </div>
      </CardContent>
    </Card>
  );
}
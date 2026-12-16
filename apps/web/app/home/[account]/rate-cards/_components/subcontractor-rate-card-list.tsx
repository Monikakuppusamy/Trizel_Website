'use client';

import Link from 'next/link';
import { MoreHorizontal, Edit, Eye, Trash2, Send, FileText } from 'lucide-react';
import { use, useState, useTransition } from 'react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { If } from '@kit/ui/if';
import { toast } from '@kit/ui/sonner';

import { RateCardStatusBadge } from './rate-card-status-badge';
import { DeleteRateCardDialog } from './delete-rate-card-dialog';
import { SubmitForApprovalDialog } from './submit-for-approval-dialog';
import { formatCurrency } from '~/lib/utils/format';
import { 
  submitRateCardForApproval, 
  deleteSubcontractorRateCard 
} from '../_lib/server/subcontractor-rate-card-server-actions';

interface SubcontractorRateCardListProps {
  accountId: string;
  accountSlug: string;
  filters: any;
  userEmail: string;
  subcontractorAccountId: string;
  rateCardsPromise: Promise<RateCard[]>;
}

interface RateCard {
  id: string;
  rate_card_id: string;
  rate_card_name: string;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  approval_status: string;
  base_currency: string;
  created_at: string;
  lane_pairs_count?: Array<{ count: number }>;
  total_value?: Array<{ sum: number }>;
}

export function SubcontractorRateCardList({ 
  accountId, 
  accountSlug,
  filters,
  userEmail,
  subcontractorAccountId,
  rateCardsPromise
}: SubcontractorRateCardListProps) {
  const rateCards = use(rateCardsPromise);
  const [isPending, startTransition] = useTransition();
  const [selectedRateCard, setSelectedRateCard] = useState<RateCard | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);

  const handleDelete = async (rateCard: RateCard) => {
    setSelectedRateCard(rateCard);
    setShowDeleteDialog(true);
  };

  const handleSubmitForApproval = async (rateCard: RateCard) => {
    setSelectedRateCard(rateCard);
    setShowSubmitDialog(true);
  };

  const onDeleteConfirm = async () => {
    if (!selectedRateCard) return;
    
    startTransition(async () => {
      try {
        await deleteSubcontractorRateCard({ rateCardId: selectedRateCard.id, subcontractorAccountId });
        toast.success('Rate card deleted successfully');
        // Reload the page to refresh the data
        window.location.reload();
      } catch (error) {
        toast.error('Failed to delete rate card');
        console.error('Delete error:', error);
      } finally {
        setShowDeleteDialog(false);
        setSelectedRateCard(null);
      }
    });
  };

  const onSubmitConfirm = async (message?: string) => {
    if (!selectedRateCard) return;
    
    startTransition(async () => {
      try {
        await submitRateCardForApproval({ rateCardId: selectedRateCard.id, subcontractorAccountId });
        toast.success('Rate card submitted for approval');
        // Reload the page to refresh the data
        window.location.reload();
      } catch (error) {
        toast.error('Failed to submit rate card for approval');
        console.error('Submit error:', error);
      } finally {
        setShowSubmitDialog(false);
        setSelectedRateCard(null);
      }
    });
  };

  // Calculate derived values
  const processedRateCards = rateCards.map((rc) => ({
    ...rc,
    lane_count: rc.lane_pairs_count?.[0]?.count || 0,
    total_charges: rc.total_value?.[0]?.sum || 0
  }));

  if (processedRateCards.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-muted-foreground mb-4">No rate cards found</p>
        <Link href={`/home/${accountSlug}/rate-cards/new`}>
          <Button>Create Your First Rate Card</Button>
        </Link>
      </div>
    );
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Rate Card ID</TableHead>
            <TableHead>Name</TableHead>
            <TableHead>Effective Period</TableHead>
            <TableHead>Lanes</TableHead>
            <TableHead>Total Value</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {processedRateCards.map((rateCard) => (
            <TableRow key={rateCard.id}>
              <TableCell>
                <code className="text-sm">{rateCard.rate_card_id}</code>
              </TableCell>
              <TableCell>
                <div>
                  <Link 
                    href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}
                    className="font-medium hover:underline"
                  >
                    {rateCard.rate_card_name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    Created {new Date(rateCard.created_at).toLocaleDateString()}
                  </p>
                </div>
              </TableCell>
              <TableCell>
                <div className="text-sm">
                  <p>{new Date(rateCard.effective_from).toLocaleDateString()}</p>
                  <p className="text-muted-foreground">
                    {rateCard.effective_to 
                      ? `to ${new Date(rateCard.effective_to).toLocaleDateString()}`
                      : 'No end date'
                    }
                  </p>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="secondary">
                  {rateCard.lane_count || 0} lanes
                </Badge>
              </TableCell>
              <TableCell>
                {formatCurrency(rateCard.total_charges || 0, rateCard.base_currency)}
              </TableCell>
              <TableCell>
                <RateCardStatusBadge {...{ status: rateCard.approval_status } as any} />
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" disabled={isPending}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Actions</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem asChild>
                      <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}>
                        <Eye className="mr-2 h-4 w-4" />
                        View Details
                      </Link>
                    </DropdownMenuItem>
                    
                    <If condition={rateCard.approval_status === 'draft'}>
                      <DropdownMenuItem asChild>
                        <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}/edit`}>
                          <Edit className="mr-2 h-4 w-4" />
                          Edit
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleSubmitForApproval(rateCard)}>
                        <Send className="mr-2 h-4 w-4" />
                        Submit for Approval
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem 
                        className="text-destructive"
                        onClick={() => handleDelete(rateCard)}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </If>
                    
                    <If condition={rateCard.approval_status === 'approved'}>
                      <DropdownMenuItem asChild>
                        <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}/version`}>
                          <FileText className="mr-2 h-4 w-4" />
                          Create New Version
                        </Link>
                      </DropdownMenuItem>
                    </If>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <If condition={showDeleteDialog && selectedRateCard !== null}>
        <DeleteRateCardDialog
          {...{
            open: showDeleteDialog,
            onOpenChange: setShowDeleteDialog,
            onConfirm: onDeleteConfirm,
            rateCardName: selectedRateCard?.rate_card_name || '',
          } as any}
        />
      </If>

      <If condition={showSubmitDialog && selectedRateCard !== null}>
        <SubmitForApprovalDialog
          {...{
            open: showSubmitDialog,
            onOpenChange: setShowSubmitDialog,
            onConfirm: onSubmitConfirm,
            rateCardName: selectedRateCard?.rate_card_name || '',
          } as any}
        />
      </If>
    </>
  );
}
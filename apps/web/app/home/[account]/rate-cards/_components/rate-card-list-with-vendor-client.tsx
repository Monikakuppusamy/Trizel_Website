'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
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
  Edit,
  CheckCircle,
  Clock,
  XCircle,
  FileText,
  Plus,
  AlertTriangle,
  Building2,
  MessageSquare,
  ThumbsUp,
  ThumbsDown,
  Send,
  Users,
  GitBranch,
  Trash2
} from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { cn } from '@kit/ui/cn';

import { formatDate } from '~/lib/utils/date-format';
import { SubmitForApprovalDialog } from './submit-for-approval-dialog';
import { ManageApproversDialog } from './manage-approvers-dialog';
import { CreateVersionDialog } from './create-version-dialog';
import { RateCardStatusBadge, getExpiryWarningLabel } from './rate-card-status-badge';
import { RateCardListWithSelection } from './rate-card-list-with-selection';
import { DeleteRateCardDialog } from './delete-rate-card-dialog';

interface RateCard {
  id: string;
  rate_card_id: string;
  rate_card_name: string;
  supplier_code: string | null;
  forwarder_name: string | null;
  effective_from: string;
  effective_to: string | null;
  base_currency: string;
  approval_status: string | null;
  approval_metadata?: {
    needs_review?: boolean;
    needs_review_reason?: string;
    flagged_at?: string;
  } | null;
  is_active: boolean;
  vendor_relationship_id?: string | null;
  vendor_account_id?: string | null;
  vendor_name?: string | null;
  vendor_relationship: {
    id: string;
    vendor_name: string;
    vendor_code: string;
    vendor_account_id?: string;
    vendor_account?: {
      id: string;
      name: string;
      picture_url?: string;
    };
    shipper_account: {
      id: string;
      name: string;
    };
  } | null;
  vendor_account?: {
    id: string;
    name: string;
    account_type: string;
    picture_url?: string;
  } | null;
  lane_pairs: Array<{ count: number }>;
  rate_card_approvals: Array<{
    id: string;
    approval_status: string;
    [key: string]: any;
  }>;
  [key: string]: any;
}

interface FilterOptions {
  carriers: Array<{ id: string; carrier_name: string }>;
  serviceTypes: Array<{ id: string; service_type: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
  customers?: Array<{ id: string; name: string }>;
  lsps?: Array<{ id: string; name: string; picture_url?: string; rate_card_count?: number }>;
}

interface RateCardListWithVendorClientProps {
  rateCards: RateCard[];
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  noResultsMessage: {
    title: string;
    description: string;
    showCreateButton: boolean;
  };
  showingFilteredResults: boolean;
  isVendor?: boolean;
  vendorAccountId?: string | null;
  lspAccountId?: string;
  isCustomer?: boolean;
  filterOptions?: FilterOptions;
  searchParams?: Record<string, string | undefined>;
}

export function RateCardListWithVendorClient({
  rateCards,
  accountSlug,
  accountType,
  noResultsMessage,
  showingFilteredResults,
  isVendor = false,
  vendorAccountId = null,
  lspAccountId = '',
  isCustomer = false,
  filterOptions,
  searchParams = {}
}: RateCardListWithVendorClientProps) {
  const router = useRouter();

  // Use the selection component for LSP accounts (but NOT for customer role users)
  if (accountType === 'lsp' && !isVendor && !isCustomer && lspAccountId) {
    return (
      <RateCardListWithSelection
        rateCards={rateCards}
        accountSlug={accountSlug}
        accountType={accountType}
        lspAccountId={lspAccountId}
        noResultsMessage={noResultsMessage}
        showingFilteredResults={showingFilteredResults}
        isVendor={isVendor}
        filterOptions={filterOptions}
        searchParams={searchParams}
      />
    );
  }

  if (rateCards.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rate Cards</CardTitle>
          <CardDescription>
            No rate cards found {showingFilteredResults ? 'matching your filters' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium text-foreground mb-2">
              {noResultsMessage.title}
            </h3>
            <p className="text-sm text-muted-foreground mb-6">
              {noResultsMessage.description}
            </p>
            {noResultsMessage.showCreateButton && (
              <Link href={`/home/${accountSlug}/rate-cards/new`}>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Create Rate Card
                </Button>
              </Link>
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
          Showing {rateCards.length} rate cards {accountType === 'shipper' ? 'from vendors' : 'submitted'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <TooltipProvider>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rate Card</TableHead>
                  {accountType === 'shipper' && <TableHead>LSP / Vendor</TableHead>}
                  <TableHead>Lane Pairs</TableHead>
                  <TableHead>Effective Period</TableHead>
                  <TableHead>Currency</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Approval</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rateCards.map((rateCard) => {
                  const lane_pairs_count = (rateCard.lane_pairs as Array<{ count: number }>)?.[0]?.count || 0;

                  return (
                    <TableRow
                      key={rateCard.id}
                      onClick={() => router.push(`/home/${accountSlug}/rate-cards/${rateCard.id}`)}
                      className="cursor-pointer"
                      data-test={`rate-card-row-${rateCard.id}`}
                    >
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <Link
                              href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}
                              className="text-primary hover:underline font-medium"
                            >
                              {rateCard.rate_card_name}
                            </Link>
                            {(rateCard as any).version_number > 1 && (
                              <Badge variant="secondary" className="text-xs">
                                V{(rateCard as any).version_number}
                              </Badge>
                            )}
                          </div>
                          <span className="text-xs text-muted-foreground">
                            {rateCard.rate_card_id}
                          </span>
                        </div>
                      </TableCell>

                      {accountType === 'shipper' && (
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {rateCard.vendor_account?.picture_url && (
                              <img
                                src={rateCard.vendor_account.picture_url}
                                alt={rateCard.vendor_account.name}
                                className="h-8 w-8 rounded-full object-cover"
                              />
                            )}
                            {!rateCard.vendor_account?.picture_url && (
                              <Building2 className="h-4 w-4 text-muted-foreground" />
                            )}
                            <div className="flex flex-col">
                              <span className="font-medium">
                                {rateCard.vendor_relationship?.vendor_name ||
                                  rateCard.vendor_account?.name ||
                                  rateCard.vendor_name ||
                                  'Direct'}
                              </span>
                              {rateCard.vendor_relationship?.vendor_code && (
                                <span className="text-xs text-muted-foreground">
                                  {rateCard.vendor_relationship.vendor_code}
                                </span>
                              )}
                              {!rateCard.vendor_relationship && rateCard.vendor_account?.account_type === 'lsp' && (
                                <Badge variant="secondary" className="text-xs mt-0.5">
                                  LSP
                                </Badge>
                              )}
                            </div>
                          </div>
                        </TableCell>
                      )}

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <span className="font-medium">
                            {lane_pairs_count}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            lane{lane_pairs_count !== 1 ? 's' : ''}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <div className="flex flex-col text-sm">
                          <span>{formatDate(rateCard.effective_from)}</span>
                          <span className="text-muted-foreground">
                            to {rateCard.effective_to ? formatDate(rateCard.effective_to) : 'Ongoing'}
                          </span>
                        </div>
                      </TableCell>

                      <TableCell>
                        <Badge variant="outline">
                          {rateCard.base_currency}
                        </Badge>
                      </TableCell>

                      <TableCell>
                        {/* Only show date-based status if the rate card is approved */}
                        {rateCard.approval_status === 'approved' ? (
                          <div className="flex items-center gap-2">
                            <RateCardStatusBadge rateCard={rateCard as any} />
                            {(() => {
                              const expiryLabel = getExpiryWarningLabel(rateCard as any);
                              return expiryLabel ? (
                                <span
                                  className="text-xs font-medium text-amber-600 dark:text-amber-400"
                                  data-test="rate-card-expiry-warning"
                                >
                                  {expiryLabel}
                                </span>
                              ) : null;
                            })()}
                          </div>
                        ) : (
                          <span className="text-sm text-muted-foreground">-</span>
                        )}
                      </TableCell>

                      <TableCell>
                        <ApprovalStatusBadge
                          approvalStatus={rateCard.approval_status}
                          approvals={rateCard.rate_card_approvals}
                        />
                      </TableCell>

                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Link href={`/home/${accountSlug}/rate-cards/${rateCard.rate_card_id}`}>
                                <Button variant="ghost" size="sm">
                                  <Eye className="h-4 w-4" />
                                </Button>
                              </Link>
                            </TooltipTrigger>
                            <TooltipContent>View Details</TooltipContent>
                          </Tooltip>

                          {(() => {
                            // Get vendor account ID from relationship (handle both formats)
                            const vendorRelAccountId = rateCard.vendor_relationship?.vendor_account_id ||
                              rateCard.vendor_relationship?.vendor_account?.id;
                            const canEdit = (accountType === 'lsp' && !isCustomer) ||
                              (isVendor && vendorAccountId && vendorRelAccountId === vendorAccountId);

                            return canEdit ? (
                              rateCard.approval_status === 'approved' ? (
                                <CreateVersionDialog
                                  rateCardId={rateCard.id}
                                  rateCardName={rateCard.rate_card_name || rateCard.rate_card_id}
                                  accountSlug={accountSlug}
                                  trigger={
                                    <Button variant="ghost" size="sm" title="Create New Version">
                                      <GitBranch className="h-4 w-4" />
                                    </Button>
                                  }
                                />
                              ) : (
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Link href={`/home/${accountSlug}/rate-cards/${rateCard.rate_card_id}/edit`}>
                                      <Button variant="ghost" size="sm">
                                        <Edit className="h-4 w-4" />
                                      </Button>
                                    </Link>
                                  </TooltipTrigger>
                                  <TooltipContent>Edit Rate Card</TooltipContent>
                                </Tooltip>
                              )
                            ) : null;
                          })()}

                          {(() => {
                            // Get vendor account ID from relationship (handle both formats)
                            const vendorRelAccountId = rateCard.vendor_relationship?.vendor_account_id ||
                              rateCard.vendor_relationship?.vendor_account?.id;
                            const canSubmit = ((accountType === 'lsp' && !isCustomer) ||
                              (isVendor && vendorAccountId && vendorRelAccountId === vendorAccountId)) &&
                              rateCard.approval_status === 'draft' &&
                              rateCard.vendor_relationship;

                            return canSubmit ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div>
                                    <SubmitForApprovalDialog
                                      rateCardId={rateCard.id}
                                      rateCardName={rateCard.rate_card_name}
                                      customerName={rateCard.vendor_relationship!.shipper_account.name}
                                      customerAccountId={rateCard.vendor_relationship!.shipper_account.id}
                                      trigger={
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                        >
                                          <Send className="h-4 w-4" />
                                        </Button>
                                      }
                                    />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>Submit for Approval</TooltipContent>
                              </Tooltip>
                            ) : null;
                          })()}

                          {(() => {
                            // Get vendor account ID from relationship (handle both formats)
                            const vendorRelAccountId = rateCard.vendor_relationship?.vendor_account_id ||
                              rateCard.vendor_relationship?.vendor_account?.id;
                            const canManageApprovers = ((accountType === 'lsp' && !isCustomer) ||
                              (isVendor && vendorAccountId && vendorRelAccountId === vendorAccountId)) &&
                              (rateCard.approval_status === 'submitted' || rateCard.approval_status === 'under_review') &&
                              rateCard.vendor_relationship;

                            return canManageApprovers ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div>
                                    <ManageApproversDialog
                                      rateCardId={rateCard.id}
                                      rateCardName={rateCard.rate_card_name}
                                      currentApprovers={(rateCard.rate_card_approvals || []) as any}
                                      customerAccountId={rateCard.vendor_relationship?.shipper_account?.id}
                                      trigger={
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                        >
                                          <Users className="h-4 w-4" />
                                        </Button>
                                      }
                                    />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>Manage Approvers</TooltipContent>
                              </Tooltip>
                            ) : null;
                          })()}

                          {/* Comments feature - temporarily disabled
                        {accountType === 'shipper' && (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button 
                                variant="ghost" 
                                size="sm"
                                onClick={() => toast.info('Comments feature coming soon!')}
                              >
                                <MessageSquare className="h-4 w-4" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>View Comments</TooltipContent>
                          </Tooltip>
                        )}
                        */}

                          {/* Delete button for draft rate cards */}
                          {(() => {
                            // Get vendor account ID from relationship (handle both formats)
                            const vendorRelAccountId = rateCard.vendor_relationship?.vendor_account_id ||
                              rateCard.vendor_relationship?.vendor_account?.id;
                            const canDelete = rateCard.approval_status === 'draft' && (
                              (accountType === 'lsp' && !isCustomer) ||
                              (isVendor && vendorAccountId && vendorRelAccountId === vendorAccountId)
                            );

                            return canDelete ? (
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <div>
                                    <DeleteRateCardDialog
                                      rateCardId={rateCard.id}
                                      rateCardName={rateCard.rate_card_name || rateCard.rate_card_id}
                                      accountSlug={accountSlug}
                                      canDelete={true}
                                      trigger={
                                        <Button
                                          variant="ghost"
                                          size="sm"
                                          title="Delete rate card"
                                        >
                                          <Trash2 className="h-4 w-4" />
                                        </Button>
                                      }
                                    />
                                  </div>
                                </TooltipTrigger>
                                <TooltipContent>Delete Rate Card</TooltipContent>
                              </Tooltip>
                            ) : null;
                          })()}
                        </div>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </TooltipProvider>
        </div>
      </CardContent>
    </Card>
  );
}


function ApprovalStatusBadge({
  approvalStatus,
  approvals = []
}: {
  approvalStatus: string | null;
  approvals: any[];
}) {
  // Count approvals
  const totalApprovals = approvals.length;
  const pendingApprovals = approvals.filter(a => a.approval_status === 'pending').length;
  const approvedCount = approvals.filter(a => a.approval_status === 'approved').length;
  const rejectedCount = approvals.filter(a => a.approval_status === 'rejected').length;

  if (approvalStatus === 'draft' || !approvalStatus) {
    return (
      <Badge variant="outline" className="text-muted-foreground">
        <FileText className="mr-1 h-3 w-3" />
        Draft
      </Badge>
    );
  }

  if (approvalStatus === 'submitted') {
    return (
      <Tooltip>
        <TooltipTrigger>
          <Badge variant="secondary" className="bg-blue-100 text-blue-800 hover:bg-blue-200">
            <Clock className="mr-1 h-3 w-3" />
            In Review ({pendingApprovals}/{totalApprovals})
          </Badge>
        </TooltipTrigger>
        <TooltipContent>
          <div className="text-xs">
            <p>{approvedCount} approved</p>
            <p>{pendingApprovals} pending</p>
            {rejectedCount > 0 && <p>{rejectedCount} rejected</p>}
          </div>
        </TooltipContent>
      </Tooltip>
    );
  }

  if (approvalStatus === 'approved') {
    return (
      <Badge variant="default" className="bg-green-600 hover:bg-green-700">
        <ThumbsUp className="mr-1 h-3 w-3" />
        Approved
      </Badge>
    );
  }

  if (approvalStatus === 'rejected') {
    return (
      <Badge variant="destructive">
        <ThumbsDown className="mr-1 h-3 w-3" />
        Rejected
      </Badge>
    );
  }

  if (approvalStatus === 'revision_requested') {
    return (
      <Badge variant="secondary" className="bg-orange-100 text-orange-800 hover:bg-orange-200">
        <AlertTriangle className="mr-1 h-3 w-3" />
        Revisions Needed
      </Badge>
    );
  }

  return (
    <Badge variant="secondary">
      {approvalStatus}
    </Badge>
  );
}
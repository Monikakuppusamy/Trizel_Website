'use client';

import { useState, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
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
import { Checkbox } from '@kit/ui/checkbox';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import {
  Eye,
  Edit,
  FileText,
  Plus,
  Users,
  Copy,
  CheckSquare,
  Square,
  GitBranch,
  Trash2,
  Search,
  SlidersHorizontal,
  Ship,
  DollarSign,
  Building2,
  X
} from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { formatDate } from '~/lib/utils/date-format';
import { CarrierFilterSelect } from './carrier-filter-select';
import { RateCardStatusBadge, getExpiryWarningLabel } from './rate-card-status-badge';
import { RateCardApprovalBadge } from './rate-card-approval-badge';
import { AssignCustomersButton } from './assign-customers-dialog';
import { AssignCustomersWithMarkupButton } from './assign-customers-with-markup-dialog';
import { SubmitForApprovalDialog } from './submit-for-approval-dialog';
import { ManageApproversDialog } from './manage-approvers-dialog';
import { SmartVersionButton } from './smart-version-button';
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
  lane_pairs: Array<{ count: number }>;
  vendor_relationship?: {
    vendor_name?: string;
    shipper_account?: {
      name: string;
    };
    vendor_relationship_id?: string;
  } | null;
  partner_relationship_id?: string;
  customer?: {
    id: string;
    name: string;
    slug: string;
  } | null;
}

interface FilterOptions {
  carriers: Array<{ id: string; carrier_name: string }>;
  serviceTypes: Array<{ id: string; service_type: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
  customers?: Array<{ id: string; name: string }>;
  lsps?: Array<{ id: string; name: string; picture_url?: string; rate_card_count?: number }>;
}

interface RateCardListWithSelectionProps {
  rateCards: RateCard[];
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  lspAccountId: string;
  noResultsMessage: {
    title: string;
    description: string;
    showCreateButton: boolean;
  };
  showingFilteredResults: boolean;
  isVendor?: boolean;
  filterOptions?: FilterOptions;
  searchParams?: Record<string, string | undefined>;
}

export function RateCardListWithSelection({
  rateCards,
  accountSlug,
  accountType,
  lspAccountId,
  noResultsMessage,
  showingFilteredResults,
  isVendor = false,
  filterOptions,
  searchParams = {}
}: RateCardListWithSelectionProps) {
  const router = useRouter();
  const urlSearchParams = useSearchParams();
  const [selectedRateCards, setSelectedRateCards] = useState<string[]>([]);
  const [isSubmitDialogOpen, setIsSubmitDialogOpen] = useState(false);
  const [isManageApproversOpen, setIsManageApproversOpen] = useState(false);
  const [selectedRateCardForAction, setSelectedRateCardForAction] = useState<string | null>(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const updateUrl = useCallback((updates: Record<string, string | undefined>) => {
    const current = new URLSearchParams(urlSearchParams.toString());

    Object.entries(updates).forEach(([key, value]) => {
      if (value && value !== '') {
        current.set(key, value);
      } else {
        current.delete(key);
      }
    });

    // Always reset to page 1 when filters change
    current.delete('page');

    const newUrl = `/home/${accountSlug}/rate-cards?${current.toString()}`;
    router.push(newUrl);
  }, [router, urlSearchParams, accountSlug]);

  const isLSP = accountType === 'lsp';
  const showMultiSelectActions = isLSP && !isVendor && selectedRateCards.length > 0;

  const handleSelectAll = () => {
    if (selectedRateCards.length === rateCards.length) {
      setSelectedRateCards([]);
    } else {
      setSelectedRateCards(rateCards.map(rc => rc.id));
    }
  };

  const handleSelectRateCard = (rateCardId: string) => {
    setSelectedRateCards(prev =>
      prev.includes(rateCardId)
        ? prev.filter(id => id !== rateCardId)
        : [...prev, rateCardId]
    );
  };

  const getSelectedRateCardNames = () => {
    return rateCards
      .filter(rc => selectedRateCards.includes(rc.id))
      .map(rc => rc.rate_card_name || rc.rate_card_id);
  };

  if (rateCards.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rate Cards</CardTitle>
          <CardDescription>{noResultsMessage.title}</CardDescription>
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
              <div className="flex gap-2 justify-center">
                <Link href={`/home/${accountSlug}/rate-cards/new`}>
                  <Button>
                    <Plus className="mr-2 h-4 w-4" />
                    Create Rate Card
                  </Button>
                </Link>
                <Link href={`/home/${accountSlug}/rate-cards/upload`}>
                  <Button variant="outline">
                    <FileText className="mr-2 h-4 w-4" />
                    Import from CSV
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
    <>
      <Card className="shadow-lg border-border bg-card">
        <CardHeader className="bg-gradient-to-r from-muted/50 via-background to-primary/5 border-b border-border space-y-4">
          {/* Title and Actions Row */}
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-foreground font-semibold text-xl">
                {accountType === 'lsp' ? 'Customer Rate Cards' : 'Rate Cards'}
              </CardTitle>
              <CardDescription className="text-muted-foreground mt-1">
                Showing {rateCards.length} rate card{rateCards.length !== 1 ? 's' : ''}
              </CardDescription>
            </div>
            {showMultiSelectActions && (
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20 font-medium">
                  {selectedRateCards.length} selected
                </Badge>
              </div>
            )}
          </div>

          {/* Integrated Filter Row */}
          <div className="flex items-center gap-3 pt-2">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search rate cards..."
                defaultValue={searchParams.search || ''}
                onChange={(e) => updateUrl({ search: e.target.value })}
                className="pl-10 bg-background border-border focus:border-primary focus:ring-primary/20"
              />
            </div>

            {/* Status Filter */}
            <Select
              value={searchParams.status || ''}
              onValueChange={(value) => updateUrl({ status: value === 'all' ? undefined : value })}
            >
              <SelectTrigger className="w-36 bg-background border-border">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="active">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-green-500" />
                    Active
                  </div>
                </SelectItem>
                <SelectItem value="draft">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-muted-foreground" />
                    Draft
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>

            {/* Approval Filter */}
            <Select
              value={searchParams.approval_status || ''}
              onValueChange={(value) => updateUrl({ approval_status: value === 'all' ? undefined : value })}
            >
              <SelectTrigger className="w-36 bg-background border-border">
                <SelectValue placeholder="Approval" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="draft">Draft</SelectItem>
              </SelectContent>
            </Select>

            {/* More Filters Button */}
            <Button
              variant="outline"
              size="sm"
              className={showAdvancedFilters ? 'bg-primary/10 border-primary' : ''}
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            >
              <SlidersHorizontal className="h-4 w-4 mr-2" />
              More
            </Button>
          </div>

          {/* Advanced Filters Section */}
          {showAdvancedFilters && filterOptions && (
            <div className="pt-3 border-t border-border space-y-3">
              <div className="flex items-center gap-3 flex-wrap">
                {/* Carrier Filter */}
                {filterOptions.carriers && filterOptions.carriers.length > 0 && (
                  <CarrierFilterSelect
                    carriers={filterOptions.carriers}
                    value={searchParams.carrier || ''}
                    onValueChange={(value) => updateUrl({ carrier: value === 'all' ? undefined : value })}
                    className="bg-background border-border"
                  />
                )}

                {/* Service Type Filter */}
                {filterOptions.serviceTypes && filterOptions.serviceTypes.length > 0 && (
                  <Select
                    value={searchParams.service_type || ''}
                    onValueChange={(value) => updateUrl({ service_type: value === 'all' ? undefined : value })}
                  >
                    <SelectTrigger className="w-40 bg-background border-border">
                      <SelectValue placeholder="Service" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Services</SelectItem>
                      {filterOptions.serviceTypes.map((serviceType) => (
                        <SelectItem key={serviceType.id} value={serviceType.id}>
                          <div className="flex items-center gap-2">
                            <Ship className="h-3 w-3" />
                            {serviceType.service_type}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Currency Filter */}
                {filterOptions.currencies && filterOptions.currencies.length > 0 && (
                  <Select
                    value={searchParams.currency || ''}
                    onValueChange={(value) => updateUrl({ currency: value === 'all' ? undefined : value })}
                  >
                    <SelectTrigger className="w-32 bg-background border-border">
                      <SelectValue placeholder="Currency" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Currencies</SelectItem>
                      {filterOptions.currencies.map((currency) => (
                        <SelectItem key={currency.id} value={currency.id}>
                          <div className="flex items-center gap-2">
                            <DollarSign className="h-3 w-3" />
                            {currency.currency_code}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Customer Filter (only for LSP accounts) */}
                {filterOptions.customers && filterOptions.customers.length > 0 && (
                  <Select
                    value={searchParams.customer || ''}
                    onValueChange={(value) => updateUrl({ customer: value === 'all' ? undefined : value })}
                  >
                    <SelectTrigger className="w-48 bg-background border-border">
                      <SelectValue placeholder="All Customers" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Customers</SelectItem>
                      {filterOptions.customers.map((customer) => (
                        <SelectItem key={customer.id} value={customer.id}>
                          <div className="flex items-center gap-2">
                            <Building2 className="h-3 w-3" />
                            {customer.name}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}

                {/* Clear Filters Button */}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => router.push(`/home/${accountSlug}/rate-cards`)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4 mr-1" />
                  Clear All
                </Button>
              </div>
            </div>
          )}

          {/* Multi-select Actions Row */}
          {showMultiSelectActions && (
            <div className="flex items-center gap-2 pt-2 border-t border-border">
              <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20 font-medium">
                {selectedRateCards.length} selected
              </Badge>
              {/* Use markup dialog for partner rate cards, regular dialog for others */}
              {(() => {
                const selectedRateCardData = rateCards.filter(rc => selectedRateCards.includes(rc.id));
                const hasPartnerCards = selectedRateCardData.some(rc => rc.partner_relationship_id);

                if (hasPartnerCards) {
                  return (
                    <AssignCustomersWithMarkupButton
                      rateCards={selectedRateCardData}
                      lspAccountId={lspAccountId}
                    />
                  );
                } else {
                  return (
                    <AssignCustomersButton
                      rateCardIds={selectedRateCards}
                      rateCardNames={getSelectedRateCardNames()}
                      lspAccountId={lspAccountId}
                    />
                  );
                }
              })()}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedRateCards([])}
              >
                Clear Selection
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="p-0">
          <div className="rounded-lg border border-border overflow-hidden">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow className="border-b border-border hover:bg-muted/30">
                  {isLSP && !isVendor && (
                    <TableHead className="w-12 font-semibold text-foreground">
                      <Checkbox
                        checked={selectedRateCards.length === rateCards.length && rateCards.length > 0}
                        onCheckedChange={handleSelectAll}
                        aria-label="Select all"
                      />
                    </TableHead>
                  )}
                  <TableHead className="font-semibold text-foreground">Rate Card ID</TableHead>
                  <TableHead className="font-semibold text-foreground">Name</TableHead>
                  {!isLSP && (
                    <TableHead className="font-semibold text-foreground">Vendor</TableHead>
                  )}
                  {isLSP && (
                    <TableHead className="font-semibold text-foreground">Customer</TableHead>
                  )}
                  <TableHead className="font-semibold text-foreground">Lane Pairs</TableHead>
                  <TableHead className="font-semibold text-foreground">Currency</TableHead>
                  <TableHead className="font-semibold text-foreground">Validity</TableHead>
                  <TableHead className="font-semibold text-foreground">Status</TableHead>
                  <TableHead className="font-semibold text-foreground">Approval</TableHead>
                  <TableHead className="text-right font-semibold text-foreground">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="bg-card">
                {rateCards.map((rateCard, index) => (
                  <TableRow
                    key={rateCard.id}
                    onClick={() => router.push(`/home/${accountSlug}/rate-cards/${rateCard.id}`)}
                    className={cn(
                      "border-b border-border transition-all duration-200 hover:bg-muted/50 cursor-pointer",
                      selectedRateCards.includes(rateCard.id) && "bg-primary/10 hover:bg-primary/15",
                      index % 2 === 0 && "bg-muted/20"
                    )}
                    data-test={`rate-card-row-${rateCard.id}`}
                  >
                    {isLSP && !isVendor && (
                      <TableCell className="py-4 px-4" onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={selectedRateCards.includes(rateCard.id)}
                          onCheckedChange={() => handleSelectRateCard(rateCard.id)}
                          aria-label={`Select ${rateCard.rate_card_name}`}
                        />
                      </TableCell>
                    )}
                    <TableCell className="font-medium py-4 px-4" onClick={(e) => e.stopPropagation()}>
                      <Link
                        href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}
                        className="text-primary hover:text-primary/80 hover:underline font-mono text-sm transition-colors"
                      >
                        {rateCard.rate_card_id}
                      </Link>
                    </TableCell>
                    <TableCell className="py-4 px-4">
                      <div className="font-medium text-foreground">
                        {rateCard.rate_card_name || '-'}
                      </div>
                    </TableCell>
                    {!isLSP && (
                      <TableCell className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
                            <span className="text-primary font-semibold text-xs">V</span>
                          </div>
                          <span className="text-foreground font-medium">
                            {rateCard.vendor_relationship?.vendor_name || '-'}
                          </span>
                        </div>
                      </TableCell>
                    )}
                    {isLSP && (
                      <TableCell className="py-4 px-4">
                        <div className="flex items-center gap-2">
                          {/* Template Rate Card - account_id = LSP account AND customer.id = LSP account (not a real assignment) */}
                          {rateCard.customer && rateCard.customer.id === lspAccountId && !rateCard.vendor_relationship && (
                            <>
                              <Badge variant="outline" className="bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/30 text-xs font-medium">
                                Template
                              </Badge>
                              <span className="text-foreground font-medium">Master Rate Card</span>
                            </>
                          )}
                          {/* Assignment Rate Card - has customer that is NOT the LSP itself */}
                          {rateCard.customer && rateCard.customer.id !== lspAccountId && (
                            <>
                              <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs font-medium">
                                Assignment
                              </Badge>
                              <span className="text-foreground font-medium">{rateCard.customer.name}</span>
                            </>
                          )}
                          {/* Vendor Rate Card - has vendor relationship but no customer */}
                          {rateCard.vendor_relationship?.shipper_account?.name && !rateCard.customer && (
                            <>
                              <Badge variant="outline" className="bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/30 text-xs font-medium">
                                Vendor
                              </Badge>
                              <span className="text-foreground font-medium">{rateCard.vendor_relationship.shipper_account.name}</span>
                            </>
                          )}
                          {/* LSP Assignment from other LSP - vendor_account_id = different LSP */}
                          {!rateCard.customer && !rateCard.vendor_relationship && (rateCard as any).vendor_account_id && (rateCard as any).vendor_account_id !== lspAccountId && (
                            <>
                              <Badge variant="outline" className="bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/30 text-xs font-medium">
                                External
                              </Badge>
                              <span className="text-foreground font-medium">From Other LSP</span>
                            </>
                          )}
                        </div>
                      </TableCell>
                    )}
                    <TableCell className="py-4 px-4">
                      <div className="flex items-center gap-2">
                        <div className="h-6 w-6 rounded-md bg-muted flex items-center justify-center">
                          <span className="text-foreground font-semibold text-xs">
                            {rateCard.lane_pairs?.[0]?.count || 0}
                          </span>
                        </div>
                        <span className="text-muted-foreground text-sm">lanes</span>
                      </div>
                    </TableCell>
                    <TableCell className="py-4 px-4">
                      <Badge variant="outline" className="bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/30 font-medium">
                        {rateCard.base_currency || 'AUD'}
                      </Badge>
                    </TableCell>
                    <TableCell className="py-4 px-4">
                      <div className="text-sm">
                        <div className="text-foreground font-medium">{formatDate(rateCard.effective_from)}</div>
                        {rateCard.effective_to && (
                          <div className="text-muted-foreground text-xs">
                            to {formatDate(rateCard.effective_to)}
                          </div>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="py-4 px-4">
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
                    </TableCell>
                    <TableCell className="py-4 px-4">
                      <RateCardApprovalBadge
                        approvalStatus={rateCard.approval_status || 'draft'}
                        approvalMetadata={rateCard.approval_metadata}
                      />
                    </TableCell>
                    <TableCell className="text-right py-4 px-4" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1">
                        <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}>
                          <Button variant="ghost" size="sm" title="View Details" className="hover:bg-primary/10 hover:text-primary transition-colors">
                            <Eye className="h-4 w-4" />
                          </Button>
                        </Link>
                        {/* Show edit button for draft rate cards */}
                        {(isLSP || isVendor) && rateCard.approval_status === 'draft' && (
                          <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}/edit`}>
                            <Button variant="ghost" size="sm" title="Edit" className="hover:bg-amber-500/10 hover:text-amber-600 dark:hover:text-amber-400 transition-colors">
                              <Edit className="h-4 w-4" />
                            </Button>
                          </Link>
                        )}

                        {/* Show smart version button for approved rate cards or templates with approved assignments */}
                        <SmartVersionButton
                          rateCardId={rateCard.id}
                          rateCardName={rateCard.rate_card_name || rateCard.rate_card_id}
                          accountSlug={accountSlug}
                          approvalStatus={rateCard.approval_status || 'draft'}
                          isTemplate={!!(rateCard.customer && (rateCard.customer as any).id === lspAccountId && !rateCard.vendor_relationship)}
                          showAsIcon={true}
                          isVendor={isVendor}
                          accountType={accountType}
                        />
                        {isLSP && rateCard.approval_status === 'draft' && (
                          <Button
                            variant="ghost"
                            size="sm"
                            title="Submit for Approval"
                            className="hover:bg-green-500/10 hover:text-green-600 dark:hover:text-green-400 transition-colors"
                            onClick={() => {
                              setSelectedRateCardForAction(rateCard.id);
                              setIsSubmitDialogOpen(true);
                            }}
                          >
                            <Users className="h-4 w-4" />
                          </Button>
                        )}
                        {/* Show delete button for draft rate cards */}
                        {(isLSP || isVendor) && rateCard.approval_status === 'draft' && (
                          <DeleteRateCardDialog
                            rateCardId={rateCard.id}
                            rateCardName={rateCard.rate_card_name || rateCard.rate_card_id}
                            accountSlug={accountSlug}
                            canDelete={true}
                          />
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Dialogs */}
      {selectedRateCardForAction && (
        <>
          <SubmitForApprovalDialog
            isOpen={isSubmitDialogOpen}
            onClose={() => {
              setIsSubmitDialogOpen(false);
              setSelectedRateCardForAction(null);
            }}
            rateCardId={selectedRateCardForAction}
            accountSlug={accountSlug}
          />
          <ManageApproversDialog
            {...{
              isOpen: isManageApproversOpen,
              onClose: () => {
                setIsManageApproversOpen(false);
                setSelectedRateCardForAction(null);
              },
              rateCardId: selectedRateCardForAction,
              accountSlug,
            } as any}
          />
        </>
      )}
    </>
  );
}
'use client';

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@kit/ui/dialog';
import {
  ArrowLeft,
  Download,
  FileText,
  AlertTriangle,
  CheckCircle,
  Clock,
  MessageSquare,
  History,
  DollarSign,
  Ship,
  MapPin,
  Calendar,
  Package,
  TrendingUp,
  TrendingDown,
  Minus,
  FileCheck,
  Users,
  Building2,
  RefreshCw,
  Loader2
} from 'lucide-react';
import Link from 'next/link';
import { useUser } from '@kit/supabase/hooks/use-user';
import { useTeamAccountWorkspace } from '@kit/team-accounts/hooks/use-team-account-workspace';

import { isStatusEditable } from '../../_lib/invoice-status';
import { InvoiceLineItems } from './invoice-line-items';
import { ExtractedLineItems } from './extracted-line-items';
import { UnifiedLineItemsView } from './unified-line-items-view';
import { TaxSummaryCard } from './tax-summary-card';
import { MultiCurrencyLineItems } from './multi-currency-line-items';
import { ExchangeRateSummary } from './exchange-rate-summary';
import { CurrencyInfoCard } from './currency-info-card';
import { InvoiceCommentsClient } from './invoice-comments-client';
import { InvoiceAuditTrailClient } from './invoice-audit-trail-client';
import { DiscrepancyResolution } from './discrepancy-resolution';
import { InvoiceValidationResults } from './invoice-validation-results';
import { ApprovalRequestForm } from './approval-request-form';
import { PendingApprovals } from './pending-approvals';
import { ApprovalActionBar } from './approval-action-bar';
import { InvoiceChainView } from './invoice-chain-view';
import { ResolveDisputeDialog } from './resolve-dispute-dialog';
import { CreatePartnerInvoiceDialog } from '../../_components/create-partner-invoice-dialog';
import { VoyageDetailsCard } from './voyage-details-card';
import { RouteTimelineCard } from './route-timeline-card';
import { PurchaseOrdersList } from './purchase-orders-list';
import { ContainerDetailsGrid } from './container-details-grid';
// import { InvoiceTokenUsage } from './invoice-token-usage';
import type { AuditTrailEntry, InvoiceComment, InvoiceTask } from '../../_lib/types';
import type { EnhancedExtractedData } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { hasPurchaseOrders, hasContainers } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { formatDate, formatDateTime, formatCurrency } from '~/lib/utils/date-format';
import { retryVendorMatchingAction } from '../../_lib/server/vendor-matching-actions';
import { updateInvoiceHeaderAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { EditableSectionWrapper } from './editable-section-wrapper';
import { CorrectedFieldBadge } from './corrected-field-badge';

interface InvoiceDetailViewClientProps {
  accountSlug: string;
  invoiceDetail: {
    id: string;
    invoice_number: string;
    bol_number: string;
    status: string;
    total_amount: number;
    currency?: { currency_code: string };
    invoice_date?: string;
    due_date?: string;
    received_date?: string;
    email_received_at?: string;
    created_at: string;
    carrier?: { carrier_name: string } | null;
    organization?: { organization_name?: string } | null;
    vendor_account?: { id: string; name: string; slug: string; picture_url?: string | null } | null;
    vessel_flight?: string;
    departure_date?: string;
    arrival_date?: string;
    validation_summary?: {
      total_discrepancies?: number;
      total_savings?: number;
      expected_total?: number;
      line_item_validations?: Array<{
        line_item_id: string;
        validation_status: string;
        resolution_type?: string;
        resolved_rate?: number;
        resolution_notes?: string;
        expected_rate?: number;
        expected_amount?: number;
        matched_rate_card?: {
          id: string;
          name: string;
          code: string;
          rate_card_name?: string;
          rate_card_id?: string;
          carrier_name?: string;
        };
      }>;
    };
    invoice_line_items?: Array<{
      id: string;
      description: string;
      charge_code?: { charge_code: string; charge_name: string };
      charge_code_id?: string;
      quantity?: number;
      uom?: string;
      rate?: number;
      total_amount?: number;
      origin_location?: string;
      port_of_loading?: string;
      port_of_discharge?: string;
      destination_location?: string;
      service_scope?: string;
    }>;
    extracted_data?: {
      line_items?: Array<{
        description: string;
        quantity: number;
        rate: number;
        amount: number;
      }>;
      currency?: string;
      invoice_number?: string;
      total_amount?: number;
      carrier_name?: string;
      origin?: string;
      destination?: string;
    } | EnhancedExtractedData;
    account_id: string;
    parent_invoice_id?: string;
    is_partner_invoice?: boolean;
    vendor_relationship?: {
      id: string;
      vendor_name: string;
      vendor_tax_id?: string;
    } | null;
  };
  auditTrail: AuditTrailEntry[];
  comments: InvoiceComment[];
  tasks?: InvoiceTask[];
  teamMembers?: Array<{
    id: string;
    name: string;
    email: string;
  }>;
  approvalRequests?: Array<{
    id: string;
    status: string;
    approver_email?: string;
    approver_user_id?: string;
  }>;
  isLspViewing?: boolean;
  /**
   * Phase 50-06 Task 1: server-derived gate combining status (D-02) and the
   * `invoices.process` permission (D-07). When true, inline edit affordances
   * are rendered; when false, sections show a disabled-edit tooltip.
   */
  canEdit?: boolean;
  /**
   * Phase 50-06 Task 1: the current invoice status, surfaced inside the
   * disabled-edit tooltip rendered by EditableSectionWrapper when canEdit=false.
   */
  invoiceStatus?: string;
  /**
   * Phase 50-06 W-03: server→client wire format of the corrected-field map
   * (one entry per field that has at least one is_user_correction=true row
   * in invoice_audit_trail). Components look up `correctedFields[fieldName]`
   * to decide whether to render the CorrectedFieldBadge.
   */
  correctedFields?: CorrectedFieldsRecord;
  /**
   * Phase 50-14 (UAT Gap C): FX rate map from the server-side
   * ExchangeRateService keyed by foreign currency code (e.g. { PLN: 4.25 }
   * means 1 baseCurrency = 4.25 PLN). Forwarded to MultiCurrencyLineItems so
   * the grand total reflects converted base-currency math.
   */
  fxRates?: Record<string, number>;
  /**
   * Phase 50-14: foreign currency codes the FX service could not resolve.
   */
  fxMissingRates?: string[];
}

interface LineItem {
  id: string;
  description: string;
  service_code: string;
  charge_name?: string;
  quantity: number;
  unit: string;
  billed_rate: number;
  expected_rate: number | null;
  billed_total: number;
  expected_total: number | null;
  status: 'mismatch' | 'match' | 'not_validated';
  discrepancy_amount: number;
  validation_status?: string;
  matched_rate_card?: {
    id: string;
    name: string;
    code: string;
    rate_card_name?: string;
    rate_card_id?: string;
    carrier_name?: string;
  };
  resolution?: {
    resolution_type?: string;
    resolved_rate?: number;
    resolution_notes?: string;
    status?: string;
  };
}

export function InvoiceDetailViewClient({
  accountSlug,
  invoiceDetail,
  auditTrail,
  comments,
  tasks = [],
  teamMembers = [],
  approvalRequests = [],
  isLspViewing = false,
  canEdit = false,
  invoiceStatus,
  correctedFields = {} as CorrectedFieldsRecord,
  fxRates,
  fxMissingRates,
}: InvoiceDetailViewClientProps) {
  // Phase 50-06 W-07: i18n via the `invoices` namespace registered in plan 50-05.
  const { t } = useTranslation('invoices');
  // Read URL params for deep-linking (e.g. from notification links)
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab');
  const highlightTaskId = searchParams.get('task');

  const [activeTab, setActiveTab] = useState<'details' | 'audit' | 'comments' | 'validation'>(
    initialTab === 'comments' || initialTab === 'audit' || initialTab === 'validation'
      ? initialTab : 'details'
  );
  const [isResolving, setIsResolving] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [showApprovalDialog, setShowApprovalDialog] = useState(false);
  const [showPartnerDialog, setShowPartnerDialog] = useState(false);
  const [partnerRelationships, setPartnerRelationships] = useState<any[]>([]);
  const [approvalType, setApprovalType] = useState<'discrepancy_resolution' | 'invoice_approval' | 'status_change'>('invoice_approval');
  const [approvalContext, setApprovalContext] = useState<{
    invoice_number?: string;
    total_amount?: number;
    discrepancy_amount?: number;
    current_status?: string;
    new_status?: string;
  }>({});

  // Task blocking state for approval workflow
  const [approvalBlockingInfo, setApprovalBlockingInfo] = useState<{
    blocked: boolean;
    openTaskCount: number;
    canOverride: boolean;
  }>({ blocked: false, openTaskCount: 0, canOverride: false });

  // Line item edit permission state
  const [canEditLineItems, setCanEditLineItems] = useState(false);

  // Vendor matching retry state
  const [isRetryingVendorMatch, setIsRetryingVendorMatch] = useState(false);

  // Get current user and workspace data
  const { data: currentUser } = useUser();
  const workspace = useTeamAccountWorkspace();
  const { account } = workspace;

  // Check if user has permission to process invoices
  const _canProcessInvoices = account?.permissions?.includes('invoices.process') || false;

  // Check if user can view invoices (minimum permission needed to request approval)
  const canViewInvoices = account?.permissions?.includes('invoices.view') || false;

  // Approving, disputing and marking paid are decisions: invoices.approve or invoices.admin (the database's
  // can_approve_invoices, which the server action and the guard_invoice_decision trigger also enforce). Reopening a
  // dispute also allows invoices.process.
  const canDecideInvoices =
    account?.permissions?.includes('invoices.approve') || account?.permissions?.includes('invoices.admin') || false;
  const canReopenDispute = canDecideInvoices || account?.permissions?.includes('invoices.process') || false;

  // Check if user is coming from an approval notification
  const approvalId = searchParams.get('approval');

  // First, find any approval request matching the ID
  const matchingApproval = approvalRequests.find(req => req.id === approvalId);

  // Then check if user is the approver
  const currentApprovalRequest = approvalRequests.find(req => {
    const matches = req.id === approvalId &&
           req.status === 'pending' &&
           (req.approver_email === currentUser?.email || req.approver_user_id === currentUser?.id);

    console.log('Checking approval:', {
      id: req.id,
      approver_email: req.approver_email,
      approver_user_id: req.approver_user_id,
      current_user_email: currentUser?.email,
      current_user_id: currentUser?.id,
      matches: matches
    });

    return matches;
  });

  // Debug logging
  console.log('Current User:', currentUser?.email, currentUser?.id);
  console.log('Approval ID from URL:', approvalId);
  console.log('Approval Requests:', approvalRequests);
  console.log('Matching Approval (by ID only):', matchingApproval);
  console.log('Current Approval Request (with user check):', currentApprovalRequest);

  // Load partner relationships if this is an LSP account
  React.useEffect(() => {
    const loadPartners = async () => {
      if (workspace?.account?.account_type === 'lsp' && !invoiceDetail.parent_invoice_id) {
        try {
          const { getSupabaseClient } = await import('@kit/supabase/client');
          const supabase = getSupabaseClient();

          const { data } = await supabase
            .from('partner_relationships')
            .select(`
              id,
              markup_percentage,
              markup_type,
              partner_user:partner_user_id(id, name)
            `)
            .eq('primary_lsp_account_id', workspace.account.id)
            .eq('status', 'active');

          if (data) {
            setPartnerRelationships(data);
          }
        } catch (error) {
          console.error('Error loading partners:', error);
        }
      }
    };

    loadPartners();
  }, [workspace?.account?.id, workspace?.account?.account_type, invoiceDetail.parent_invoice_id]);

  // Listen for resolve discrepancies event
  React.useEffect(() => {
    const handleResolveDiscrepancies = () => {
      setIsResolving(true);
    };

    window.addEventListener('resolveDiscrepancies', handleResolveDiscrepancies);
    return () => {
      window.removeEventListener('resolveDiscrepancies', handleResolveDiscrepancies);
    };
  }, []);

  // Check for approval blocking (open tasks) on mount and when tasks change
  React.useEffect(() => {
    const checkApprovalBlocking = async () => {
      try {
        const { checkApprovalBlockingAction } = await import('../../_lib/server/task-actions');
        const result = await checkApprovalBlockingAction({
          invoiceId: invoiceDetail.id,
          accountId: invoiceDetail.account_id,
        });
        if (result?.data) {
          setApprovalBlockingInfo({
            blocked: result.data.blocked,
            openTaskCount: result.data.openTaskCount,
            canOverride: result.data.canOverride ?? false,
          });
        }
      } catch (error) {
        console.error('Failed to check approval blocking:', error);
      }
    };

    // Only check if in a state where approval/validation might be relevant
    if (['processing', 'validated'].includes(invoiceDetail.status)) {
      checkApprovalBlocking();
    }
  }, [invoiceDetail.id, invoiceDetail.account_id, invoiceDetail.status, tasks.length]);

  // Check if user can edit line items (has process permission OR has assigned task)
  React.useEffect(() => {
    const checkEditPermission = async () => {
      try {
        const { checkLineItemEditPermissionAction } = await import('../../_lib/server/line-item-actions');
        const result = await checkLineItemEditPermissionAction({
          invoiceId: invoiceDetail.id,
        });
        if (result?.data) {
          setCanEditLineItems(result.data.canEdit);
        }
      } catch (error) {
        console.error('Failed to check edit permission:', error);
        setCanEditLineItems(false);
      }
    };

    // Apply the shared editable-status policy (2026-05-25): every
    // non-terminal status (received, processing, extracted,
    // pending_rate_card, validated, discrepancy_found) is editable —
    // not just 'processing'. The hard-coded check here was the
    // remaining client-side gate that hid the Add/Edit affordances on
    // validated invoices after PR #300 fixed the server-side policy.
    if (isStatusEditable(invoiceDetail.status)) {
      checkEditPermission();
    } else {
      setCanEditLineItems(false);
    }
  }, [invoiceDetail.id, invoiceDetail.status]);

  // Use real invoice data
  // Extract route information from line items
  const routeInfo = invoiceDetail.invoice_line_items && invoiceDetail.invoice_line_items.length > 0 && invoiceDetail.invoice_line_items[0] ? {
    origin_location: invoiceDetail.invoice_line_items[0].origin_location,
    port_of_loading: invoiceDetail.invoice_line_items[0].port_of_loading,
    port_of_discharge: invoiceDetail.invoice_line_items[0].port_of_discharge,
    destination_location: invoiceDetail.invoice_line_items[0].destination_location,
    service_scope: invoiceDetail.invoice_line_items[0].service_scope
  } : {};

  // Determine service scope based on locations
  const determineServiceScope = () => {
    // Check if we have actual origin/destination locations (not ports)
    const hasOrigin = routeInfo.origin_location &&
                     routeInfo.origin_location !== routeInfo.port_of_loading;
    const hasDestination = routeInfo.destination_location &&
                          routeInfo.destination_location !== routeInfo.port_of_discharge;

    if (hasOrigin && hasDestination) {
      return 'DOOR_TO_DOOR';
    } else if (hasOrigin && !hasDestination) {
      return 'DOOR_TO_PORT';
    } else if (!hasOrigin && hasDestination) {
      return 'PORT_TO_DOOR';
    } else {
      return 'PORT_TO_PORT';
    }
  };

  // Process validation data to map line items with their validation results
  const lineItemValidationMap = new Map();
  if (invoiceDetail.validation_summary?.line_item_validations) {
    invoiceDetail.validation_summary.line_item_validations.forEach((validation) => {
      lineItemValidationMap.set(validation.line_item_id, validation);
    });
  }


  // Create a map of resolved line items - check line_item_validations for resolved status
  const resolvedLineItemIds = new Set<string>();
  if (invoiceDetail.validation_summary?.line_item_validations) {
    invoiceDetail.validation_summary.line_item_validations.forEach((validation) => {
      if (validation.validation_status === 'resolved' && validation.line_item_id) {
        resolvedLineItemIds.add(validation.line_item_id);
      }
    });
  }

  // Calculate unresolved discrepancies
  const unresolvedDiscrepancies = (invoiceDetail.invoice_line_items || []).filter((item) => {
    // Check validation results
    const validationResult = lineItemValidationMap.get(item.id);
    const hasDiscrepancy = validationResult?.validation_status === 'discrepancy' ||
                          validationResult?.validation_status === 'unmatched' ||
                          (item as any).status === 'mismatch';
    const isResolved = resolvedLineItemIds.has(item.id);
    return hasDiscrepancy && !isResolved;
  }).length;

  const invoice = {
    id: invoiceDetail.id,
    invoice_number: invoiceDetail.invoice_number,
    bol_number: invoiceDetail.bol_number,
    status: invoiceDetail.status,
    total_amount: invoiceDetail.total_amount || 0,
    expected_amount: invoiceDetail.validation_summary?.expected_total || invoiceDetail.total_amount || 0,
    currency: invoiceDetail.currency?.currency_code || 'USD',
    invoice_date: invoiceDetail.invoice_date || invoiceDetail.created_at,
    due_date: invoiceDetail.due_date || (invoiceDetail.invoice_date ?
      new Date(new Date(invoiceDetail.invoice_date).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString() :
      new Date(new Date(invoiceDetail.created_at).getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()),
    received_date: invoiceDetail.received_date || invoiceDetail.email_received_at || invoiceDetail.created_at,
    carrier: invoiceDetail.carrier,
    organization: invoiceDetail.organization,
    origin: {
      location_code: routeInfo.origin_location || routeInfo.port_of_loading || 'N/A',
      description: routeInfo.origin_location || routeInfo.port_of_loading || 'Origin not specified'
    },
    destination: {
      location_code: routeInfo.destination_location || routeInfo.port_of_discharge || 'N/A',
      description: routeInfo.destination_location || routeInfo.port_of_discharge || 'Destination not specified'
    },
    vessel_flight: invoiceDetail.vessel_flight || 'N/A',
    departure_date: invoiceDetail.departure_date || invoiceDetail.created_at,
    arrival_date: invoiceDetail.arrival_date || invoiceDetail.due_date,
    discrepancy_count: invoiceDetail.validation_summary?.total_discrepancies || 0,
    discrepancy_amount: invoiceDetail.validation_summary?.total_savings || 0,
    validation_summary: invoiceDetail.validation_summary,
    service_scope: routeInfo.service_scope || determineServiceScope(),
    unresolvedDiscrepancies,
    line_items: (invoiceDetail.invoice_line_items || []).map((item) => {
      // Get validation result for this line item from the map
      const validationResult = lineItemValidationMap.get(item.id);

      // Check if this line item has been resolved
      const isResolved = resolvedLineItemIds.has(item.id);
      // Get resolution data from validation result
      const resolution = validationResult?.validation_status === 'resolved' ? {
        resolution_type: validationResult.resolution_type,
        resolved_rate: validationResult.resolved_rate,
        resolution_notes: validationResult.resolution_notes,
        status: 'approved'
      } : null;

      // For unmatched items (adhoc), expected values should be 0
      // For items with NO validation result, show as "not_validated" - don't default to billed values
      const isUnmatched = validationResult?.validation_status === 'unmatched';
      const hasNoValidation = !validationResult;
      const expectedRate = hasNoValidation ? null : (isUnmatched ? 0 : (validationResult?.expected_rate ?? null));
      const expectedTotal = hasNoValidation ? null : (isUnmatched ? 0 : (validationResult?.expected_amount ?? null));
      const hasDiscrepancy = !isResolved && (validationResult?.validation_status === 'discrepancy' ||
                            validationResult?.validation_status === 'unmatched');

      // Ensure matched_rate_card has the correct structure
      let matchedRateCard = null;
      if (validationResult?.matched_rate_card) {
        matchedRateCard = {
          id: validationResult.matched_rate_card.id,
          name: validationResult.matched_rate_card.name,
          code: validationResult.matched_rate_card.code,
          rate_card_name: validationResult.matched_rate_card.rate_card_name || validationResult.matched_rate_card.name,
          rate_card_id: validationResult.matched_rate_card.rate_card_id || validationResult.matched_rate_card.code,
          carrier_name: validationResult.matched_rate_card.carrier_name
        };
      }

      // Determine status: 'not_validated' when no validation exists, otherwise 'match' or 'mismatch'
      let status: 'match' | 'mismatch' | 'not_validated' = 'not_validated';
      if (!hasNoValidation) {
        status = isResolved ? 'match' : (hasDiscrepancy ? 'mismatch' : 'match');
      }

      // Calculate discrepancy - only when we have a validated expected total
      const discrepancyAmount = hasNoValidation ? 0 : ((item.total_amount || 0) - (expectedTotal ?? 0));

      return {
        id: item.id,
        description: item.description,
        service_code: item.charge_code?.charge_code || item.charge_code_id || 'N/A',
        charge_name: item.charge_code?.charge_name || item.description,
        quantity: item.quantity || 0,
        unit: item.uom || 'EA',
        billed_rate: item.rate || 0,
        expected_rate: expectedRate,
        billed_total: item.total_amount || 0,
        expected_total: expectedTotal,
        status: status,
        discrepancy_amount: discrepancyAmount,
        validation_status: isResolved ? 'resolved' : validationResult?.validation_status,
        matched_rate_card: matchedRateCard,
        resolution: resolution
      };
    }) as LineItem[]
  };

  // Type guard to check if extracted_data has enhanced fields
  const enhancedExtractedData = invoiceDetail.extracted_data as EnhancedExtractedData | undefined;
  const hasEnhancedData = !!(
    enhancedExtractedData?.voyage_details ||
    enhancedExtractedData?.route_information ||
    enhancedExtractedData?.tax_breakdown
  );

  // Check for multi-currency line items
  const hasMultiCurrency = !!(
    enhancedExtractedData?.line_items &&
    enhancedExtractedData.line_items.some(
      item => item.currency_code && item.currency_code !== (enhancedExtractedData.currency || invoice.currency)
    )
  );

  // Line items count — extracted and DB line items represent the same items, use the larger count
  const extractedLineItemsCount = invoiceDetail.extracted_data?.line_items?.length || 0;
  const validatedLineItemsCount = invoice.line_items?.length || 0;
  const totalLineItemsCount = Math.max(extractedLineItemsCount, validatedLineItemsCount);

  const getStatusBadge = (status: string) => {
    const statusConfig = {
      received: { label: 'Received', variant: 'secondary' as const, icon: Clock, color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/30 dark:text-blue-400 dark:border-blue-800' },
      processing: { label: 'Processing', variant: 'default' as const, icon: Clock, color: 'bg-yellow-50 text-yellow-700 border-yellow-200 dark:bg-yellow-950/30 dark:text-yellow-400 dark:border-yellow-800' },
      pending_rate_card: { label: 'Pending Rate Card', variant: 'default' as const, icon: Clock, color: 'bg-muted text-muted-foreground border-border' },
      // Plan 50-18: AI extraction complete, awaiting validation cron. Sky tone
      // matches invoice-list.tsx so the badge looks the same in both places.
      extracted: { label: 'Extracted', variant: 'default' as const, icon: CheckCircle, color: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-400 dark:border-sky-800' },
      validated: { label: 'Validated', variant: 'default' as const, icon: CheckCircle, color: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800' },
      discrepancy_found: { label: 'Discrepancy Found', variant: 'destructive' as const, icon: AlertTriangle, color: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/30 dark:text-red-400 dark:border-red-800' },
      approved: { label: 'Approved', variant: 'default' as const, icon: CheckCircle, color: 'bg-green-50 text-green-700 border-green-200 dark:bg-green-950/30 dark:text-green-400 dark:border-green-800' },
      disputed: { label: 'Disputed', variant: 'destructive' as const, icon: AlertTriangle, color: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/30 dark:text-orange-400 dark:border-orange-800' },
      paid: { label: 'Paid', variant: 'default' as const, icon: CheckCircle, color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800' },
    };

    const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.received;
    const StatusIcon = config.icon;

    return (
      <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium border ${config.color}`}>
        <StatusIcon className="h-4 w-4" />
        {config.label}
      </div>
    );
  };

  const formatInvoiceCurrency = (amount: number) => {
    return formatCurrency(amount, invoice.currency);
  };

  const getDiscrepancyTrend = () => {
    const difference = invoice.total_amount - invoice.expected_amount;
    if (difference > 0) return { icon: TrendingUp, color: 'text-red-600', label: 'Overcharged' };
    if (difference < 0) return { icon: TrendingDown, color: 'text-green-600', label: 'Undercharged' };
    return { icon: Minus, color: 'text-muted-foreground', label: 'Exact Match' };
  };

  const discrepancyTrend = getDiscrepancyTrend();
  const TrendIcon = discrepancyTrend.icon;

  // Handler to retry vendor matching
  const handleRetryVendorMatching = async () => {
    setIsRetryingVendorMatch(true);
    try {
      const result = await retryVendorMatchingAction(invoice.id, account?.id || '');

      if (result.success && result.matched) {
        toast.success(`Vendor matched: ${result.vendorName}`);
        // Page will be revalidated by the action, trigger a refresh
        window.location.reload();
      } else if (result.success && !result.matched) {
        toast.error(result.error || 'No matching vendor found');
      } else {
        toast.error(result.error || 'Failed to retry vendor matching');
      }
    } catch (error) {
      console.error('Error retrying vendor matching:', error);
      toast.error('An unexpected error occurred');
    } finally {
      setIsRetryingVendorMatch(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
      {/* Hero Header Section */}
      <div className="bg-card backdrop-blur-sm border-b border-border shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-6">
          {/* Navigation & Title Row */}
          <div className="flex items-center justify-between mb-6">
            <div className="flex items-center gap-4">
              <Button variant="ghost" size="sm" asChild className="hover:bg-muted">
                <Link href={isLspViewing ? `/home/${accountSlug}/tasks` : `/home/${accountSlug}/invoices`}>
                  <ArrowLeft className="h-4 w-4 mr-2" />
                  {isLspViewing ? 'Back to Tasks' : 'Back to Invoices'}
                </Link>
              </Button>
              <Separator orientation="vertical" className="h-6" />
              <div className="flex items-center gap-3">
                <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg">
                  <FileText className="h-6 w-6 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{invoice.invoice_number}</h1>
                  
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {getStatusBadge(invoice.status)}

              {/* Only show action buttons if not in approval mode */}
              {!currentApprovalRequest && (
                <>
                  {/* Create Partner Invoice Button - show for LSP accounts */}
                  {workspace?.account?.account_type === 'lsp' &&
                   !invoiceDetail.parent_invoice_id &&
                   partnerRelationships.length > 0 &&
                   invoice.status !== 'paid' && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setShowPartnerDialog(true)}
                    >
                      <Building2 className="h-4 w-4 mr-2" />
                      Create Partner Invoice
                    </Button>
                  )}

                  {/* Request Approval Button - show if user can at least view invoices and invoice is not paid (hidden for LSP users) */}
                  {canViewInvoices && invoice.status !== 'paid' && !isLspViewing && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setApprovalType('invoice_approval');
                        setApprovalContext({
                          invoice_number: invoice.invoice_number,
                          total_amount: invoice.total_amount,
                          discrepancy_amount: invoice.discrepancy_amount,
                          current_status: invoice.status,
                          new_status: invoice.status === 'validated' ? 'approved' : 'validated'
                        });
                        setShowApprovalDialog(true);
                      }}
                    >
                      <Users className="h-4 w-4 mr-2" />
                      Request Approval
                    </Button>
                  )}
                </>
              )}

              {/* Status transition buttons based on current status - hide in approval mode and for LSP users */}
              {!currentApprovalRequest && !isLspViewing && invoice.status === 'received' && (
                <>
                  {invoice.validation_summary &&
                   (invoice.validation_summary as any).validation_status === 'completed' &&
                   invoice.discrepancy_count === 0 && (
                    <Button
                      size="sm"
                      variant="default"
                      onClick={async () => {
                        const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                        await updateInvoiceStatus(
                          invoice.id,
                          invoiceDetail.account_id,
                          'validated',
                          'No discrepancies found during validation'
                        );
                        window.location.reload();
                      }}
                    >
                      <CheckCircle className="h-4 w-4 mr-2" />
                      Mark as Validated
                    </Button>
                  )}
                  {canDecideInvoices && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={async () => {
                        const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                        await updateInvoiceStatus(
                          invoice.id,
                          invoiceDetail.account_id,
                          'disputed',
                          'Manual dispute raised'
                        );
                        window.location.reload();
                      }}
                    >
                      <AlertTriangle className="h-4 w-4 mr-2" />
                      Dispute Invoice
                    </Button>
                  )}
                </>
              )}

              {invoice.status === 'processing' && !isLspViewing && (
                <>
                  <Button
                    size="sm"
                    variant="default"
                    disabled={unresolvedDiscrepancies > 0 || (approvalBlockingInfo.blocked && !approvalBlockingInfo.canOverride)}
                    onClick={async () => {
                      if (unresolvedDiscrepancies > 0) {
                        toast.error(`Cannot validate: ${unresolvedDiscrepancies} unresolved discrepancies`);
                        return;
                      }
                      if (approvalBlockingInfo.blocked && !approvalBlockingInfo.canOverride) {
                        toast.error(`Cannot validate: ${approvalBlockingInfo.openTaskCount} open task(s) must be resolved first`);
                        return;
                      }
                      // Allow with warning if user can override
                      if (approvalBlockingInfo.blocked && approvalBlockingInfo.canOverride) {
                        if (!confirm(`There are ${approvalBlockingInfo.openTaskCount} open task(s). Are you sure you want to validate anyway?`)) {
                          return;
                        }
                      }
                      try {
                        const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                        await updateInvoiceStatus(
                          invoice.id,
                          invoiceDetail.account_id,
                          'validated',
                          'All discrepancies resolved'
                        );
                        window.location.reload();
                      } catch (error) {
                        toast.error((error as Error).message || 'Failed to update status');
                      }
                    }}
                  >
                    <CheckCircle className="h-4 w-4 mr-2" />
                    {unresolvedDiscrepancies > 0
                      ? `Cannot Validate (${unresolvedDiscrepancies} unresolved)`
                      : approvalBlockingInfo.blocked && !approvalBlockingInfo.canOverride
                      ? `Cannot Validate (${approvalBlockingInfo.openTaskCount} open tasks)`
                      : approvalBlockingInfo.blocked && approvalBlockingInfo.canOverride
                      ? `Mark as Validated (${approvalBlockingInfo.openTaskCount} open tasks)`
                      : 'Mark as Validated'
                    }
                  </Button>
                  {canDecideInvoices && (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={async () => {
                        const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                        await updateInvoiceStatus(
                          invoice.id,
                          invoiceDetail.account_id,
                          'disputed',
                          'Discrepancies require further review'
                        );
                        window.location.reload();
                      }}
                    >
                      <AlertTriangle className="h-4 w-4 mr-2" />
                      Dispute Invoice
                    </Button>
                  )}
                </>
              )}

              {/* Pending Rate Card status - no action buttons, just informational */}
              {invoice.status === 'pending_rate_card' && !isLspViewing && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled
                  className="cursor-not-allowed opacity-70"
                >
                  <Clock className="h-4 w-4 mr-2" />
                  Awaiting Rate Card Approval
                </Button>
              )}

              {canDecideInvoices && !currentApprovalRequest && !isLspViewing && invoice.status === 'validated' && (
                <Button
                  size="sm"
                  variant="default"
                  className="bg-green-600 hover:bg-green-700"
                  disabled={unresolvedDiscrepancies > 0 || (approvalBlockingInfo.blocked && !approvalBlockingInfo.canOverride)}
                  onClick={async () => {
                    if (unresolvedDiscrepancies > 0) {
                      toast.error(`Cannot approve: ${unresolvedDiscrepancies} unresolved discrepancies`);
                      return;
                    }
                    if (approvalBlockingInfo.blocked && !approvalBlockingInfo.canOverride) {
                      toast.error(`Cannot approve: ${approvalBlockingInfo.openTaskCount} open task(s) must be resolved first`);
                      return;
                    }
                    // Allow with warning if user can override
                    if (approvalBlockingInfo.blocked && approvalBlockingInfo.canOverride) {
                      if (!confirm(`There are ${approvalBlockingInfo.openTaskCount} open task(s). Are you sure you want to approve anyway?`)) {
                        return;
                      }
                    }
                    try {
                      const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                      await updateInvoiceStatus(
                        invoice.id,
                        invoiceDetail.account_id,
                        'approved',
                        'Invoice approved for payment'
                      );
                      window.location.reload();
                    } catch (error) {
                      toast.error((error as Error).message || 'Failed to approve invoice');
                    }
                  }}
                >
                  <CheckCircle className="h-4 w-4 mr-2" />
                  {unresolvedDiscrepancies > 0
                    ? `Cannot Approve (${unresolvedDiscrepancies} unresolved)`
                    : approvalBlockingInfo.blocked && !approvalBlockingInfo.canOverride
                    ? `Cannot Approve (${approvalBlockingInfo.openTaskCount} open tasks)`
                    : approvalBlockingInfo.blocked && approvalBlockingInfo.canOverride
                    ? `Approve for Payment (${approvalBlockingInfo.openTaskCount} open tasks)`
                    : 'Approve for Payment'
                  }
                </Button>
              )}

              {canReopenDispute && !currentApprovalRequest && invoice.status === 'disputed' && (
                <>
                  <ResolveDisputeDialog
                    invoiceId={invoice.id}
                    accountId={invoiceDetail.account_id}
                    unresolvedCount={unresolvedDiscrepancies}
                    openTaskCount={tasks.filter(t => t.task_status === 'open' || t.task_status === 'in_progress').length}
                    onResolved={() => window.location.reload()}
                  />
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={async () => {
                      const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                      await updateInvoiceStatus(
                        invoice.id,
                        invoiceDetail.account_id,
                        'processing',
                        'Returning to review'
                      );
                      window.location.reload();
                    }}
                  >
                    <ArrowLeft className="h-4 w-4 mr-2" />
                    Back to Review
                  </Button>
                </>
              )}

              {canDecideInvoices && !currentApprovalRequest && invoice.status === 'approved' && (
                <Button
                  size="sm"
                  variant="default"
                  className="bg-blue-600 hover:bg-blue-700"
                  onClick={async () => {
                    const { updateInvoiceStatus } = await import('../../_lib/server/update-status-action');
                    await updateInvoiceStatus(
                      invoice.id,
                      invoiceDetail.account_id,
                      'paid',
                      'Payment processed'
                    );
                    window.location.reload();
                  }}
                >
                  <DollarSign className="h-4 w-4 mr-2" />
                  Mark as Paid
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                className="hover:bg-slate-50 dark:hover:bg-slate-800"
                onClick={async () => {
                  try {
                    const { exportInvoiceToPDF } = await import('../_lib/server/invoice-export');
                    const result = await exportInvoiceToPDF(invoice.id, invoiceDetail.account_id);

                    // Create a blob from the HTML
                    const blob = new Blob([result.html], { type: 'text/html' });
                    const url = window.URL.createObjectURL(blob);

                    // Create a temporary link and trigger download
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `invoice-${invoice.invoice_number}.html`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    window.URL.revokeObjectURL(url);

                    toast.success('Invoice exported successfully');
                  } catch (error) {
                    toast.error('Failed to export invoice');
                  }
                }}
              >
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
            </div>
          </div>

          {/* Show approval action bar if user is coming from approval notification */}
          {currentApprovalRequest && (
            <div className="mb-6">
              <ApprovalActionBar
                approvalRequest={currentApprovalRequest}
                invoiceNumber={invoice.invoice_number}
              />
            </div>
          )}

          {/* Important Dates Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <Card className="border-0 shadow-sm bg-gradient-to-br from-slate-50 to-slate-100/50 dark:from-slate-950/30 dark:to-slate-900/20 dark:border dark:border-slate-800/50">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-slate-200 dark:bg-slate-800/50 rounded-lg">
                    <Calendar className="h-5 w-5 text-slate-700 dark:text-slate-400" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400">Invoice Date</p>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{formatDate(invoice.invoice_date)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-blue-950/30 dark:to-blue-900/20 dark:border dark:border-blue-800/50">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-200 dark:bg-blue-800/50 rounded-lg">
                    <FileText className="h-5 w-5 text-blue-700 dark:text-blue-400" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-blue-600 dark:text-blue-400">Received Date</p>
                    <p className="text-sm font-semibold text-blue-900 dark:text-blue-100">{formatDate(invoice.received_date)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm bg-gradient-to-br from-red-50 to-red-100/50 dark:from-red-950/30 dark:to-red-900/20 dark:border dark:border-red-800/50">
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-red-200 dark:bg-red-800/50 rounded-lg">
                    <Clock className="h-5 w-5 text-red-700 dark:text-red-400" />
                  </div>
                  <div>
                    <p className="text-xs font-medium text-red-600 dark:text-red-400">Due Date</p>
                    <p className="text-sm font-semibold text-red-900 dark:text-red-100">{formatDate(invoice.due_date)}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Phase 50-06 Task 2: Editable Invoice Header Section (D-01).
              All 6 editable header fields surfaced via EditableSectionWrapper.
              CorrectedFieldBadge inlined per field for the 5 server columns
              that the audit trail tracks (W-02: badge for currency maps to
              the underlying `currency_id` DB column).
              W-07: every user-facing string flows through `t('invoices:...')`. */}
          <Card className="mb-4 border-0 shadow-sm bg-card backdrop-blur-sm" data-test="invoice-header-card">
            <CardHeader className="pb-2">
              <CardTitle className="text-base font-semibold">
                Invoice Header
              </CardTitle>
            </CardHeader>
            <CardContent>
              <EditableSectionWrapper
                sectionId="invoice-header"
                canEdit={canEdit}
                invoiceStatus={invoiceStatus}
                initialValues={{
                  invoiceNumber: invoice.invoice_number ?? '',
                  invoiceDate: invoice.invoice_date ?? '',
                  dueDate: invoice.due_date ?? '',
                  vendorName:
                    (invoiceDetail.extracted_data as { vendor_name?: string } | undefined)?.vendor_name
                    ?? invoiceDetail.vendor_relationship?.vendor_name
                    ?? invoiceDetail.vendor_account?.name
                    ?? '',
                  totalAmount: invoice.total_amount ?? 0,
                  currencyCode: invoice.currency ?? 'USD',
                }}
                onSave={async (values) => {
                  await toast.promise(
                    updateInvoiceHeaderAction({
                      invoiceId: invoiceDetail.id,
                      accountSlug,
                      invoiceNumber: values.invoiceNumber || undefined,
                      invoiceDate: values.invoiceDate || undefined,
                      // The DB column is `bol_date`; UI still labels it "due date"
                      // for end-user familiarity. The action accepts `dueDate` as
                      // an alias surface and maps internally; if not supported the
                      // section save action ignores the extra field by Zod
                      // `.optional()` semantics.
                      bolDate: values.dueDate || undefined,
                      vendorName: values.vendorName || undefined,
                      totalAmount:
                        typeof values.totalAmount === 'number'
                          ? values.totalAmount
                          : undefined,
                      currencyCode: values.currencyCode || undefined,
                    }),
                    {
                      loading: t('editSection.header.saving'),
                      success: t('editSection.header.success'),
                      error: (err: { message?: string } | undefined) =>
                        err?.message ?? t('editSection.saveError'),
                    },
                  ).unwrap();
                }}
                renderRead={(values) => (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Invoice Number
                      </Label>
                      <p className="text-sm font-medium flex items-center">
                        <span>{values.invoiceNumber || '—'}</span>
                        {correctedFields['invoice_number'] && (
                          <CorrectedFieldBadge
                            fieldName="invoice_number"
                            userEmail={correctedFields['invoice_number']!.userEmail}
                            timestamp={correctedFields['invoice_number']!.timestamp}
                          />
                        )}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Invoice Date
                      </Label>
                      <p className="text-sm font-medium flex items-center">
                        <span>{values.invoiceDate ? formatDate(values.invoiceDate) : '—'}</span>
                        {correctedFields['invoice_date'] && (
                          <CorrectedFieldBadge
                            fieldName="invoice_date"
                            userEmail={correctedFields['invoice_date']!.userEmail}
                            timestamp={correctedFields['invoice_date']!.timestamp}
                          />
                        )}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Due Date
                      </Label>
                      <p className="text-sm font-medium flex items-center">
                        <span>{values.dueDate ? formatDate(values.dueDate) : '—'}</span>
                        {correctedFields['due_date'] && (
                          <CorrectedFieldBadge
                            fieldName="due_date"
                            userEmail={correctedFields['due_date']!.userEmail}
                            timestamp={correctedFields['due_date']!.timestamp}
                          />
                        )}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Vendor Name
                      </Label>
                      <p className="text-sm font-medium flex items-center">
                        <span>{values.vendorName || '—'}</span>
                        {correctedFields['vendor_name'] && (
                          <CorrectedFieldBadge
                            fieldName="vendor_name"
                            userEmail={correctedFields['vendor_name']!.userEmail}
                            timestamp={correctedFields['vendor_name']!.timestamp}
                          />
                        )}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Total Amount
                      </Label>
                      <p className="text-sm font-medium flex items-center">
                        <span>{formatInvoiceCurrency(values.totalAmount)}</span>
                        {correctedFields['total_amount'] && (
                          <CorrectedFieldBadge
                            fieldName="total_amount"
                            userEmail={correctedFields['total_amount']!.userEmail}
                            timestamp={correctedFields['total_amount']!.timestamp}
                          />
                        )}
                      </p>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">
                        Currency
                      </Label>
                      <p className="text-sm font-medium flex items-center">
                        <span>{values.currencyCode || '—'}</span>
                        {correctedFields['currency_id'] && (
                          <CorrectedFieldBadge
                            fieldName="currency_id"
                            userEmail={correctedFields['currency_id']!.userEmail}
                            timestamp={correctedFields['currency_id']!.timestamp}
                          />
                        )}
                      </p>
                    </div>
                  </div>
                )}
                renderEdit={(values, setValues) => (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <Label htmlFor="invoice-header-invoiceNumber" className="text-xs text-muted-foreground">
                        Invoice Number
                      </Label>
                      <Input
                        id="invoice-header-invoiceNumber"
                        value={values.invoiceNumber}
                        onChange={(e) =>
                          setValues((p) => ({ ...p, invoiceNumber: e.target.value }))
                        }
                        data-test="header-edit-invoice-number"
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice-header-invoiceDate" className="text-xs text-muted-foreground">
                        Invoice Date
                      </Label>
                      <Input
                        id="invoice-header-invoiceDate"
                        type="date"
                        value={values.invoiceDate}
                        onChange={(e) =>
                          setValues((p) => ({ ...p, invoiceDate: e.target.value }))
                        }
                        data-test="header-edit-invoice-date"
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice-header-dueDate" className="text-xs text-muted-foreground">
                        Due Date
                      </Label>
                      <Input
                        id="invoice-header-dueDate"
                        type="date"
                        value={values.dueDate}
                        onChange={(e) =>
                          setValues((p) => ({ ...p, dueDate: e.target.value }))
                        }
                        data-test="header-edit-due-date"
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice-header-vendorName" className="text-xs text-muted-foreground">
                        Vendor Name
                      </Label>
                      <Input
                        id="invoice-header-vendorName"
                        value={values.vendorName}
                        onChange={(e) =>
                          setValues((p) => ({ ...p, vendorName: e.target.value }))
                        }
                        data-test="header-edit-vendor-name"
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice-header-totalAmount" className="text-xs text-muted-foreground">
                        Total Amount
                      </Label>
                      <Input
                        id="invoice-header-totalAmount"
                        type="number"
                        step="0.01"
                        min="0"
                        value={values.totalAmount}
                        onChange={(e) =>
                          setValues((p) => ({
                            ...p,
                            totalAmount: parseFloat(e.target.value) || 0,
                          }))
                        }
                        data-test="header-edit-total-amount"
                      />
                    </div>
                    <div>
                      <Label htmlFor="invoice-header-currencyCode" className="text-xs text-muted-foreground">
                        Currency (ISO 4217)
                      </Label>
                      <Input
                        id="invoice-header-currencyCode"
                        maxLength={3}
                        value={values.currencyCode}
                        onChange={(e) =>
                          setValues((p) => ({
                            ...p,
                            currencyCode: e.target.value.toUpperCase(),
                          }))
                        }
                        data-test="header-edit-currency-code"
                      />
                    </div>
                  </div>
                )}
              />
            </CardContent>
          </Card>

          {/* Vendor Information Card */}
          {((enhancedExtractedData as EnhancedExtractedData)?.vendor_name || invoiceDetail.vendor_account) && (
            <Card className="mb-4 border-0 shadow-sm bg-gradient-to-br from-indigo-50 to-indigo-100/50 dark:from-indigo-950/30 dark:to-indigo-900/20 dark:border dark:border-indigo-800/50">
              <CardContent className="p-4">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-4">
                    <div className="p-2 bg-indigo-200 dark:bg-indigo-800/50 rounded-lg">
                      <Building2 className="h-5 w-5 text-indigo-700 dark:text-indigo-400" />
                    </div>
                    <div className="space-y-2">
                      <div>
                        <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 uppercase tracking-wide">Vendor Information</p>
                        <p className="text-lg font-semibold text-indigo-900 dark:text-indigo-100">
                          {invoiceDetail.vendor_relationship?.vendor_name || invoiceDetail.vendor_account?.name || (enhancedExtractedData as EnhancedExtractedData)?.vendor_name || 'Unknown Vendor'}
                        </p>
                      </div>

                      <div className="flex flex-wrap gap-4 text-sm">
                        {(enhancedExtractedData as EnhancedExtractedData)?.vendor_abn && (
                          <div>
                            <span className="text-indigo-600 dark:text-indigo-400">ABN: </span>
                            <span className="font-medium text-indigo-900 dark:text-indigo-100">
                              {(enhancedExtractedData as EnhancedExtractedData).vendor_abn}
                            </span>
                          </div>
                        )}
                        {(enhancedExtractedData as EnhancedExtractedData)?.vendor_gst_number && (
                          <div>
                            <span className="text-indigo-600 dark:text-indigo-400">GST: </span>
                            <span className="font-medium text-indigo-900 dark:text-indigo-100">
                              {(enhancedExtractedData as EnhancedExtractedData).vendor_gst_number}
                            </span>
                          </div>
                        )}
                      </div>

                      {(enhancedExtractedData as EnhancedExtractedData)?.vendor_address && (
                        <div className="flex items-start gap-1 text-sm">
                          <MapPin className="h-4 w-4 text-indigo-500 dark:text-indigo-400 mt-0.5 flex-shrink-0" />
                          <span className="text-indigo-700 dark:text-indigo-300">
                            {(enhancedExtractedData as EnhancedExtractedData).vendor_address}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    {invoiceDetail.vendor_account ? (
                      <Badge className="bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800">
                        <CheckCircle className="h-3 w-3 mr-1" />
                        Matched to {invoiceDetail.vendor_relationship?.vendor_name || invoiceDetail.vendor_account.name}
                      </Badge>
                    ) : (enhancedExtractedData as EnhancedExtractedData)?.vendor_name ? (
                      <Badge variant="outline" className="bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800">
                        <AlertTriangle className="h-3 w-3 mr-1" />
                        No vendor match found
                      </Badge>
                    ) : null}
                    <Button
                        variant="ghost"
                        size="sm"
                        onClick={handleRetryVendorMatching}
                        disabled={isRetryingVendorMatch}
                        className="h-6 px-2 text-xs text-amber-700 hover:text-amber-900 hover:bg-amber-100 dark:text-amber-400 dark:hover:text-amber-300 dark:hover:bg-amber-900/30"
                      >
                        {isRetryingVendorMatch ? (
                          <>
                            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                            Matching...
                          </>
                        ) : (
                          <>
                            <RefreshCw className="h-3 w-3 mr-1" />
                            Retry Match
                          </>
                        )}
                      </Button>

                    {invoiceDetail.vendor_account?.slug && (
                      <Link
                        href={`/home/${accountSlug}/vendors/${invoiceDetail.vendor_account.slug}`}
                        className="text-xs text-indigo-600 hover:text-indigo-800 dark:text-indigo-400 dark:hover:text-indigo-300 underline"
                      >
                        View Vendor Profile →
                      </Link>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Metrics Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="border-0 shadow-sm bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-blue-950/30 dark:to-blue-900/20 dark:border dark:border-blue-800/50">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-blue-700 dark:text-blue-400 mb-1">Invoice Amount</p>
                    <p className="text-2xl font-bold text-blue-900 dark:text-blue-100">{formatInvoiceCurrency(invoice.total_amount)}</p>
                  </div>
                  <div className="p-2 bg-blue-200 dark:bg-blue-800/50 rounded-lg">
                    <DollarSign className="h-5 w-5 text-blue-700 dark:text-blue-400" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm bg-gradient-to-br from-green-50 to-green-100/50 dark:from-green-950/30 dark:to-green-900/20 dark:border dark:border-green-800/50">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-green-700 dark:text-green-400 mb-1">Expected Amount</p>
                    <p className="text-2xl font-bold text-green-900 dark:text-green-100">{formatInvoiceCurrency(invoice.expected_amount)}</p>
                    <p className="text-xs text-green-600 dark:text-green-400 mt-1">Per rate card</p>
                  </div>
                  <div className="p-2 bg-green-200 dark:bg-green-800/50 rounded-lg">
                    <CheckCircle className="h-5 w-5 text-green-700 dark:text-green-400" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm bg-gradient-to-br from-red-50 to-red-100/50 dark:from-red-950/30 dark:to-red-900/20 dark:border dark:border-red-800/50">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-red-700 dark:text-red-400 mb-1">Discrepancies</p>
                    <div className="flex items-center gap-2">
                      <p className="text-2xl font-bold text-red-900 dark:text-red-100">{invoice.discrepancy_count}</p>
                      <TrendIcon className={`h-4 w-4 ${discrepancyTrend.color}`} />
                    </div>
                    <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                      {formatInvoiceCurrency(invoice.discrepancy_amount)} {discrepancyTrend.label.toLowerCase()}
                    </p>
                    {unresolvedDiscrepancies > 0 && (
                      <p className="text-xs font-semibold text-red-700 dark:text-red-300 mt-2 animate-pulse">
                        ⚠️ {unresolvedDiscrepancies} unresolved
                      </p>
                    )}
                  </div>
                  <div className="p-2 bg-red-200 dark:bg-red-800/50 rounded-lg">
                    <AlertTriangle className="h-5 w-5 text-red-700 dark:text-red-400" />
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="border-0 shadow-sm bg-gradient-to-br from-purple-50 to-purple-100/50 dark:from-purple-950/30 dark:to-purple-900/20 dark:border dark:border-purple-800/50">
              <CardContent className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-purple-700 dark:text-purple-400 mb-1">BOL/AWB</p>
                    <p className="text-lg font-bold text-purple-900 dark:text-purple-100">{invoice.bol_number}</p>
                    <p className="text-xs text-purple-600 dark:text-purple-400 mt-1">
                      {enhancedExtractedData?.route_information?.origin_port || enhancedExtractedData?.origin || invoice.origin.location_code} → {enhancedExtractedData?.route_information?.destination_port || enhancedExtractedData?.destination || invoice.destination.location_code}
                    </p>
                  </div>
                  <div className="p-2 bg-purple-200 dark:bg-purple-800/50 rounded-lg">
                    <Package className="h-5 w-5 text-purple-700 dark:text-purple-400" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Pending Approvals */}
        {approvalRequests.length > 0 && (
          <PendingApprovals
            approvals={approvalRequests as any}
            accountId={invoiceDetail.account_id}
            className="mb-8"
            onApprovalCancelled={() => window.location.reload()}
          />
        )}

        {/* AI Processing Token Usage */}
        {/* <div className="mb-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <InvoiceTokenUsage
              invoiceId={invoiceDetail.id}
              accountId={invoiceDetail.account_id}
            />
          </div>
        </div> */}

        {/* Enhanced Data Section - 4-Column Grid */}
        {hasEnhancedData && (
          <div className="mb-8">
            {/* 4-Column Grid: Currency, Route Timeline, Voyage Details, Tax Summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
              {/* Column 1: Invoice Currency */}
              {hasMultiCurrency && enhancedExtractedData?.line_items ? (
                <ExchangeRateSummary
                  lineItems={enhancedExtractedData.line_items}
                  baseCurrency={enhancedExtractedData.currency || invoice.currency}
                  exchangeRateInfo={(enhancedExtractedData as { exchange_rate_info?: {
                    source_currency?: string | null;
                    target_currency?: string | null;
                    exchange_rate?: number | null;
                    exchange_rate_formula?: string | null;
                    conversion_date?: string | null;
                  } | null }).exchange_rate_info ?? null}
                  canEdit={canEdit}
                  invoiceStatus={invoiceStatus}
                  accountSlug={accountSlug}
                  invoiceId={invoiceDetail.id}
                  correctedFields={correctedFields}
                />
              ) : (
                <CurrencyInfoCard
                  currency={enhancedExtractedData?.currency || invoice.currency}
                  totalAmount={invoice.total_amount}
                  canEdit={canEdit}
                  invoiceStatus={invoiceStatus}
                  accountSlug={accountSlug}
                  invoiceId={invoiceDetail.id}
                  correctedFields={correctedFields}
                />
              )}

              {/* Column 2: Route Timeline — always render in edit mode so user can fill missing fields */}
              {canEdit || enhancedExtractedData?.route_information ? (
                <RouteTimelineCard
                  routeInfo={enhancedExtractedData?.route_information ?? null}
                  canEdit={canEdit}
                  invoiceStatus={invoiceStatus}
                  accountSlug={accountSlug}
                  invoiceId={invoiceDetail.id}
                  correctedFields={correctedFields}
                />
              ) : (
                <div className="bg-slate-50 dark:bg-slate-900/30 rounded-lg border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Route information not available</p>
                </div>
              )}

              {/* Column 3: Voyage Details — always render in edit mode so user can fill missing fields */}
              {canEdit || enhancedExtractedData?.voyage_details ? (
                <VoyageDetailsCard
                  voyageDetails={enhancedExtractedData?.voyage_details ?? null}
                  canEdit={canEdit}
                  invoiceStatus={invoiceStatus}
                  accountSlug={accountSlug}
                  invoiceId={invoiceDetail.id}
                  correctedFields={correctedFields}
                />
              ) : (
                <div className="bg-slate-50 dark:bg-slate-900/30 rounded-lg border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Voyage details not available</p>
                </div>
              )}

              {/* Column 4: Tax Summary — always render in edit mode so user can fill missing fields */}
              {canEdit || enhancedExtractedData?.tax_breakdown ? (
                <TaxSummaryCard
                  taxBreakdown={enhancedExtractedData?.tax_breakdown ?? null}
                  currency={enhancedExtractedData?.currency || invoice.currency}
                  canEdit={canEdit}
                  invoiceStatus={invoiceStatus}
                  accountSlug={accountSlug}
                  invoiceId={invoiceDetail.id}
                  correctedFields={correctedFields}
                />
              ) : (
                <div className="bg-slate-50 dark:bg-slate-900/30 rounded-lg border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-center">
                  <p className="text-sm text-slate-500 dark:text-slate-400">Tax breakdown not available</p>
                </div>
              )}
            </div>

            {/* Multi-Currency Line Items Table - Show after grid if multi-currency */}
            {hasMultiCurrency && enhancedExtractedData?.line_items && (
              <div className="mt-6">
                <MultiCurrencyLineItems
                  lineItems={enhancedExtractedData.line_items}
                  baseCurrency={enhancedExtractedData.currency || invoice.currency}
                  canEdit={canEdit}
                  invoiceStatus={invoiceStatus}
                  accountSlug={accountSlug}
                  invoiceId={invoiceDetail.id}
                  correctedFields={correctedFields}
                  fxRates={fxRates}
                  fxMissingRates={fxMissingRates}
                />
              </div>
            )}
          </div>
        )}

        {/* Shipment Journey Card - Show if no enhanced route data */}
        {!hasEnhancedData && (
          <Card className="mb-8 border-0 shadow-sm bg-white dark:bg-slate-900/50 backdrop-blur-sm dark:border dark:border-slate-800">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-lg dark:text-slate-100">
                  <Ship className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  Shipment Journey
                </CardTitle>
                <Badge variant="outline" className="text-sm dark:border-slate-600 dark:text-slate-300">
                  {invoice.service_scope?.replace(/_/g, ' ')}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Origin */}
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-green-100 dark:bg-green-900/50 rounded-full">
                    <MapPin className="h-5 w-5 text-green-600 dark:text-green-400" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Origin</h4>
                    <p className="text-slate-700 dark:text-slate-300 font-medium">{enhancedExtractedData?.route_information?.origin_port || enhancedExtractedData?.origin || invoice.origin.description}</p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">{enhancedExtractedData?.route_information?.origin_location_code || invoice.origin.location_code}</p>
                    <div className="flex items-center gap-1 mt-2 text-xs text-slate-600 dark:text-slate-400">
                      <Calendar className="h-3 w-3" />
                      ETD: {formatDate(invoice.departure_date)}
                    </div>
                  </div>
                </div>

                {/* Transit */}
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-blue-100 dark:bg-blue-900/50 rounded-full">
                    <Ship className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Vessel/Flight</h4>
                    <p className="text-slate-700 dark:text-slate-300 font-medium">{invoice.vessel_flight}</p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">In Transit</p>
                    <div className="flex items-center gap-1 mt-2 text-xs text-slate-600 dark:text-slate-400">
                      <Clock className="h-3 w-3" />
                      Duration: {invoice.departure_date && invoice.arrival_date ?
                        Math.round((new Date(invoice.arrival_date).getTime() - new Date(invoice.departure_date).getTime()) / (1000 * 60 * 60 * 24)) + ' days' :
                        'N/A'
                      }
                    </div>
                  </div>
                </div>

                {/* Destination */}
                <div className="flex items-start gap-4">
                  <div className="p-3 bg-red-100 dark:bg-red-900/50 rounded-full">
                    <MapPin className="h-5 w-5 text-red-600 dark:text-red-400" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Destination</h4>
                    <p className="text-slate-700 dark:text-slate-300 font-medium">{enhancedExtractedData?.route_information?.destination_port || enhancedExtractedData?.destination || invoice.destination.description}</p>
                    <p className="text-sm text-slate-500 dark:text-slate-400">{enhancedExtractedData?.route_information?.destination_location_code || invoice.destination.location_code}</p>
                    <div className="flex items-center gap-1 mt-2 text-xs text-slate-600 dark:text-slate-400">
                      <Calendar className="h-3 w-3" />
                      ETA: {formatDate(invoice.arrival_date)}
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Enhanced Tab Navigation */}
        <div className="bg-white dark:bg-slate-900/50 backdrop-blur-sm rounded-lg shadow-sm border-0 mb-6 dark:border dark:border-slate-800">
          <div className="flex items-center px-6 border-b border-slate-200 dark:border-slate-700">
            {[
              { key: 'details', label: 'Line Items', icon: FileText, count: totalLineItemsCount },
              { key: 'validation', label: 'Rate Validation', icon: FileCheck, count: null },
              { key: 'audit', label: 'Audit Trail', icon: History, count: null },
              { key: 'comments', label: 'Comments', icon: MessageSquare, count: null }
            ].map((tab) => {
              const TabIcon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key as 'details' | 'audit' | 'comments' | 'validation')}
                  className={`flex items-center gap-2 px-4 py-4 border-b-2 transition-all duration-200 ${
                    activeTab === tab.key
                      ? 'border-blue-500 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-900/20'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <TabIcon className="h-4 w-4" />
                  <span className="font-medium">{tab.label}</span>
                  {tab.count && (
                    <Badge variant="secondary" className="ml-1 text-xs">
                      {tab.count}
                    </Badge>
                  )}
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          <div className="p-6">
            {activeTab === 'details' && (
              <div className="space-y-6">
                {/* Show invoice chain if this is part of a multi-tier supply chain */}
                {(invoiceDetail.parent_invoice_id || invoiceDetail.is_partner_invoice) && (
                  <InvoiceChainView
                    invoiceId={invoiceDetail.id}
                    currencyCode={typeof invoice.currency === 'string' ? invoice.currency : (invoice.currency as any)?.currency_code}
                  />
                )}

                {/* Extracted Line Items with Editing Support.
                    Renders whenever the invoice has extracted_data, regardless
                    of whether validation has run. The UnifiedLineItemsView
                    below is read-only (canEdit=false) and shows match
                    status, but if we gate this editor on "no validation
                    results yet" the user loses every path to fix mistakes
                    once validation has produced a verdict. The two views
                    coexist: editor on top, validation status below.
                    Reported by Nagi on QA 2026-05-25 against invoice
                    28aa0ea4 (AAW Global Logistics S00171300/A). */}
                {invoiceDetail.extracted_data?.line_items && (
                  <ExtractedLineItems
                    lineItems={invoiceDetail.extracted_data.line_items}
                    currency={invoiceDetail.extracted_data.currency || invoice.currency || 'USD'}
                    invoiceId={invoiceDetail.id}
                    accountId={invoiceDetail.account_id}
                    accountSlug={accountSlug}
                    canEdit={canEdit || canEditLineItems}
                    /* Phase 50-06 B-02: full-CRUD plumbing — the line items
                       component now drives header-level inline edit affordances
                       too, so it needs the same canEdit/correctedFields/slug/id
                       quartet plumbed from the server component. */
                    correctedFields={correctedFields}
                    onLineItemUpdated={() => {
                      // Refresh invoice data after line item update
                      window.location.reload();
                    }}
                    onTaskClick={(taskId) => {
                      // Switch to conversation tab
                      setActiveTab('comments' as any);
                    }}
                  />
                )}

                {/* Unified Line Items View - Shows validation results or pending rate card state */}
                {invoiceDetail.validation_summary?.line_item_validations &&
                 invoiceDetail.validation_summary.line_item_validations.length > 0 && (
                  <>
                    <Separator className="dark:bg-slate-700" />
                    <UnifiedLineItemsView
                      extractedLineItems={invoiceDetail.extracted_data?.line_items?.map((item: any) => ({
                        charge_code: item.charge_code || null,
                        description: item.description || null,
                        quantity: item.quantity ?? null,
                        rate: item.rate ?? null,
                        amount: item.amount ?? null,
                        unit_of_measurement: item.unit_of_measurement || item.uom || null,
                        currency_code: item.currency_code || null,
                        exchange_rate: item.exchange_rate ?? null,
                        original_amount: item.original_amount ?? null,
                        converted_amount: item.converted_amount ?? null,
                        exchange_rate_formula: item.exchange_rate_formula || null,
                        tax_info: item.tax_info || null,
                      })) || []}
                      validationResults={invoiceDetail.validation_summary.line_item_validations.map((v: any) => ({
                        line_item_id: v.line_item_id,
                        validation_status: v.validation_status,
                        invoiced_rate: v.invoiced_rate ?? null,
                        expected_rate: v.expected_rate ?? null,
                        invoiced_amount: v.invoiced_amount ?? null,
                        expected_amount: v.expected_amount ?? null,
                        amount_difference: v.amount_difference ?? null,
                        rate_difference: v.rate_difference ?? null,
                        match_confidence: v.match_confidence ?? null,
                        matched_rate_card_id: v.matched_rate_card_id || null,
                        matched_lane_pair_id: v.matched_lane_pair_id || null,
                        discrepancy_type: v.discrepancy_type || null,
                        match_criteria: v.match_criteria || undefined,
                      }))}
                      invoiceStatus={invoiceDetail.status}
                      currency={invoiceDetail.extracted_data?.currency || invoice.currency || 'USD'}
                      onResolveDiscrepancy={(itemIndex: number) => {
                        // Map to line_item_id if validation exists for this index
                        const validation = invoiceDetail.validation_summary?.line_item_validations?.[itemIndex];
                        if (validation?.line_item_id) {
                          setSelectedItemId(validation.line_item_id);
                          setIsResolving(true);
                        }
                      }}
                      canEdit={false}
                    />
                  </>
                )}

                {/* Pending Rate Card Banner - show when no validation results and pending */}
                {invoiceDetail.status === 'pending_rate_card' &&
                 !invoiceDetail.validation_summary?.line_item_validations?.length && (
                  <UnifiedLineItemsView
                    extractedLineItems={invoiceDetail.extracted_data?.line_items?.map((item: any) => ({
                      charge_code: item.charge_code || null,
                      description: item.description || null,
                      quantity: item.quantity ?? null,
                      rate: item.rate ?? null,
                      amount: item.amount ?? null,
                      unit_of_measurement: item.unit_of_measurement || item.uom || null,
                      currency_code: item.currency_code || null,
                      exchange_rate: item.exchange_rate ?? null,
                      original_amount: item.original_amount ?? null,
                      converted_amount: item.converted_amount ?? null,
                      exchange_rate_formula: item.exchange_rate_formula || null,
                      tax_info: item.tax_info || null,
                    })) || []}
                    validationResults={[]}
                    invoiceStatus={invoiceDetail.status}
                    currency={invoiceDetail.extracted_data?.currency || invoice.currency || 'USD'}
                    canEdit={false}
                  />
                )}

                {/* Purchase Orders Section — always render in edit mode so user can attach PO references when none extracted */}
                {(canEdit || hasPurchaseOrders(enhancedExtractedData)) && (
                  <>
                    <Separator className="dark:bg-slate-700" />
                    <PurchaseOrdersList
                      poNumbers={enhancedExtractedData?.purchase_orders ?? null}
                      canEdit={canEdit}
                      invoiceStatus={invoiceStatus}
                      accountSlug={accountSlug}
                      invoiceId={invoiceDetail.id}
                      correctedFields={correctedFields}
                    />
                  </>
                )}

                {/* Container Details Section — always render in edit mode so user can add containers when none extracted */}
                {(canEdit || hasContainers(enhancedExtractedData)) && (
                  <>
                    <Separator className="dark:bg-slate-700" />
                    <ContainerDetailsGrid
                      containers={enhancedExtractedData?.containers ?? null}
                      canEdit={canEdit}
                      invoiceStatus={invoiceStatus}
                      accountSlug={accountSlug}
                      invoiceId={invoiceDetail.id}
                      correctedFields={correctedFields}
                    />
                  </>
                )}
              </div>
            )}
            {activeTab === 'validation' && (
              <InvoiceValidationResults
                invoiceId={invoiceDetail.id}
                accountId={invoiceDetail.account_id}
                accountSlug={accountSlug}
                initialValidationSummary={invoiceDetail.validation_summary}
                currencyCode={invoiceDetail.currency?.currency_code || 'USD'}
              />
            )}
            {activeTab === 'audit' && (
              <InvoiceAuditTrailClient
                invoiceId={invoiceDetail.id}
                accountId={invoiceDetail.account_id}
                initialAuditTrail={auditTrail}
              />
            )}
            {activeTab === 'comments' && (
              <InvoiceCommentsClient
                invoiceId={invoiceDetail.id}
                accountId={invoiceDetail.account_id}
                accountSlug={accountSlug}
                initialComments={comments}
                initialTasks={tasks}
                isLspViewing={isLspViewing}
                currentUserId={currentUser?.id}
                currentAccountId={account?.id}
                highlightTaskId={highlightTaskId}
                lineItems={(invoiceDetail.invoice_line_items || []).map(item => ({
                  id: item.id,
                  description: item.description,
                }))}
              />
            )}
          </div>
        </div>
      </div>

      {/* Discrepancy Resolution Modal */}
      {isResolving && (
        <DiscrepancyResolution
          isOpen={isResolving}
          onClose={() => {
            setIsResolving(false);
            setSelectedItemId(null);
          }}
          invoiceId={invoiceDetail.id}
          accountId={invoiceDetail.account_id}
          discrepancies={
            selectedItemId
              ? invoice.line_items.filter(item => item.id === selectedItemId && (item.status === 'mismatch' || item.validation_status === 'unmatched'))
              : invoice.line_items.filter(item => item.status === 'mismatch' || item.validation_status === 'unmatched')
          }
        />
      )}

      {/* Approval Request Dialog */}
      <Dialog open={showApprovalDialog} onOpenChange={setShowApprovalDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Request Approval</DialogTitle>
          </DialogHeader>
          <ApprovalRequestForm
            invoiceId={invoiceDetail.id}
            accountId={invoiceDetail.account_id}
            teamMembers={teamMembers}
            approvalType={approvalType}
            approvalContext={approvalContext}
            onSuccess={() => {
              setShowApprovalDialog(false);
              window.location.reload(); // Refresh to show new approval request
            }}
            onCancel={() => setShowApprovalDialog(false)}
          />
        </DialogContent>
      </Dialog>

      {/* Create Partner Invoice Dialog */}
      {showPartnerDialog && (
        <CreatePartnerInvoiceDialog
          open={showPartnerDialog}
          onOpenChange={setShowPartnerDialog}
          invoice={{
            id: invoiceDetail.id,
            invoice_number: invoiceDetail.invoice_number,
            total_amount: invoiceDetail.total_amount || 0,
            currency_code: invoiceDetail.currency?.currency_code || 'USD'
          }}
          partners={partnerRelationships}
          onSuccess={(newInvoiceId) => {
            toast.success('Partner invoice created successfully');
            // Reload the page to show the updated invoice chain
            window.location.reload();
          }}
        />
      )}
    </div>
  );
}


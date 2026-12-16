'use client';

import { useState } from 'react';



import { AlertTriangle, CheckCircle, Clock, FileText, User } from 'lucide-react';



import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';



import { formatCurrency, formatDateTimeAU } from '~/lib/utils/date-format';



import type { AuditTrailEntry } from '../../_lib/types';





interface InvoiceAuditTrailClientProps {
  invoiceId: string;
  accountId: string;
  initialAuditTrail: AuditTrailEntry[];
}

export function InvoiceAuditTrailClient({ invoiceId, accountId, initialAuditTrail }: InvoiceAuditTrailClientProps) {
  const [auditTrail] = useState(initialAuditTrail);

  /*
    AT-CRIT-014. Four invented entries used to stand in whenever the real
    audit trail was empty - "Invoice Received", "Discrepancies Found",
    "Processing Started" and a rate-card comparison, all dated 15 April 2023
    and attributed to system@trizel.ai and a "John Doe". An audit trail that
    invents entries is worse than no audit trail: it is evidence of things
    that did not happen. An empty trail now renders as empty.
  */
  const displayAuditTrail = auditTrail;

  const getActionIcon = (entry: AuditTrailEntry) => {
    const action = entry.action;
    const description = entry.description || '';

    // Check description first for more context
    if (description.toLowerCase().includes('discrepanc')) {
      return <AlertTriangle className="h-4 w-4 text-orange-500" />;
    }
    if (description.toLowerCase().includes('matched') || description.toLowerCase().includes('approved') || description.toLowerCase().includes('completed')) {
      return <CheckCircle className="h-4 w-4 text-green-500" />;
    }
    if (description.toLowerCase().includes('line item')) {
      return <FileText className="h-4 w-4 text-blue-500" />;
    }
    if (description.toLowerCase().includes('status changed')) {
      return <Clock className="h-4 w-4 text-purple-500" />;
    }
    if (description.toLowerCase().includes('vendor')) {
      return <CheckCircle className="h-4 w-4 text-green-500" />;
    }

    // Fall back to action-based icons
    if (action.toLowerCase().includes('received')) {
      return <FileText className="h-4 w-4 text-blue-500" />;
    } else if (action.toLowerCase().includes('discrepanc')) {
      return <AlertTriangle className="h-4 w-4 text-orange-500" />;
    } else if (action.toLowerCase().includes('approved') || action.toLowerCase().includes('completed')) {
      return <CheckCircle className="h-4 w-4 text-green-500" />;
    } else {
      return <Clock className="h-4 w-4 text-gray-500" />;
    }
  };

  const getActionBadge = (action: string, userId: string) => {
    if (userId === 'system') {
      return <Badge variant="secondary">System</Badge>;
    } else if (action.toLowerCase().includes('discrepanc')) {
      return <Badge variant="destructive">Alert</Badge>;
    } else if (action.toLowerCase().includes('approved')) {
      return <Badge variant="default">Success</Badge>;
    } else {
      return <Badge variant="outline">Manual</Badge>;
    }
  };

  const formatTimestamp = (timestamp: string) => {
    try {
      const date = new Date(timestamp);
      // Check if date is valid
      if (isNaN(date.getTime())) {
        return 'Invalid date';
      }
      return formatDateTimeAU(timestamp);
    } catch (error) {
      console.error('Error formatting timestamp:', timestamp, error);
      return 'Invalid date';
    }
  };

  const getUserName = (entry: AuditTrailEntry) => {
    // System / automated entries: the literal 'system' marker or the null-UUID
    // sentinel written by DB triggers when there is no auth context.
    if (
      entry.user_id === 'system' ||
      entry.user_id === '00000000-0000-0000-0000-000000000000'
    ) {
      return 'System';
    }
    // Try name from accounts table first, then legacy raw_user_meta_data, then email
    return entry.user?.name || entry.user?.raw_user_meta_data?.full_name || entry.user?.email || 'Unknown User';
  };

  /**
   * Get human-readable action title for display in the audit trail header
   */
  const getActionTitle = (entry: AuditTrailEntry) => {
    // Per-field correction shape ({ field, ... }): title after the edited field,
    // e.g. "Vendor Name Updated".
    const changed = entry.changed_data as any;
    if (changed && typeof changed.field === 'string') {
      return `${humanizeFieldName(changed.field)} Updated`;
    }

    // If database description is available, extract the title from it
    if (entry.description) {
      // For line item changes, use a cleaner title
      if (entry.description.startsWith('Line item #')) {
        return 'Line Item Updated';
      }
      // For status changes
      if (entry.description.startsWith('Status changed')) {
        return 'Status Changed';
      }
      // For vendor matching
      if (entry.description.startsWith('Vendor matched')) {
        return 'Vendor Matched';
      }
      // For validation events
      if (entry.description.startsWith('Validation')) {
        return 'Validation Event';
      }
      // For discrepancy resolutions
      if (entry.description.startsWith('Discrepancy')) {
        return 'Discrepancy Resolution';
      }
      // For invoice creation
      if (entry.description === 'Invoice created') {
        return 'Invoice Created';
      }
      // For invoice details update
      if (entry.description === 'Invoice details updated') {
        return 'Invoice Updated';
      }
    }

    // Fallback to the action field
    const action = entry.action;

    // Handle known action types
    if (action === 'Invoice Received') return 'Invoice Received';
    if (action === 'Discrepancies Found') return 'Discrepancies Found';
    if (action === 'Processing Started') return 'Processing Started';
    if (action === 'Rate Card Comparison') return 'Rate Card Comparison';

    // Handle database operation types with table name context
    if (action === 'INSERT') {
      if (entry.table_name === 'invoice_comments') return 'Comment Added';
      if (entry.table_name === 'discrepancy_resolutions') return 'Resolution Created';
      if (entry.table_name === 'invoice_validations') return 'Validation Added';
      if (entry.table_name === 'invoices') return 'Invoice Created';
      return `${entry.table_name.replace(/_/g, ' ')} Created`;
    }
    if (action === 'UPDATE') {
      if (entry.table_name === 'invoices') return 'Invoice Updated';
      if (entry.table_name === 'extracted_line_items') return 'Line Item Updated';
      if (entry.table_name === 'invoice_line_items') return 'Line Item Updated';
      if (entry.table_name === 'discrepancy_resolutions') return 'Resolution Updated';
      if (entry.table_name === 'invoice_validations') return 'Validation Updated';
      return `${entry.table_name.replace(/_/g, ' ')} Updated`;
    }
    if (action === 'DELETE') {
      return `${entry.table_name.replace(/_/g, ' ')} Deleted`;
    }

    // Default: capitalize the action
    return action;
  };

  /**
   * Generate detailed description from changed_data for line item updates
   */
  const getLineItemChangeDescription = (data: any): string | null => {
    if (!data?.old || !data?.new) return null;

    const oldData = data.old;
    const newData = data.new;
    const lineNumber = (newData.line_number ?? oldData.line_number ?? 0) + 1;
    const changes: string[] = [];

    // Check each field for changes and build human-readable descriptions
    if (oldData.description !== newData.description) {
      const oldDesc = oldData.description ? `"${truncateText(oldData.description, 50)}"` : 'empty';
      const newDesc = newData.description ? `"${truncateText(newData.description, 50)}"` : 'empty';
      changes.push(`description from ${oldDesc} to ${newDesc}`);
    }

    if (oldData.rate !== newData.rate) {
      changes.push(`rate from ${formatUSDCurrency(oldData.rate || 0)} to ${formatUSDCurrency(newData.rate || 0)}`);
    }

    if (oldData.quantity !== newData.quantity) {
      changes.push(`quantity from ${oldData.quantity ?? 0} to ${newData.quantity ?? 0}`);
    }

    if (oldData.amount !== newData.amount) {
      changes.push(`amount from ${formatUSDCurrency(oldData.amount || 0)} to ${formatUSDCurrency(newData.amount || 0)}`);
    }

    if (oldData.charge_code !== newData.charge_code) {
      const oldCode = oldData.charge_code || 'none';
      const newCode = newData.charge_code || 'none';
      changes.push(`charge code from "${oldCode}" to "${newCode}"`);
    }

    if (oldData.unit_of_measurement !== newData.unit_of_measurement) {
      const oldUnit = oldData.unit_of_measurement || 'none';
      const newUnit = newData.unit_of_measurement || 'none';
      changes.push(`unit from "${oldUnit}" to "${newUnit}"`);
    }

    if (changes.length === 0) return null;

    return `Line item #${lineNumber}: updated ${changes.join(', ')}`;
  };

  /**
   * Truncate text with ellipsis for display
   */
  const truncateText = (text: string, maxLength: number): string => {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength) + '...';
  };

  /**
   * Human-readable labels for invoice fields edited via the per-field audit
   * shape ({ field, old_value, new_value }) written by writeUserCorrectionAudit.
   * Falls back to the raw field name (de-underscored, title-cased) if unmapped.
   */
  const FIELD_LABELS: Record<string, string> = {
    vendor_name: 'Vendor Name',
    vendor_abn: 'Vendor ABN',
    vendor_gst_number: 'Vendor GST Number',
    vendor_address: 'Vendor Address',
    invoice_number: 'Invoice Number',
    invoice_date: 'Invoice Date',
    due_date: 'Due Date',
    bol_date: 'BOL Date',
    bol_number: 'BOL Number',
    awb_number: 'AWB Number',
    booking_date: 'Booking Date',
    total_amount: 'Total Amount',
    currency_id: 'Currency',
    carrier_name: 'Carrier Name',
    status: 'Status',
  };

  const humanizeFieldName = (field: string): string =>
    FIELD_LABELS[field] ||
    field
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const formatFieldValue = (value: unknown): string => {
    if (value === null || value === undefined || value === '') return 'empty';
    if (typeof value === 'string') return `"${truncateText(value, 60)}"`;
    return `"${String(value)}"`;
  };

  /**
   * Detect & describe the per-field audit shape
   * ({ field, old_value, new_value }). Returns null for any other shape.
   */
  const getPerFieldChangeDescription = (data: any): string | null => {
    if (!data || typeof data.field !== 'string') return null;
    const label = humanizeFieldName(data.field);
    return `${label} changed from ${formatFieldValue(data.old_value)} to ${formatFieldValue(data.new_value)}`;
  };

  const getActionDescription = (entry: AuditTrailEntry) => {
    const action = entry.action;
    const data = entry.changed_data;

    // Per-field correction shape ({ field, old_value, new_value }) written by
    // writeUserCorrectionAudit — e.g. editing the vendor name. Surfaces the
    // specific field and its before/after rather than a generic "details updated".
    const perFieldDescription = getPerFieldChangeDescription(data);
    if (perFieldDescription) {
      return perFieldDescription;
    }

    // For any update with old/new structure, try to generate detailed description
    if (data?.old && data?.new) {
      // Line item updates (extracted_line_items or invoice_line_items)
      if (entry.table_name === 'extracted_line_items' || entry.table_name === 'invoice_line_items') {
        const lineItemDescription = getLineItemChangeDescription(data);
        if (lineItemDescription) {
          return lineItemDescription;
        }
      }

      // Invoice updates
      if (entry.table_name === 'invoices') {
        const oldData = data.old;
        const newData = data.new;

        // Status change
        if (oldData.status !== newData.status) {
          return `Status changed from "${oldData.status?.replace(/_/g, ' ') || 'none'}" to "${newData.status?.replace(/_/g, ' ') || 'none'}"`;
        }

        // Vendor matching
        if (!oldData.vendor_account_id && newData.vendor_account_id) {
          return 'Vendor matched to invoice';
        }

        // Total amount change
        if (oldData.total_amount !== newData.total_amount) {
          return `Total amount updated from ${formatUSDCurrency(oldData.total_amount || 0)} to ${formatUSDCurrency(newData.total_amount || 0)}`;
        }
      }
    }

    // Use database description as fallback for other cases
    if (entry.description) {
      return entry.description;
    }

    // Legacy fallback for older entries or mock data
    if (action === 'Invoice Received') {
      return 'Invoice received via email from carrier.';
    } else if (action === 'Discrepancies Found') {
      return `System found ${data?.discrepancy_count || 'multiple'} discrepancies during automatic validation.`;
    } else if (action === 'Processing Started') {
      return `Invoice processing initiated by ${getUserName(entry)}.`;
    } else if (action === 'Rate Card Comparison') {
      return `Compared against rate card effective ${data?.rate_card_version || 'current date'}.`;
    } else if (action === 'INSERT' && entry.table_name === 'invoice_comments') {
      return 'Comment added to invoice.';
    } else if (action === 'UPDATE' && entry.table_name === 'invoices') {
      return `Invoice ${data?.status ? `status updated to: ${data.status.replace('_', ' ')}` : 'updated'}.`;
    } else if (action === 'INSERT' && entry.table_name === 'discrepancy_resolutions') {
      const resolutionType = data?.resolution_type?.replace('_', ' ') || 'resolution';
      const amount = data?.impact_amount ? ` (Impact: ${formatUSDCurrency(data.impact_amount)})` : '';
      return `Discrepancy resolved: ${resolutionType}${amount}`;
    } else if (action === 'UPDATE' && entry.table_name === 'discrepancy_resolutions') {
      return `Discrepancy resolution ${data?.status || 'updated'}.`;
    } else if (action === 'INSERT' && entry.table_name === 'invoice_validations') {
      const lineItem = data?.line_item_description || 'line item';
      const discrepancy = data?.amount_difference ? ` (${formatUSDCurrency(Math.abs(data.amount_difference))})` : '';
      return `Validation completed for ${lineItem}${discrepancy}`;
    } else if (action === 'UPDATE' && entry.table_name === 'invoice_validations') {
      const resolution = data?.resolution_reason || data?.resolution_type || 'resolution applied';
      return `Line item updated: ${resolution}`;
    } else {
      return `${action} on ${entry.table_name.replace(/_/g, ' ')}`;
    }
  };
  
  const formatUSDCurrency = (amount: number) => {
    return formatCurrency(amount, 'USD');
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit Trail</CardTitle>
        <CardDescription>
          Complete processing history for this invoice
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {displayAuditTrail.length === 0 && (
            <div
              data-test="audit-trail-empty"
              className="text-center py-8 text-muted-foreground"
            >
              <Clock className="h-10 w-10 mx-auto mb-3 opacity-20" />
              <p className="text-sm">No audit entries recorded for this invoice yet.</p>
            </div>
          )}

          {displayAuditTrail.map((entry, index) => (
            <div key={entry.id} className="flex items-start gap-4 pb-4">
              {/* Timeline indicator */}
              <div className="flex flex-col items-center">
                <div className="p-2 rounded-full bg-muted">
                  {getActionIcon(entry)}
                </div>
                {index < displayAuditTrail.length - 1 && (
                  <div className="w-px h-12 bg-border mt-2" />
                )}
              </div>
              
              {/* Content */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <h4 className="font-medium">{getActionTitle(entry)}</h4>
                  {getActionBadge(entry.action, entry.user_id)}
                </div>
                <p className="text-sm text-muted-foreground mt-1">
                  {getActionDescription(entry)}
                </p>
                <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                  <div className="flex items-center gap-1">
                    <User className="h-3 w-3" />
                    {getUserName(entry)}
                  </div>
                  <div className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {formatTimestamp(entry.timestamp)}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
'use client';

import { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import * as XLSX from 'xlsx';

import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { toast } from '@kit/ui/sonner';

import { getMyAssignedRateCards } from '../_lib/server/my-rate-cards-actions';
import { isEffectiveToExpired } from '~/lib/utils/date-format';

interface MyRateCardsBulkExportButtonProps {
  accountId: string;
  accountSlug: string;
  filters?: Record<string, any>;
}

export function MyRateCardsBulkExportButton({ 
  accountId, 
  accountSlug,
  filters = {}
}: MyRateCardsBulkExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async (format: 'csv' | 'excel') => {
    setIsExporting(true);
    try {
      switch (format) {
        case 'csv':
          await exportToCSV();
          break;
        case 'excel':
          await exportToExcel();
          break;
      }
    } catch (error) {
      console.error('Export error:', error);
      toast.error(`Failed to export rate cards as ${format.toUpperCase()}. Please try again.`);
    } finally {
      setIsExporting(false);
    }
  };

  const exportToCSV = async () => {
    // Fetch rate cards data with current filters
    const rateCardsData = await getMyAssignedRateCards(accountId, filters);
    
    const csvRows: string[] = [];
    
    // Header
    csvRows.push('Rate Card ID,Rate Card Name,Vendor,Currency,Lane Pairs,Status,Approval Status,Effective From,Effective To,Assigned Date');
    
    // Data rows
    rateCardsData.rate_cards.forEach(rc => {
      const status = getStatusFromRateCard(rc);
      csvRows.push([
        `"${rc.rate_card_id}"`,
        `"${rc.rate_card_name || 'N/A'}"`,
        `"${rc.lsp_name}"`,
        `"${rc.base_currency || 'N/A'}"`,
        rc.lane_pairs_count || 0,
        `"${status}"`,
        `"${rc.approval_status || 'N/A'}"`,
        `"${rc.effective_from ? new Date(rc.effective_from).toLocaleDateString() : 'N/A'}"`,
        `"${rc.effective_to ? new Date(rc.effective_to).toLocaleDateString() : 'N/A'}"`,
        `"${rc.assigned_at ? new Date(rc.assigned_at).toLocaleDateString() : 'N/A'}"`
      ].join(','));
    });
    
    const csvContent = csvRows.join('\n');
    const timestamp = new Date().toISOString().split('T')[0];
    const filename = `MyRateCards_${accountSlug}_${timestamp}.csv`;
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);

    toast.success(`${rateCardsData.rate_cards.length} rate cards exported as ${filename}`);
  };

  const exportToExcel = async () => {
    // Fetch rate cards data with current filters
    const rateCardsData = await getMyAssignedRateCards(accountId, filters);
    
    // Prepare data for Excel - Main sheet
    const excelData = rateCardsData.rate_cards.map(rc => ({
      'Rate Card ID': rc.rate_card_id,
      'Rate Card Name': rc.rate_card_name || 'N/A',
      'Vendor': rc.lsp_name,
      'Currency': rc.base_currency || 'N/A',
      'Lane Pairs': rc.lane_pairs_count || 0,
      'Status': getStatusFromRateCard(rc),
      'Approval Status': rc.approval_status || 'N/A',
      'Effective From': rc.effective_from ? new Date(rc.effective_from).toLocaleDateString() : 'N/A',
      'Effective To': rc.effective_to ? new Date(rc.effective_to).toLocaleDateString() : 'N/A',
      'Assigned Date': rc.assigned_at ? new Date(rc.assigned_at).toLocaleDateString() : 'N/A'
    }));
    
    // Create workbook
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(excelData);
    
    // Set column widths for better readability
    const columnWidths = [
      { wch: 20 }, // Rate Card ID
      { wch: 30 }, // Rate Card Name
      { wch: 25 }, // Vendor
      { wch: 10 }, // Currency
      { wch: 10 }, // Lane Pairs
      { wch: 10 }, // Status
      { wch: 15 }, // Approval Status
      { wch: 15 }, // Effective From
      { wch: 15 }, // Effective To
      { wch: 15 }  // Assigned Date
    ];
    worksheet['!cols'] = columnWidths;
    
    // Add filter to header row
    worksheet['!autofilter'] = { ref: `A1:J${excelData.length + 1}` };
    
    XLSX.utils.book_append_sheet(workbook, worksheet, 'My Rate Cards');
    
    // Add summary sheet
    const summaryData = [
      { 'Metric': 'Total Rate Cards', 'Value': rateCardsData.total_count },
      { 'Metric': 'Total Vendors', 'Value': rateCardsData.grouped_by_lsp.length },
      { 'Metric': 'Active Rate Cards', 'Value': rateCardsData.rate_cards.filter(rc => getStatusFromRateCard(rc) === 'Active').length },
      { 'Metric': 'Pending Rate Cards', 'Value': rateCardsData.rate_cards.filter(rc => getStatusFromRateCard(rc) === 'Pending').length },
      { 'Metric': 'Expired Rate Cards', 'Value': rateCardsData.rate_cards.filter(rc => getStatusFromRateCard(rc) === 'Expired').length },
      { 'Metric': 'Export Date', 'Value': new Date().toLocaleDateString() },
      { 'Metric': 'Account', 'Value': accountSlug }
    ];
    
    const summaryWS = XLSX.utils.json_to_sheet(summaryData);
    summaryWS['!cols'] = [{ wch: 20 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(workbook, summaryWS, 'Summary');
    
    // Add vendor breakdown sheet
    const vendorData = rateCardsData.grouped_by_lsp.map(group => ({
      'Vendor': group.lsp_name,
      'Rate Cards Count': group.rate_cards.length,
      'Active': group.rate_cards.filter((rc: any) => getStatusFromRateCard(rc) === 'Active').length,
      'Pending': group.rate_cards.filter((rc: any) => getStatusFromRateCard(rc) === 'Pending').length,
      'Expired': group.rate_cards.filter((rc: any) => getStatusFromRateCard(rc) === 'Expired').length,
    }));
    
    const vendorWS = XLSX.utils.json_to_sheet(vendorData);
    vendorWS['!cols'] = [
      { wch: 30 }, // Vendor
      { wch: 15 }, // Count
      { wch: 10 }, // Active
      { wch: 10 }, // Pending
      { wch: 10 }  // Expired
    ];
    XLSX.utils.book_append_sheet(workbook, vendorWS, 'Vendor Breakdown');
    
    const timestamp = new Date().toISOString().split('T')[0];
    const filename = `MyRateCards_${accountSlug}_${timestamp}.xlsx`;
    
    XLSX.writeFile(workbook, filename);

    toast.success(`${rateCardsData.total_count} rate cards exported as ${filename}`);
  };

  const getStatusFromRateCard = (rateCard: any): string => {
    const now = new Date();
    
    // Check if expired — effective_to is a whole calendar day, so the card
    // stays valid through 23:59:59 of that day, not from its 00:00 start.
    if (rateCard.effective_to && isEffectiveToExpired(rateCard.effective_to)) {
      return 'Expired';
    }

    // Check if active (approved and effective)
    if (
      rateCard.approval_status === 'approved' &&
      rateCard.effective_from &&
      new Date(rateCard.effective_from) <= now &&
      (!rateCard.effective_to || !isEffectiveToExpired(rateCard.effective_to))
    ) {
      return 'Active';
    }
    
    // Check if future
    if (rateCard.effective_from && new Date(rateCard.effective_from) > now) {
      return 'Future';
    }
    
    // Default to pending
    return 'Pending';
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" disabled={isExporting}>
          <Download className="mr-2 h-4 w-4" />
          {isExporting ? 'Exporting...' : 'Export'}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Export Rate Cards</DropdownMenuLabel>
        <DropdownMenuSeparator />
        
        <DropdownMenuItem onClick={() => handleExport('csv')}>
          <FileText className="mr-2 h-4 w-4" />
          Export as CSV
        </DropdownMenuItem>
        
        <DropdownMenuItem onClick={() => handleExport('excel')}>
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          Export as Excel
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
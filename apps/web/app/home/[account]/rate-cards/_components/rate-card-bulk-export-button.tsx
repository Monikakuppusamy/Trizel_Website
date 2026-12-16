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
import { isEffectiveToExpired } from '~/lib/utils/date-format';
import { toast } from '@kit/ui/sonner';



import { getRateCards } from '../_lib/server/rate-card-actions';





interface RateCardBulkExportButtonProps {
  accountId: string;
  accountSlug: string;
  filters?: Record<string, any>;
}

export function RateCardBulkExportButton({ 
  accountId, 
  accountSlug,
  filters = {}
}: RateCardBulkExportButtonProps) {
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
    const { rate_cards } = await getRateCards(accountId, { 
      ...filters, 
      page_size: 1000,
      // Remove pagination for export
      page: undefined
    });
    
    const csvRows: string[] = [];
    
    // Header
    csvRows.push('Rate Card ID,Carrier,Service Type,Currency,Transit Time Days,Status,Lane Pairs,Charges,Created Date,Last Modified,Comments');
    
    // Data rows
    rate_cards.forEach((rc: any) => {
      const status = getStatusFromRateCard(rc);
      csvRows.push([
        `"${rc.rate_card_id}"`,
        `"${rc.carrier?.carrier_name || 'N/A'}"`,
        `"${rc.service_type?.service_type || 'N/A'}"`,
        `"${rc.currency?.currency_code || 'N/A'}"`,
        rc.transit_time_days || 'N/A',
        `"${status}"`,
        rc.lane_pairs?.length || 0,
        rc.charge_mappings?.length || 0,
        `"${new Date(rc.created_at).toLocaleDateString()}"`,
        `"${new Date(rc.updated_at).toLocaleDateString()}"`,
        `"${rc.comments || 'N/A'}"`
      ].join(','));
    });
    
    const csvContent = csvRows.join('\n');
    const timestamp = new Date().toISOString().split('T')[0];
    const filename = `RateCards_Export_${accountSlug}_${timestamp}.csv`;
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);

    toast.success(`${rate_cards.length} rate cards exported as ${filename}`);
  };

  const exportToExcel = async () => {
    // Fetch rate cards data with current filters
    const { rate_cards } = await getRateCards(accountId, { 
      ...filters, 
      page_size: 1000,
      // Remove pagination for export
      page: undefined
    });
    
    // Prepare data for Excel
    const excelData = rate_cards.map((rc: any) => ({
      'Rate Card ID': rc.rate_card_id,
      'Carrier': rc.carrier?.carrier_name || 'N/A',
      'Carrier Code': rc.carrier?.carrier_code || 'N/A',
      'Service Type': rc.service_type?.service_type || 'N/A',
      'Currency': rc.currency?.currency_code || 'N/A',
      'Transit Time Days': rc.transit_time_days || 'N/A',
      'Status': getStatusFromRateCard(rc),
      'Lane Pairs Count': rc.lane_pairs?.length || 0,
      'Charges Count': rc.charge_mappings?.length || 0,
      'Created Date': new Date(rc.created_at).toLocaleDateString(),
      'Last Modified': new Date(rc.updated_at).toLocaleDateString(),
      'Comments': rc.comments || 'N/A'
    }));
    
    // Create workbook
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(excelData);
    
    // Set column widths for better readability
    const columnWidths = [
      { wch: 20 }, // Rate Card ID
      { wch: 25 }, // Carrier
      { wch: 15 }, // Carrier Code
      { wch: 15 }, // Service Type
      { wch: 10 }, // Currency
      { wch: 15 }, // Transit Time
      { wch: 10 }, // Status
      { wch: 12 }, // Lane Pairs
      { wch: 10 }, // Charges
      { wch: 15 }, // Created Date
      { wch: 15 }, // Last Modified
      { wch: 30 }  // Comments
    ];
    worksheet['!cols'] = columnWidths;
    
    // Add filter to header row
    worksheet['!autofilter'] = { ref: `A1:L${excelData.length + 1}` };
    
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Rate Cards');
    
    // Add summary sheet
    const summaryData = [
      { 'Metric': 'Total Rate Cards', 'Value': rate_cards.length },
      { 'Metric': 'Active Rate Cards', 'Value': rate_cards.filter(rc => getStatusFromRateCard(rc) === 'Active').length },
      { 'Metric': 'Pending Rate Cards', 'Value': rate_cards.filter(rc => getStatusFromRateCard(rc) === 'Pending').length },
      { 'Metric': 'Expired Rate Cards', 'Value': rate_cards.filter(rc => getStatusFromRateCard(rc) === 'Expired').length },
      { 'Metric': 'Export Date', 'Value': new Date().toLocaleDateString() },
      { 'Metric': 'Account', 'Value': accountSlug }
    ];
    
    const summaryWS = XLSX.utils.json_to_sheet(summaryData);
    summaryWS['!cols'] = [{ wch: 20 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(workbook, summaryWS, 'Summary');
    
    const timestamp = new Date().toISOString().split('T')[0];
    const filename = `RateCards_Export_${accountSlug}_${timestamp}.xlsx`;
    
    XLSX.writeFile(workbook, filename);

    toast.success(`${rate_cards.length} rate cards exported as ${filename}`);
  };

  const getStatusFromRateCard = (rateCard: any): string => {
    // For now, we'll use a simple logic based on creation date
    // In the future, this should be based on effective_from and effective_to dates
    if (rateCard.effective_from && rateCard.effective_to) {
      const now = new Date();
      const effectiveFrom = new Date(rateCard.effective_from);

      if (effectiveFrom > now) return 'Pending';
      // effective_to is a whole calendar day, so the card stays valid
      // through 23:59:59 of that day, not from its 00:00 start.
      if (isEffectiveToExpired(rateCard.effective_to)) return 'Expired';
      return 'Active';
    }
    
    return 'Active'; // Default status
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={isExporting}>
          <Download className="mr-2 h-4 w-4" />
          {isExporting ? 'Exporting...' : 'Export All'}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuLabel>Export All Rate Cards</DropdownMenuLabel>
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
'use client';

import { useState } from 'react';
import { Download, FileText, FileSpreadsheet } from 'lucide-react';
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
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import type { RateCard } from '../_lib/types';

interface RateCardExportButtonProps {
  rateCard: RateCard;
  rateCardId: string;
  accountSlug: string;
}

export function RateCardExportButton({ 
  rateCard, 
  rateCardId, 
  accountSlug 
}: RateCardExportButtonProps) {
  const [isExporting, setIsExporting] = useState(false);

  const generateFilename = (format: 'csv' | 'xlsx' | 'pdf'): string => {
    const timestamp = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    const rateCardIdClean = rateCard.rate_card_id.replace(/[^a-zA-Z0-9]/g, '_');
    const carrier = (rateCard as RateCard & { carrier?: { carrier_name?: string } }).carrier?.carrier_name?.replace(/[^a-zA-Z0-9]/g, '_') || 'Unknown';
    
    return `RateCard_${rateCardIdClean}_${carrier}_${timestamp}.${format}`;
  };

  const handleExport = async (format: 'csv' | 'excel' | 'pdf') => {
    setIsExporting(true);
    try {
      switch (format) {
        case 'csv':
          await exportToCSV();
          break;
        case 'excel':
          await exportToExcel();
          break;
        case 'pdf':
          await exportToPDF();
          break;
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : 'Unknown error';
      console.error('Export error:', error);
      toast.error(`Failed to export: ${errorMsg}`);
    } finally {
      setIsExporting(false);
    }
  };

  const exportToCSV = async () => {
    const response = await fetch(`/api/rate-cards/export?rateCardId=${rateCardId}&accountSlug=${accountSlug}&format=csv`);
    
    if (!response.ok) {
      throw new Error('Failed to export CSV');
    }
    
    const csvContent = await response.text();
    const filename = generateFilename('csv');
    
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    link.click();
    URL.revokeObjectURL(link.href);

    toast.success(`Rate card exported as ${filename}`);
  };

  const exportToExcel = async () => {
    const response = await fetch(`/api/rate-cards/export?rateCardId=${rateCardId}&accountSlug=${accountSlug}&format=excel`);
    
    if (!response.ok) {
      throw new Error('Failed to export Excel');
    }
    
    const excelData: { rows: string[][] } = await response.json();
    const filename = generateFilename('xlsx');

    // Build a single sheet matching the upload template layout exactly, so
    // the exported file can be edited and re-uploaded directly.
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet(excelData.rows);
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Rate Card');

    // Write file
    XLSX.writeFile(workbook, filename);

    toast.success(`Rate card exported as ${filename}`);
  };

  const exportToPDF = async () => {
    const response = await fetch(`/api/rate-cards/export?rateCardId=${rateCardId}&accountSlug=${accountSlug}&format=pdf`);

    if (!response.ok) {
      throw new Error(`Failed to export PDF: ${response.status} ${response.statusText}`);
    }

    const pdfData = await response.json();
    const filename = generateFilename('pdf');

    // Create PDF document
    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.width;
    let yPosition = 20;

    // Title
    doc.setFontSize(20);
    doc.setFont('helvetica', 'bold');
    doc.text('Rate Card Export', pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 20;

    // Rate Card Information
    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.text('Rate Card Information', 14, yPosition);
    yPosition += 10;

    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');

    const baseCurrency = pdfData.rate_card.base_currency || 'AUD';
    const infoLines = [
      `Rate Card ID: ${pdfData.rate_card.rate_card_id}`,
      `Carrier: ${pdfData.rate_card.carrier?.carrier_name || 'N/A'}`,
      `Service Type: ${pdfData.rate_card.transport_mode?.transport_mode || 'N/A'}`,
      `Currency: ${baseCurrency}`,
      `Transit Time: ${pdfData.lane_pairs[0]?.transit_time_days ? `${pdfData.lane_pairs[0].transit_time_days} days` : 'N/A'}`,
      `Created: ${new Date(pdfData.rate_card.created_at).toLocaleDateString()}`,
      `Last Modified: ${new Date(pdfData.rate_card.updated_at).toLocaleDateString()}`
    ];

    infoLines.forEach(line => {
      doc.text(line, 14, yPosition);
      yPosition += 7;
    });

    yPosition += 10;

    // Lane Pairs Table
    if (pdfData.lane_pairs && pdfData.lane_pairs.length > 0) {
      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('Lane Pairs', 14, yPosition);
      yPosition += 10;

      const lanePairData = pdfData.lane_pairs.map((lp: any) => [
        lp.origin_location_code || 'N/A',
        lp.port_of_loading_code || 'N/A',
        lp.port_of_discharge_code || 'N/A',
        lp.delivery_location_code || 'N/A',
        lp.service_scope || 'N/A',
        lp.transit_time_days ? `${lp.transit_time_days} days` : 'N/A'
      ]);

      autoTable(doc, {
        head: [['Origin', 'POL', 'POD', 'Delivery', 'Scope', 'Transit Time']],
        body: lanePairData,
        startY: yPosition,
        margin: { left: 14, right: 14 },
        styles: { fontSize: 8 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;
    }

    // Charge Mappings Table
    if (pdfData.charge_mappings && pdfData.charge_mappings.length > 0) {
      // Check if we need a new page
      if (yPosition > 220) {
        doc.addPage();
        yPosition = 20;
      }

      doc.setFontSize(14);
      doc.setFont('helvetica', 'bold');
      doc.text('Charge Mappings', 14, yPosition);
      yPosition += 10;

      const chargeData = pdfData.charge_mappings.map((cm: any) => {
        const lanePair = pdfData.lane_pairs.find((lp: any) => lp.id === cm.lane_pair_id);
        return [
          cm.charge_segment || 'N/A',
          cm.charge_code?.charge_code || 'N/A',
          cm.charge_code?.charge_name || cm.charge_description || 'N/A',
          `${(cm.charge_amount || 0).toFixed(2)} ${cm.charge_currency || 'USD'}`,
          lanePair?.container_type?.container_type || 'Any'
        ];
      });

      autoTable(doc, {
        head: [['Segment', 'Code', 'Description', 'Amount', 'Container']],
        body: chargeData,
        startY: yPosition,
        margin: { left: 14, right: 14 },
        styles: { fontSize: 8 }
      });

      yPosition = (doc as any).lastAutoTable.finalY + 15;
    }

    // Cost Summary
    const totals = pdfData.charge_mappings.reduce((acc: any, charge: any) => {
      acc[charge.charge_segment] = (acc[charge.charge_segment] || 0) + charge.charge_amount;
      return acc;
    }, {} as Record<string, number>);

    const grandTotal = Object.values(totals).reduce((sum: number, amount: any) => sum + amount, 0);
    const currency = baseCurrency;
    
    if (yPosition > 220) {
      doc.addPage();
      yPosition = 20;
    }
    
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text('Cost Summary', 14, yPosition);
    yPosition += 10;
    
    const segmentLabels = {
      ORG: 'Origin Charges',
      PTP: 'Port-to-Port Charges',
      DEST: 'Destination Charges',
      MGMT: 'Management Charges'
    };
    
    const summaryData = Object.entries(totals).map(([segment, amount]) => [
      segmentLabels[segment as keyof typeof segmentLabels] || segment,
      `${(amount as number).toFixed(2)} ${currency}`
    ]);
    
    summaryData.push(['Grand Total', `${grandTotal.toFixed(2)} ${currency}`]);
    
    autoTable(doc, {
      head: [['Segment', 'Amount']],
      body: summaryData,
      startY: yPosition,
      margin: { left: 14, right: 14 },
      styles: { fontSize: 10 }
    });
    
    // Save the PDF
    doc.save(filename);

    toast.success(`Rate card exported as ${filename}`);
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
        <DropdownMenuLabel>Export Format</DropdownMenuLabel>
        <DropdownMenuSeparator />
        
        <DropdownMenuItem onClick={() => handleExport('csv')}>
          <FileText className="mr-2 h-4 w-4" />
          Export as CSV
        </DropdownMenuItem>
        
        <DropdownMenuItem onClick={() => handleExport('excel')}>
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          Export as Excel
        </DropdownMenuItem>

        {/*
          PDF export is disabled for this deployment until it's reworked to
          match the upload format like CSV/Excel now do. Re-enable by
          restoring this item (exportToPDF/handleExport('pdf') are unchanged).
          <DropdownMenuItem onClick={() => handleExport('pdf')}>
            <File className="mr-2 h-4 w-4" />
            Export as PDF
          </DropdownMenuItem>
        */}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

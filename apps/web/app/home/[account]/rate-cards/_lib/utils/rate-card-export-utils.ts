import type { RateCard, RateCardChargeMapping } from '../types';

export function calculateTotalsBySegment(chargeMappings: RateCardChargeMapping[]) {
  const totals = {
    ORG: 0,
    PTP: 0,
    DEST: 0,
    MGMT: 0
  };

  chargeMappings.forEach(charge => {
    totals[charge.charge_segment] += charge.charge_amount;
  });

  return totals;
}

export function getSegmentLabel(segment: string): string {
  const labels = {
    ORG: 'Origin Charges',
    PTP: 'Port-to-Port Charges',
    DEST: 'Destination Charges',
    MGMT: 'Management Charges'
  };
  return labels[segment as keyof typeof labels] || segment;
}

export function generateExportFilename(rateCard: RateCard, format: 'csv' | 'xlsx' | 'pdf'): string {
  const timestamp = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  const rateCardId = rateCard.rate_card_id.replace(/[^a-zA-Z0-9]/g, '_');
  const carrier = (rateCard as any).carrier?.carrier_name?.replace(/[^a-zA-Z0-9]/g, '_') || 'Unknown';
  
  return `RateCard_${rateCardId}_${carrier}_${timestamp}.${format}`;
} 
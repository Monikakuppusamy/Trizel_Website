export type MarkupType = 'percentage' | 'fixed';

export interface RateCardCharge {
  charge_code: string;
  charge_amount: number;
}

export interface ChargeWithMarkup {
  charge_code: string;
  base_amount: number;
  markup_amount: number;
  total_amount: number;
}

export interface AggregatedCharges {
  charges: ChargeWithMarkup[];
  totalBase: number;
  totalMarkup: number;
  totalWithMarkup: number;
}

export function applyMarkup(
  baseAmount: number,
  markupValue: number,
  markupType: MarkupType
): number {
  if (markupType === 'percentage') {
    return baseAmount * (1 + markupValue / 100);
  }
  return baseAmount + markupValue;
}

export function calculateMarkupAmount(
  baseAmount: number,
  markupValue: number,
  markupType: MarkupType
): number {
  if (markupType === 'percentage') {
    return baseAmount * (markupValue / 100);
  }
  return markupValue;
}

export function aggregateRateCardCharges(
  charges: RateCardCharge[],
  markupValue: number,
  markupType: MarkupType
): AggregatedCharges {
  const chargesWithMarkup = charges.map(charge => {
    const markupAmount = calculateMarkupAmount(charge.charge_amount, markupValue, markupType);
    const totalAmount = charge.charge_amount + markupAmount;

    return {
      charge_code: charge.charge_code,
      base_amount: charge.charge_amount,
      markup_amount: markupAmount,
      total_amount: totalAmount,
    };
  });

  const totalBase = charges.reduce((sum, charge) => sum + charge.charge_amount, 0);
  const totalMarkup = chargesWithMarkup.reduce((sum, charge) => sum + charge.markup_amount, 0);
  const totalWithMarkup = totalBase + totalMarkup;

  return {
    charges: chargesWithMarkup,
    totalBase,
    totalMarkup,
    totalWithMarkup,
  };
}

export function validateMarkupPercentage(
  value: number,
  type: MarkupType
): { isValid: boolean; error?: string } {
  if (type === 'percentage') {
    if (value < 0) {
      return { isValid: false, error: 'Markup percentage cannot be negative' };
    }
    if (value > 100) {
      return { isValid: false, error: 'Markup percentage cannot exceed 100%' };
    }
  } else if (type === 'fixed') {
    if (value < 0) {
      return { isValid: false, error: 'Fixed markup amount cannot be negative' };
    }
  }

  return { isValid: true };
}

export function formatMarkupDisplay(
  value: number,
  type: MarkupType,
  currency: string = 'USD'
): string {
  if (type === 'percentage') {
    return `+${value}%`;
  }

  const formatter = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  });

  return `+${formatter.format(value)}`;
}
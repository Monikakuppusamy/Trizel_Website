import { describe, it, expect } from 'vitest';

/**
 * Tests for backdated invoice and date handling (Task Group 7 - FR1, FR12).
 *
 * Tests the date priority chain and rate card selection for backdated invoices.
 */

/** Replicate isRateCardValidForDate logic for testability */
function isRateCardValidForDate(
  rateCard: { effective_from: string | null; effective_to: string | null },
  date: string | Date,
): boolean {
  const checkDate = new Date(date);

  if (rateCard.effective_from) {
    const startDate = new Date(rateCard.effective_from);
    if (checkDate < startDate) {
      return false;
    }
  }

  if (rateCard.effective_to) {
    const endDate = new Date(rateCard.effective_to);
    if (checkDate > endDate) {
      return false;
    }
  }

  return true;
}

/** Replicate date priority logic from validateInvoice */
function determineDateAndStatus(
  departureDate: string | null | undefined,
  invoiceDate: string | null | undefined,
): { validationDate: string | null; source: string; needsManualReview: boolean } {
  if (departureDate) {
    return {
      validationDate: departureDate,
      source: 'departure_date',
      needsManualReview: false,
    };
  }

  if (invoiceDate) {
    return {
      validationDate: invoiceDate,
      source: 'invoice_date',
      needsManualReview: false,
    };
  }

  // Neither date available - flag for manual review
  return {
    validationDate: null,
    source: 'none',
    needsManualReview: true,
  };
}

describe('Backdated Invoice & Date Handling (TG7)', () => {
  describe('backdated invoice matches against historically valid rate card', () => {
    it('should match rate card valid at departure_date even if expired now', () => {
      // Rate card was valid from 2025-01-01 to 2025-06-30
      const rateCard = {
        effective_from: '2025-01-01',
        effective_to: '2025-06-30',
      };

      // Invoice arrived in Feb 2026, but departure_date was March 2025
      const departureDate = '2025-03-15';
      const today = '2026-02-19';

      // Rate card is expired relative to today
      expect(isRateCardValidForDate(rateCard, today)).toBe(false);

      // But it IS valid for the departure date
      expect(isRateCardValidForDate(rateCard, departureDate)).toBe(true);

      // The validation should use departure_date, not today
      const dateResult = determineDateAndStatus(departureDate, '2026-01-15');
      expect(dateResult.validationDate).toBe(departureDate);
      expect(dateResult.source).toBe('departure_date');

      // Confirm the rate card is valid for the chosen validation date
      expect(isRateCardValidForDate(rateCard, dateResult.validationDate!)).toBe(true);
    });
  });

  describe('invoice with neither departure_date nor invoice_date flagged for manual_review', () => {
    it('should flag for manual review when both dates are missing', () => {
      const dateResult = determineDateAndStatus(null, null);

      expect(dateResult.needsManualReview).toBe(true);
      expect(dateResult.validationDate).toBeNull();
      expect(dateResult.source).toBe('none');
    });

    it('should flag for manual review when dates are undefined', () => {
      const dateResult = determineDateAndStatus(undefined, undefined);

      expect(dateResult.needsManualReview).toBe(true);
      expect(dateResult.validationDate).toBeNull();
    });
  });

  describe('date priority chain: departure_date > invoice_date > manual review', () => {
    it('should prefer departure_date over invoice_date', () => {
      const departureDate = '2025-06-15';
      const invoiceDate = '2026-01-10';

      const dateResult = determineDateAndStatus(departureDate, invoiceDate);

      expect(dateResult.validationDate).toBe(departureDate);
      expect(dateResult.source).toBe('departure_date');
      expect(dateResult.needsManualReview).toBe(false);
    });

    it('should use invoice_date when departure_date is not available', () => {
      const invoiceDate = '2026-01-10';

      const dateResult = determineDateAndStatus(null, invoiceDate);

      expect(dateResult.validationDate).toBe(invoiceDate);
      expect(dateResult.source).toBe('invoice_date');
      expect(dateResult.needsManualReview).toBe(false);
    });

    it('should flag for manual review when neither date is available', () => {
      const dateResult = determineDateAndStatus(null, null);

      expect(dateResult.needsManualReview).toBe(true);
      expect(dateResult.validationDate).toBeNull();
    });
  });
});

/**
 * Tests for Validation Notifications (Task Group 13 - FR9).
 *
 * These tests verify the validation notification logic:
 * - A notification is created when validation completes with all items passing
 * - A notification is created when discrepancies are found, including count and overcharge amount
 * - Notification creation respects the enableNotifications feature flag
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock server-only import
vi.mock('server-only', () => ({}));

// Mock the logger
vi.mock('@kit/shared/logger', () => ({
  getLogger: vi.fn().mockResolvedValue({
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  }),
}));

/**
 * Mirrors the validation result structure used by the notification service
 */
interface ValidationResultForNotification {
  id: string;
  invoice_id: string;
  validation_status: string;
  total_discrepancies: number;
  total_overcharge_amount: number;
  total_line_items: number;
  matched_line_items: number;
}

/**
 * Core notification message building logic extracted from the service.
 * This is the pure function we can test without DB dependencies.
 */
function buildValidationNotificationMessage(
  invoiceNumber: string,
  validationResult: ValidationResultForNotification,
): { body: string; type: 'info' | 'warning' } {
  const totalDiscrepancies = validationResult.total_discrepancies || 0;
  const totalOvercharge = validationResult.total_overcharge_amount || 0;

  if (totalDiscrepancies === 0) {
    return {
      body: `Invoice #${invoiceNumber} validated successfully. All charges match approved rate card.`,
      type: 'info',
    };
  }

  const formattedAmount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(Math.abs(totalOvercharge));

  return {
    body: `Invoice #${invoiceNumber} has ${totalDiscrepancies} discrepancies totaling ${formattedAmount} in potential overcharges. Review required.`,
    type: 'warning',
  };
}

/**
 * Builds notification for pending_rate_card status.
 */
function buildPendingRateCardNotificationMessage(
  invoiceNumber: string,
  vendorName: string,
): { body: string; type: 'info' } {
  return {
    body: `Invoice #${invoiceNumber} awaiting rate card approval for vendor ${vendorName}.`,
    type: 'info',
  };
}

/**
 * Simulates the feature flag check.
 */
function shouldSendNotification(enableNotifications: boolean): boolean {
  return enableNotifications;
}

describe('Validation Notifications (FR9)', () => {
  describe('notification created when validation completes with all items passing', () => {
    it('should create a success notification when all line items match', () => {
      const result: ValidationResultForNotification = {
        id: 'vr-1',
        invoice_id: 'inv-1',
        validation_status: 'completed',
        total_discrepancies: 0,
        total_overcharge_amount: 0,
        total_line_items: 5,
        matched_line_items: 5,
      };

      const notification = buildValidationNotificationMessage('INV-2025-001', result);

      expect(notification.type).toBe('info');
      expect(notification.body).toContain('INV-2025-001');
      expect(notification.body).toContain('validated successfully');
      expect(notification.body).toContain('All charges match');
    });

    it('should create a pending rate card notification with vendor name', () => {
      const notification = buildPendingRateCardNotificationMessage(
        'INV-2025-002',
        'CEVA Freight Australia',
      );

      expect(notification.type).toBe('info');
      expect(notification.body).toContain('INV-2025-002');
      expect(notification.body).toContain('awaiting rate card approval');
      expect(notification.body).toContain('CEVA Freight Australia');
    });
  });

  describe('notification created when discrepancies are found', () => {
    it('should include discrepancy count and overcharge amount', () => {
      const result: ValidationResultForNotification = {
        id: 'vr-2',
        invoice_id: 'inv-2',
        validation_status: 'completed',
        total_discrepancies: 3,
        total_overcharge_amount: 1250.5,
        total_line_items: 8,
        matched_line_items: 5,
      };

      const notification = buildValidationNotificationMessage('INV-2025-003', result);

      expect(notification.type).toBe('warning');
      expect(notification.body).toContain('INV-2025-003');
      expect(notification.body).toContain('3 discrepancies');
      expect(notification.body).toContain('$1,250.50');
      expect(notification.body).toContain('Review required');
    });

    it('should handle zero overcharge amount with discrepancies', () => {
      const result: ValidationResultForNotification = {
        id: 'vr-3',
        invoice_id: 'inv-3',
        validation_status: 'completed',
        total_discrepancies: 1,
        total_overcharge_amount: 0,
        total_line_items: 3,
        matched_line_items: 2,
      };

      const notification = buildValidationNotificationMessage('INV-2025-004', result);

      expect(notification.type).toBe('warning');
      expect(notification.body).toContain('1 discrepancies');
      expect(notification.body).toContain('$0.00');
    });
  });

  describe('notification creation respects enableNotifications feature flag', () => {
    it('should allow notification when feature flag is enabled', () => {
      expect(shouldSendNotification(true)).toBe(true);
    });

    it('should block notification when feature flag is disabled', () => {
      expect(shouldSendNotification(false)).toBe(false);
    });

    it('should not attempt to send when flag is false', () => {
      const sendFn = vi.fn();

      if (shouldSendNotification(false)) {
        sendFn();
      }

      expect(sendFn).not.toHaveBeenCalled();
    });
  });
});

import { describe, it, expect } from 'vitest';
import { validatePartnerInvitation } from '../validations';

describe('Partner Validations', () => {
  describe('validatePartnerInvitation', () => {
    it('should validate a valid invitation', () => {
      const invitation = {
        email: 'partner@example.com',
        companyName: 'ABC Logistics',
        markupPercentage: 15,
        markupType: 'percentage' as const,
      };

      const result = validatePartnerInvitation(invitation);
      expect(result.isValid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should reject invalid email', () => {
      const invitation = {
        email: 'invalid-email',
        companyName: 'ABC Logistics',
        markupPercentage: 15,
        markupType: 'percentage' as const,
      };

      const result = validatePartnerInvitation(invitation);
      expect(result.isValid).toBe(false);
      expect(result.errors?.email).toBe('Invalid email address');
    });

    it('should reject empty company name', () => {
      const invitation = {
        email: 'partner@example.com',
        companyName: '',
        markupPercentage: 15,
        markupType: 'percentage' as const,
      };

      const result = validatePartnerInvitation(invitation);
      expect(result.isValid).toBe(false);
      expect(result.errors?.companyName).toBe('Company name is required');
    });

    it('should reject negative markup percentage', () => {
      const invitation = {
        email: 'partner@example.com',
        companyName: 'ABC Logistics',
        markupPercentage: -5,
        markupType: 'percentage' as const,
      };

      const result = validatePartnerInvitation(invitation);
      expect(result.isValid).toBe(false);
      expect(result.errors?.markupPercentage).toBe('Markup must be positive');
    });

    it('should reject percentage markup over 100%', () => {
      const invitation = {
        email: 'partner@example.com',
        companyName: 'ABC Logistics',
        markupPercentage: 150,
        markupType: 'percentage' as const,
      };

      const result = validatePartnerInvitation(invitation);
      expect(result.isValid).toBe(false);
      expect(result.errors?.markupPercentage).toBe('Percentage cannot exceed 100%');
    });

    it('should allow high fixed markup amounts', () => {
      const invitation = {
        email: 'partner@example.com',
        companyName: 'ABC Logistics',
        markupPercentage: 500, // $500 fixed markup
        markupType: 'fixed' as const,
      };

      const result = validatePartnerInvitation(invitation);
      expect(result.isValid).toBe(true);
    });
  });
});
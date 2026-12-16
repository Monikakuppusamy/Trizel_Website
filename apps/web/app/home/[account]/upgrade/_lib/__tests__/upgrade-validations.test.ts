import { describe, it, expect } from 'vitest';
import {
  validateUpgradeApplication,
  validateDocumentUpload,
  getRequiredDocuments,
  type ApplicationData
} from '../upgrade-validations';

describe('Upgrade Validations', () => {
  describe('validateUpgradeApplication', () => {
    const validApplication: ApplicationData = {
      companyName: 'Test Company Ltd',
      registrationNumber: 'REG-123456',
      taxId: 'TAX-789012',
      address: '123 Business Street, City, State, 12345',
      contactPerson: 'John Doe',
      contactEmail: 'john@testcompany.com',
      contactPhone: '+1-234-567-8901',
      desiredRole: 'shipper',
      businessDescription: 'We are a leading import/export company specializing in electronics and consumer goods with over 10 years of experience.',
    };

    it('should validate a valid application', () => {
      const result = validateUpgradeApplication(validApplication);
      expect(result.isValid).toBe(true);
      expect(result.errors).toBeUndefined();
    });

    it('should reject empty company name', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        companyName: '',
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.companyName).toBe('Company name must be at least 2 characters');
    });

    it('should reject invalid registration number', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        registrationNumber: 'invalid@#$',
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.registrationNumber).toBe('Invalid registration number format');
    });

    it('should reject short tax ID', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        taxId: 'TAX',
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.taxId).toBe('Tax ID must be at least 5 characters');
    });

    it('should reject invalid email', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        contactEmail: 'invalid-email',
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.contactEmail).toBe('Invalid email address');
    });

    it('should reject invalid phone number', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        contactPhone: '123',
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.contactPhone).toBe('Invalid phone number');
    });

    it('should accept various phone formats', () => {
      const phoneFormats = [
        '+1-234-567-8901',
        '1234567890',
        '+44 20 1234 5678',
        '(123) 456-7890',
      ];

      phoneFormats.forEach(phone => {
        const result = validateUpgradeApplication({
          ...validApplication,
          contactPhone: phone,
        });
        expect(result.isValid).toBe(true);
      });
    });

    it('should reject short business description', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        businessDescription: 'Short description',
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.businessDescription).toBe('Business description must be at least 50 characters');
    });

    it('should validate LSP role', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        desiredRole: 'lsp',
      });
      expect(result.isValid).toBe(true);
    });

    it('should reject invalid role', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        desiredRole: 'invalid' as any,
      });
      expect(result.isValid).toBe(false);
      expect(result.errors?.desiredRole).toBe('Invalid role selected');
    });

    it('should return multiple errors', () => {
      const result = validateUpgradeApplication({
        ...validApplication,
        companyName: '',
        contactEmail: 'invalid',
        businessDescription: 'Too short',
      });
      expect(result.isValid).toBe(false);
      expect(Object.keys(result.errors!)).toHaveLength(3);
    });
  });

  describe('validateDocumentUpload', () => {
    it('should validate valid PDF document', () => {
      const file = {
        name: 'registration.pdf',
        size: 1024 * 1024, // 1MB
        type: 'application/pdf',
      };
      const result = validateDocumentUpload(file);
      expect(result.isValid).toBe(true);
    });

    it('should validate valid image documents', () => {
      const imageTypes = ['image/jpeg', 'image/jpg', 'image/png'];
      
      imageTypes.forEach(type => {
        const file = {
          name: 'document.jpg',
          size: 2 * 1024 * 1024, // 2MB
          type,
        };
        const result = validateDocumentUpload(file);
        expect(result.isValid).toBe(true);
      });
    });

    it('should reject oversized files', () => {
      const file = {
        name: 'large.pdf',
        size: 11 * 1024 * 1024, // 11MB
        type: 'application/pdf',
      };
      const result = validateDocumentUpload(file);
      expect(result.isValid).toBe(false);
      expect(result.errors?.size).toBe('File size must be less than 10MB');
    });

    it('should reject invalid file types', () => {
      const file = {
        name: 'document.exe',
        size: 1024,
        type: 'application/x-executable',
      };
      const result = validateDocumentUpload(file);
      expect(result.isValid).toBe(false);
      expect(result.errors?.type).toContain('File type not allowed');
    });

    it('should accept Word documents', () => {
      const wordTypes = [
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ];
      
      wordTypes.forEach(type => {
        const file = {
          name: 'document.docx',
          size: 500 * 1024, // 500KB
          type,
        };
        const result = validateDocumentUpload(file);
        expect(result.isValid).toBe(true);
      });
    });
  });

  describe('getRequiredDocuments', () => {
    it('should return shipper required documents', () => {
      const docs = getRequiredDocuments('shipper');
      expect(docs).toContain('Business Registration Certificate');
      expect(docs).toContain('Tax Registration Document');
      expect(docs).toContain('Proof of Address');
      expect(docs).toContain('Import/Export License');
      expect(docs).toContain('Insurance Certificate');
      expect(docs).toHaveLength(5);
    });

    it('should return LSP required documents', () => {
      const docs = getRequiredDocuments('lsp');
      expect(docs).toContain('Business Registration Certificate');
      expect(docs).toContain('Tax Registration Document');
      expect(docs).toContain('Proof of Address');
      expect(docs).toContain('Freight Forwarding License');
      expect(docs).toContain('NVOCC License (if applicable)');
      expect(docs).toContain('Insurance Certificate');
      expect(docs).toContain('ISO Certifications (if any)');
      expect(docs).toHaveLength(7);
    });
  });
});
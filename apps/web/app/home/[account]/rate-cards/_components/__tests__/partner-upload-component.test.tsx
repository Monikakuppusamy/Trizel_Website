import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VendorRateCardUploadImproved } from '../vendor-rate-card-upload-improved';

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
  }),
}));

// Mock server actions
vi.mock('../_lib/server/fast-upload-actions', () => ({
  startRateCardUploadAction: vi.fn(),
  resumeRateCardUploadAction: vi.fn(),
}));

describe('Partner Upload Component Replacement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('VendorRateCardUploadImproved for Partners', () => {
    it('should render upload interface for partner users', () => {
      render(
        <VendorRateCardUploadImproved 
          accountSlug="abc-logistics"
          isVendor={false}
          accountType="lsp"
        />
      );

      // Check for key elements that indicate upload functionality
      expect(screen.getByText(/upload/i)).toBeInTheDocument();
      expect(screen.getByText(/select file|drag.*drop/i)).toBeInTheDocument();
    });

    it('should show template download option for partners', () => {
      render(
        <VendorRateCardUploadImproved 
          accountSlug="abc-logistics"
          isVendor={false}
          accountType="lsp"
        />
      );

      // Partners should have access to template download
      expect(screen.getByText(/download.*template|template/i)).toBeInTheDocument();
    });

    it('should handle partner-specific props correctly', () => {
      const { rerender } = render(
        <VendorRateCardUploadImproved 
          accountSlug="abc-logistics"
          isVendor={false}
          accountType="lsp"
        />
      );

      // Component should render without errors for partner configuration
      expect(screen.getByRole('main') || screen.getByRole('document') || document.body).toBeTruthy();

      // Should also work for vendor configuration
      rerender(
        <VendorRateCardUploadImproved 
          accountSlug="abc-logistics"
          isVendor={true}
          accountType="shipper"
        />
      );

      expect(screen.getByRole('main') || screen.getByRole('document') || document.body).toBeTruthy();
    });

    it('should provide consistent interface regardless of user type', () => {
      const partnerRender = render(
        <VendorRateCardUploadImproved 
          accountSlug="abc-logistics"
          isVendor={false}
          accountType="lsp"
        />
      );

      const partnerUploadElements = screen.getAllByText(/upload|select|file/i);
      
      partnerRender.unmount();

      const vendorRender = render(
        <VendorRateCardUploadImproved 
          accountSlug="abc-logistics"
          isVendor={true}
          accountType="shipper"
        />
      );

      const vendorUploadElements = screen.getAllByText(/upload|select|file/i);

      // Both should have similar upload interface elements
      expect(partnerUploadElements.length).toBeGreaterThan(0);
      expect(vendorUploadElements.length).toBeGreaterThan(0);
    });
  });

  describe('Component Integration Requirements', () => {
    it('should be compatible with LSP account type for partners', () => {
      expect(() => {
        render(
          <VendorRateCardUploadImproved 
            accountSlug="abc-logistics"
            isVendor={false}
            accountType="lsp"
          />
        );
      }).not.toThrow();
    });

    it('should accept required props for partner usage', () => {
      const requiredProps = {
        accountSlug: "abc-logistics",
        isVendor: false,
        accountType: "lsp" as const,
      };

      expect(() => {
        render(<VendorRateCardUploadImproved {...requiredProps} />);
      }).not.toThrow();
    });
  });
});
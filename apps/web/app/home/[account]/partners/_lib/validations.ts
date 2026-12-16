export function validatePartnerInvitation(invitation: {
  email: string;
  companyName: string;
  markupPercentage: number;
  markupType: 'percentage' | 'fixed';
}) {
  const errors: Record<string, string> = {};

  // Email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(invitation.email)) {
    errors.email = 'Invalid email address';
  }

  // Company name validation
  if (!invitation.companyName.trim()) {
    errors.companyName = 'Company name is required';
  }

  // Markup validation
  if (invitation.markupPercentage < 0) {
    errors.markupPercentage = 'Markup must be positive';
  }

  if (invitation.markupType === 'percentage' && invitation.markupPercentage > 100) {
    errors.markupPercentage = 'Percentage cannot exceed 100%';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors: Object.keys(errors).length > 0 ? errors : undefined,
  };
}
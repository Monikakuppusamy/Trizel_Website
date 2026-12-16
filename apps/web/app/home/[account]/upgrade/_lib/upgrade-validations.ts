export interface ApplicationData {
  companyName: string;
  registrationNumber: string;
  taxId: string;
  address: string;
  contactPerson: string;
  contactEmail: string;
  contactPhone: string;
  desiredRole: 'shipper' | 'lsp';
  businessDescription: string;
}

export interface ValidationResult {
  isValid: boolean;
  errors?: Record<string, string>;
}

export function validateUpgradeApplication(data: ApplicationData): ValidationResult {
  const errors: Record<string, string> = {};

  // Company name validation
  if (!data.companyName || data.companyName.trim().length < 2) {
    errors.companyName = 'Company name must be at least 2 characters';
  }

  // Registration number validation
  if (!data.registrationNumber || !/^[A-Z0-9-]+$/i.test(data.registrationNumber)) {
    errors.registrationNumber = 'Invalid registration number format';
  }

  // Tax ID validation
  if (!data.taxId || data.taxId.trim().length < 5) {
    errors.taxId = 'Tax ID must be at least 5 characters';
  }

  // Address validation
  if (!data.address || data.address.trim().length < 10) {
    errors.address = 'Please provide a complete address';
  }

  // Contact person validation
  if (!data.contactPerson || data.contactPerson.trim().length < 2) {
    errors.contactPerson = 'Contact person name is required';
  }

  // Email validation
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!data.contactEmail || !emailRegex.test(data.contactEmail)) {
    errors.contactEmail = 'Invalid email address';
  }

  // Phone validation
  const phoneRegex = /^\+?[\d\s-()]+$/;
  if (!data.contactPhone || !phoneRegex.test(data.contactPhone) || data.contactPhone.length < 10) {
    errors.contactPhone = 'Invalid phone number';
  }

  // Business description validation
  if (!data.businessDescription || data.businessDescription.trim().length < 50) {
    errors.businessDescription = 'Business description must be at least 50 characters';
  }

  // Role validation
  if (!['shipper', 'lsp'].includes(data.desiredRole)) {
    errors.desiredRole = 'Invalid role selected';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors: Object.keys(errors).length > 0 ? errors : undefined,
  };
}

export function validateDocumentUpload(file: {
  name: string;
  size: number;
  type: string;
}): ValidationResult {
  const errors: Record<string, string> = {};
  const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
  const ALLOWED_TYPES = [
    'application/pdf',
    'image/jpeg',
    'image/jpg',
    'image/png',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ];

  // File size validation
  if (file.size > MAX_FILE_SIZE) {
    errors.size = 'File size must be less than 10MB';
  }

  // File type validation
  if (!ALLOWED_TYPES.includes(file.type)) {
    errors.type = 'File type not allowed. Please upload PDF, JPG, PNG, DOC, or DOCX files';
  }

  // File name validation
  if (!file.name || file.name.length < 1) {
    errors.name = 'Invalid file name';
  }

  return {
    isValid: Object.keys(errors).length === 0,
    errors: Object.keys(errors).length > 0 ? errors : undefined,
  };
}

export function getRequiredDocuments(role: 'shipper' | 'lsp'): string[] {
  const baseDocuments = [
    'Business Registration Certificate',
    'Tax Registration Document',
    'Proof of Address',
  ];

  if (role === 'shipper') {
    return [
      ...baseDocuments,
      'Import/Export License',
      'Insurance Certificate',
    ];
  }

  if (role === 'lsp') {
    return [
      ...baseDocuments,
      'Freight Forwarding License',
      'NVOCC License (if applicable)',
      'Insurance Certificate',
      'ISO Certifications (if any)',
    ];
  }

  return baseDocuments;
}
/**
 * Cookie consent types for GDPR compliance
 */

export type ConsentCategory = 'necessary' | 'analytics' | 'marketing' | 'preferences';

export interface ConsentPreferences {
  necessary: boolean; // Always true, required for basic functionality
  analytics: boolean; // Analytics cookies (e.g., Microsoft Clarity)
  marketing: boolean; // Marketing/advertising cookies
  preferences: boolean; // User preference cookies
}

export interface ConsentState {
  preferences: ConsentPreferences;
  hasConsented: boolean;
  consentedAt: string | null;
}

export const CONSENT_COOKIE_NAME = 'cookie-consent';
export const CONSENT_COOKIE_MAX_AGE = 365 * 24 * 60 * 60; // 1 year in seconds

export const DEFAULT_CONSENT_PREFERENCES: ConsentPreferences = {
  necessary: true,
  analytics: false,
  marketing: false,
  preferences: false,
};

export const ACCEPTED_ALL_PREFERENCES: ConsentPreferences = {
  necessary: true,
  analytics: true,
  marketing: true,
  preferences: true,
};

'use client';

import { useEffect, useRef } from 'react';

import { useCookieConsent } from '~/lib/cookie-consent';

declare global {
  interface Window {
    clarity: ((...args: unknown[]) => void) & {
      q?: unknown[];
    };
  }
}

interface ClarityProviderProps {
  projectId: string;
  children?: React.ReactNode;
}

/**
 * Microsoft Clarity provider component that respects cookie consent.
 * Only initializes Clarity after user has consented to analytics cookies.
 *
 * @see https://clarity.microsoft.com/
 */
export function ClarityProvider({ projectId, children }: ClarityProviderProps) {
  const { hasAnalyticsConsent } = useCookieConsent();
  const isInitialized = useRef(false);

  useEffect(() => {
    // Only initialize if user has consented and we haven't already initialized
    if (!hasAnalyticsConsent || isInitialized.current || !projectId) {
      return;
    }

    // Initialize Clarity
    const initClarity = () => {
      // Set up the clarity function
      window.clarity =
        window.clarity ||
        function (...args: unknown[]) {
          (window.clarity.q = window.clarity.q || []).push(args);
        };

      // Create and inject the script
      const script = document.createElement('script');
      script.async = true;
      script.src = `https://www.clarity.ms/tag/${projectId}`;

      const firstScript = document.getElementsByTagName('script')[0];
      firstScript?.parentNode?.insertBefore(script, firstScript);

      isInitialized.current = true;
    };

    initClarity();
  }, [hasAnalyticsConsent, projectId]);

  // If consent is revoked, we can't easily unload Clarity,
  // but we mark as not initialized so it won't reinit on next page load
  useEffect(() => {
    if (!hasAnalyticsConsent) {
      isInitialized.current = false;
    }
  }, [hasAnalyticsConsent]);

  return <>{children}</>;
}

/**
 * Utility function to track custom events in Clarity
 * Only works if Clarity is initialized
 */
export function trackClarityEvent(eventName: string): void {
  if (typeof window !== 'undefined' && window.clarity) {
    window.clarity('event', eventName);
  }
}

/**
 * Utility function to identify a user in Clarity
 * Only works if Clarity is initialized
 */
export function identifyClarityUser(
  userId: string,
  sessionId?: string,
  pageId?: string,
  friendlyName?: string,
): void {
  if (typeof window !== 'undefined' && window.clarity) {
    window.clarity('identify', userId, sessionId, pageId, friendlyName);
  }
}

/**
 * Utility function to set custom tags in Clarity
 * Only works if Clarity is initialized
 */
export function setClarityTag(key: string, value: string | string[]): void {
  if (typeof window !== 'undefined' && window.clarity) {
    window.clarity('set', key, value);
  }
}

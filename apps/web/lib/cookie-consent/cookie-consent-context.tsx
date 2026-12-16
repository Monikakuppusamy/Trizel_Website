'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

import {
  ACCEPTED_ALL_PREFERENCES,
  CONSENT_COOKIE_MAX_AGE,
  CONSENT_COOKIE_NAME,
  ConsentPreferences,
  ConsentState,
  DEFAULT_CONSENT_PREFERENCES,
} from './types';

interface CookieConsentContextValue {
  state: ConsentState;
  acceptAll: () => void;
  rejectAll: () => void;
  updatePreferences: (preferences: Partial<ConsentPreferences>) => void;
  hasAnalyticsConsent: boolean;
  hasMarketingConsent: boolean;
  hasPreferencesConsent: boolean;
  showBanner: boolean;
}

const CookieConsentContext = createContext<CookieConsentContextValue | null>(
  null,
);

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;

  const value = `; ${document.cookie}`;
  const parts = value.split(`; ${name}=`);

  if (parts.length === 2) {
    return parts.pop()?.split(';').shift() ?? null;
  }

  return null;
}

function setCookie(name: string, value: string, maxAge: number): void {
  if (typeof document === 'undefined') return;

  document.cookie = `${name}=${value}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

function loadConsentFromCookie(): ConsentState {
  const cookieValue = getCookie(CONSENT_COOKIE_NAME);

  if (cookieValue) {
    try {
      const parsed = JSON.parse(decodeURIComponent(cookieValue));

      return {
        preferences: {
          necessary: true, // Always true
          analytics: parsed.preferences?.analytics ?? false,
          marketing: parsed.preferences?.marketing ?? false,
          preferences: parsed.preferences?.preferences ?? false,
        },
        hasConsented: true,
        consentedAt: parsed.consentedAt ?? null,
      };
    } catch {
      // Invalid cookie, return default
    }
  }

  return {
    preferences: DEFAULT_CONSENT_PREFERENCES,
    hasConsented: false,
    consentedAt: null,
  };
}

function saveConsentToCookie(state: ConsentState): void {
  const cookieValue = JSON.stringify({
    preferences: state.preferences,
    consentedAt: state.consentedAt,
  });

  setCookie(
    CONSENT_COOKIE_NAME,
    encodeURIComponent(cookieValue),
    CONSENT_COOKIE_MAX_AGE,
  );
}

export function CookieConsentProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [state, setState] = useState<ConsentState>(() => ({
    preferences: DEFAULT_CONSENT_PREFERENCES,
    hasConsented: false,
    consentedAt: null,
  }));

  const [isLoaded, setIsLoaded] = useState(false);

  // Load consent from cookie on mount
  useEffect(() => {
    const loadedState = loadConsentFromCookie();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Loading persisted consent state on mount
    setState(loadedState);
    setIsLoaded(true);
  }, []);

  const updateState = useCallback((newPreferences: ConsentPreferences) => {
    const newState: ConsentState = {
      preferences: {
        ...newPreferences,
        necessary: true, // Always true
      },
      hasConsented: true,
      consentedAt: new Date().toISOString(),
    };

    setState(newState);
    saveConsentToCookie(newState);
  }, []);

  const acceptAll = useCallback(() => {
    updateState(ACCEPTED_ALL_PREFERENCES);
  }, [updateState]);

  const rejectAll = useCallback(() => {
    updateState(DEFAULT_CONSENT_PREFERENCES);
  }, [updateState]);

  const updatePreferences = useCallback(
    (preferences: Partial<ConsentPreferences>) => {
      setState((prev) => {
        const newPreferences: ConsentPreferences = {
          ...prev.preferences,
          ...preferences,
          necessary: true, // Always true
        };

        const newState: ConsentState = {
          preferences: newPreferences,
          hasConsented: true,
          consentedAt: new Date().toISOString(),
        };

        saveConsentToCookie(newState);

        return newState;
      });
    },
    [],
  );

  const value: CookieConsentContextValue = {
    state,
    acceptAll,
    rejectAll,
    updatePreferences,
    hasAnalyticsConsent: state.preferences.analytics,
    hasMarketingConsent: state.preferences.marketing,
    hasPreferencesConsent: state.preferences.preferences,
    showBanner: isLoaded && !state.hasConsented,
  };

  return (
    <CookieConsentContext.Provider value={value}>
      {children}
    </CookieConsentContext.Provider>
  );
}

export function useCookieConsent(): CookieConsentContextValue {
  const context = useContext(CookieConsentContext);

  if (!context) {
    throw new Error(
      'useCookieConsent must be used within a CookieConsentProvider',
    );
  }

  return context;
}

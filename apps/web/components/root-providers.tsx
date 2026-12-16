'use client';

import { useMemo } from 'react';

import { ThemeProvider } from 'next-themes';

import { I18nProvider } from '@kit/i18n/provider';
import { MonitoringProvider } from '@kit/monitoring/components';
import { AppEventsProvider } from '@kit/shared/events';
import { If } from '@kit/ui/if';
import { VersionUpdater } from '@kit/ui/version-updater';

import { AnalyticsProvider } from '~/components/analytics-provider';
import { AuthProvider } from '~/components/auth-provider';
import { AuthErrorHandler } from '~/components/auth-error-handler';
import { ClarityProvider } from '~/components/clarity-provider';
import { CookieConsentBanner } from '~/components/cookie-consent-banner';
import appConfig from '~/config/app.config';
import featuresFlagConfig from '~/config/feature-flags.config';
import { CookieConsentProvider } from '~/lib/cookie-consent';
import { i18nResolver } from '~/lib/i18n/i18n.resolver';
import { getI18nSettings } from '~/lib/i18n/i18n.settings';

import { ReactQueryProvider } from './react-query-provider';

const clarityProjectId = process.env.NEXT_PUBLIC_CLARITY_PROJECT_ID ?? '';

type RootProvidersProps = React.PropsWithChildren<{
  // The language to use for the app (optional)
  lang?: string;
  // The theme (light or dark or system) (optional)
  theme?: string;
  // The CSP nonce to pass to scripts (optional)
  nonce?: string;
}>;

export function RootProviders({
  lang,
  theme = appConfig.theme,
  nonce,
  children,
}: RootProvidersProps) {
  const i18nSettings = useMemo(() => getI18nSettings(lang), [lang]);

  const renderCookieConsentWrapper = (content: React.ReactNode) => {
    if (featuresFlagConfig.enableCookieConsent) {
      return (
        <CookieConsentProvider>
          <If
            condition={
              featuresFlagConfig.enableClarity && clarityProjectId
            }
          >
            <ClarityProvider projectId={clarityProjectId} />
          </If>
          {content}
          <CookieConsentBanner />
        </CookieConsentProvider>
      );
    }

    return content;
  };

  return (
    <MonitoringProvider>
      <AppEventsProvider>
        <AnalyticsProvider>
          <ReactQueryProvider>
            <I18nProvider settings={i18nSettings} resolver={i18nResolver}>
              <AuthProvider>
                <AuthErrorHandler />
                <ThemeProvider
                  attribute="class"
                  disableTransitionOnChange
                  defaultTheme={theme}
                  enableColorScheme={false}
                  nonce={nonce}
                >
                  {renderCookieConsentWrapper(children)}
                </ThemeProvider>
              </AuthProvider>

              <If condition={featuresFlagConfig.enableVersionUpdater}>
                <VersionUpdater />
              </If>
            </I18nProvider>
          </ReactQueryProvider>
        </AnalyticsProvider>
      </AppEventsProvider>
    </MonitoringProvider>
  );
}

'use client';

import { useCallback } from 'react';

import { Button } from '@kit/ui/button';
import { Trans } from '@kit/ui/trans';

import { useCookieConsent } from '~/lib/cookie-consent';

export function CookieConsentBanner() {
  const { showBanner, acceptAll, rejectAll } = useCookieConsent();

  const handleAccept = useCallback(() => {
    acceptAll();
  }, [acceptAll]);

  const handleReject = useCallback(() => {
    rejectAll();
  }, [rejectAll]);

  if (!showBanner) {
    return null;
  }

  return (
    <div
      className="bg-background fixed bottom-0 left-0 right-0 z-50 border-t p-4 shadow-lg"
      role="dialog"
      aria-labelledby="cookie-banner-title"
      aria-describedby="cookie-banner-description"
      data-test="cookie-consent-banner"
    >
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
        <div className="flex-1">
          <h2
            id="cookie-banner-title"
            className="text-foreground text-sm font-semibold"
          >
            <Trans i18nKey="common:cookieBanner.title" />
          </h2>
          <p
            id="cookie-banner-description"
            className="text-muted-foreground mt-1 text-sm"
          >
            <Trans i18nKey="common:cookieBanner.description" />
          </p>
        </div>

        <div className="flex shrink-0 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleReject}
            data-test="cookie-consent-reject"
          >
            <Trans i18nKey="common:cookieBanner.reject" />
          </Button>
          <Button
            size="sm"
            onClick={handleAccept}
            data-test="cookie-consent-accept"
          >
            <Trans i18nKey="common:cookieBanner.accept" />
          </Button>
        </div>
      </div>
    </div>
  );
}

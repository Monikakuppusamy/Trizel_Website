import 'server-only';

import { ExchangeRateService } from './exchange-rate-service';

/**
 * Builds an exchange-rate resolver bound to {@link ExchangeRateService}, for
 * injection into `createRateCardsInDatabase`.
 *
 * `rate-card-upload.ts` is also imported by upload *client* components, so it
 * cannot import the server-only `ExchangeRateService` directly. Server-side
 * callers instead build this resolver and pass it in, which gives CSV uploads
 * the full 3-tier priority (account custom rate -> OXR cache/API -> fallback)
 * instead of the legacy direct-DB + hardcoded path.
 */
export function createExchangeRateResolver() {
  const service = new ExchangeRateService();

  return (
    fromCurrency: string,
    toCurrency: string,
    accountId?: string | null,
  ): Promise<number> =>
    service.getRate(fromCurrency, toCurrency, undefined, accountId ?? undefined);
}

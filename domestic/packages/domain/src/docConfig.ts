/**
 * TRZ-DOC · the configuration a printed document depends on.
 *
 * One key today, and it is the important one.
 *
 * `supplier.identifiers_verified` · FALSE until Broekman's real registrations are on file.
 *
 * The supplier GSTIN, PAN and CIN currently in the demo tenant are INVENTED
 * (`33AAACB0000B1Z9` / `AAACB0000B` / `U63090TN2026PTC000000`, seeded by scripts/seed-demo-fin.sql
 * and logged in docs/08 on 22 Aug as needing founder supply). Before this lane those numbers only
 * ever appeared inside a JSON print model that a developer read. They now appear on a rendered tax
 * invoice — a page that looks like a document, prints like a document, and can be forwarded, filed
 * or handed to an auditor by someone who was never told it was a demo.
 *
 * So the rendered document refuses to look innocent: while this key is false, every generated
 * document carries a red strip naming the affected fields and a diagonal watermark across the sheet
 * that survives printing (packages/domain/src/documentRender.ts). The founder sets the key when the
 * real registrations arrive; no template changes on that day.
 *
 * It is a config key rather than a string match on the placeholder values because a string match
 * would pass the moment anybody typed a DIFFERENT invented number, which is exactly the failure it
 * exists to prevent.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * 23 Aug · TRZ-CFG (AT-PLTX-008) · THE FLAG IS NOW ONE OF TWO CONDITIONS, NOT THE ONLY ONE.
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * The argument above is right and is kept. What it did not cover is the other direction: the flag
 * had NO relationship to the values, so setting it true left a rendered tax invoice carrying
 * `33AAACB0000B1Z9` with nothing on the page to say so. One boolean, one click, no warning.
 *
 * Migration 076 records the shipped placeholder as a row (`supplier.identity_placeholder`) and
 * public.trz_supplier_identity() answers
 *
 *     show_placeholder_banner  =  (not supplier.identifiers_verified)  OR  is_placeholder
 *
 * so the banner needs BOTH a confirmation and a changed value to come off. This key is still the
 * confirmation half and still defaults false; packages/domain/src/documentService.ts now reads the
 * verdict rather than this key alone. The key stays registered here because that is where its type,
 * its default and its meaning are declared, and because the tenant Settings screen renders it.
 */
import { ConfigService, InvalidConfigValueError, type ConfigKeyDefinition } from './configService';
import type { QueryRunner } from './spendAuthService';

export const DOC_KEYS = {
  supplierIdentifiersVerified: 'supplier.identifiers_verified',
} as const;

const asBool = (key: string) => (raw: unknown): boolean => {
  if (typeof raw === 'boolean') return raw;
  throw new InvalidConfigValueError(key, `expected boolean, got ${typeof raw}`);
};

export const DOC_CONFIG_KEYS: ReadonlyArray<ConfigKeyDefinition<unknown>> = [
  {
    key: DOC_KEYS.supplierIdentifiersVerified,
    scope: 'tenant',
    defaultValue: false,
    parse: asBool(DOC_KEYS.supplierIdentifiersVerified),
    description:
      'Has the founder confirmed the supplier GSTIN / PAN / CIN against Broekman\'s real registrations? ' +
      'FALSE (the default, and the demo value) puts a placeholder warning strip and a watermark on every ' +
      'generated document. Never defaults true: an unconfigured tenant must warn, not stay silent.',
  },
];

/** A ConfigService over the caller's own session (RLS scopes tenant_config) with the document keys. */
export function documentConfig(run: QueryRunner): ConfigService {
  const cfg = new ConfigService(async (accountId) =>
    (await run('select key, value from public.tenant_config where account_id = $1', [accountId])).rows);
  for (const d of DOC_CONFIG_KEYS) cfg.registerKey(d);
  return cfg;
}

#!/usr/bin/env node
/**
 * TRZ-533 · no seed or demo file in the production push path.
 *
 * The production push is `supabase db push --remote` from apps/web (.github/workflows/supabase-deploy.yml), and it
 * applies every migration in apps/web/supabase/migrations. Seed files (supabase/seed.sql, supabase/seeds/) are NOT in
 * that path: they are applied only with --include-seed, which the workflow does not pass, and by a local
 * `supabase db reset`. So the place a seed or demo file must not reach is the migrations folder.
 *
 * This lists every file in that folder and fails on any whose name says seed, demo, sample, fixture, test, mock,
 * dummy or fake (as a word between `_`, `-` or `.`), unless HISTORIC names it with a reason. HISTORIC holds the eleven
 * migrations that were already applied to every environment before this check existed: removing or renaming an
 * applied migration breaks the migration history, so they stay and are named, and a demo row one of them wrote is
 * data to clean in each environment, not a file to move. An entry whose file is gone fails too, so the list cannot
 * outlive what it excuses.
 *
 * Runs before `next build` (package.json `build` and `build:prod`), like check-no-debug-routes.mjs.
 *
 *   node scripts/check-push-path.mjs
 *   node scripts/check-push-path.mjs --self-test
 */
import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PUSH_DIR = join('supabase', 'migrations');

const STEMS = ['seed', 'seeds', 'seeding', 'seeded', 'demo', 'demos', 'sample', 'samples', 'fixture', 'fixtures',
  'test', 'tests', 'testing', 'mock', 'mocks', 'dummy', 'fake'];
const WORD = new RegExp(`(?:^|[_.-])(${STEMS.join('|')})(?=[_.-]|$)`, 'i');

/** Applied everywhere before TRZ-533, so named rather than moved. Every reason says what the file writes. */
export const HISTORIC = {
  '20240319163440_roles-seed.sql': 'the platform roles and their permissions: reference data the product needs',
  '20250616120004_invoice-comments-and-seed-data.sql':
    'creates the invoice comment tables and defines create_sample_invoice_data (a sample carrier, organization and invoice for the account it is given); the file does not call it',
  '20250617120010_sample_rate_card_data.sql':
    'a DO block that adds one sample rate card, with lanes and charges, to the first team account it finds, if one existed when it ran: where it found one, that row is demo data to clean in that environment',
  '20250617120014_enhanced_seed_data.sql': 'its body is commented out: writes nothing',
  '20250619120001_sample_rate_card_redesigned_data.sql':
    'a DO block that adds two sample rate cards, with lanes and charges, to the first team account it finds, if one existed when it ran: where it found one, those rows are demo data to clean in that environment',
  '20250708120007_seed_dashboard_widgets.sql': 'the dashboard widget catalogue: reference data the product needs',
  '20250708200000_seed_common_charge_codes.sql': 'the common charge codes: reference data the product needs',
  '20260226120000_seed_shipment_permissions_to_roles.sql': 'shipment permissions granted to roles: reference data the product needs',
  '20260330163029_seed_po_permissions_to_roles.sql': 'purchase order permissions granted to roles: reference data the product needs',
  '20260504020850_seed_purchase_orders_view_for_shipper_customer_roles.sql':
    'purchase_orders.view granted to the shipper customer roles: reference data the product needs',
  '20261103120100_drop_remaining_debug_functions_and_restrict_sample_data.sql':
    'drops debug functions and restricts the sample-data function: a clean-up, its name only mentions sample data',
};

/** The word in `name` that marks it as seed or demo data, or null. The timestamp is not read. */
export function seedWord(name) {
  const m = WORD.exec(name.replace(/^\d+_/, ''));
  return m ? m[1].toLowerCase() : null;
}

/** { listed, problems } for the files `names` in the push path, against `historic`. */
export function pushPathProblems(names, historic = HISTORIC) {
  const problems = [];
  const present = new Set(names);
  for (const name of [...names].sort()) {
    const word = seedWord(name);
    if (word && !(name in historic)) {
      problems.push(`${name}: its name says "${word}". A seed or demo file does not belong in the push path; put it in supabase/seeds/.`);
    }
  }
  for (const name of Object.keys(historic).sort()) {
    if (!present.has(name)) problems.push(`${name}: listed in HISTORIC but not in the push path; take it off the list.`);
  }
  return { listed: names.length, problems };
}

export function selfTest() {
  const flagged = ['20990101000000_seed_demo_accounts.sql', '20990101000001_add-sample-cards.sql', '20990101000002_test.sql',
    '20990101000003_lane.fixtures.sql', '20990101000004_MOCK_rows.sql'];
  const clean = ['20990101000005_attest_invoices.sql', '20990101000006_seedling_table.sql', '20990101000007_contest.sql',
    '20990101000008_testimonials.sql', '20990101000009_rate_card_uploads.sql'];
  let failed = flagged.filter((n) => !seedWord(n)).length + clean.filter((n) => seedWord(n)).length;
  const stale = pushPathProblems([], { 'gone.sql': 'x' });
  if (stale.problems.length !== 1) failed += 1;
  return failed;
}

function main() {
  if (process.argv[2] === '--self-test') {
    const failed = selfTest();
    console.log(failed ? `check-push-path self-test: ${failed} failed` : 'check-push-path self-test: passed');
    process.exit(failed ? 1 : 0);
  }
  const dir = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', PUSH_DIR);
  const names = readdirSync(dir).filter((n) => !n.startsWith('.'));
  const { listed, problems } = pushPathProblems(names);
  if (problems.length) {
    console.error(`check-push-path (TRZ-533): ${problems.length} problem(s) in ${PUSH_DIR}:\n  ${problems.join('\n  ')}`);
    process.exit(1);
  }
  console.log(`check-push-path: ${listed} files in ${PUSH_DIR}, no seed or demo file beyond the ${Object.keys(HISTORIC).length} named in HISTORIC.`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}

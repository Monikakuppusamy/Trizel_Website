/**
 * The body of GET /auth/me, built from facts already read, with no database and no HTTP in it.
 *
 * It lives apart from server.ts for two reasons. server.ts opens a connection pool the moment it is
 * imported, so nothing there can be unit-tested; and the SHAPE of this answer is a promise that has to be
 * checked every time the suite runs, not only when an API happens to be up (authMe.test.ts pins the exact key
 * set). Every `can` flag is read from the very sets the routes enforce, imported from the route files
 * themselves, so a flag cannot drift from the route it describes.
 *
 * FAIL CLOSED, in the right direction: when the seat's platform authority could not be resolved, there is no
 * honest answer to "what may this seat do", and `buildMe` returns null. The route turns that into a 503. It
 * must never turn it into a 200 whose permission flags are all false: a screen would read that as "this seat
 * may not", and it is "we do not know".
 */
import { DESK_PERSONAS } from './routes/fin';
import { OPS_ALLOWED } from './routes/ops';
import { REPORT_PERSONAS, PROJECTION_PERSONAS } from './routes/rpt';
import { CREATE_PERMISSIONS } from '../domain/src/invoiceService';
import { RECORD_PERMISSIONS } from '../domain/src/provisionService';

/** Plain-English seat names, used only when the platform role carries no display name of its own. */
const PERSONA_LABEL: Record<string, string> = {
  operations: 'Operations', supervisor: 'Supervisor', finance: 'Finance', management: 'Management',
  driver: 'Driver', airport: 'Airport team', delivery: 'Delivery team', customer: 'Customer',
};

/** The only keys the answer may carry. A new field is a decision, made here and in authMe.test.ts. */
export const ME_KEYS = ['account_name', 'can', 'features', 'name', 'ops_command_types', 'permission_count', 'persona', 'role_display', 'signed_in_at'] as const;
export const ME_FEATURE_KEYS = ['receivables'] as const;

/**
 * The tenant switch for receivables in Trizel. Broekman keeps receivables in CargoWise One (open question OQ-061:
 * "no receipts or ageing in Trizel"), so for that tenant the desks hide the receipts ledger, the ageing and balance
 * columns, the Outstanding report and the customer's balance. It is a tenant_config row; ABSENT MEANS TRUE, which is
 * today's behaviour. Hiding screens for a client decision is not a security control: the receipts routes still exist.
 */
export const RECEIVABLES_KEY = 'finance.receivables_in_trizel';

/**
 * Read a boolean out of a tenant_config jsonb value. Only an unambiguous "off" turns it off (false, "false", "0",
 * "no", "off"); anything else, including a value nobody can parse, keeps the default. A flag that is unreadable must
 * never silently hide a screen.
 */
export function flagValue(raw: unknown, dflt: boolean): boolean {
  if (raw === false || raw === 0) return false;
  if (raw === true || raw === 1) return true;
  if (typeof raw === 'string') {
    const t = raw.trim().toLowerCase();
    if (['false', '0', 'no', 'off'].includes(t)) return false;
    if (['true', '1', 'yes', 'on'].includes(t)) return true;
  }
  return dflt;
}
export const ME_CAN_KEYS = ['finance_desk', 'invoice_write', 'ops_commands', 'read_reports', 'rebuild_projection', 'record_receipts'] as const;

export interface MeInput {
  name: string;
  persona: string;
  signedInAt: number;
  /** null = the platform authority could not be resolved. */
  authority: { permissions: string[] } | null;
  accountName: string | null;
  /** trz_permission_matrix.display_name for the seat's role, when it has one. */
  matrixDisplayName: string | null;
  /** The tenant's receivables switch, already read. `true` when the row is absent or the read failed (show, as today). */
  receivablesInTrizel: boolean;
}

export function buildMe(i: MeInput) {
  if (!i.authority) return null;
  const permissions = i.authority.permissions ?? [];
  const persona = i.persona;
  const opsTypes = [...(OPS_ALLOWED[persona] ?? [])];
  const atDesk = DESK_PERSONAS.has(persona);
  return {
    name: i.name,
    persona,
    role_display: i.matrixDisplayName ?? PERSONA_LABEL[persona] ?? persona,
    account_name: i.accountName ?? null,
    permission_count: permissions.length,
    signed_in_at: new Date(i.signedInAt).toISOString(),
    can: {
      read_reports: REPORT_PERSONAS.has(persona),
      rebuild_projection: PROJECTION_PERSONAS.has(persona),
      ops_commands: opsTypes.length > 0,
      finance_desk: atDesk,
      // The desk persona gate admits management, but invoiceService then demands one of these permissions
      // before it will raise, issue or discard anything. Both layers must agree.
      invoice_write: atDesk && CREATE_PERMISSIONS.some((p) => permissions.includes(p)),
      // Receipts, reversals and the submit/courier acts: provisionService RECORD_PERMISSIONS, wider than
      // invoice_write (it adds invoices.process), so its own flag.
      record_receipts: atDesk && RECORD_PERMISSIONS.some((p) => permissions.includes(p)),
    },
    ops_command_types: opsTypes,
    features: { receivables: i.receivablesInTrizel },
  };
}

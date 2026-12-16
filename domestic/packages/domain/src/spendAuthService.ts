/**
 * AT-FIN-003 · spend_authorisations service — the SQL and rules layer.
 *
 * Engine-agnostic: callers inject a query runner, so the SAME service runs
 * under node-postgres in integration tests today and under the repo's Supabase
 * server client when D-GIT lands. Every statement assumes the caller's session
 * carries the authenticated role + JWT claims (RLS stays in force — this
 * service NEVER uses a service-role bypass).
 *
 * BOUNDARY · Q-08 / FIN-05. What CONSUMES an authorisation is undefined. This
 * service exposes NO exhaustion transition and reads NO drawdown data. The
 * enum value 'exhausted' exists in the schema; setting it is refused here.
 */
import { z } from 'zod';

export type QueryRunner = (sql: string, params: unknown[]) => Promise<{ rows: any[] }>;

export const PERMISSION = 'purchase_orders.manage' as const;

/* ------------------------------------------------------------------ errors */
export class PermissionDeniedError extends Error {
  constructor(public readonly permission: string) {
    super(`You need the ${permission} permission on this account to manage spend authorisations.`);
    this.name = 'PermissionDeniedError';
  }
}
export class DuplicateActivePoError extends Error {
  constructor(public readonly customerId: string) {
    super('This customer already has an ACTIVE spend authorisation. Supersede or expire it before creating a new one.');
    this.name = 'DuplicateActivePoError';
  }
}
export class InvalidTransitionError extends Error {
  constructor(from: string, to: string) {
    super(`A spend authorisation cannot move from "${from}" to "${to}" here${to === 'exhausted' ? ' — exhaustion is system-driven and its trigger is an open client question (Q-08)' : ''}.`);
    this.name = 'InvalidTransitionError';
  }
}
export class NotFoundError extends Error {
  constructor() { super('Spend authorisation not found.'); this.name = 'NotFoundError'; }
}

/* ----------------------------------------------------------------- schemas */
export const CreateSpendAuthSchema = z.object({
  accountId: z.string().uuid(),
  customerId: z.string().uuid(),
  poNumber: z.string().trim().min(1, 'PO number is required'),
  authorisedAmount: z.number().positive('Authorised amount must be positive'),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  alertThresholdPct: z.number().int().min(1).max(100).default(80),
});
export type CreateSpendAuth = z.input<typeof CreateSpendAuthSchema>;  // input: alertThresholdPct optional, defaulted on parse

export const UpdateSpendAuthSchema = z.object({
  accountId: z.string().uuid(),
  id: z.string().uuid(),
  poNumber: z.string().trim().min(1).optional(),
  authorisedAmount: z.number().positive().optional(),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  alertThresholdPct: z.number().int().min(1).max(100).optional(),
  /** Manual lifecycle only. 'exhausted' is deliberately absent (Q-08). */
  status: z.enum(['active', 'expired', 'superseded']).optional(),
});
export type UpdateSpendAuth = z.infer<typeof UpdateSpendAuthSchema>;

/** The partial unique index behind the one-ACTIVE-per-customer rule. */
const ONE_ACTIVE_INDEX = 'spend_authorisations_one_active_per_customer';

/* ----------------------------------------------------------------- service */
export function createSpendAuthService(run: QueryRunner) {
  async function assertCanManage(accountId: string): Promise<void> {
    const r = await run(
      `select public.has_permission((select auth.uid()), $1::uuid, $2::public.app_permissions) as ok`,
      [accountId, PERMISSION],
    );
    if (!r.rows[0]?.ok) throw new PermissionDeniedError(PERMISSION);
  }

  function mapDbError(e: any, customerId?: string): never {
    if (e?.code === '23505' && String(e?.constraint ?? e?.message).includes(ONE_ACTIVE_INDEX)) {
      throw new DuplicateActivePoError(customerId ?? 'unknown');
    }
    throw e;
  }

  return {
    async create(input: CreateSpendAuth) {
      const p = CreateSpendAuthSchema.parse(input);
      await assertCanManage(p.accountId);
      try {
        const r = await run(
          `insert into public.spend_authorisations
             (account_id, customer_id, po_number, authorised_amount, effective_date, expiry_date, alert_threshold_pct)
           values ($1,$2,$3,$4,$5,$6,$7)
           returning *`,
          [p.accountId, p.customerId, p.poNumber, p.authorisedAmount, p.effectiveDate, p.expiryDate, p.alertThresholdPct],
        );
        return r.rows[0];
      } catch (e) { mapDbError(e, p.customerId); }
    },

    async get(accountId: string, id: string) {
      const r = await run(
        `select * from public.spend_authorisations where account_id = $1 and id = $2`,
        [accountId, id],
      );
      if (!r.rows[0]) throw new NotFoundError();
      return r.rows[0];
    },

    async list(accountId: string, opts: { status?: string } = {}) {
      const r = opts.status
        ? await run(`select * from public.spend_authorisations where account_id=$1 and status=$2::public.spend_authorisation_status order by created_at desc`, [accountId, opts.status])
        : await run(`select * from public.spend_authorisations where account_id=$1 order by created_at desc`, [accountId]);
      return r.rows;
    },

    async update(input: UpdateSpendAuth) {
      const p = UpdateSpendAuthSchema.parse(input);
      await assertCanManage(p.accountId);
      const current = await this.get(p.accountId, p.id);
      if (p.status && p.status !== current.status) {
        const allowed: Record<string, string[]> = {
          active: ['expired', 'superseded'],
          expired: [], superseded: [], exhausted: [],
        };
        if (!(allowed[current.status] ?? []).includes(p.status)) {
          throw new InvalidTransitionError(current.status, p.status);
        }
      }
      try {
        const r = await run(
          `update public.spend_authorisations set
             po_number = coalesce($3, po_number),
             authorised_amount = coalesce($4, authorised_amount),
             expiry_date = coalesce($5::date, expiry_date),
             alert_threshold_pct = coalesce($6, alert_threshold_pct),
             status = coalesce($7::public.spend_authorisation_status, status),
             updated_at = now()
           where account_id = $1 and id = $2
           returning *`,
          [p.accountId, p.id, p.poNumber ?? null, p.authorisedAmount ?? null,
           p.expiryDate ?? null, p.alertThresholdPct ?? null, p.status ?? null],
        );
        if (!r.rows[0]) throw new NotFoundError();
        return r.rows[0];
      } catch (e) { mapDbError(e); }
    },

    /** Supersede = the explicit path that frees the one-ACTIVE slot. */
    async supersede(accountId: string, id: string) {
      return this.update({ accountId, id, status: 'superseded' });
    },
  };
}

/**
 * AT-OPS-009 · CreateMasterShipment service.
 * Same contract as spendAuthService: injected runner, real session, RLS in
 * force, never service-role. FK validity (carrier, locations) is PRE-CHECKED
 * so the caller gets a typed error naming the field, not a bare 23503.
 *
 * BOUNDARY · Q-05: no LR linkage here — master shipments stand alone until
 * the LR cardinality question is answered.
 *
 * TRZ-271 · the job number (1A-LR-023, OQ-018). The insert below carries NO
 * job_number: the database issues it as the row is inserted (dom139,
 * public.trz_master_shipment_job_number), from the tenant's job.number_format,
 * and refuses one a signed-in seat supplies. `returning *` hands it back, so
 * create() returns the master with its job number. It never changes after.
 */
import { z } from 'zod';
import type { QueryRunner } from './spendAuthService';

export const PERMISSION = 'shipments.manage' as const;

export class PermissionDeniedError extends Error {
  constructor() {
    super(`You need the ${PERMISSION} permission on this account to manage master shipments.`);
    this.name = 'PermissionDeniedError';
  }
}
export class UnknownReferenceError extends Error {
  constructor(public readonly field: 'carrierId' | 'originLocationId' | 'destinationLocationId') {
    super(`The ${field} you supplied does not exist.`);
    this.name = 'UnknownReferenceError';
  }
}
export class DuplicateMawbError extends Error {
  constructor(mawb: string) {
    super(`MAWB ${mawb} is already assigned on this account.`);
    this.name = 'DuplicateMawbError';
  }
}

export const CreateMasterShipmentSchema = z.object({
  accountId: z.string().uuid(),
  carrierId: z.string().uuid().optional(),
  flightNumber: z.string().trim().min(1).optional(),
  originLocationId: z.string().uuid().optional(),
  destinationLocationId: z.string().uuid().optional(),
  mode: z.enum(['air', 'air_a2a', 'air_d2d']).default('air'),
  etd: z.string().datetime().optional(),
  eta: z.string().datetime().optional(),
});
export type CreateMasterShipment = z.input<typeof CreateMasterShipmentSchema>;

export function createMasterShipmentService(run: QueryRunner) {
  async function assertCanManage(accountId: string): Promise<void> {
    const r = await run(
      `select public.has_permission((select auth.uid()), $1::uuid, $2::public.app_permissions) as ok`,
      [accountId, PERMISSION],
    );
    if (!r.rows[0]?.ok) throw new PermissionDeniedError();
  }

  async function assertExists(table: 'carriers' | 'locations', id: string, field: UnknownReferenceError['field']) {
    const r = await run(`select 1 from public.${table} where id = $1`, [id]);
    if (!r.rows[0]) throw new UnknownReferenceError(field);
  }

  return {
    async create(input: CreateMasterShipment) {
      const p = CreateMasterShipmentSchema.parse(input);
      await assertCanManage(p.accountId);
      if (p.carrierId) await assertExists('carriers', p.carrierId, 'carrierId');
      if (p.originLocationId) await assertExists('locations', p.originLocationId, 'originLocationId');
      if (p.destinationLocationId) await assertExists('locations', p.destinationLocationId, 'destinationLocationId');
      try {
        const r = await run(
          `insert into public.master_shipments
             (account_id, carrier_id, flight_number, origin_location_id, destination_location_id, mode, etd, eta)
           values ($1,$2,$3,$4,$5,$6::public.transport_mode,$7,$8)
           returning *`,
          [p.accountId, p.carrierId ?? null, p.flightNumber ?? null, p.originLocationId ?? null,
           p.destinationLocationId ?? null, p.mode, p.etd ?? null, p.eta ?? null],
        );
        return r.rows[0];
      } catch (e: any) {
        if (e?.code === '23505' && String(e?.constraint ?? '').includes('master_shipments_account_mawb_uniq')) {
          throw new DuplicateMawbError('unknown');
        }
        throw e;
      }
    },

    async list(accountId: string) {
      const r = await run(
        `select * from public.master_shipments where account_id = $1 order by created_at desc`, [accountId]);
      return r.rows;
    },
  };
}

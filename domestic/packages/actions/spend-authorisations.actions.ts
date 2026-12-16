'use server';

/**
 * AT-FIN-003 · repo drop-in server actions for spend authorisations.
 *
 * Target location on landing: apps/web/app/home/[account]/spend-authorisations/
 * _lib/server/server-actions.ts (platform convention). The SERVICE these call is
 * packages/domain/src/spendAuthService.ts, whose SQL passed 6/6 integration
 * tests against the real schema as real authenticated sessions (22 Aug).
 *
 * STATUS: typechecked against kit-stubs.d.ts; NOT executed inside Next — the
 * platform repo is D-GIT-gated. The Supabase-client QueryRunner below is the
 * only piece the integration tests could not cover.
 *
 * BOUNDARY · Q-08: no exhaustion transition, no drawdown reads (FIN-05).
 */
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import {
  createSpendAuthService, CreateSpendAuthSchema, UpdateSpendAuthSchema,
  DuplicateActivePoError, PermissionDeniedError, InvalidTransitionError,
  type QueryRunner,
} from '../domain/src/spendAuthService';
// DELIBERATELY the classic `zod` import, NOT `zod/v4` like domain/src/*.ts.
//
// This file hands its schema to the platform's `enhanceAction`, and the platform is on the classic
// v3 API (304 call sites across apps/web and packages, all `from 'zod'`). A `zod/v4` schema is a
// different runtime class, so passing one to `enhanceAction` does not typecheck once kit-stubs.d.ts
// is deleted on landing and the real @kit/next/actions is resolved. Measured 13 Oct: this file uses
// only z.string, z.object and z.enum, all of which the classic API has, so nothing is lost by it.
//
// The domain files are internal and use z.uuid() and z.looseObject(), which exist only in v4, which
// is why they take the other export of the SAME pinned package. One zod on disk, two APIs, and the
// seam is here. Do not unify these imports without also moving the platform, which is CEO-030.
import { z } from 'zod';

/** RLS-preserving runner over the platform's exec_sql-style RPC. */
function makeRunner(): QueryRunner {
  const client = getSupabaseServerClient();
  return async (sql, params) => {
    const { data, error } = await client.rpc('exec_parameterised', { q: sql, args: params });
    if (error) throw new Error(error.message);
    return { rows: (data as any[]) ?? [] };
  };
}

function toActionError(e: unknown): never {
  if (e instanceof DuplicateActivePoError) throw { code: 'duplicate_active_po', message: e.message };
  if (e instanceof PermissionDeniedError) throw { code: 'permission_denied', message: e.message };
  if (e instanceof InvalidTransitionError) throw { code: 'invalid_transition', message: e.message };
  throw e;
}

export const createSpendAuthorisationAction = enhanceAction(
  async (data) => {
    try { return await createSpendAuthService(makeRunner()).create(data); }
    catch (e) { toActionError(e); }
  },
  { auth: true, schema: CreateSpendAuthSchema },
);

export const updateSpendAuthorisationAction = enhanceAction(
  async (data) => {
    try { return await createSpendAuthService(makeRunner()).update(data); }
    catch (e) { toActionError(e); }
  },
  { auth: true, schema: UpdateSpendAuthSchema },
);

const SupersedeSchema = z.object({ accountId: z.string().uuid(), id: z.string().uuid() });
export const supersedeSpendAuthorisationAction = enhanceAction(
  async (data) => {
    try { return await createSpendAuthService(makeRunner()).supersede(data.accountId, data.id); }
    catch (e) { toActionError(e); }
  },
  { auth: true, schema: SupersedeSchema },
);

const ListSchema = z.object({ accountId: z.string().uuid(), status: z.enum(['active','expired','superseded','exhausted']).optional() });
export const listSpendAuthorisationsAction = enhanceAction(
  async (data) => createSpendAuthService(makeRunner()).list(data.accountId, data.status ? { status: data.status } : {}),
  { auth: true, schema: ListSchema },
);

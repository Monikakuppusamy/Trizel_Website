/**
 * TRZ-098 · the location and country write actions are for a super admin only.
 *
 * public.locations is the platform-wide location list every tenant picks from. These actions write it,
 * and public.countries, with the service-role client, which row level security does not apply to. So the
 * check in the action is the only gate on this path: each one is wrapped in adminAction, the same wrapper the
 * charge-code actions use, which asks public.is_super_admin() on the caller's own session.
 *
 * Both clients share one fake that records every call. A refused call must not reach the service-role client
 * at all, for reading or for writing.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createLocationAction,
  createMissingCountriesAction,
  deleteLocationAction,
  importLocationsAction,
  importUnlocodeBatchAction,
  updateLocationAction,
} from '../location-actions';

vi.mock('server-only', () => ({}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: unknown) => unknown) => {
    return async (data: unknown) => fn(data, { id: 'signed-in-user' });
  },
}));

const { state, adminCalls, rpcCalls, fakeAdminClient } = vi.hoisted(() => {
  const state = { isSuperAdmin: false as boolean, rpcFails: false };
  const adminCalls: { table: string; op: string }[] = [];
  const rpcCalls: string[] = [];

  function from(table: string) {
    const call = { table, op: 'select' };
    adminCalls.push(call);

    const result = { data: [] as unknown[], error: null, count: 0 };
    const builder: Record<string, unknown> = {};

    for (const op of ['insert', 'update', 'upsert', 'delete']) {
      builder[op] = () => {
        call.op = op;
        return builder;
      };
    }

    for (const passThrough of ['select', 'eq', 'in', 'order', 'limit', 'range', 'ilike', 'or']) {
      builder[passThrough] = () => builder;
    }

    builder.single = async () => ({ data: null, error: null });
    builder.maybeSingle = async () => ({ data: null, error: null });
    builder.then = (
      resolve: (value: typeof result) => unknown,
      reject: (reason: unknown) => unknown,
    ) => Promise.resolve(result).then(resolve, reject);

    return builder;
  }

  return { state, adminCalls, rpcCalls, fakeAdminClient: { from } };
});

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => ({
    rpc: async (name: string) => {
      rpcCalls.push(name);

      if (state.rpcFails) {
        return { data: null, error: { message: 'connection reset' } };
      }

      return { data: name === 'is_super_admin' ? state.isSuperAdmin : null, error: null };
    },
  }),
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => fakeAdminClient,
}));

const COUNTRY_ID = '22222222-2222-2222-2222-222222222222';

const location = {
  location_code: 'INZZZ',
  description: 'A location',
  location_type: 'PORT',
  city_name: 'Somewhere',
  country_id: COUNTRY_ID,
  is_active: true,
};

const calls: [string, () => Promise<unknown>][] = [
  ['createLocationAction', () => createLocationAction(location as never)],
  [
    'updateLocationAction',
    () => updateLocationAction({ id: COUNTRY_ID, description: 'Renamed' } as never),
  ],
  ['deleteLocationAction', () => deleteLocationAction({ id: COUNTRY_ID } as never)],
  ['importLocationsAction', () => importLocationsAction({ locations: [location] } as never)],
  [
    'createMissingCountriesAction',
    () => createMissingCountriesAction({ countries: [{ code: 'ZZ', name: 'Nowhere' }] } as never),
  ],
  [
    'importUnlocodeBatchAction',
    () =>
      importUnlocodeBatchAction({
        locations: [
          {
            unlocode: 'ZZZZZ',
            country_code: 'ZZ',
            location_name: 'Nowhere',
            city_name: 'Nowhere',
            location_type: 'PORT',
            is_active: true,
          },
        ],
      } as never),
  ],
];

beforeEach(() => {
  state.isSuperAdmin = false;
  state.rpcFails = false;
  adminCalls.length = 0;
  rpcCalls.length = 0;
});

describe('location and country write actions', () => {
  it.each(calls)('%s refuses a signed-in user who is not a super admin', async (_name, call) => {
    await expect(call()).rejects.toThrow('NEXT_NOT_FOUND');

    expect(rpcCalls).toEqual(['is_super_admin']);
    expect(adminCalls).toEqual([]);
  });

  it.each(calls)('%s refuses when the super-admin check itself fails', async (_name, call) => {
    state.rpcFails = true;

    await expect(call()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(adminCalls).toEqual([]);
  });

  it('a super admin still creates a location', async () => {
    state.isSuperAdmin = true;

    await createLocationAction(location as never);

    expect(adminCalls).toContainEqual({ table: 'locations', op: 'insert' });
  });

  it('a super admin still deletes a location', async () => {
    state.isSuperAdmin = true;

    await deleteLocationAction({ id: COUNTRY_ID } as never);

    expect(adminCalls).toContainEqual({ table: 'locations', op: 'delete' });
  });
});

/**
 * The custom-role actions need roles.manage on the account, and run as the signed-in user.
 *
 * createCustomRoleAction, updateCustomRoleAction and deleteCustomRoleAction run as the signed-in user,
 * so the roles.manage RLS policies on account_custom_roles and account_role_permissions apply, and
 * they check first, so the caller gets a clear error:
 *   · has_permission(user, account, 'roles.manage'), the control;
 *   · a role's hierarchy level, current or new, is not above the caller's own (a lower number ranks
 *     higher, as in public.roles). This is defence in depth: with real levels (system roles 1 to 27,
 *     custom roles 50 or more) it never refuses, which the "with real levels" block pins. The other
 *     hierarchy cases use made-up levels to prove the comparison itself.
 *
 * Both clients share one fake that records every write. Each refusal is asserted by the writes that
 * must NOT happen, whichever client would have made them.
 *
 * The update writes only the difference between the role's permissions and the requested list, and
 * the create removes the role it made if its permissions are refused. A database refusal (SQLSTATE
 * 42501 or 23505) comes back as a plain message.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createCustomRoleAction,
  deleteCustomRoleAction,
  updateCustomRoleAction,
} from '../role-actions';

vi.mock('server-only', () => ({}));

const FAKE_USER = {
  id: '00000000-0000-0000-0000-0000000000aa',
  email: 'manager@example.com',
};
const ACCOUNT_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_ACCOUNT_ID = '22222222-2222-2222-2222-222222222222';
const CALLER_ROLE = 'account_manager';

vi.mock('@kit/next/actions', () => ({
  enhanceAction: (fn: (data: unknown, user: typeof FAKE_USER) => unknown) => {
    return async (data: unknown) => fn(data, FAKE_USER);
  },
}));

type Filter = [column: string, value: unknown];

interface RecordedCall {
  table: string;
  op: 'select' | 'insert' | 'update' | 'delete';
  payload?: unknown;
  filters: Filter[];
  columns?: string;
}

type WriteError = { table: string; op: RecordedCall['op']; code?: string };

const { state, calls, rpcCalls, adminClientCreated, fakeClient } = vi.hoisted(
  () => {
    const state = {
      // has_permission answers true only for an account the caller has a seat on, and only when
      // hasRolesManage is set. permissionAnswer overrides that answer outright, to prove the
      // separate membership read refuses on its own.
      hasRolesManage: true as boolean,
      permissionAnswer: null as boolean | null,
      permissionCheckFails: false,
      memberOf: [] as string[],
      callerLevel: 200,
      existingRoleLevel: null as number | null,
      existingRoleReadFails: false,
      systemRoleReadFails: false,
      existingPermissions: [] as string[],
      permissionsReadFails: false,
      writeErrors: [] as WriteError[],
      assignedMembers: [] as { user_id: string }[],
    };

    const calls: RecordedCall[] = [];
    const rpcCalls: { name: string; args: unknown }[] = [];
    const adminClientCreated = { value: false };

    function filterValue(call: RecordedCall, column: string) {
      return call.filters.find(([c]) => c === column)?.[1];
    }

    function respond(call: RecordedCall): { data: unknown; error: unknown } {
      if (call.op !== 'select') {
        const failure = state.writeErrors.find(
          (e) => e.table === call.table && e.op === call.op,
        );

        return failure
          ? {
              data: null,
              error: { code: failure.code, message: 'refused by the database' },
            }
          : { data: null, error: null };
      }

      if (call.table === 'accounts_memberships') {
        if (filterValue(call, 'user_id') !== undefined) {
          return filterValue(call, 'user_id') === FAKE_USER.id &&
            state.memberOf.includes(String(filterValue(call, 'account_id')))
            ? { data: { account_role: CALLER_ROLE }, error: null }
            : { data: null, error: null };
        }

        return { data: state.assignedMembers, error: null };
      }

      if (call.table === 'roles') {
        if (call.columns === 'name' && state.systemRoleReadFails) {
          return { data: null, error: { message: 'connection reset' } };
        }

        const levels: Record<string, number> = {
          owner: 1,
          member: 2,
          [CALLER_ROLE]: state.callerLevel,
        };
        const name = String(filterValue(call, 'name'));

        return name in levels
          ? { data: { name, hierarchy_level: levels[name] }, error: null }
          : { data: null, error: null };
      }

      if (call.table === 'account_custom_roles') {
        if (state.existingRoleReadFails) {
          return { data: null, error: { message: 'connection reset' } };
        }

        return state.existingRoleLevel === null
          ? { data: null, error: null }
          : {
              data: {
                role_name: filterValue(call, 'role_name'),
                display_name: 'Freight auditor (before)',
                description: 'The description before the edit',
                hierarchy_level: state.existingRoleLevel,
              },
              error: null,
            };
      }

      if (call.table === 'account_role_permissions') {
        if (state.permissionsReadFails) {
          return { data: null, error: { message: 'connection reset' } };
        }

        return {
          data: state.existingPermissions.map((permission) => ({ permission })),
          error: null,
        };
      }

      return { data: null, error: null };
    }

    function from(table: string) {
      const call: RecordedCall = { table, op: 'select', filters: [] };

      const finish = () => {
        calls.push(call);

        return Promise.resolve(respond(call));
      };

      const builder = {
        select: (columns?: string) => {
          call.columns = columns;
          return builder;
        },
        insert: (payload: unknown) => {
          call.op = 'insert';
          call.payload = payload;
          return builder;
        },
        update: (payload: unknown) => {
          call.op = 'update';
          call.payload = payload;
          return builder;
        },
        delete: () => {
          call.op = 'delete';
          return builder;
        },
        eq: (column: string, value: unknown) => {
          call.filters.push([column, value]);
          return builder;
        },
        in: (column: string, values: unknown[]) => {
          call.filters.push([column, values]);
          return builder;
        },
        limit: () => builder,
        single: finish,
        maybeSingle: finish,
        then: (
          resolve: (value: { data: unknown; error: unknown }) => unknown,
          reject: (reason: unknown) => unknown,
        ) => finish().then(resolve, reject),
      };

      return builder;
    }

    const fakeClient = {
      from,
      rpc: async (name: string, args: unknown) => {
        rpcCalls.push({ name, args });

        if (name !== 'has_permission') {
          return { data: null, error: { message: `unexpected rpc ${name}` } };
        }

        if (state.permissionCheckFails) {
          return { data: null, error: { message: 'connection reset' } };
        }

        if (state.permissionAnswer !== null) {
          return { data: state.permissionAnswer, error: null };
        }

        const { user_id, account_id } = args as {
          user_id: string;
          account_id: string;
        };

        return {
          data:
            state.hasRolesManage &&
            user_id === FAKE_USER.id &&
            state.memberOf.includes(account_id),
          error: null,
        };
      },
    };

    return { state, calls, rpcCalls, adminClientCreated, fakeClient };
  },
);

vi.mock('@kit/supabase/server-client', () => ({
  getSupabaseServerClient: () => fakeClient,
}));

vi.mock('@kit/supabase/server-admin-client', () => ({
  getSupabaseServerAdminClient: () => {
    adminClientCreated.value = true;

    return fakeClient;
  },
}));

const NO_PERMISSION =
  'You do not have permission to manage roles in this account';

function writes() {
  return calls.filter((call) => call.op !== 'select');
}

const newRole = {
  accountId: ACCOUNT_ID,
  role_name: 'freight_auditor',
  display_name: 'Freight auditor',
  description: 'Reviews carrier invoices before approval',
  permissions: ['invoices.view'],
  hierarchy_level: 300,
};

beforeEach(() => {
  state.hasRolesManage = true;
  state.permissionAnswer = null;
  state.permissionCheckFails = false;
  state.memberOf = [ACCOUNT_ID];
  state.callerLevel = 200;
  state.existingRoleLevel = 300;
  state.existingRoleReadFails = false;
  state.systemRoleReadFails = false;
  state.existingPermissions = ['invoices.view'];
  state.permissionsReadFails = false;
  state.writeErrors = [];
  state.assignedMembers = [];
  calls.length = 0;
  rpcCalls.length = 0;
  adminClientCreated.value = false;
});

describe('createCustomRoleAction', () => {
  it('refuses a caller without roles.manage on the account, and writes nothing', async () => {
    state.hasRolesManage = false;

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({ success: false, error: NO_PERMISSION });
    expect(writes()).toEqual([]);
  });

  it('refuses when the permission check itself fails', async () => {
    state.permissionCheckFails = true;

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({ success: false, error: NO_PERMISSION });
    expect(writes()).toEqual([]);
  });

  it('asks about the signed-in user, the requested account and roles.manage', async () => {
    state.hasRolesManage = false;

    await createCustomRoleAction(newRole);

    expect(rpcCalls).toEqual([
      {
        name: 'has_permission',
        args: {
          user_id: FAKE_USER.id,
          account_id: ACCOUNT_ID,
          permission_name: 'roles.manage',
        },
      },
    ]);
  });

  it('refuses a level above the caller’s own', async () => {
    state.callerLevel = 200;

    const result = await createCustomRoleAction({
      ...newRole,
      hierarchy_level: 100,
    });

    expect(result).toEqual({
      success: false,
      error: 'You cannot give a role a higher level than your own',
    });
    expect(writes()).toEqual([]);
  });

  it('creates the role and its permissions as the signed-in user, never the admin client', async () => {
    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({ success: true });
    expect(adminClientCreated.value).toBe(false);
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_custom_roles'],
      ['insert', 'account_role_permissions'],
    ]);
    expect(writes()[0]!.payload).toMatchObject({
      account_id: ACCOUNT_ID,
      role_name: 'freight_auditor',
      hierarchy_level: 300,
      created_by: FAKE_USER.id,
    });
  });

  it('allows a level equal to the caller’s own', async () => {
    const result = await createCustomRoleAction({
      ...newRole,
      hierarchy_level: state.callerLevel,
    });

    expect(result).toEqual({ success: true });
  });

  it('still refuses a system role name', async () => {
    const result = await createCustomRoleAction({
      ...newRole,
      role_name: 'member',
    });

    expect(result).toEqual({
      success: false,
      error: 'Cannot use system role names for custom roles',
    });
    expect(writes()).toEqual([]);
  });

  it('refuses when the system role name lookup fails, and writes nothing', async () => {
    state.systemRoleReadFails = true;

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({
      success: false,
      error: 'Could not check the role name. Please try again',
    });
    expect(writes()).toEqual([]);
  });

  it('turns a refused role name (42501) into a plain message', async () => {
    state.writeErrors = [
      { table: 'account_custom_roles', op: 'insert', code: '42501' },
    ];

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({
      success: false,
      error:
        'This role name is not allowed. Use lower-case letters, digits and underscores, and not the name of a system role',
    });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_custom_roles'],
    ]);
  });

  it('turns a duplicate role name (23505) into a plain message', async () => {
    state.writeErrors = [
      { table: 'account_custom_roles', op: 'insert', code: '23505' },
    ];

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({
      success: false,
      error: 'A role with this name already exists',
    });
  });

  it('removes the role it created when a permission is refused (42501)', async () => {
    state.writeErrors = [
      { table: 'account_role_permissions', op: 'insert', code: '42501' },
    ];

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({
      success: false,
      error: 'You can only give a role permissions you hold in this account',
    });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_custom_roles'],
      ['insert', 'account_role_permissions'],
      ['delete', 'account_custom_roles'],
    ]);
    expect(writes()[2]!.filters).toEqual([
      ['account_id', ACCOUNT_ID],
      ['role_name', 'freight_auditor'],
    ]);
  });

  it('says so when the role it created cannot be removed', async () => {
    state.writeErrors = [
      { table: 'account_role_permissions', op: 'insert', code: '42501' },
      { table: 'account_custom_roles', op: 'delete' },
    ];

    const result = await createCustomRoleAction(newRole);

    expect(result).toEqual({
      success: false,
      error:
        'The role was created but its permissions were not saved. Delete the role and try again',
    });
  });
});

describe('updateCustomRoleAction', () => {
  const update = {
    accountId: ACCOUNT_ID,
    role_name: 'freight_auditor',
    display_name: 'Freight auditor',
    description: 'Reviews carrier invoices before approval',
    permissions: ['invoices.view', 'invoices.approve'],
    hierarchy_level: 300,
  };

  it('refuses a caller without roles.manage on the account, and writes nothing', async () => {
    state.hasRolesManage = false;

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({ success: false, error: NO_PERMISSION });
    expect(writes()).toEqual([]);
  });

  it('refuses raising a role above the caller’s own level', async () => {
    const result = await updateCustomRoleAction({
      ...update,
      hierarchy_level: 100,
    });

    expect(result).toEqual({
      success: false,
      error: 'You cannot give a role a higher level than your own',
    });
    expect(writes()).toEqual([]);
  });

  it('refuses changing a role that is already above the caller', async () => {
    state.existingRoleLevel = 100;

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({
      success: false,
      error: 'You cannot change a role ranked above your own',
    });
    expect(writes()).toEqual([]);
  });

  it('refuses a role that does not exist in the account', async () => {
    state.existingRoleLevel = null;

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({ success: false, error: 'Role not found' });
    expect(writes()).toEqual([]);
  });

  it('updates the role as the signed-in user, scoped to the account and role, inserting only the added permission', async () => {
    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({ success: true });
    expect(adminClientCreated.value).toBe(false);
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_role_permissions'],
      ['update', 'account_custom_roles'],
    ]);
    expect(writes()[0]!.payload).toEqual([
      {
        account_id: ACCOUNT_ID,
        role_name: 'freight_auditor',
        permission: 'invoices.approve',
      },
    ]);
    expect(writes()[1]!.filters).toEqual([
      ['account_id', ACCOUNT_ID],
      ['role_name', 'freight_auditor'],
    ]);
  });

  it('deletes only the removed permissions, and leaves the kept ones alone', async () => {
    // tax_rates.manage stands for a permission already on the role that this editor may not hold.
    state.existingPermissions = [
      'invoices.view',
      'invoices.approve',
      'tax_rates.manage',
    ];

    const result = await updateCustomRoleAction({
      ...update,
      permissions: ['invoices.view', 'tax_rates.manage'],
    });

    expect(result).toEqual({ success: true });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['update', 'account_custom_roles'],
      ['delete', 'account_role_permissions'],
    ]);
    expect(writes()[1]!.filters).toEqual([
      ['account_id', ACCOUNT_ID],
      ['role_name', 'freight_auditor'],
      ['permission', ['invoices.approve']],
    ]);
  });

  it('writes no permission row when the list is unchanged', async () => {
    state.existingPermissions = ['invoices.view', 'invoices.approve'];

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({ success: true });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['update', 'account_custom_roles'],
    ]);
  });

  it('refuses when the role’s permissions cannot be read, and writes nothing', async () => {
    state.permissionsReadFails = true;

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({
      success: false,
      error: "Could not load the role's permissions. Please try again",
    });
    expect(writes()).toEqual([]);
  });

  it('turns a refused permission (42501) into a plain message and changes nothing else', async () => {
    state.writeErrors = [
      { table: 'account_role_permissions', op: 'insert', code: '42501' },
    ];

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({
      success: false,
      error: 'You can only give a role permissions you hold in this account',
    });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_role_permissions'],
    ]);
  });

  it('turns a duplicate permission (23505) into a plain message', async () => {
    state.writeErrors = [
      { table: 'account_role_permissions', op: 'insert', code: '23505' },
    ];

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({
      success: false,
      error: 'The role changed while you were editing it. Reload and try again',
    });
  });

  it('takes back the added permission when the role details cannot be saved', async () => {
    state.writeErrors = [
      { table: 'account_custom_roles', op: 'update', code: '42501' },
    ];

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({ success: false, error: 'Failed to update role' });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_role_permissions'],
      ['update', 'account_custom_roles'],
      ['delete', 'account_role_permissions'],
    ]);
    expect(writes()[2]!.filters).toEqual([
      ['account_id', ACCOUNT_ID],
      ['role_name', 'freight_auditor'],
      ['permission', ['invoices.approve']],
    ]);
  });

  it('puts the details back and takes back the added permission when a removal fails', async () => {
    state.existingPermissions = ['invoices.view', 'invoices.create'];
    state.writeErrors = [{ table: 'account_role_permissions', op: 'delete' }];

    const result = await updateCustomRoleAction(update);

    expect(result).toEqual({
      success: false,
      error: 'Failed to update permissions',
    });
    expect(writes().map((call) => [call.op, call.table])).toEqual([
      ['insert', 'account_role_permissions'],
      ['update', 'account_custom_roles'],
      ['delete', 'account_role_permissions'],
      ['delete', 'account_role_permissions'],
      ['update', 'account_custom_roles'],
    ]);
    expect(writes()[4]!.payload).toEqual({
      display_name: 'Freight auditor (before)',
      description: 'The description before the edit',
      hierarchy_level: 300,
    });
  });
});

describe('deleteCustomRoleAction', () => {
  const remove = { accountId: ACCOUNT_ID, role_name: 'freight_auditor' };

  it('refuses a caller without roles.manage on the account, and writes nothing', async () => {
    state.hasRolesManage = false;

    const result = await deleteCustomRoleAction(remove);

    expect(result).toEqual({ success: false, error: NO_PERMISSION });
    expect(writes()).toEqual([]);
  });

  it('refuses deleting a role ranked above the caller', async () => {
    state.existingRoleLevel = 100;

    const result = await deleteCustomRoleAction(remove);

    expect(result).toEqual({
      success: false,
      error: 'You cannot change a role ranked above your own',
    });
    expect(writes()).toEqual([]);
  });

  it('refuses a role that does not exist in the account', async () => {
    state.existingRoleLevel = null;

    const result = await deleteCustomRoleAction(remove);

    expect(result).toEqual({ success: false, error: 'Role not found' });
    expect(writes()).toEqual([]);
  });

  it('deletes the role as the signed-in user, scoped to the account and role', async () => {
    const result = await deleteCustomRoleAction(remove);

    expect(result).toEqual({ success: true });
    expect(adminClientCreated.value).toBe(false);
    expect(writes()).toEqual([
      {
        table: 'account_custom_roles',
        op: 'delete',
        filters: [
          ['account_id', ACCOUNT_ID],
          ['role_name', 'freight_auditor'],
        ],
      },
    ]);
  });
});

describe('a caller from another account', () => {
  const elsewhere = { accountId: OTHER_ACCOUNT_ID };

  it.each([
    ['create', () => createCustomRoleAction({ ...newRole, ...elsewhere })],
    ['update', () => updateCustomRoleAction({ ...newRole, ...elsewhere })],
    [
      'delete',
      () =>
        deleteCustomRoleAction({
          ...elsewhere,
          role_name: 'freight_auditor',
        }),
    ],
  ])(
    'is refused on %s, though it holds roles.manage on its own account',
    async (_action, run) => {
      const result = await run();

      expect(result).toEqual({ success: false, error: NO_PERMISSION });
      expect(writes()).toEqual([]);
      expect(rpcCalls[0]!.args).toMatchObject({
        user_id: FAKE_USER.id,
        account_id: OTHER_ACCOUNT_ID,
        permission_name: 'roles.manage',
      });
    },
  );

  it.each([
    ['create', () => createCustomRoleAction({ ...newRole, ...elsewhere })],
    ['update', () => updateCustomRoleAction({ ...newRole, ...elsewhere })],
    [
      'delete',
      () =>
        deleteCustomRoleAction({ ...elsewhere, role_name: 'freight_auditor' }),
    ],
  ])(
    'is refused on %s by the membership read even if the permission answer were yes',
    async (_action, run) => {
      state.permissionAnswer = true;

      const result = await run();

      expect(result).toEqual({ success: false, error: NO_PERMISSION });
      expect(writes()).toEqual([]);
    },
  );
});

describe('a member without roles.manage', () => {
  it.each([
    ['create', () => createCustomRoleAction(newRole)],
    ['update', () => updateCustomRoleAction(newRole)],
    [
      'delete',
      () =>
        deleteCustomRoleAction({
          accountId: ACCOUNT_ID,
          role_name: 'freight_auditor',
        }),
    ],
  ])('is refused on %s and writes nothing', async (_action, run) => {
    state.hasRolesManage = false;

    const result = await run();

    expect(result).toEqual({ success: false, error: NO_PERMISSION });
    expect(writes()).toEqual([]);
  });
});

describe('the session client only', () => {
  it('the actions module never imports the admin client', () => {
    const source = readFileSync(
      join(__dirname, '..', 'role-actions.ts'),
      'utf8',
    );

    expect(source).not.toMatch(
      /server-admin-client|getSupabaseServerAdminClient|service_role/,
    );
    expect(source).toMatch(/getSupabaseServerClient/);
  });
});

describe('a failed read of the role', () => {
  it('is reported as a failure to load, not as a missing role, and writes nothing', async () => {
    state.existingRoleReadFails = true;

    for (const result of [
      await updateCustomRoleAction({
        ...newRole,
        permissions: ['invoices.view'],
      }),
      await deleteCustomRoleAction({
        accountId: ACCOUNT_ID,
        role_name: 'freight_auditor',
      }),
    ]) {
      expect(result).toEqual({
        success: false,
        error: 'Could not load the role. Please try again',
      });
    }
    expect(writes()).toEqual([]);
  });
});

describe('with real levels, the hierarchy check never refuses', () => {
  // lsp_owner is level 12 and lsp_delivery_staff, the lowest system role, is 27. The CHECK on
  // account_custom_roles keeps custom roles at 50 to 999. roles.manage is what decides.
  it.each([
    ['lsp_owner', 12],
    ['lsp_delivery_staff', 27],
  ])(
    'a %s seat (level %i) with roles.manage creates, updates and deletes a level-50 role',
    async (_role, level) => {
      state.callerLevel = level;
      state.existingRoleLevel = 50;

      await expect(
        createCustomRoleAction({ ...newRole, hierarchy_level: 50 }),
      ).resolves.toEqual({
        success: true,
      });
      await expect(
        updateCustomRoleAction({ ...newRole, hierarchy_level: 50 }),
      ).resolves.toEqual({
        success: true,
      });
      await expect(
        deleteCustomRoleAction({
          accountId: ACCOUNT_ID,
          role_name: 'freight_auditor',
        }),
      ).resolves.toEqual({ success: true });
    },
  );

  it('the same seat without roles.manage is still refused', async () => {
    state.callerLevel = 12;
    state.existingRoleLevel = 50;
    state.hasRolesManage = false;

    await expect(
      createCustomRoleAction({ ...newRole, hierarchy_level: 50 }),
    ).resolves.toEqual({
      success: false,
      error: NO_PERMISSION,
    });
    expect(writes()).toEqual([]);
  });
});

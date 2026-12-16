'use server';

import { SupabaseClient } from '@supabase/supabase-js';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { Database } from '~/lib/database.types';

type AppPermission = Database['public']['Enums']['app_permissions'];

const CreateCustomRoleSchema = z.object({
  accountId: z.string().uuid(),
  role_name: z
    .string()
    .min(3)
    .max(50)
    .regex(/^[a-z0-9_]+$/),
  display_name: z.string().min(3).max(100),
  description: z.string().min(10).max(500),
  permissions: z.array(z.string()).min(1),
  hierarchy_level: z.number().min(50).max(999),
});

const UpdateCustomRoleSchema = z.object({
  accountId: z.string().uuid(),
  role_name: z.string(),
  display_name: z.string().min(3).max(100),
  description: z.string().min(10).max(500),
  permissions: z.array(z.string()).min(1),
  hierarchy_level: z.number().min(50).max(999),
});

const DeleteCustomRoleSchema = z.object({
  accountId: z.string().uuid(),
  role_name: z.string(),
});

const NO_PERMISSION =
  'You do not have permission to manage roles in this account';
const LEVEL_ABOVE_CALLER =
  'You cannot give a role a higher level than your own';
const ROLE_ABOVE_CALLER = 'You cannot change a role ranked above your own';
const ROLE_NOT_FOUND = 'Role not found';
const ROLE_LOOKUP_FAILED = 'Could not load the role. Please try again';
const SYSTEM_ROLE_NAME = 'Cannot use system role names for custom roles';
const SYSTEM_ROLE_LOOKUP_FAILED =
  'Could not check the role name. Please try again';
const ROLE_NAME_REFUSED =
  'This role name is not allowed. Use lower-case letters, digits and underscores, and not the name of a system role';
const ROLE_NAME_TAKEN = 'A role with this name already exists';
const PERMISSION_NOT_HELD =
  'You can only give a role permissions you hold in this account';
const PERMISSION_ALREADY_ON_ROLE =
  'The role changed while you were editing it. Reload and try again';
const PERMISSIONS_LOOKUP_FAILED =
  "Could not load the role's permissions. Please try again";

type Failure = { success: false; error: string };

type DatabaseError = { code?: string } | null;

/**
 * The database refuses some writes with a SQLSTATE the caller can act on: 42501 for a write the
 * caller may not make (row-level security, or the custom role rules), 23505 for a duplicate. Those
 * become a plain message; anything else gets the fallback.
 */
function refusal(
  error: DatabaseError,
  messages: { insufficientPrivilege: string; duplicate: string },
  fallback: string,
): Failure {
  if (error?.code === '42501') {
    return { success: false, error: messages.insufficientPrivilege };
  }

  if (error?.code === '23505') {
    return { success: false, error: messages.duplicate };
  }

  return { success: false, error: fallback };
}

const PERMISSION_INSERT_REFUSALS = {
  insufficientPrivilege: PERMISSION_NOT_HELD,
  duplicate: PERMISSION_ALREADY_ON_ROLE,
};

/**
 * The caller must hold roles.manage on the account. Returns the caller's own hierarchy level
 * (a lower number ranks higher, as in public.roles), or the error to return.
 *
 * roles.manage is the control. These actions run as the signed-in user, so the roles.manage RLS
 * policies on account_custom_roles and account_role_permissions enforce the same rule in the
 * database. This check comes first so the caller gets a clear error rather than a silent no-op,
 * and it fails closed on any lookup error.
 *
 * The hierarchy comparisons below are defence in depth and do not refuse anything with today's
 * data: every system role sits at level 1 to 27, the CHECK on account_custom_roles keeps custom
 * roles at 50 or more, and no seat can hold a custom role (accounts_memberships.account_role
 * references public.roles). So any caller with roles.manage already outranks every custom role.
 * They start to matter only if a seat can hold a custom role, or the two ranges meet.
 */
async function requireRoleManager(
  client: SupabaseClient<Database>,
  userId: string,
  accountId: string,
): Promise<{ level: number } | Failure> {
  const { data: allowed, error: permissionError } = await client.rpc(
    'has_permission',
    {
      user_id: userId,
      account_id: accountId,
      permission_name: 'roles.manage',
    },
  );

  if (permissionError || allowed !== true) {
    return { success: false, error: NO_PERMISSION };
  }

  const { data: membership, error: membershipError } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('account_id', accountId)
    .eq('user_id', userId)
    .maybeSingle();

  if (membershipError || !membership) {
    return { success: false, error: NO_PERMISSION };
  }

  const { data: role, error: roleError } = await client
    .from('roles')
    .select('hierarchy_level')
    .eq('name', membership.account_role)
    .maybeSingle();

  if (roleError || !role) {
    return { success: false, error: NO_PERMISSION };
  }

  return { level: role.hierarchy_level };
}

type ExistingRole = {
  display_name: string;
  description: string | null;
  hierarchy_level: number;
};

/**
 * The existing custom role, whose level must not rank above the caller's (defence in depth; see
 * requireRoleManager). A failed read is reported as a failure to load, not as a missing role. The
 * row is returned so an update that fails part way can put the role's details back.
 */
async function requireRoleWithinReach(
  client: SupabaseClient<Database>,
  accountId: string,
  roleName: string,
  callerLevel: number,
): Promise<{ role: ExistingRole } | Failure> {
  const { data: role, error } = await client
    .from('account_custom_roles')
    .select('display_name, description, hierarchy_level')
    .eq('account_id', accountId)
    .eq('role_name', roleName)
    .maybeSingle();

  if (error) {
    return { success: false, error: ROLE_LOOKUP_FAILED };
  }

  if (!role) {
    return { success: false, error: ROLE_NOT_FOUND };
  }

  if (role.hierarchy_level < callerLevel) {
    return { success: false, error: ROLE_ABOVE_CALLER };
  }

  return { role };
}

export const createCustomRoleAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient<Database>();

    const caller = await requireRoleManager(client, user.id, data.accountId);

    if ('error' in caller) {
      return caller;
    }

    if (data.hierarchy_level < caller.level) {
      return { success: false, error: LEVEL_ABOVE_CALLER };
    }

    // The name must not be a system role's. A failed lookup refuses: it does not prove the name is
    // free. The database applies the same rule (dom179); this check gives the clearer message.
    const { data: systemRole, error: systemRoleError } = await client
      .from('roles')
      .select('name')
      .eq('name', data.role_name)
      .maybeSingle();

    if (systemRoleError) {
      return { success: false, error: SYSTEM_ROLE_LOOKUP_FAILED };
    }

    if (systemRole) {
      return { success: false, error: SYSTEM_ROLE_NAME };
    }

    // Create the custom role
    const { error: roleError } = await client
      .from('account_custom_roles')
      .insert({
        account_id: data.accountId,
        role_name: data.role_name,
        display_name: data.display_name,
        description: data.description,
        hierarchy_level: data.hierarchy_level,
        created_by: user.id,
      });

    if (roleError) {
      return refusal(
        roleError,
        {
          insufficientPrivilege: ROLE_NAME_REFUSED,
          duplicate: ROLE_NAME_TAKEN,
        },
        'Failed to create role',
      );
    }

    // Add permissions to the role. The database accepts only permissions the caller holds (dom179).
    const permissionInserts = [...new Set(data.permissions)].map(
      (permission) => ({
        account_id: data.accountId,
        role_name: data.role_name,
        permission: permission as AppPermission,
      }),
    );

    const { error: permError } = await client
      .from('account_role_permissions')
      .insert(permissionInserts);

    if (permError) {
      // Remove the role just created, so a refused permission does not leave an empty role behind.
      const { error: undoError } = await client
        .from('account_custom_roles')
        .delete()
        .eq('account_id', data.accountId)
        .eq('role_name', data.role_name);

      if (undoError) {
        return {
          success: false,
          error:
            'The role was created but its permissions were not saved. Delete the role and try again',
        };
      }

      return refusal(
        permError,
        PERMISSION_INSERT_REFUSALS,
        'Failed to assign permissions',
      );
    }

    return { success: true };
  },
  {
    auth: true,
    schema: CreateCustomRoleSchema,
  },
);

export const updateCustomRoleAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient<Database>();

    const caller = await requireRoleManager(client, user.id, data.accountId);

    if ('error' in caller) {
      return caller;
    }

    const existing = await requireRoleWithinReach(
      client,
      data.accountId,
      data.role_name,
      caller.level,
    );

    if ('error' in existing) {
      return existing;
    }

    if (data.hierarchy_level < caller.level) {
      return { success: false, error: LEVEL_ABOVE_CALLER };
    }

    // Only the difference is written: permissions added are inserted and permissions removed are
    // deleted. A permission already on the role and still selected is not touched, so an editor who
    // does not hold it can still change the role's other permissions and details.
    const { data: currentRows, error: currentError } = await client
      .from('account_role_permissions')
      .select('permission')
      .eq('account_id', data.accountId)
      .eq('role_name', data.role_name);

    if (currentError || !currentRows) {
      return { success: false, error: PERMISSIONS_LOOKUP_FAILED };
    }

    const current = new Set<string>(currentRows.map((row) => row.permission));
    const requested = new Set<string>(data.permissions);
    const added = [...requested].filter((p) => !current.has(p));
    const removed = [...current].filter((p) => !requested.has(p));

    // Added permissions go first: the database refuses one the caller does not hold (dom179), and
    // a refusal here leaves the role exactly as it was.
    if (added.length > 0) {
      const { error: addError } = await client
        .from('account_role_permissions')
        .insert(
          added.map((permission) => ({
            account_id: data.accountId,
            role_name: data.role_name,
            permission: permission as AppPermission,
          })),
        );

      if (addError) {
        return refusal(
          addError,
          PERMISSION_INSERT_REFUSALS,
          'Failed to assign permissions',
        );
      }
    }

    // Takes back the permissions this call added, if a later step fails.
    const undoAdded = async () => {
      if (added.length === 0) {
        return;
      }

      await client
        .from('account_role_permissions')
        .delete()
        .eq('account_id', data.accountId)
        .eq('role_name', data.role_name)
        .in('permission', added as AppPermission[]);
    };

    // Update the role details
    const { error: roleError } = await client
      .from('account_custom_roles')
      .update({
        display_name: data.display_name,
        description: data.description,
        hierarchy_level: data.hierarchy_level,
        updated_at: new Date().toISOString(),
      })
      .eq('account_id', data.accountId)
      .eq('role_name', data.role_name);

    if (roleError) {
      await undoAdded();

      return { success: false, error: 'Failed to update role' };
    }

    if (removed.length > 0) {
      const { error: removeError } = await client
        .from('account_role_permissions')
        .delete()
        .eq('account_id', data.accountId)
        .eq('role_name', data.role_name)
        .in('permission', removed as AppPermission[]);

      if (removeError) {
        await undoAdded();
        await client
          .from('account_custom_roles')
          .update({
            display_name: existing.role.display_name,
            description: existing.role.description,
            hierarchy_level: existing.role.hierarchy_level,
          })
          .eq('account_id', data.accountId)
          .eq('role_name', data.role_name);

        return { success: false, error: 'Failed to update permissions' };
      }
    }

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateCustomRoleSchema,
  },
);

export const deleteCustomRoleAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient<Database>();

    const caller = await requireRoleManager(client, user.id, data.accountId);

    if ('error' in caller) {
      return caller;
    }

    const existing = await requireRoleWithinReach(
      client,
      data.accountId,
      data.role_name,
      caller.level,
    );

    if ('error' in existing) {
      return existing;
    }

    // Check if any users have this role
    const { data: members, error: checkError } = await client
      .from('accounts_memberships')
      .select('user_id')
      .eq('account_id', data.accountId)
      .eq('account_role', data.role_name)
      .limit(1);

    if (checkError) {
      return { success: false, error: 'Failed to check role usage' };
    }

    if (members && members.length > 0) {
      return {
        success: false,
        error: 'Cannot delete role while users are assigned to it',
      };
    }

    // Delete the role (permissions will cascade)
    const { error: deleteError } = await client
      .from('account_custom_roles')
      .delete()
      .eq('account_id', data.accountId)
      .eq('role_name', data.role_name);

    if (deleteError) {
      return { success: false, error: 'Failed to delete role' };
    }

    return { success: true };
  },
  {
    auth: true,
    schema: DeleteCustomRoleSchema,
  },
);

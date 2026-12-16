/**
 * TRZ-ROL lane routes · AT-PLT-013 · role management and invitations, management-only.
 *
 *   GET    /rol/members             who holds which seat, plus the roles THIS caller may assign
 *   POST   /rol/members/role        change one member's role
 *   GET    /rol/invitations         outstanding invitations (no token: a directory is not a
 *                                   place to leave credentials lying)
 *   POST   /rol/invitations         invite an email address into a named role
 *   POST   /rol/invitations/revoke  revoke one
 *   GET    /rol/audit               every role change and invitation, with who did it
 *
 * WHY REVOKE IS A POST AND NOT `DELETE /rol/invitations/:id`. The negative suite's census derives
 * the HTTP surface from THIS SOURCE by pattern-matching four shapes of path expression
 * (packages/domain/tests/pltNegativePaths.integration.test.ts). A numeric path parameter needs a
 * fifth shape, and a census that has to be taught a new shape for every route is a census that will
 * miss one. The id travels in the body; the registry row and the scanner agree without a new rule.
 *
 * THE TWO LAYERS, BOTH REAL. Every route asks requireAny() first, so an operator gets a sentence
 * naming the permission they lack. Every route then calls a SECURITY DEFINER function that asks the
 * SAME question again on the inside. That is not redundancy: the route check can be forgotten when
 * somebody adds the next route (which is what the registry census catches), and the function check
 * is the one no code path can skip. Where they disagree the function wins, and
 * packages/domain/tests/rolNegativePaths.integration.test.ts asserts they never do, for every seat.
 *
 * WHY THESE ARE DEFINER FUNCTIONS AND NOT PLAIN SQL THROUGH RLS. Measured, not assumed
 * (see migration 081's header): public.accounts_memberships has RLS enabled and carries a SELECT
 * policy and a DELETE policy and NOTHING ELSE. An UPDATE by `authenticated` therefore matches no
 * row and reports UPDATE 0 - silently, not as an error. public.invitations lost its INSERT policy
 * entirely in migration 20260107093634. Running these writes "as the user through RLS" would not be
 * stricter; it would be a no-op that looks like a success.
 */
import type { LaneMount } from '../server';
import { requireAny, PermissionDeniedError } from '../../domain/src/authz';

/** members.manage OR roles.manage · the pair public.trz_membership_admin_permissions() names. */
const MEMBER_ADMIN = ['members.manage', 'roles.manage'] as const;
/** The platform's own permission for inviting. lsp_management holds it; no field role does. */
const INVITE = ['invites.manage'] as const;

function statusFor(e: any): number | null {
  if (e instanceof PermissionDeniedError) return 403;
  if (e?.code === '42501') return 403;   // insufficient_privilege · a gate refused
  if (e?.code === '23514') return 400;   // check_violation · the request itself is not valid
  if (e?.code === '23505') return 409;   // unique_violation · already a member, already invited
  if (e?.code === 'P0002') return 404;   // no_data_found
  // can_action_account_member RAISES a bare exception (P0001) with the platform's own wording. It
  // is an authorisation refusal, not a server fault, and it must not become a 500.
  if (e?.code === 'P0001') return 403;
  return null;
}

export const mountRol: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/rol/')) return false;
  const body = async () => JSON.parse((await readBody(req)) || '{}');

  try {
    /* ── the directory · who is in which seat, and what may I do about it ──── */
    if (req.method === 'GET' && url.pathname === '/rol/members') {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, MEMBER_ADMIN, 'see who holds which seat');
        const members = (await q(`select * from public.trz_account_members($1::uuid)`, [sess.account_id])).rows;
        const roles = (await q(`select * from public.trz_assignable_roles($1::uuid)`, [sess.account_id])).rows;
        return {
          account_id: sess.account_id,
          members,
          roles,
          // The five the client's brief §21 names, called out of the twenty-five so a screen can
          // lead with them without hard-coding the list (which is exactly what the platform's own
          // roles-data-provider.tsx does, and why none of these five is reachable there).
          domestic_roles: roles.filter((r: any) => r.is_domestic).map((r: any) => r.role_name),
          can_invite: (await q(`select public.trz_has_any($1::uuid, $2::text[]) as ok`,
            [sess.account_id, [...INVITE]])).rows[0].ok as boolean,
        };
      });
      rec(`ROL      members ${out.members.length} seats, ${out.roles.filter((r: any) => r.assignable).length}/${out.roles.length} roles assignable by ${sess.persona}`);
      json(res, 200, out);
      return true;
    }

    /* ── change a role ─────────────────────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/rol/members/role') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, MEMBER_ADMIN, "change a member's role");
        return (await q(`select * from public.trz_set_member_role($1::uuid,$2::uuid,$3,$4)`,
          [sess.account_id, b.user_id, b.role, b.note ?? null])).rows[0];
      });
      rec(`ROL      role ${row.display_name} ${row.from_role} -> ${row.to_role} persona ${row.persona_before ?? '-'} -> ${row.persona_after ?? '-'} audit#${row.audit_id}`);
      json(res, 200, row);
      return true;
    }

    /* ── invitations ───────────────────────────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/rol/invitations') {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, MEMBER_ADMIN, 'read the outstanding invitations');
        return (await q(`select * from public.trz_account_invitations($1::uuid)`, [sess.account_id])).rows;
      });
      rec(`ROL      invitations ${out.length} outstanding`);
      json(res, 200, { count: out.length, invitations: out });
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/rol/invitations') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, INVITE, 'invite somebody into this account');
        return (await q(`select * from public.trz_invite_member($1::uuid,$2,$3,$4)`,
          [sess.account_id, b.email, b.role, b.note ?? null])).rows[0];
      });
      // No token in the response (dom135) and none in the log line: the token is a credential. This
      // call only creates the invitation; it sends no email. The platform's Members page sends the
      // link, with Resend.
      rec(`ROL      invited ${row.email} as ${row.role} (expires ${row.expires_at}) audit#${row.audit_id}`);
      json(res, 201, row);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/rol/invitations/revoke') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, INVITE, 'revoke an invitation');
        return (await q(`select * from public.trz_revoke_invitation($1::uuid,$2::int)`,
          [sess.account_id, b.id])).rows[0];
      });
      rec(`ROL      revoked invitation ${row.id} ${row.email} (${row.role}) audit#${row.audit_id}`);
      json(res, 200, row);
      return true;
    }

    /* ── the history ───────────────────────────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/rol/audit') {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, MEMBER_ADMIN, 'read the membership history');
        // Through the TABLE, not a definer function, deliberately: this is the one read in the lane
        // whose RLS policy (migration 081) is the thing being demonstrated. A field seat reaching
        // here gets zero rows from the policy even if this route's check were removed.
        // NO JOIN ON auth.users. `authenticated` has no select privilege on it, so the first
        // version of this query answered 403 "permission denied for table users" to the only role
        // allowed to read the history - a refusal that had nothing to do with authorisation.
        // The addresses are COPIED into the audit row at write time (migration 081) instead.
        return (await q(
          `select a.id, a.action, a.from_role, a.to_role, a.target_email, a.note, a.occurred_at,
                  coalesce(af.display_name, split_part(coalesce(a.actor_email,'unknown'),'@',1))  as actor,
                  coalesce(tf.display_name, split_part(coalesce(a.target_email,'unknown'),'@',1)) as target
             from public.trz_membership_audit a
             left join public.field_personas af on af.user_id = a.actor_user_id  and af.account_id = a.account_id
             left join public.field_personas tf on tf.user_id = a.target_user_id and tf.account_id = a.account_id
            where a.account_id = $1::uuid
            order by a.occurred_at desc, a.id desc
            limit 100`, [sess.account_id])).rows;
      });
      rec(`ROL      audit ${out.length} entries`);
      json(res, 200, { count: out.length, entries: out });
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`ROL      ${req.method} ${url.pathname} -> ${code} ${e.code ?? e.name}: ${String(e.message).slice(0, 120)}`);
    json(res, code, { error: e.code ?? 'forbidden', message: e.message });
    return true;
  }
};

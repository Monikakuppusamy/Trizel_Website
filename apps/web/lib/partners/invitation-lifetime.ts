/**
 * A partner invitation's lifetime, shared by the two writers of public.partner_invitations: the invite route
 * (app/api/team-accounts/[accountId]/partners/invite/route.ts) and the renew action
 * (app/home/[account]/partners/_lib/server/partner-actions.ts).
 *
 * The database holds the same rule on its own (dom177, dom178): a new invitation or a renewal from a signed-in session
 * expires later than now and at most 7 days (plus ten minutes of clock allowance) from now. The token is not the app's to
 * choose: the database issues it on insert and on every renewal, and both writers read it back.
 * The expiry is computed in milliseconds, not calendar days, so a server clock in a zone with daylight saving can never
 * produce a lifetime longer than 7 days.
 */
export const PARTNER_INVITATION_LIFETIME_DAYS = 7;

const PARTNER_INVITATION_LIFETIME_MS = PARTNER_INVITATION_LIFETIME_DAYS * 24 * 60 * 60 * 1000;

/** The expiry of an invitation created or renewed at `from`: exactly one lifetime later. */
export function partnerInvitationExpiresAt(from: Date = new Date()): Date {
  return new Date(from.getTime() + PARTNER_INVITATION_LIFETIME_MS);
}

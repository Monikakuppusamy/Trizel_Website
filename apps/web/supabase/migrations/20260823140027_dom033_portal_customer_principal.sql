-- TRZ-PORTAL · 033 · what a CUSTOMER PRINCIPAL is in this schema (AT-CRIT-008, ADR-007)
--
-- The portal's whole security argument rests on one sentence, so this migration writes it down
-- rather than leaving it implied:
--
--   A customer principal is a session whose account is the CUSTOMER side of a
--   public.customer_relationships row. It is never a member of the LSP's account, so every
--   LSP-owned table is already invisible to it under the policies those tables already carry.
--
-- Nothing new is registered. `customer_relationships` (platform migration 20250719000001) already
-- models "LSP account X serves customer account Y" and its own select policy already admits BOTH
-- sides. The portal therefore adds no second source of truth for who a customer is; it adds one
-- helper that resolves the caller to the relationships they are the customer of, and one rule that
-- a self-referential relationship is not one of them (§2).
--
-- DEMO ONLY: `field_personas` gains a 'customer' value so the demo API's /auth/login can issue a
-- customer session without Supabase Auth. Per DEC-19 web users (ops, accounts, management, customer
-- portal) sign in with email + MFA on landing; that swap replaces the login route, not this file.
-- ADDITIVE ONLY, like 000: an enum value is never removed.

alter type public.field_persona add value if not exists 'customer';

-- ─────────────────────────────────────────────────────────────────────────────
-- §2 · the resolver
--
-- Returns the relationships the CALLER is the customer of. Three rules, each one testable:
--   (a) the caller holds the customer account            · personal account: account_id = auth.uid()
--                                                        · team account:     has_role_on_account()
--   (b) the relationship is active                       · a suspended customer keeps no portal
--   (c) lsp_account_id <> customer_account_id            · §2.1
--
-- §2.1 · a self-referential relationship is NOT a portal principal. The demo seed carries one
-- (DEMO-C1 was inserted with customer_account_id = the LSP's own account, an artifact of seeding
-- both demo customers before each had an account of its own). Without this clause every member of
-- the LSP's team would satisfy rule (a) for that row and would hold a customer session over their
-- own tenant. It is refused here rather than repaired in fixtures, because the same shape can be
-- typed into the real customer screen and must be inert wherever it appears.
--
-- security invoker + stable: it reads customer_relationships as the caller, so the platform's own
-- policy on that table applies on top of these clauses rather than being bypassed.

create or replace function public.portal_customer_relationships()
returns table (customer_relationship_id uuid, lsp_account_id uuid, customer_account_id uuid, customer_code text, customer_name text)
language sql stable security invoker set search_path = '' as $$
  select cr.id, cr.lsp_account_id, cr.customer_account_id, cr.customer_code::text, cr.customer_name::text
  from public.customer_relationships cr
  where cr.customer_status = 'active'
    and cr.lsp_account_id <> cr.customer_account_id
    and (cr.customer_account_id = (select auth.uid()) or public.has_role_on_account(cr.customer_account_id))
$$;

comment on function public.portal_customer_relationships() is
  'ADR-007 · the relationships the CALLER is the customer side of. The definition of a customer principal; every portal read and every portal command resolves through it. A self-referential relationship (LSP = customer) is deliberately excluded.';

grant execute on function public.portal_customer_relationships() to authenticated, service_role;

-- The mirror image, for the LSP side: "is the caller staff of this tenant". Used by the projector
-- so an operator can rebuild a customer's view, and by nothing else.
create or replace function public.portal_is_lsp_staff(p_lsp_account_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select coalesce(public.has_role_on_account(p_lsp_account_id), false)
$$;
comment on function public.portal_is_lsp_staff(uuid) is
  'True when the caller holds a role on the LSP account. The only path by which someone other than the customer may refresh a customer projection.';
grant execute on function public.portal_is_lsp_staff(uuid) to authenticated, service_role;

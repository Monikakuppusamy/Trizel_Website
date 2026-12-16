-- Atomic task: AT-PLTX-006 (PLT-07)
-- Implements: 05-domain-and-data-architecture.md, account-scoped configuration
--
-- Account-scoped key/value config store. One row per (account_id, key).
-- Verified conventions followed: account_id-leading index, RLS enabled with
-- the exact four-verb policy pattern, account_id references public.accounts(id)
-- on delete cascade.
--
-- BOUNDARY: this table does not encode any of Q-04..Q-12. It is a generic
-- config store with no domain semantics attached to its keys/values.

CREATE TABLE IF NOT EXISTS public.tenant_config (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  UUID        NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  key         TEXT        NOT NULL,
  value       JSONB       NOT NULL,
  updated_by  UUID        REFERENCES auth.users(id),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tenant_config_account_key_unique UNIQUE (account_id, key)
);

COMMENT ON TABLE public.tenant_config IS 'Account-scoped key/value configuration store (AT-PLTX-006 / PLT-07)';

-- account_id-leading index (the unique constraint above already gives us
-- an account_id-leading btree index via tenant_config_account_key_unique,
-- but we add an explicit named index per convention so it is discoverable
-- and survives if the unique constraint is ever relaxed).
CREATE INDEX IF NOT EXISTS tenant_config_account_id_idx
  ON public.tenant_config (account_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- RLS
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.tenant_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY "tenant_config_select_policy" ON public.tenant_config
  FOR SELECT USING (account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id));

CREATE POLICY "tenant_config_insert_policy" ON public.tenant_config
  FOR INSERT WITH CHECK (account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id));

CREATE POLICY "tenant_config_update_policy" ON public.tenant_config
  FOR UPDATE USING (account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id));

CREATE POLICY "tenant_config_delete_policy" ON public.tenant_config
  FOR DELETE USING (account_id = (SELECT auth.uid()) OR public.has_role_on_account(account_id));

-- Table privileges. RLS FILTERS rows on top of grants; it does not replace them.
-- Without these the authenticated role gets "permission denied" before RLS is
-- even consulted. Platform convention verified in 20260328214331 (grant to
-- authenticated + service_role). Found 22-Aug when the acceptance test switched
-- to the authenticated role instead of running as superuser.
grant select, insert, update, delete on table public.tenant_config to authenticated, service_role;

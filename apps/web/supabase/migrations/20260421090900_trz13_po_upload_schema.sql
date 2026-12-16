-- TRZ-13: Multi-PO Upload Schema
-- Phase 0: Add missing columns to purchase_orders + create po_line_items
-- Apply: Dev → QA → Prod via standard migration pipeline
-- Safe: No existing PO or shipment data in any environment

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Add missing columns to purchase_orders
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.purchase_orders
  ADD COLUMN IF NOT EXISTS order_date             DATE,
  ADD COLUMN IF NOT EXISTS supplier               VARCHAR(255),
  ADD COLUMN IF NOT EXISTS currency               VARCHAR(10),
  ADD COLUMN IF NOT EXISTS required_delivery_date DATE;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Create po_line_items table
-- ─────────────────────────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.po_line_items (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id        UUID        NOT NULL REFERENCES public.accounts(id) ON DELETE CASCADE,
  purchase_order_id UUID        NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  item_no           VARCHAR(100) NOT NULL,
  supplier_item_no  VARCHAR(100),
  description       TEXT        NOT NULL,
  qty               INTEGER     NOT NULL CHECK (qty > 0),
  unit_price        NUMERIC(12, 2) NOT NULL CHECK (unit_price >= 0),
  pick_warehouse    VARCHAR(100),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Indexes
-- ─────────────────────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS po_line_items_account_id_idx
  ON public.po_line_items (account_id);

CREATE INDEX IF NOT EXISTS po_line_items_purchase_order_id_idx
  ON public.po_line_items (purchase_order_id);

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. RLS
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.po_line_items ENABLE ROW LEVEL SECURITY;

-- Team members can read their own account's line items
CREATE POLICY "po_line_items_read_policy"
  ON public.po_line_items
  FOR SELECT
  USING (
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- Team members can insert line items for their own account
CREATE POLICY "po_line_items_insert_policy"
  ON public.po_line_items
  FOR INSERT
  WITH CHECK (
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

-- Team members can delete line items for their own account
CREATE POLICY "po_line_items_delete_policy"
  ON public.po_line_items
  FOR DELETE
  USING (
    account_id IN (
      SELECT account_id FROM public.accounts_memberships
      WHERE user_id = auth.uid()
    )
  );

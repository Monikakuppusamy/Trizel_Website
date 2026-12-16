-- 087 · AT-COM-003 (TRZ-CUS, wave 8) · the customer list and the customer detail, as the screen
-- reads them.
--
-- Lane range 085-088. Rule 9: references only LOWER ranges — `customer_relationships` (platform),
-- `customer_tax_identities` (dom070), `customer_contacts` (dom020), `trz_require_any` (dom080),
-- `trz_customer_dependents` (dom085), `gst_state_code` (dom070).
--
-- WHY THESE ARE FUNCTIONS AND NOT A VIEW. The screen asks two questions a view cannot answer
-- without being asked twice: "may I manage these" and "what stands against erasing this one".
-- Both are per-caller, and both are needed to render a page that tells the truth about what the
-- reader is allowed to do — a button that is present and then refused is worse than one that
-- explains why it is absent.
--
-- BOTH ARE SECURITY INVOKER, and that is load-bearing. Every row they return comes back through
-- the caller's own policies, so a session that could not read a customer through the table cannot
-- read one through the function either. TRZ-CFG's rule, stated in routes/cfg.ts and followed here:
-- a definer function is a way around RLS, so a read surface only becomes one when it must.
--
-- THE PERMISSION IS ASKED ANYWAY. `customers.view` is checked here as well as in the route, for
-- the reason routes/plt.ts states: a route can be added without its check, and a policy cannot
-- explain itself to a person. The check here raises 42501 with a sentence naming the permission.
--
-- WHAT IS DELIBERATELY NOT HERE: any money. A customer's invoices are counted, never valued. The
-- customer screen is the master record, and the AR position belongs to the finance surfaces that
-- are already gated for it (dom064, dom084). Counting rows through the caller's own policies also
-- means a seat that may not read invoices sees a count of zero rather than a number it is not
-- entitled to — see the note on trz_customer_dependents in dom085 for where that differs.

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- THE LIST
-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- `p_search` is matched against the code, the trading name, the legal name and the GSTIN, because
-- those are the four things an operator has in front of them when they go looking: a customer
-- rings up quoting a code, an invoice quotes a legal name, and a GST query quotes a GSTIN.
create or replace function public.trz_customer_directory(
  p_account uuid,
  p_search  text default null,
  p_status  text default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, extensions
as $$
declare
  v_rows jsonb;
  v_q    text := nullif(btrim(coalesce(p_search, '')), '');
begin
  perform public.trz_require_any(p_account, array['customers.view','customers.manage'], 'read the customer list');

  select coalesce(jsonb_agg(r order by r->>'customer_code'), '[]'::jsonb) into v_rows
  from (
    select jsonb_build_object(
      'customer_id',     cr.id,
      'customer_code',   cr.customer_code,
      'customer_name',   cr.customer_name,
      'customer_status', cr.customer_status,
      'legal_name',      t.legal_name,
      'gstin',           t.gstin,
      'pan',             t.pan,
      'state_of_supply', t.state_of_supply,
      'state_code',      t.state_code,
      'registration_type', t.registration_type,
      'invoice_format',  t.invoice_format,
      'billing_city',    t.billing_city,
      'primary_contact_name',  cr.primary_contact_name,
      'primary_contact_email', cr.primary_contact_email,
      -- The two facts the list exists to make visible at a glance. dom070 allows a customer with no
      -- GSTIN on purpose (an unregistered customer is a real customer), and the invoice generator
      -- REFUSES to issue a tax invoice to one. Until this screen, the only way to discover that was
      -- to try to invoice and read the refusal.
      'has_tax_identity', (t.customer_id is not null),
      'invoiceable',      (t.gstin is not null and t.registration_type = 'regular'),
      'contacts',   (select count(*)::int from public.customer_contacts c
                      where c.account_id = cr.lsp_account_id and c.customer_id = cr.id and c.is_active),
      'shipments',  (select count(*)::int from public.house_records h
                      where h.account_id = cr.lsp_account_id and h.billing_customer_id = cr.id),
      'created_at', cr.created_at
    ) as r
    from public.customer_relationships cr
    left join public.customer_tax_identities t
           on t.customer_id = cr.id and t.account_id = cr.lsp_account_id
    where cr.lsp_account_id = p_account
      and (p_status is null or cr.customer_status = p_status)
      and (v_q is null
           or cr.customer_code   ilike '%' || v_q || '%'
           or cr.customer_name   ilike '%' || v_q || '%'
           or t.legal_name       ilike '%' || v_q || '%'
           or t.gstin            ilike '%' || v_q || '%')
  ) s;

  return jsonb_build_object(
    'account_id', p_account,
    'search',     v_q,
    'status',     p_status,
    'can_manage', public.trz_has_any(p_account, array['customers.manage']),
    -- Counted from the rows actually returned, at the moment they are returned (rule 14: a number a
    -- human reads is computed where it is printed, never carried from somewhere else).
    'count',      jsonb_array_length(v_rows),
    -- The statuses this tenant actually uses, so the filter offers what exists rather than the four
    -- the CHECK allows. An empty bucket in a filter reads as a system that lost something.
    'statuses',   (select coalesce(jsonb_agg(x order by x->>'status'), '[]'::jsonb)
                     from (select jsonb_build_object('status', customer_status, 'count', count(*)::int) as x
                             from public.customer_relationships
                            where lsp_account_id = p_account
                            group by customer_status) g),
    'customers',  v_rows);
end $$;
comment on function public.trz_customer_directory(uuid, text, text) is
  'AT-COM-003 · the customer list: master record, GST identity, whether a tax invoice can be issued at all, and the caller''s own manage verdict. SECURITY INVOKER, so every row comes back through the caller''s policies.';
revoke all on function public.trz_customer_directory(uuid, text, text) from public;
grant execute on function public.trz_customer_directory(uuid, text, text) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- ONE CUSTOMER
-- ─────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.trz_customer_detail(p_account uuid, p_customer uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public, extensions
as $$
declare
  v_cr  public.customer_relationships;
  v_t   public.customer_tax_identities;
  v_dep jsonb;
begin
  perform public.trz_require_any(p_account, array['customers.view','customers.manage'], 'read a customer');

  select * into v_cr from public.customer_relationships
   where id = p_customer and lsp_account_id = p_account;
  if not found then
    -- P0002 · no_data_found. An id that belongs to another tenant lands here too, because RLS
    -- returned no row: the answer is "there is no such customer", not "there is one and you may not
    -- see it". An id must not be an oracle (the rule routes/portal.ts states).
    raise exception using errcode = 'P0002',
      message = 'There is no such customer on this account.';
  end if;

  select * into v_t from public.customer_tax_identities
   where customer_id = p_customer and account_id = p_account;

  v_dep := public.trz_customer_dependents(p_account, p_customer);

  return jsonb_build_object(
    'can_manage', public.trz_has_any(p_account, array['customers.manage']),
    'customer', jsonb_build_object(
      'customer_id',   v_cr.id,
      'customer_code', v_cr.customer_code,
      'customer_name', v_cr.customer_name,
      'customer_status', v_cr.customer_status,
      'customer_account_id', v_cr.customer_account_id,
      'primary_contact_name',  v_cr.primary_contact_name,
      'primary_contact_email', v_cr.primary_contact_email,
      'primary_contact_phone', v_cr.primary_contact_phone,
      'created_at',    v_cr.created_at,
      'updated_at',    v_cr.updated_at),
    -- Null when the customer has no identity on file, and the screen says so rather than drawing an
    -- empty GSTIN box that looks filled in. A missing identity is the state dom071 counts and skips.
    'tax_identity', case when v_t.id is null then null else jsonb_build_object(
      'legal_name',        v_t.legal_name,
      'gstin',             v_t.gstin,
      'pan',               v_t.pan,
      'billing_address',   v_t.billing_address,
      'billing_city',      v_t.billing_city,
      'billing_pin',       v_t.billing_pin,
      'state_of_supply',   v_t.state_of_supply,
      'state_code',        v_t.state_code,
      'registration_type', v_t.registration_type,
      'invoice_format',    v_t.invoice_format,
      'last_modified',     v_t.last_modified) end,
    'invoiceable', (v_t.gstin is not null and v_t.registration_type = 'regular'),
    -- Why not, in the generator's own words, so the screen and the refusal agree.
    'not_invoiceable_because', case
      when v_t.id is null then 'This customer has no GST identity on file. A tax invoice cannot be issued to it.'
      when v_t.gstin is null then format('This customer is recorded as %s and has no GSTIN, so it cannot be sent a tax invoice.', v_t.registration_type)
      when v_t.registration_type <> 'regular' then format('This customer is recorded as %s.', v_t.registration_type)
      else null end,
    'contacts', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', c.id, 'kind', c.kind, 'name', c.name, 'email', c.email, 'phone', c.phone,
                    'is_default', c.is_default, 'is_active', c.is_active) order by c.kind, c.name), '[]'::jsonb)
                   from public.customer_contacts c
                  where c.account_id = p_account and c.customer_id = p_customer),
    'dependents', v_dep,
    -- THE DISTINCTION THIS LANE EXISTS TO MAKE, stated on the page rather than discovered by trying.
    -- Erasure is never available; deactivation always is. The counts say what would be affected.
    'erasable', false,
    'erasure_refusal', format(
      'A customer is deactivated, never erased. %s',
      case when (v_dep->>'shipments')::int + (v_dep->>'invoices')::int + (v_dep->>'credit_notes')::int
                + (v_dep->>'bookings')::int + (v_dep->>'provisions')::int > 0
           then format('%s shipment(s), %s invoice(s), %s credit note(s), %s booking(s) and %s provision entr(ies) already exist against it.',
                       v_dep->>'shipments', v_dep->>'invoices', v_dep->>'credit_notes', v_dep->>'bookings', v_dep->>'provisions')
           else 'Nothing has been billed to it yet, but deleting it would still erase its GST identity, contacts, rate cards, notification settings and blanket purchase orders.'
      end));
end $$;
comment on function public.trz_customer_detail(uuid, uuid) is
  'AT-COM-003 · one customer: master record, GST identity, contacts, what stands against erasing it, and whether a tax invoice can be issued. SECURITY INVOKER; an id from another tenant answers P0002, not 403.';
revoke all on function public.trz_customer_detail(uuid, uuid) from public;
grant execute on function public.trz_customer_detail(uuid, uuid) to authenticated, service_role;

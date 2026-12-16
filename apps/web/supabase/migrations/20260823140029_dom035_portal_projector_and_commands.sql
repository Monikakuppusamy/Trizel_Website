-- TRZ-PORTAL · 035 · the projector, and the two commands a customer may run
--
-- The projection (034) has exactly one writer and the customer has exactly two ways to act. All
-- three are SECURITY DEFINER functions with the relationship check written into them, and nothing
-- else in the system may write a projection row (no INSERT grant, no INSERT policy).
--
--   public.refresh_portal_projection(customer_relationship_id)  · rebuild one customer's slice
--   public.submit_portal_booking(customer_relationship_id, payload) · P1, writes public.bookings
--   public.portal_document_bytes(portal_document_id)            · P3, returns real bytes
--
-- WHY DEFINER, STATED PLAINLY. The customer holds no role on the LSP's account, so no customer
-- session can read house_records or write bookings — which is the property the portal exists to
-- preserve. Something therefore has to cross that line exactly once, in the open, with the check in
-- it. In production this is a background worker holding the service role (ADR-007: the projection is
-- fed by the same outbox as ADR-008); here it is these three functions, so the demo API keeps its
-- rule that every session runs as `authenticated` with RLS in force and never as service_role.
--
-- Each one begins by resolving the caller through public.portal_customer_relationships() (033) and
-- raises `insufficient_privilege` when the caller is not a party to the relationship. That is the
-- single check a security reviewer has to read.
--
-- RANGE ORDER (rule 9): a plpgsql body is resolved when it RUNS, not when it is created, so this
-- file may reference house_records.picked_up_at (migration 050) and apply cleanly from empty. The
-- same reference inside a view is what cost migration 022 a clean-room run.

-- ─────────────────────────────────────────────────────────────────────────────
-- the customer's words for an operational status
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.portal_status_label(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case p_status
    when 'draft'              then 'Booked'
    when 'assigned'           then 'Vehicle assigned'
    when 'picked_up'          then 'Picked up'
    when 'in_transit_airport' then 'On the way to the airport'
    when 'at_airport'         then 'At the airport'
    when 'departed'           then 'In the air'
    when 'arrived'            then 'Landed'
    when 'out_for_delivery'   then 'Out for delivery'
    when 'delivered'          then 'Delivered'
    when 'pod_received'       then 'Delivered, proof received'
    when 'invoiced'           then 'Delivered, invoiced'
    when 'closed'             then 'Completed'
    else p_status
  end
$$;
grant execute on function public.portal_status_label(text) to authenticated, service_role;

create or replace function public.portal_booking_status_label(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case p_status
    when 'requested' then 'With the team'
    when 'converted' then 'Accepted'
    when 'declined'  then 'Not accepted'
    when 'cancelled' then 'Cancelled'
    else p_status
  end
$$;
grant execute on function public.portal_booking_status_label(text) to authenticated, service_role;

-- A customer-facing reference for a booking, derived from its id. Deliberately NOT a counter:
-- a counter is a shared namespace and this lane claims none (nerv/SESSIONS.md rule 10).
create or replace function public.portal_booking_reference(p_booking_id uuid)
returns text language sql immutable set search_path = '' as $$
  select 'REQ-' || upper(substring(replace(p_booking_id::text, '-', '') from 1 for 8))
$$;
grant execute on function public.portal_booking_reference(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- THE PROJECTOR
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.refresh_portal_projection(p_customer_relationship_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cr           record;
  v_is_customer  boolean;
  v_shipments    int := 0;
  v_bookings     int := 0;
  v_hr           record;
  v_ps_id        uuid;
  v_step         record;
  v_pod          record;
  v_inv          record;
  v_finance      jsonb;          -- P4 (019): invoices, credit notes, PO balance
begin
  select cr.id, cr.lsp_account_id, cr.customer_account_id, cr.customer_code, cr.customer_name
    into v_cr
    from public.customer_relationships cr
   where cr.id = p_customer_relationship_id;
  if not found then
    raise exception 'No such customer relationship.' using errcode = 'no_data_found';
  end if;

  -- THE CHECK. Either the caller is the customer side of this relationship, or the caller is staff
  -- of the LSP that serves it. Nobody else, including another customer of the same LSP.
  v_is_customer := exists (select 1 from public.portal_customer_relationships() r
                            where r.customer_relationship_id = p_customer_relationship_id);
  if not v_is_customer and not public.portal_is_lsp_staff(v_cr.lsp_account_id) then
    raise exception 'This customer view is not yours to refresh.' using errcode = 'insufficient_privilege';
  end if;
  -- §2.1 of 033: a self-referential relationship never gets a portal.
  if v_cr.lsp_account_id = v_cr.customer_account_id then
    raise exception 'A customer whose account is the LSP''s own account has no portal.' using errcode = 'insufficient_privilege';
  end if;

  /* ── shipments ─────────────────────────────────────────────────────────── */
  for v_hr in
    select hr.id, hr.lr_number, hr.lr_date, hr.booking_id, hr.status::text as status, hr.mode::text as mode,
           hr.payment_mode::text as payment_mode, hr.consignor_name, hr.consignee_name, hr.consignee_address,
           hr.commodity, hr.declared_pieces, hr.gross_weight_declared,
           coalesce(hr.airline_confirmed_weight, hr.airport_weight, hr.gross_weight_actual) as actual_weight,
           hr.chargeable_weight, hr.pickup_date, hr.picked_up_at, hr.delivered_at, hr.recipient_name,
           hr.pod_received_at, hr.created_at, hr.master_shipment_id,
           ms.flight_number, ms.mawb_number, ms.etd, ms.atd, ms.eta, ms.ata,
           lo.location_code as origin_code, coalesce(lo.city_name, hr.origin_state) as origin,
           ld.location_code as destination_code, coalesce(ld.city_name, hr.destination_state) as destination,
           b.po_number,
           ev.last_event_type, ev.last_event_at, coalesce(ev.last_event_id, 0) as last_event_id
      from public.house_records hr
      left join public.master_shipments ms on ms.id = hr.master_shipment_id
      left join public.locations lo on lo.id = hr.origin_location_id
      left join public.locations ld on ld.id = hr.destination_location_id
      left join public.bookings b on b.id = hr.booking_id
      left join lateral (
        select e.event_type as last_event_type, e.occurred_at as last_event_at, e.id as last_event_id
          from public.domain_events e
         where e.account_id = hr.account_id and e.entity_type = 'lr' and e.entity_id = hr.id
         order by e.id desc limit 1
      ) ev on true
     where hr.account_id = v_cr.lsp_account_id
       and hr.billing_customer_id = v_cr.id
  loop
    insert into public.portal_shipments (
      account_id, lsp_account_id, customer_relationship_id, source_house_record_id,
      lr_number, lr_date, booking_id, po_number, status, status_label, is_active,
      mode, payment_mode, origin_code, origin, destination_code, destination,
      consignor_name, consignee_name, consignee_address, commodity,
      pieces, declared_weight_kg, actual_weight_kg, chargeable_weight_kg,
      flight_number, mawb_number, etd, atd, eta, ata,
      pickup_date, picked_up_at, delivered_at, recipient_name, pod_received_at,
      last_event_type, last_event_at, source_seq, projected_at)
    values (
      v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, v_hr.id,
      v_hr.lr_number, v_hr.lr_date, v_hr.booking_id, v_hr.po_number, v_hr.status,
      public.portal_status_label(v_hr.status),
      -- "active" is the customer's word, not the operator's: a shipment stops being active when it
      -- has been delivered. What happens after that (POD received, invoiced, closed) is the
      -- carrier's back office, and a customer chasing a box does not want it in the live list.
      v_hr.status::public.lr_status < 'delivered'::public.lr_status,
      v_hr.mode, v_hr.payment_mode, v_hr.origin_code, v_hr.origin, v_hr.destination_code, v_hr.destination,
      v_hr.consignor_name, v_hr.consignee_name, v_hr.consignee_address, v_hr.commodity,
      v_hr.declared_pieces, v_hr.gross_weight_declared, v_hr.actual_weight, v_hr.chargeable_weight,
      v_hr.flight_number, v_hr.mawb_number, v_hr.etd, v_hr.atd, v_hr.eta, v_hr.ata,
      v_hr.pickup_date, v_hr.picked_up_at, v_hr.delivered_at, v_hr.recipient_name, v_hr.pod_received_at,
      v_hr.last_event_type, v_hr.last_event_at, v_hr.last_event_id, now())
    on conflict (account_id, source_house_record_id) do update set
      lr_number = excluded.lr_number, lr_date = excluded.lr_date, booking_id = excluded.booking_id,
      po_number = excluded.po_number, status = excluded.status, status_label = excluded.status_label,
      is_active = excluded.is_active, mode = excluded.mode, payment_mode = excluded.payment_mode,
      origin_code = excluded.origin_code, origin = excluded.origin,
      destination_code = excluded.destination_code, destination = excluded.destination,
      consignor_name = excluded.consignor_name, consignee_name = excluded.consignee_name,
      consignee_address = excluded.consignee_address, commodity = excluded.commodity,
      pieces = excluded.pieces, declared_weight_kg = excluded.declared_weight_kg,
      actual_weight_kg = excluded.actual_weight_kg, chargeable_weight_kg = excluded.chargeable_weight_kg,
      flight_number = excluded.flight_number, mawb_number = excluded.mawb_number,
      etd = excluded.etd, atd = excluded.atd, eta = excluded.eta, ata = excluded.ata,
      pickup_date = excluded.pickup_date, picked_up_at = excluded.picked_up_at,
      delivered_at = excluded.delivered_at, recipient_name = excluded.recipient_name,
      pod_received_at = excluded.pod_received_at, last_event_type = excluded.last_event_type,
      last_event_at = excluded.last_event_at, source_seq = excluded.source_seq, projected_at = now()
    returning id into v_ps_id;
    v_shipments := v_shipments + 1;

    /* ── the journey · six milestones, present whether or not they have happened ─────────────
       is_done comes from the LR status (the enum is declared in lifecycle order, 000), so a
       fixture or a migration with no event behind it still shows the right shape. occurred_at
       comes from the event that recorded the step, or from the LR's own column where it has one;
       null with is_done = true reads "done, time not recorded" rather than inventing a time. */
    for v_step in
      select * from (values
        (1, 'booked',           'Booked',             'draft'::public.lr_status,            'LR_CREATED'),
        (2, 'picked_up',        'Picked up',          'picked_up'::public.lr_status,        'PICKUP_COMPLETED'),
        (3, 'at_airport',       'At the airport',     'at_airport'::public.lr_status,       'AIRPORT_RECEIVED'),
        (4, 'in_flight',        'In the air',         'departed'::public.lr_status,         'FLIGHT_DEPARTED'),
        (5, 'out_for_delivery', 'Out for delivery',   'out_for_delivery'::public.lr_status, 'DELIVERY_STARTED'),
        (6, 'delivered',        'Delivered',          'delivered'::public.lr_status,        'DELIVERY_COMPLETED')
      ) as s(sequence, step, label, reached_at_status, event_type)
    loop
      insert into public.portal_shipment_steps (account_id, portal_shipment_id, sequence, step, label, occurred_at, is_done, source_event_id)
      select v_cr.customer_account_id, v_ps_id, v_step.sequence, v_step.step, v_step.label,
             -- the LR's own column wins where it has one, because that is the captured instant;
             -- 'booked' is the exception, where the LR_CREATED event is the real moment and
             -- created_at is only when the row happened to be written (a seed, a backfill).
             case v_step.step
               when 'booked'    then coalesce(e.occurred_at, v_hr.created_at)
               when 'picked_up' then coalesce(v_hr.picked_up_at, e.occurred_at)
               when 'in_flight' then coalesce(v_hr.atd, e.occurred_at)
               when 'delivered' then coalesce(v_hr.delivered_at, e.occurred_at)
               else e.occurred_at
             end,
             v_hr.status::public.lr_status >= v_step.reached_at_status,
             e.id
        from (values (1)) as z(n)
        left join lateral (
          select ev.id, ev.occurred_at
            from public.domain_events ev
           where ev.account_id = v_cr.lsp_account_id
             and ev.event_type = v_step.event_type
             and ((ev.entity_type = 'lr' and ev.entity_id = v_hr.id)
                  or (ev.entity_type = 'master_shipment' and ev.entity_id = v_hr.master_shipment_id))
           order by ev.id asc limit 1
        ) e on true
      on conflict (portal_shipment_id, step) do update set
        occurred_at = excluded.occurred_at, is_done = excluded.is_done,
        source_event_id = excluded.source_event_id, label = excluded.label, sequence = excluded.sequence;
    end loop;

    /* ── documents · say what exists and, when it does not, why not ──────────────────────────
       Nothing here is generated. `available` is true only when there are real bytes in
       public.lr_documents; every other row carries the reason a customer would want to read. */
    delete from public.portal_documents where portal_shipment_id = v_ps_id;

    -- POD · the one document that genuinely exists today (the delivery module uploads it)
    select d.id, d.content_type, d.byte_size, d.captured_at into v_pod
      from public.lr_documents d
     where d.account_id = v_cr.lsp_account_id and d.house_record_id = v_hr.id and d.kind = 'pod_photo'
     order by d.captured_at asc limit 1;
    if found then
      insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available, source_document_id, content_type, byte_size, issued_at)
      values (v_cr.customer_account_id, v_ps_id, 'pod', 'Proof of delivery', true, v_pod.id, v_pod.content_type, v_pod.byte_size, v_pod.captured_at);
    else
      insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available, unavailable_reason)
      values (v_cr.customer_account_id, v_ps_id, 'pod', 'Proof of delivery', false,
              case when v_hr.status::public.lr_status >= 'delivered'::public.lr_status
                   then 'Delivered. The signed proof of delivery has not been uploaded yet.'
                   else 'Available once the shipment has been delivered and the delivery team uploads the signed copy.' end);
    end if;

    -- LR copy · no generator exists (docs/15 P3). Said plainly rather than hidden.
    insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available, unavailable_reason)
    values (v_cr.customer_account_id, v_ps_id, 'lr', 'Lorry receipt', false,
            'The printable lorry receipt is not produced by the platform yet. Every field that would print on it is on this page.');

    -- MAWB copy · likewise no generator; the NUMBER is real and is stated
    insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available, unavailable_reason)
    values (v_cr.customer_account_id, v_ps_id, 'mawb', 'Air waybill', false,
            case when v_hr.mawb_number is not null
                 then 'Air waybill ' || v_hr.mawb_number || ' has been issued. The scanned copy is not held by the platform yet.'
                 else 'Available once the shipment is on a flight and the airline issues an air waybill.' end);

    -- Tax invoice · the invoice chain (FIN, migrations 011-014) exists; a PDF of it does not
    select ci.invoice_number, ci.issued_at into v_inv
      from public.customer_invoice_lines cil
      join public.customer_invoices ci on ci.id = cil.customer_invoice_id
     where cil.account_id = v_cr.lsp_account_id and cil.house_record_id = v_hr.id
       and ci.issued_at is not null and ci.cancelled_at is null
     order by ci.issued_at desc limit 1;
    insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available, unavailable_reason, issued_at)
    values (v_cr.customer_account_id, v_ps_id, 'tax_invoice', 'Tax invoice', false,
            case when v_inv.invoice_number is not null
                 then 'Tax invoice ' || v_inv.invoice_number || ' has been issued. The PDF copy is not produced by the platform yet.'
                 else 'Available once the shipment has been invoiced.' end,
            v_inv.issued_at);
  end loop;

  -- an LR that stopped being this customer's (re-billed to another) leaves the projection
  delete from public.portal_shipments ps
   where ps.account_id = v_cr.customer_account_id
     and ps.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.house_records hr
                      where hr.id = ps.source_house_record_id
                        and hr.account_id = v_cr.lsp_account_id
                        and hr.billing_customer_id = v_cr.id);

  /* ── booking requests ──────────────────────────────────────────────────── */
  insert into public.portal_booking_requests (
    account_id, lsp_account_id, customer_relationship_id, source_booking_id, reference,
    status, status_label, submitted_at, mode, payment_mode, origin_code, destination_code,
    consignor_name, consignee_name, pieces, declared_weight_kg, commodity, pickup_date, po_number,
    refs, decline_reason, converted_lr_number, converted_portal_shipment_id, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, b.id, public.portal_booking_reference(b.id),
         b.status, public.portal_booking_status_label(b.status), b.requested_at, b.mode::text, b.payment_mode::text,
         lo.location_code, ld.location_code, b.consignor_name, b.consignee_name, b.pieces, b.declared_weight_kg,
         b.commodity, b.pickup_date, b.po_number,
         coalesce((select jsonb_agg(jsonb_build_object(
                     'customer_invoice_number', r.customer_invoice_number,
                     'e_way_bill_number', r.e_way_bill_number,
                     'part_numbers', to_jsonb(r.part_numbers),
                     'quantities', to_jsonb(r.quantities)) order by r.created_at)
                   from public.booking_customer_refs r where r.booking_id = b.id), '[]'::jsonb),
         b.decline_reason, hr.lr_number, ps.id, now()
    from public.bookings b
    left join public.locations lo on lo.id = b.origin_location_id
    left join public.locations ld on ld.id = b.destination_location_id
    left join public.house_records hr on hr.booking_id = b.id and hr.account_id = v_cr.lsp_account_id
    left join public.portal_shipments ps on ps.source_house_record_id = hr.id and ps.account_id = v_cr.customer_account_id
   where b.account_id = v_cr.lsp_account_id and b.customer_id = v_cr.id
  on conflict (account_id, source_booking_id) do update set
    status = excluded.status, status_label = excluded.status_label, mode = excluded.mode,
    payment_mode = excluded.payment_mode, origin_code = excluded.origin_code,
    destination_code = excluded.destination_code, consignor_name = excluded.consignor_name,
    consignee_name = excluded.consignee_name, pieces = excluded.pieces,
    declared_weight_kg = excluded.declared_weight_kg, commodity = excluded.commodity,
    pickup_date = excluded.pickup_date, po_number = excluded.po_number, refs = excluded.refs,
    decline_reason = excluded.decline_reason, converted_lr_number = excluded.converted_lr_number,
    converted_portal_shipment_id = excluded.converted_portal_shipment_id, projected_at = now();
  get diagnostics v_bookings = row_count;

  /* ── P4 · the finance view (migration 019) ───────────────────────────────────────────────────
     One line, and it is here rather than inlined for the reason 037 gave for its own binding: one
     owner per fact. The customer's money — invoice history, what is outstanding, the blanket PO —
     is projected by public.refresh_portal_finance(), which owns those three tables and nothing
     else. It runs AFTER the shipment loop because that loop DELETEs portal_documents per shipment,
     and the credit-note document rows it writes must survive the refresh. It is INVOKER and writes
     only because this function is DEFINER, so ADR-013 §4's three doors are unchanged. */
  v_finance := public.refresh_portal_finance(v_cr.id);

  return jsonb_build_object(
    'customer_relationship_id', v_cr.id, 'customer_code', v_cr.customer_code,
    'shipments', v_shipments, 'booking_requests', v_bookings,
    'invoices', v_finance->'invoices', 'credit_notes', v_finance->'credit_notes',
    'spend_authorisations', v_finance->'spend_authorisations',
    'projected_at', now());
end $$;

comment on function public.refresh_portal_projection(uuid) is
  'ADR-007 · the ONLY writer of the customer projection. SECURITY DEFINER because the customer holds no role on the LSP account by design; the relationship check is the first thing in the body. In production this work is the outbox worker''s (ADR-008) and this function is its on-demand equivalent.';
grant execute on function public.refresh_portal_projection(uuid) to authenticated, service_role;

-- Every relationship of one LSP, for an operator or for the seed.
create or replace function public.refresh_portal_projection_for_lsp(p_lsp_account_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_out jsonb := '[]'::jsonb; v_cr record;
begin
  if not public.portal_is_lsp_staff(p_lsp_account_id) then
    raise exception 'Only this tenant''s own staff may rebuild its customer views.' using errcode = 'insufficient_privilege';
  end if;
  for v_cr in select id from public.customer_relationships
               where lsp_account_id = p_lsp_account_id and customer_status = 'active'
                 and lsp_account_id <> customer_account_id
  loop
    v_out := v_out || jsonb_build_array(public.refresh_portal_projection(v_cr.id));
  end loop;
  return jsonb_build_object('lsp_account_id', p_lsp_account_id, 'customers', v_out);
end $$;
grant execute on function public.refresh_portal_projection_for_lsp(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- P1 · the customer submits a booking request
--
-- It writes public.bookings and public.booking_customer_refs — the rows WEB-OPS already built and
-- already converts with CreateDraftLR (migration 030, routes/ops.ts). The portal deliberately does
-- NOT create a parallel request table: the ops booking inbox is the receiving side, and a portal
-- request has to arrive in the same inbox as a request phoned in, or ops has two queues.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.submit_portal_booking(p_customer_relationship_id uuid, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_cr        record;
  v_booking   uuid;
  v_requested timestamptz;
  v_mode      text := coalesce(nullif(trim(p_payload->>'mode'), ''), 'air_a2a');
  v_pay       text := coalesce(nullif(trim(p_payload->>'payment_mode'), ''), 'prepaid');
  v_pieces    int;
  v_weight    numeric(10,2);
  v_pickup    date;
  v_ref       jsonb;
  v_parts     text[];
  v_qtys      int[];
begin
  select cr.id, cr.lsp_account_id, cr.customer_account_id, cr.customer_name
    into v_cr
    from public.portal_customer_relationships() r
    join public.customer_relationships cr on cr.id = r.customer_relationship_id
   where r.customer_relationship_id = p_customer_relationship_id;
  if not found then
    raise exception 'You are not a customer of this carrier.' using errcode = 'insufficient_privilege';
  end if;

  -- IDEMPOTENCY, the same contract as every other command in this build: correlation_id is the
  -- operation id, and a resend returns the original request rather than raising a second one. The
  -- key lives on the event, because the event is the thing that is already written once per command.
  if nullif(p_payload->>'correlation_id','') is not null then
    select b.id, b.requested_at into v_booking, v_requested
      from public.domain_events e
      join public.bookings b on b.id = e.entity_id
     where e.correlation_id = (p_payload->>'correlation_id')::uuid
       and e.event_type = 'BOOKING_CREATED' and e.account_id = v_cr.lsp_account_id
     limit 1;
    if found then
      return jsonb_build_object(
        'booking_id', v_booking, 'reference', public.portal_booking_reference(v_booking),
        'status', 'requested', 'status_label', public.portal_booking_status_label('requested'),
        'submitted_at', v_requested, 'replayed', true);
    end if;
  end if;

  -- validation · the customer reads these sentences, so they are sentences
  if coalesce(trim(p_payload->>'consignor_name'), '') = '' then
    raise exception 'Who is handing over the cargo? The consignor needs a name.' using errcode = 'check_violation';
  end if;
  if coalesce(trim(p_payload->>'consignee_name'), '') = '' then
    raise exception 'Who is receiving the cargo? The consignee needs a name.' using errcode = 'check_violation';
  end if;
  if v_mode not in ('air_a2a', 'air_d2d') then
    raise exception 'Choose a service: airport to airport, or door to door.' using errcode = 'check_violation';
  end if;
  if v_pay not in ('prepaid', 'to_be_billed', 'to_pay') then
    raise exception 'Choose how this shipment is paid for.' using errcode = 'check_violation';
  end if;
  begin
    v_pieces := nullif(p_payload->>'pieces', '')::int;
    v_weight := nullif(p_payload->>'declared_weight_kg', '')::numeric(10,2);
    v_pickup := nullif(p_payload->>'pickup_date', '')::date;
  exception when others then
    raise exception 'Pieces, weight and pickup date must be a number, a number and a date.' using errcode = 'check_violation';
  end;
  if v_pieces is not null and v_pieces <= 0 then
    raise exception 'Pieces must be a count of one or more.' using errcode = 'check_violation';
  end if;
  if v_weight is not null and v_weight <= 0 then
    raise exception 'Weight must be more than zero kilograms.' using errcode = 'check_violation';
  end if;
  if p_payload ? 'origin_location_id' and nullif(p_payload->>'origin_location_id','') is not null
     and not exists (select 1 from public.locations l where l.id = (p_payload->>'origin_location_id')::uuid) then
    raise exception 'That origin airport is not one we fly from.' using errcode = 'check_violation';
  end if;
  if p_payload ? 'destination_location_id' and nullif(p_payload->>'destination_location_id','') is not null
     and not exists (select 1 from public.locations l where l.id = (p_payload->>'destination_location_id')::uuid) then
    raise exception 'That destination airport is not one we fly to.' using errcode = 'check_violation';
  end if;

  insert into public.bookings (
    account_id, customer_id, source, status, mode, payment_mode,
    origin_location_id, destination_location_id, origin_state, destination_state,
    consignor_name, consignor_address, consignor_pin, consignor_gstin,
    consignee_name, consignee_address, consignee_pin, consignee_gstin,
    pieces, declared_weight_kg, commodity, pickup_date, po_number, notes)
  values (
    v_cr.lsp_account_id, v_cr.id, 'portal', 'requested',
    v_mode::public.transport_mode, v_pay::public.payment_mode,
    nullif(p_payload->>'origin_location_id','')::uuid, nullif(p_payload->>'destination_location_id','')::uuid,
    nullif(p_payload->>'origin_state',''), nullif(p_payload->>'destination_state',''),
    trim(p_payload->>'consignor_name'), nullif(p_payload->>'consignor_address',''), nullif(p_payload->>'consignor_pin',''), nullif(p_payload->>'consignor_gstin',''),
    trim(p_payload->>'consignee_name'), nullif(p_payload->>'consignee_address',''), nullif(p_payload->>'consignee_pin',''), nullif(p_payload->>'consignee_gstin',''),
    v_pieces, v_weight, nullif(p_payload->>'commodity',''), v_pickup, nullif(p_payload->>'po_number',''), nullif(p_payload->>'notes',''))
  returning id, requested_at into v_booking, v_requested;

  -- the customer's own references: invoice numbers, E-Way Bills, part numbers and quantities
  -- (proposal P1, docs/01 §18.2). Same shape as lr_customer_refs so CreateDraftLR copies them 1:1.
  for v_ref in select jsonb_array_elements(coalesce(p_payload->'refs', '[]'::jsonb))
  loop
    v_parts := coalesce(array(select jsonb_array_elements_text(coalesce(v_ref->'part_numbers', '[]'::jsonb))), '{}');
    v_qtys  := coalesce(array(select jsonb_array_elements_text(coalesce(v_ref->'quantities', '[]'::jsonb))::int), '{}');
    if cardinality(v_parts) <> cardinality(v_qtys) then
      raise exception 'Each part number needs its quantity (they pair up, one for one).' using errcode = 'check_violation';
    end if;
    if coalesce(nullif(trim(coalesce(v_ref->>'customer_invoice_number','')), ''), '') = ''
       and coalesce(nullif(trim(coalesce(v_ref->>'e_way_bill_number','')), ''), '') = ''
       and cardinality(v_parts) = 0 then
      continue;
    end if;
    insert into public.booking_customer_refs (account_id, booking_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities)
    values (v_cr.lsp_account_id, v_booking, nullif(trim(coalesce(v_ref->>'customer_invoice_number','')), ''),
            nullif(trim(coalesce(v_ref->>'e_way_bill_number','')), ''), v_parts, v_qtys);
  end loop;

  -- the same BOOKING_CREATED the ops desktop publishes (docs/event-contracts.md), so the
  -- notification engine and the ops inbox cannot tell a portal request from a phoned-in one
  -- except by `source`, which is what `source` is for.
  perform public.emit_domain_event(
    v_cr.lsp_account_id, 'booking', v_booking, 'BOOKING_CREATED',
    jsonb_build_object('booking_id', v_booking, 'customer_id', v_cr.id,
                       'requested_at', to_char(v_requested at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
                       'notes', nullif(p_payload->>'notes',''), 'customer_name', v_cr.customer_name,
                       'source', 'portal', 'po_number', nullif(p_payload->>'po_number','')),
    'web', null, nullif(p_payload->>'correlation_id','')::uuid);

  -- project immediately: the customer sees their own submission with no outbox latency
  perform public.refresh_portal_projection(v_cr.id);

  return jsonb_build_object(
    'booking_id', v_booking, 'reference', public.portal_booking_reference(v_booking),
    'status', 'requested', 'status_label', public.portal_booking_status_label('requested'),
    'submitted_at', v_requested);
end $$;

comment on function public.submit_portal_booking(uuid, jsonb) is
  'P1 · the customer''s booking request lands in the LSP''s own booking inbox (public.bookings, source=portal), never in a second queue. SECURITY DEFINER with the relationship check first; the customer has no INSERT path to bookings and is not meant to.';
grant execute on function public.submit_portal_booking(uuid, jsonb) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- P3 · fetch the bytes of a document the projection says is available
--
-- lr_documents is LSP-owned and stays that way. This is the one door, and it opens only on a
-- projection row that belongs to the caller AND is marked available AND points at that exact
-- document. A customer cannot name an arbitrary lr_documents id: the argument is a
-- portal_documents id, and a portal_documents row they cannot see resolves to nothing.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.portal_document_bytes(p_portal_document_id uuid)
returns table (kind text, title text, content_type text, byte_size int, bytes bytea)
language plpgsql security definer set search_path = '' as $$
declare v_doc record;
begin
  select pd.id, pd.kind, pd.title, pd.available, pd.source_document_id, pd.account_id, ps.lsp_account_id, ps.customer_relationship_id
    into v_doc
    from public.portal_documents pd
    join public.portal_shipments ps on ps.id = pd.portal_shipment_id
   where pd.id = p_portal_document_id;
  if not found then
    raise exception 'No such document.' using errcode = 'no_data_found';
  end if;
  if not exists (select 1 from public.portal_customer_relationships() r
                  where r.customer_relationship_id = v_doc.customer_relationship_id
                    and r.customer_account_id = v_doc.account_id)
     and not public.portal_is_lsp_staff(v_doc.lsp_account_id) then
    raise exception 'That document is not yours.' using errcode = 'insufficient_privilege';
  end if;
  if not v_doc.available or v_doc.source_document_id is null then
    raise exception 'That document is not available yet.' using errcode = 'no_data_found';
  end if;
  -- WITHDRAWN (017). The invoice this document was rendered from no longer stands: it was reversed
  -- in full by a credit note, or it was cancelled. The bytes are retained for the statutory record
  -- and the carrier's own finance seat can still read them; the customer's door closes. Checked
  -- HERE as well as in the projection because a projection row can be seconds old and this is the
  -- only place bytes actually leave the LSP's tables.
  if exists (select 1 from public.lr_documents d
              where d.id = v_doc.source_document_id and d.account_id = v_doc.lsp_account_id
                and d.withdrawn_at is not null) then
    raise exception 'That document has been withdrawn: the invoice it was issued for no longer stands.'
      using errcode = 'no_data_found';
  end if;
  return query
    select v_doc.kind, v_doc.title, d.content_type, d.byte_size, d.bytes
      from public.lr_documents d
     where d.id = v_doc.source_document_id and d.account_id = v_doc.lsp_account_id;
end $$;

comment on function public.portal_document_bytes(uuid) is
  'P3 · the single read path from a customer session into public.lr_documents. Keyed on a portal_documents id, not an lr_documents id, so an arbitrary document id cannot be named.';
grant execute on function public.portal_document_bytes(uuid) to authenticated, service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- The carriers this customer uses, WITH THE CARRIER'S NAME.
--
-- portal_customer_relationships() (033) is security invoker on purpose and cannot resolve the LSP's
-- display name: public.accounts is readable only to people who hold a role on it, and a customer
-- holds none on its carrier's account — which is the property the whole portal rests on. A
-- customer nevertheless has to be told who is carrying its cargo, and the portal is multi-carrier by
-- design (one customer, several LSPs on Trizel). So exactly one more definer function, returning
-- exactly one more fact: the account's name. Not commercial data, and nothing else crosses.
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.portal_carriers()
returns table (customer_relationship_id uuid, lsp_account_id uuid, customer_account_id uuid,
               customer_code text, customer_name text, carrier_name text)
language sql stable security definer set search_path = '' as $$
  select r.customer_relationship_id, r.lsp_account_id, r.customer_account_id,
         r.customer_code, r.customer_name, a.name::text
  from public.portal_customer_relationships() r
  join public.accounts a on a.id = r.lsp_account_id
$$;
comment on function public.portal_carriers() is
  'The caller''s carriers, with the carrier''s display name. SECURITY DEFINER for one column: public.accounts.name, which a customer cannot read because it holds no role on its carrier''s account. The row set is still whatever portal_customer_relationships() resolves for auth.uid().';
grant execute on function public.portal_carriers() to authenticated, service_role;

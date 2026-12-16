-- dom154 · two portal reads at once no longer deadlock the database.
--
-- MEASURED BEFORE THIS FILE EXISTED. Every customer portal read in the demo API first runs
-- public.refresh_portal_projection(relationship) for each relationship the caller belongs to, inside
-- the request transaction (packages/demo-api/routes/portal.ts, refreshOwn), and the portal page fires
-- several reads at the same moment. Against the seeded database, 2,640 burst requests (four routes,
-- three at a time, per seat) returned 35 HTTP 500 {"error":"internal","message":"deadlock detected"}.
-- All 35 were on the Nilgiri seat, none on Coastal. Postgres named the same statement in both
-- backends: the INSERT into public.portal_shipments inside the shipment loop of this function,
-- waiting on an index tuple or a row lock the other backend held. The loser rolls back, so no data
-- was damaged; the customer simply saw an error page.
--
-- WHY IT HAPPENED. The shipment loop (dom035) read the customer's lorry receipts with no ORDER BY and
-- upserted each one. A pooled connection plans that query afresh for its first five calls and then
-- switches to a reusable plan, and for the seeded Nilgiri customer the two plans return the same six
-- rows in a different order (calls 1 to 5: 1008, 1007, 1006, 1005, 1004, 1009; from call 6: 1007,
-- 1008, and so on). Two connections at different points of that warm-up therefore lock the same
-- portal_shipments rows in opposite orders, which is a textbook deadlock. With the plan pinned to
-- either kind there were 0 deadlocks in 960 requests; with the shipment loop ordered by id there were
-- 0 in 960 and 0 in 250 click-through requests.
--
-- WHAT THIS FILE CHANGES: two things in refresh_portal_projection, one in its carrier-wide wrapper and one
-- in the finance writer it calls.
--
--   1. A lock per customer relationship. After the three authority checks and before the first write,
--      the function takes pg_advisory_xact_lock keyed on the relationship id, held to the end of the
--      transaction. Two refreshes of the same relationship now take turns for every statement inside,
--      which covers the shipment, journey and document rows, the booking-request upsert and the finance
--      projection (refresh_portal_finance, called at the end). That last part matters: the booking and
--      finance upserts also have no ORDER BY, and until now they were safe only because the first
--      shipment row lock happened to serialise refreshes of the same customer. A customer with no
--      shipments but several invoices had no such protection. The lock is taken after the checks so
--      that someone who is not a party to the relationship is refused at once, and never queues for a
--      lock only to be refused afterwards. Refreshes of different customers do not wait for each other.
--
--   2. A fixed order for every set the function writes. The shipment loop is now ordered by hr.id, the
--      journey-step loop by sequence, and the booking-request upsert by b.id. With the lock above these
--      are a second line of defence: if the lock is ever removed or bypassed, rows are still written in
--      one agreed order and two writers cannot meet in opposite directions.
--
-- Everything else in the function is byte for byte the dom035 definition: signature, SECURITY DEFINER,
-- empty search_path, the relationship check, every column written, the return value. The function comment
-- and the grant to authenticated and service_role from dom035 survive CREATE OR REPLACE and are not
-- restated. Nothing here changes what any caller can read or write; it changes only when a second
-- caller is allowed to start.
--
-- A THIRD, SMALLER CHANGE IN THE CARRIER-WIDE WRAPPER. refresh_portal_projection_for_lsp (dom035) rebuilds
-- every active customer of one carrier by calling the function above once per customer, and its loop had
-- no ORDER BY either. With the per-customer lock in place, two carrier-wide refreshes that visited the
-- customers in different orders would each hold one customer's lock and wait for the other's: the same
-- deadlock, one level up, on locks instead of rows. The loop is now ordered by the customer relationship
-- id, so every carrier-wide refresh takes the locks in the same ascending order. That is the only change:
-- signature, SECURITY DEFINER, empty search_path, the staff check, the loop's filter, the return value
-- and the grant are byte for byte the dom035 definition. No later migration redefines this function.
--
-- THE RULE THIS LEAVES, for any caller. A transaction that refreshes more than one customer holds one
-- advisory lock per customer until it ends, so it must take them in ascending relationship id order. The
-- carrier-wide wrapper does so here, and the demo API's refreshOwn (packages/demo-api/routes/portal.ts) now
-- sorts its list the same way: a seat that holds a role on two customer accounts of one carrier gets two
-- relationships under the same carrier name, in an order the plan chooses, so two page reads could
-- otherwise take the two locks in opposite orders. A session that refreshes a single customer takes one
-- lock and cannot close a cycle with anyone who takes theirs in ascending order.
--
-- THE CEILING, STATED PLAINLY. refresh_portal_projection_for_lsp now keeps one advisory lock per active
-- customer of the carrier until it commits. Postgres sizes the shared lock table at
-- max_locks_per_transaction * (max_connections + max_prepared_transactions) entries (default 64 * 100),
-- shared by every session, so a single carrier-wide refresh over thousands of customers could exhaust it
-- and fail with "out of shared memory". Today it is called only by seeds, tests and operators, for a
-- carrier with tens of customers. If it is ever run for thousands, do not raise the limit first: refresh in
-- batches of a few hundred customers per transaction, taking the ids in ascending order and calling this
-- function's single-customer sibling once per customer from a driver that commits between batches (the
-- ascending order across batches keeps the rule above).
--
-- THE FINANCE WRITER, THE SIDE DOOR. refresh_portal_finance (last defined by dom132) is called from the
-- projector, which now holds the lock, but it is also granted to authenticated and service_role and can be
-- called directly. A direct call for a customer with invoices and no shipments would write the invoice,
-- credit note and PO upserts, none of which has an ORDER BY, without the lock, and the invoice-only
-- deadlock would be back. It is redefined here from the dom132 body with one addition: after its two
-- existing checks it takes the same per-relationship lock before its first write. A session may take an
-- advisory lock it already holds, so the projector's own call, made while it holds the lock, simply
-- succeeds and changes nothing. A caller without write rights (every authenticated customer seat) takes
-- the lock and is refused at its first write (42501). An error aborts the transaction and Postgres
-- releases its locks at that moment, not when the client finally sends ROLLBACK; this was checked, not
-- assumed: a seat left idle in the aborted transaction showed no advisory lock in pg_locks, and another
-- session refreshing the same customer completed in milliseconds (the test file pins it). So such a
-- caller cannot sit on a customer's lock; a caller that succeeds is a writer. Every other statement, the
-- signature, SECURITY INVOKER, the empty search_path, the comment and the grants are byte for byte the
-- dom132 definition.
--
-- TAKING IT BACK. Like every other migration that only re-defines functions, this one has a no-op
-- per-file reverse (the generator cannot restore a function body). To go back, run the
-- CREATE OR REPLACE FUNCTION statements of public.refresh_portal_projection(uuid) and
-- public.refresh_portal_projection_for_lsp(uuid) from dom035
-- (20260823140029_dom035_portal_projector_and_commands.sql) and of public.refresh_portal_finance(uuid) from
-- dom132 (20260823200024_dom132_customer_credit_balance.sql), each from its "create or replace function"
-- line to its closing "end $$;". Nothing else needs undoing.
--
-- RANGE ORDER (rule 9): refers only to objects created by dom019, dom033, dom034, dom035 and dom132, all lower.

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

  -- dom154 · take turns per relationship. Held until the transaction ends, so a second refresh of the
  -- same customer waits here, before it has written anything, instead of meeting the first one halfway
  -- through the same rows. Taken after the checks above so a caller who is not a party to the
  -- relationship is refused without ever touching the lock.
  perform pg_advisory_xact_lock(hashtextextended('portal_projection:' || p_customer_relationship_id::text, 0));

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
     order by hr.id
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
       order by s.sequence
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
   order by b.id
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
     owner per fact. The customer's money (invoice history, what is outstanding, the blanket PO)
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

-- Every relationship of one LSP, for an operator or for the seed. Ordered by id so that two of these taking the
-- per-customer locks above do so in the same order.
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
               order by id
  loop
    v_out := v_out || jsonb_build_array(public.refresh_portal_projection(v_cr.id));
  end loop;
  return jsonb_build_object('lsp_account_id', p_lsp_account_id, 'customers', v_out);
end $$;

-- The finance writer, with the lock for direct callers. See "THE FINANCE WRITER" in the header.
create or replace function public.refresh_portal_finance(p_customer_relationship_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  v_cr        record;
  v_invoices  int := 0;
  v_notes     int := 0;
  v_pos       int := 0;
  v_docs      int := 0;
  v_today     date := (now() at time zone 'Asia/Kolkata')::date;
begin
  select cr.id, cr.lsp_account_id, cr.customer_account_id
    into v_cr
    from public.customer_relationships cr
   where cr.id = p_customer_relationship_id;
  if not found then
    raise exception 'No such customer relationship.' using errcode = 'no_data_found';
  end if;
  if v_cr.lsp_account_id = v_cr.customer_account_id then
    raise exception 'A customer whose account is the LSP''s own account has no portal.' using errcode = 'insufficient_privilege';
  end if;

  -- dom154 · the same per-relationship lock as the projector, for a caller that reaches this function
  -- directly (the projector's own call is a re-entrant no-op, it already holds the lock).
  perform pg_advisory_xact_lock(hashtextextended('portal_projection:' || p_customer_relationship_id::text, 0));

  /* ── invoices · ISSUED only ─────────────────────────────────────────────── */
  insert into public.portal_invoices (
    account_id, lsp_account_id, customer_relationship_id, source_customer_invoice_id,
    invoice_number, invoice_date, financial_year, kind, period_start, period_end, lr_numbers,
    po_number, place_of_supply, taxable_paise, disbursement_paise, cgst_paise, sgst_paise, igst_paise,
    tax_total_paise, invoice_total_paise, credited_paise, paid_paise, outstanding_paise, credit_balance_paise,
    status, status_label, submission_date, payment_date, due_date, days_outstanding, ageing_bucket,
    issued_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, ci.id,
         ci.invoice_number, ci.invoice_date, ci.financial_year, ci.kind::text, ci.period_start, ci.period_end,
         coalesce(lrs.lr_numbers, '{}'), ci.po_reference, ci.place_of_supply,
         ci.taxable_paise, ci.disbursement_paise, ci.cgst_paise, ci.sgst_paise, ci.igst_paise,
         ci.total_tax_paise, ci.grand_total_paise,
         m.credited_paise, m.paid_paise,
         greatest(0, ci.grand_total_paise - m.credited_paise - m.paid_paise),
         greatest(0, m.paid_paise + m.credited_paise - ci.grand_total_paise),
         st.status, public.portal_invoice_status_label(st.status),
         pe.submission_date, public.invoice_payment_date(ci.id), pe.due_date,
         greatest(0, v_today - ci.invoice_date)::int,
         public.ar_ageing_bucket(greatest(0, v_today - ci.invoice_date)::int),
         ci.issued_at, now()
    from public.customer_invoices ci
    left join public.provision_entries pe on pe.customer_invoice_id = ci.id
    cross join lateral (select public.invoice_credited_paise(ci.id) as credited_paise,
                               public.invoice_paid_paise(ci.id)     as paid_paise) m
    cross join lateral (select public.provision_submission_status(
                                 ci.status::text, coalesce(pe.submission_state, 'pending'),
                                 ci.grand_total_paise, m.credited_paise, m.paid_paise) as status) st
    left join lateral (
      select array_remove(array_agg(hr.lr_number order by hr.lr_number), null) as lr_numbers
        from public.invoice_lr_links il join public.house_records hr on hr.id = il.house_record_id
       where il.customer_invoice_id = ci.id
    ) lrs on true
   where ci.account_id = v_cr.lsp_account_id
     and ci.billing_customer_id = v_cr.id
     and ci.status = 'issued'
  on conflict (account_id, source_customer_invoice_id) do update set
    invoice_number = excluded.invoice_number, invoice_date = excluded.invoice_date,
    financial_year = excluded.financial_year, kind = excluded.kind,
    period_start = excluded.period_start, period_end = excluded.period_end,
    lr_numbers = excluded.lr_numbers, po_number = excluded.po_number,
    place_of_supply = excluded.place_of_supply,
    taxable_paise = excluded.taxable_paise, disbursement_paise = excluded.disbursement_paise,
    cgst_paise = excluded.cgst_paise, sgst_paise = excluded.sgst_paise, igst_paise = excluded.igst_paise,
    tax_total_paise = excluded.tax_total_paise, invoice_total_paise = excluded.invoice_total_paise,
    credited_paise = excluded.credited_paise, paid_paise = excluded.paid_paise,
    outstanding_paise = excluded.outstanding_paise, credit_balance_paise = excluded.credit_balance_paise,
    status = excluded.status,
    status_label = excluded.status_label, submission_date = excluded.submission_date,
    payment_date = excluded.payment_date, due_date = excluded.due_date,
    days_outstanding = excluded.days_outstanding, ageing_bucket = excluded.ageing_bucket,
    issued_at = excluded.issued_at, projected_at = now();
  get diagnostics v_invoices = row_count;

  -- an invoice that stopped being this customer's leaves the read model rather than being filtered
  delete from public.portal_invoices pi
   where pi.account_id = v_cr.customer_account_id and pi.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.customer_invoices ci
                      where ci.id = pi.source_customer_invoice_id
                        and ci.account_id = v_cr.lsp_account_id
                        and ci.billing_customer_id = v_cr.id
                        and ci.status = 'issued');

  /* ── credit notes ───────────────────────────────────────────────────────── */
  insert into public.portal_credit_notes (
    account_id, lsp_account_id, customer_relationship_id, source_credit_note_id, source_customer_invoice_id,
    credit_note_number, credit_note_date, against_invoice_number, scope, reason,
    taxable_paise, tax_total_paise, credit_total_paise, issued_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, cn.id, cn.customer_invoice_id,
         cn.credit_note_number, cn.credit_note_date, ci.invoice_number, cn.scope, cn.reason,
         cn.taxable_paise, cn.total_tax_paise, cn.grand_total_paise, cn.issued_at, now()
    from public.credit_notes cn
    join public.customer_invoices ci on ci.id = cn.customer_invoice_id
   where cn.account_id = v_cr.lsp_account_id
     and cn.billing_customer_id = v_cr.id
     and cn.status = 'issued'
  on conflict (account_id, source_credit_note_id) do update set
    credit_note_number = excluded.credit_note_number, credit_note_date = excluded.credit_note_date,
    against_invoice_number = excluded.against_invoice_number, scope = excluded.scope, reason = excluded.reason,
    taxable_paise = excluded.taxable_paise, tax_total_paise = excluded.tax_total_paise,
    credit_total_paise = excluded.credit_total_paise, issued_at = excluded.issued_at, projected_at = now();
  get diagnostics v_notes = row_count;

  delete from public.portal_credit_notes pc
   where pc.account_id = v_cr.customer_account_id and pc.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.credit_notes cn
                      where cn.id = pc.source_credit_note_id
                        and cn.account_id = v_cr.lsp_account_id and cn.status = 'issued');

  /* ── the blanket PO ─────────────────────────────────────────────────────── */
  insert into public.portal_spend_authorisations (
    account_id, lsp_account_id, customer_relationship_id, source_spend_authorisation_id,
    po_number, status, status_label, effective_date, expiry_date,
    authorised_paise, consumed_paise, remaining_paise, utilisation_pct,
    alert_threshold_pct, threshold_reached, invoice_count, last_drawdown_at, projected_at)
  select v_cr.customer_account_id, v_cr.lsp_account_id, v_cr.id, sa.id,
         sa.po_number, sa.status::text, public.portal_po_status_label(sa.status::text),
         sa.effective_date, sa.expiry_date,
         b.authorised, b.authorised - b.remaining, b.remaining,
         round(((b.authorised - b.remaining)::numeric * 100) / nullif(b.authorised, 0), 2),
         sa.alert_threshold_pct,
         (((b.authorised - b.remaining)::numeric * 100) / nullif(b.authorised, 0)) >= sa.alert_threshold_pct,
         l.invoice_count, l.last_drawdown_at, now()
    from public.spend_authorisations sa
    cross join lateral (select round(sa.authorised_amount * 100)::bigint as authorised,
                               public.spend_authorisation_balance_paise(sa.id) as remaining) b
    cross join lateral (
      select count(distinct d.customer_invoice_id)::int as invoice_count, max(d.created_at) as last_drawdown_at
        from public.spend_drawdown_ledger d where d.spend_authorisation_id = sa.id
    ) l
   where sa.account_id = v_cr.lsp_account_id and sa.customer_id = v_cr.id
  on conflict (account_id, source_spend_authorisation_id) do update set
    po_number = excluded.po_number, status = excluded.status, status_label = excluded.status_label,
    effective_date = excluded.effective_date, expiry_date = excluded.expiry_date,
    authorised_paise = excluded.authorised_paise, consumed_paise = excluded.consumed_paise,
    remaining_paise = excluded.remaining_paise, utilisation_pct = excluded.utilisation_pct,
    alert_threshold_pct = excluded.alert_threshold_pct, threshold_reached = excluded.threshold_reached,
    invoice_count = excluded.invoice_count, last_drawdown_at = excluded.last_drawdown_at, projected_at = now();
  get diagnostics v_pos = row_count;

  delete from public.portal_spend_authorisations pa
   where pa.account_id = v_cr.customer_account_id and pa.customer_relationship_id = v_cr.id
     and not exists (select 1 from public.spend_authorisations sa
                      where sa.id = pa.source_spend_authorisation_id
                        and sa.account_id = v_cr.lsp_account_id and sa.customer_id = v_cr.id);

  /* ── the credit note as a DOCUMENT, beside the tax invoice on the shipment ─────────────────────
     035's shipment loop rebuilds portal_documents for every shipment and then calls this function,
     so these rows are written after that DELETE and survive it. A credit note that has been rendered
     (documentService, kind 'credit_note') binds to its bytes; one that has not says so, in the same
     voice 037 uses for the other kinds. */
  insert into public.portal_documents (account_id, portal_shipment_id, kind, title, available,
                                       unavailable_reason, source_document_id, source_reference,
                                       content_type, byte_size, issued_at)
  select v_cr.customer_account_id, ps.id, 'credit_note',
         'Credit note ' || cn.credit_note_number,
         d.id is not null,
         case when d.id is null then 'Credit note ' || cn.credit_note_number
                                     || ' has been raised against invoice ' || ci.invoice_number
                                     || '. Its printable copy has not been prepared yet.' end,
         d.id, cn.credit_note_number, d.content_type, d.byte_size, cn.issued_at
    from public.credit_notes cn
    join public.customer_invoices ci on ci.id = cn.customer_invoice_id
    -- through the credit note's OWN lines, not through invoice_lr_links: a FULL reversal releases
    -- those links so the shipment can be re-billed, and joining through them would make the credit
    -- note disappear from the portal at exactly the moment it matters most.
    join (select distinct cnl.credit_note_id, cnl.house_record_id from public.credit_note_lines cnl) k
      on k.credit_note_id = cn.id
    join public.portal_shipments ps on ps.source_house_record_id = k.house_record_id
                                   and ps.account_id = v_cr.customer_account_id
    left join lateral (
      select x.id, x.content_type, x.byte_size
        from public.lr_documents x
       where x.account_id = v_cr.lsp_account_id and x.house_record_id = k.house_record_id
         and x.kind = 'credit_note' and x.document_number = cn.credit_note_number
         and x.withdrawn_at is null
       order by x.generated_at desc limit 1
    ) d on true
   where cn.account_id = v_cr.lsp_account_id and cn.billing_customer_id = v_cr.id and cn.status = 'issued';
  get diagnostics v_docs = row_count;

  return jsonb_build_object('invoices', v_invoices, 'credit_notes', v_notes,
                            'spend_authorisations', v_pos, 'credit_note_documents', v_docs);
end $$;

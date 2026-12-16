-- ============================================================================
-- dom130 · TRZ-203 · the INSERT of a pod_photo document on lr_documents is gated · pgTAP
-- ============================================================================
-- THE CLAIM. When a seat files a document of kind pod_photo against a lorry receipt it can see, directly against the database as role
-- authenticated, it is ADMITTED if it holds shipments.deliver or documents.generate and REFUSED (42501) if it holds neither. The same
-- statement for any other kind of document is unchanged for every seat. It is stated for ALL 25 platform roles, one seat each, in one
-- tenant, so the answer for a role is read off its own row below and not inferred from the roles that were tried.
--
-- THE CONTROL IS THE SAME SEAT. Every seat that is refused a pod_photo (PP group) is shown filing a kind 'lr' document (LR group) with the
-- same statement apart from the kind, against the same lorry receipt, and admitted. That is what makes a refusal the gate's: the tenant
-- policy, the parent-LR visibility policy (dom102) and the table privilege are the same for the two statements, so the kind is the only
-- thing that differs. dom102's money gate is shown unchanged beside it (MY group).
--
-- THE SEVEN, written out and checked against the catalogue (FIX-02..FIX-04), because the set is a decision and a role that later gains
-- either permission has to be a decision too: lsp_account_manager, lsp_accounts, lsp_billing_specialist, lsp_delivery_staff,
-- lsp_operations_manager, lsp_owner and owner. The two registered writers each hold a subset: POST /photos/chunk is registered on
-- shipments.deliver (dom063, five roles) and POST /doc/upload on documents.generate (dom103, six roles).
--
-- UPDATE IS NOT DECIDED HERE and is not changed by dom130. The UP group records what a seat that can see a document can do to it today,
-- as a measurement: it can overwrite a stored pod_photo (UP-01 to UP-03) and it can change the kind of a document it can see to pod_photo
-- (UP-04), so this gate bounds who can file a pod_photo by INSERT and not every way a row of that kind can come to exist. Nothing in this
-- repository updates such a row. The group is pinned so that the day an UPDATE gate is chosen, these cases turn red and say so (the
-- census does the same with OPEN, writeGates.integration.test.ts).
--
-- THE PERSONAL ACCOUNT. trz_may_see admits a caller on its own personal account, and nothing ties a document's account_id to the account
-- of its lorry receipt (dom102's parent-LR policy checks that the receipt is visible, not whose it is), so a seat that dom130 refuses can
-- still file a pod_photo into its OWN personal account against a receipt it can see; the tenant does not see that row. PA-01 and PA-02 pin
-- both for one refused seat. It is not specific to pod_photo and it is not decided here.
--
-- Seats authenticate through makerkit.authenticate_as (real JWT claims, role authenticated), never tests.authenticate_as, which leaves
-- auth.uid() null. The case runner and the meaning of 'refused' and 'rows:N' are in testlib/write_gate.sql. Everything is this file's own,
-- in one transaction, rolled back; LR numbers come from the 86xxxx pgTAP-only range.
-- ============================================================================
BEGIN;
create extension if not exists "basejump-supabase_test_helpers";
\ir ../testlib/write_gate.sql

select plan(80);

-- one user per platform role, named pp_<role>, all seated in one tenant. The creator is the owner seat.
select tests.create_supabase_user('pp_' || name, 'pp_' || name || '@test.com') from public.roles order by name;
set local role postgres;
select public.create_team_account('Pp Gate'::text, tests.get_supabase_uid('pp_owner'));
insert into public.accounts_memberships (user_id, account_id, account_role)
select tests.get_supabase_uid('pp_' || name), makerkit.get_account_id_by_slug('pp-gate'), name from public.roles
on conflict (user_id, account_id) do nothing;

-- the lorry receipt every seat files against, and for the UP group one stored pod_photo and one document of kind lr (as the connecting role)
insert into public.customer_relationships (lsp_account_id, customer_account_id, customer_name, customer_code)
values (makerkit.get_account_id_by_slug('pp-gate'), tests.get_supabase_uid('pp_customer'), 'Pp Customer', 'PP-1');
insert into public.house_records (account_id, lr_number, billing_customer_id, consignor_name, consignee_name,
  mode, payment_mode, status, origin_state, destination_state, declared_pieces, gross_weight_declared, chargeable_weight)
select makerkit.get_account_id_by_slug('pp-gate'), 'PP/MAA/26/860001', cr.id, 'Pp Shipper', 'Pp Receiver',
       'air_a2a', 'to_be_billed', 'delivered', 'Tamil Nadu', 'Karnataka', 3, 30, 30
  from public.customer_relationships cr where cr.customer_code = 'PP-1';
insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes)
select hr.account_id, hr.id, v.kind, v.op::uuid, 4, '\xffd8ffd9'::bytea
  from public.house_records hr,
       (values ('pod_photo', '00000000-0000-4000-8000-0000000a0001'), ('lr', '00000000-0000-4000-8000-0000000a0002')) as v(kind, op)
 where hr.lr_number = 'PP/MAA/26/860001';

create temporary table pp_ids as
  select hr.account_id, hr.id as lr_id from public.house_records hr where hr.lr_number = 'PP/MAA/26/860001';

-- ═════════ FIX · the fixtures are real, or nothing below proves anything ═════════
select is((select count(*)::int from public.accounts_memberships where account_id = makerkit.get_account_id_by_slug('pp-gate')), 25,
  'FIX-01: all 25 platform roles are seated in the tenant, one seat each');
select is((select array_agg(role::text order by role) from (select distinct role from public.role_permissions
            where permission::text in ('shipments.deliver', 'documents.generate')) x),
  array['lsp_account_manager','lsp_accounts','lsp_billing_specialist','lsp_delivery_staff','lsp_operations_manager','lsp_owner','owner'],
  'FIX-02: the roles that hold shipments.deliver or documents.generate are exactly the seven this file expects to be admitted');
select is((select array_agg(role::text order by role) from public.role_permissions where permission::text = 'documents.generate'),
  array['lsp_account_manager','lsp_accounts','lsp_billing_specialist','lsp_operations_manager','lsp_owner','owner'],
  'FIX-03: documents.generate (POST /doc/upload, dom103) is held by six roles, all inside the carrier');
select is((select array_agg(role::text order by role) from public.role_permissions where permission::text = 'shipments.deliver'),
  array['lsp_account_manager','lsp_delivery_staff','lsp_operations_manager','lsp_owner','owner'],
  'FIX-04: shipments.deliver (POST /photos/chunk, dom063) is held by five roles, and lsp_delivery_staff is the one that holds it without documents.generate');
select is((select count(*)::int from public.lr_documents d, pp_ids i where d.house_record_id = i.lr_id and d.kind = 'pod_photo'), 1,
  'FIX-05: the lorry receipt carries one stored pod_photo before any seat files another, so the UP group changes a row that exists');
select is((select count(*)::int from public.lr_documents d, pp_ids i where d.house_record_id = i.lr_id and d.kind = 'lr'), 1,
  'FIX-06: and one stored document of kind lr, which UP-04 changes the kind of');

-- ═════════ SH · the shape of the policy ═════════
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'lr_documents' and policyname = 'lr_documents_write_gate_insert'), 1,
  'SH-01: public.lr_documents carries one policy named lr_documents_write_gate_insert');
select is((select p.permissive || ' ' || p.cmd || ' ' || array_to_string(p.roles, ',') from pg_policies p
            where p.schemaname = 'public' and p.tablename = 'lr_documents' and p.policyname = 'lr_documents_write_gate_insert'),
  'RESTRICTIVE INSERT authenticated',
  'SH-02: it is RESTRICTIVE, for INSERT only, to authenticated only (it ANDs onto the tenancy and the dom102 policies and leaves service_role and the definer readers alone)');
select is((select array_agg(m[1] order by m[1]) from pg_policies p, regexp_matches(p.with_check, '''([a-z_]+\.[a-z_]+)''', 'g') m
            where p.schemaname = 'public' and p.tablename = 'lr_documents' and p.policyname = 'lr_documents_write_gate_insert'),
  array['documents.generate', 'shipments.deliver'],
  'SH-03: its permission set is exactly documents.generate and shipments.deliver');
select is((select (regexp_replace(replace(p.with_check, '::text', ''), '\s+', ' ', 'g')
                     ~ '^\(\(kind <> ''pod_photo''\) OR \( SELECT trz_may_see\(lr_documents\.account_id, ARRAY\[''[a-z_.]+'', ''[a-z_.]+''\]\) AS trz_may_see\)\)$')
            from pg_policies p where p.schemaname = 'public' and p.tablename = 'lr_documents' and p.policyname = 'lr_documents_write_gate_insert'),
  true,
  'SH-04: the whole expression is kind <> ''pod_photo'' OR trz_may_see(account, the two permissions), and nothing else: it applies to pod_photo ONLY and no clause rides along');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'lr_documents' and permissive = 'RESTRICTIVE' and cmd = 'INSERT' and policyname not like '%\_outside\_party\_%'), 3,
  'SH-05: three RESTRICTIVE INSERT policies AND onto the tenancy one: the parent-LR and the money policies (dom102) and this gate, and no fourth (dom150''s outside-party containment is a fourth by design and is counted by sec_outside_party_seat)');

-- ═════════ PP · every platform role files a pod_photo against a lorry receipt it can see ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note)
select 'PP-' || lpad(r.n::text, 2, '0'),
       'pp_' || r.name,
       case when r.name = any (array['lsp_account_manager','lsp_accounts','lsp_billing_specialist','lsp_delivery_staff','lsp_operations_manager','lsp_owner','owner'])
            then 'rows:1' else 'refused' end,
       format($f$insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes) values (%L, %L, 'pod_photo', %L, 4, '\xffd8ffd9'::bytea)$f$,
              i.account_id, i.lr_id, ('00000000-0000-4000-8000-0000000d' || lpad(r.n::text, 4, '0'))::uuid),
       r.name || case when r.name = any (array['lsp_account_manager','lsp_accounts','lsp_billing_specialist','lsp_delivery_staff','lsp_operations_manager','lsp_owner','owner'])
                      then ' is ADMITTED' else ' is refused' end || ': file a pod_photo document against a lorry receipt of the tenant'
  from (select name, row_number() over (order by name) as n from public.roles) r, pp_ids i;
select * from trz_wg.run('PP-');

-- ═════════ LR · the control: the same seats, the same statement, kind lr ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note)
select 'LR-' || lpad(r.n::text, 2, '0'),
       'pp_' || r.name,
       -- dom150: an outside party (customer, vendor, partner, subcontractor, the shipper_* roles) holds a seat on the tenant but is refused every domestic table
       case when public.trz_outside_party_role(r.name) then 'refused' else 'rows:1' end,
       format($f$insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes) values (%L, %L, 'lr', %L, 4, '\xffd8ffd9'::bytea)$f$,
              i.account_id, i.lr_id, ('00000000-0000-4000-8000-0000000e' || lpad(r.n::text, 4, '0'))::uuid),
       r.name || case when public.trz_outside_party_role(r.name) then ' is refused (an outside party, dom150)' else ' is ADMITTED' end
         || ': file a document of kind lr against the same lorry receipt (unchanged for staff: tenancy and the parent-LR policy only)'
  from (select name, row_number() over (order by name) as n from public.roles) r, pp_ids i;
select * from trz_wg.run('LR-');

-- ═════════ OK · the other non-money kinds, for three of the seats the gate refuses ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note)
select 'OK-' || lpad(row_number() over (order by s.seat, k.kind)::text, 2, '0'),
       s.seat, 'rows:1',
       format($f$insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes) values (%L, %L, %L, %L, 4, '\xffd8ffd9'::bytea)$f$,
              i.account_id, i.lr_id, k.kind, ('00000000-0000-4000-8000-0000000f' || lpad(row_number() over (order by s.seat, k.kind)::text, 4, '0'))::uuid),
       s.seat || ' is ADMITTED: file a document of kind ' || k.kind || ' (unchanged)'
  from (values ('pp_lsp_viewer'), ('pp_lsp_driver'), ('pp_lsp_management')) as s(seat),
       (values ('mawb'), ('signature'), ('other')) as k(kind), pp_ids i;
select * from trz_wg.run('OK-');

-- ═════════ MY · dom102's money gate, unchanged ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note)
select v.id, v.seat, v.expect,
       format($f$insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes) values (%L, %L, %L, %L, 4, '\xffd8ffd9'::bytea)$f$,
              i.account_id, i.lr_id, v.kind, v.op::uuid),
       v.note
  from (values
    ('MY-01', 'pp_lsp_driver',         'refused', 'tax_invoice', '00000000-0000-4000-8000-0000000c0001', 'a driver is refused a tax invoice (dom102 money gate)'),
    ('MY-02', 'pp_lsp_delivery_staff', 'refused', 'credit_note', '00000000-0000-4000-8000-0000000c0002', 'the delivery team is refused a credit note: the pod_photo gate admits it for pod_photo and for nothing else'),
    ('MY-03', 'pp_lsp_accounts',       'rows:1',  'tax_invoice', '00000000-0000-4000-8000-0000000c0003', 'the accounts seat is ADMITTED a tax invoice (dom102 money gate)'),
    ('MY-04', 'pp_lsp_accounts',       'rows:1',  'credit_note', '00000000-0000-4000-8000-0000000c0004', 'the accounts seat is ADMITTED a credit note (dom102 money gate)')
  ) as v(id, seat, expect, kind, op, note), pp_ids i;
select * from trz_wg.run('MY-');

-- ═════════ UP · UPDATE of a stored pod_photo: measured, not decided ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note)
select v.id, v.seat, 'rows:1',
       format($f$update public.lr_documents set byte_size = byte_size where operation_id = '00000000-0000-4000-8000-0000000a0001' and account_id = %L$f$, i.account_id),
       v.note
  from (values
    ('UP-01', 'pp_lsp_viewer', 'a read-only seat that can see the lorry receipt CAN change the stored pod_photo row today (OPEN: no UPDATE gate, not decided by dom130)'),
    ('UP-02', 'pp_lsp_driver', 'a driver CAN change the stored pod_photo row today (OPEN, as above)'),
    ('UP-03', 'pp_owner',      'the account owner CAN change the stored pod_photo row today (OPEN, as above)')
  ) as v(id, seat, note), pp_ids i;
insert into trz_wg_cases (id, seat, expect, stmt, note)
select 'UP-04', 'pp_lsp_viewer', 'rows:1',
       format($f$update public.lr_documents set kind = 'pod_photo' where operation_id = '00000000-0000-4000-8000-0000000a0002' and account_id = %L$f$, i.account_id),
       'a read-only seat, which holds neither permission and is refused a pod_photo by INSERT, CAN change the kind of a document it can see to pod_photo today (OPEN: the INSERT gate does not cover UPDATE)'
  from pp_ids i;
select * from trz_wg.run('UP-');

-- ═════════ PA · a document filed into the seat's OWN personal account: measured, not decided ═════════
insert into trz_wg_cases (id, seat, expect, stmt, note)
select 'PA-01', 'pp_lsp_driver', 'rows:1',
       format($f$insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes) values (%L, %L, 'pod_photo', '00000000-0000-4000-8000-0000000a0003', 4, '\xffd8ffd9'::bytea)$f$,
              tests.get_supabase_uid('pp_lsp_driver'), i.lr_id),
       'a driver, which is refused a pod_photo filed into the tenant, CAN file one into its OWN personal account against the same lorry receipt today (OPEN: nothing ties a document''s account to its receipt''s; not decided by dom130)'
  from pp_ids i;
select * from trz_wg.run('PA-');
select makerkit.authenticate_as('pp_owner');
select is((select count(*)::int from public.lr_documents where operation_id = '00000000-0000-4000-8000-0000000a0003'), 0,
  'PA-02: and the tenant owner does not see the row PA-01 filed into the driver''s personal account, although it points at the tenant''s lorry receipt');
set local role postgres;

select * from finish();
ROLLBACK;

create table "public"."discrepancy_resolutions" (
    "id" uuid not null default uuid_generate_v4(),
    "invoice_id" uuid not null,
    "line_item_id" uuid not null,
    "resolution_type" character varying(20) not null,
    "resolved_rate" numeric(10,2),
    "resolution_notes" text,
    "impact_amount" numeric(15,2) not null default 0,
    "status" character varying(20) not null default 'pending'::character varying,
    "created_at" timestamp with time zone not null default CURRENT_TIMESTAMP,
    "created_by" uuid not null,
    "updated_at" timestamp with time zone,
    "updated_by" uuid
);


alter table "public"."discrepancy_resolutions" enable row level security;

create table "public"."invoice_comments" (
    "id" uuid not null default uuid_generate_v4(),
    "invoice_id" uuid not null,
    "line_item_id" uuid,
    "comment_type" character varying(20) not null,
    "content" text not null,
    "is_pinned" boolean not null default false,
    "created_at" timestamp with time zone not null default CURRENT_TIMESTAMP,
    "created_by" uuid not null,
    "updated_at" timestamp with time zone,
    "updated_by" uuid
);


alter table "public"."invoice_comments" enable row level security;

CREATE UNIQUE INDEX discrepancy_resolutions_pkey ON public.discrepancy_resolutions USING btree (id);

CREATE INDEX idx_discrepancy_resolutions_invoice_id ON public.discrepancy_resolutions USING btree (invoice_id);

CREATE INDEX idx_discrepancy_resolutions_status ON public.discrepancy_resolutions USING btree (status);

CREATE INDEX idx_invoice_comments_created_at ON public.invoice_comments USING btree (created_at);

CREATE INDEX idx_invoice_comments_invoice_id ON public.invoice_comments USING btree (invoice_id);

CREATE UNIQUE INDEX invoice_comments_pkey ON public.invoice_comments USING btree (id);

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_pkey" PRIMARY KEY using index "discrepancy_resolutions_pkey";

alter table "public"."invoice_comments" add constraint "invoice_comments_pkey" PRIMARY KEY using index "invoice_comments_pkey";

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) not valid;

alter table "public"."discrepancy_resolutions" validate constraint "discrepancy_resolutions_created_by_fkey";

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_invoice_id_fkey" FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE not valid;

alter table "public"."discrepancy_resolutions" validate constraint "discrepancy_resolutions_invoice_id_fkey";

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_line_item_id_fkey" FOREIGN KEY (line_item_id) REFERENCES invoice_line_items(id) ON DELETE CASCADE not valid;

alter table "public"."discrepancy_resolutions" validate constraint "discrepancy_resolutions_line_item_id_fkey";

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_resolution_type_check" CHECK (((resolution_type)::text = ANY ((ARRAY['accept_invoiced'::character varying, 'accept_expected'::character varying, 'negotiate_rate'::character varying, 'dispute_charge'::character varying])::text[]))) not valid;

alter table "public"."discrepancy_resolutions" validate constraint "discrepancy_resolutions_resolution_type_check";

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_status_check" CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[]))) not valid;

alter table "public"."discrepancy_resolutions" validate constraint "discrepancy_resolutions_status_check";

alter table "public"."discrepancy_resolutions" add constraint "discrepancy_resolutions_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES auth.users(id) not valid;

alter table "public"."discrepancy_resolutions" validate constraint "discrepancy_resolutions_updated_by_fkey";

alter table "public"."invoice_comments" add constraint "invoice_comments_comment_type_check" CHECK (((comment_type)::text = ANY ((ARRAY['general'::character varying, 'discrepancy'::character varying, 'approval'::character varying, 'system'::character varying])::text[]))) not valid;

alter table "public"."invoice_comments" validate constraint "invoice_comments_comment_type_check";

alter table "public"."invoice_comments" add constraint "invoice_comments_created_by_fkey" FOREIGN KEY (created_by) REFERENCES auth.users(id) not valid;

alter table "public"."invoice_comments" validate constraint "invoice_comments_created_by_fkey";

alter table "public"."invoice_comments" add constraint "invoice_comments_invoice_id_fkey" FOREIGN KEY (invoice_id) REFERENCES invoices(id) ON DELETE CASCADE not valid;

alter table "public"."invoice_comments" validate constraint "invoice_comments_invoice_id_fkey";

alter table "public"."invoice_comments" add constraint "invoice_comments_line_item_id_fkey" FOREIGN KEY (line_item_id) REFERENCES invoice_line_items(id) ON DELETE CASCADE not valid;

alter table "public"."invoice_comments" validate constraint "invoice_comments_line_item_id_fkey";

alter table "public"."invoice_comments" add constraint "invoice_comments_updated_by_fkey" FOREIGN KEY (updated_by) REFERENCES auth.users(id) not valid;

alter table "public"."invoice_comments" validate constraint "invoice_comments_updated_by_fkey";

set check_function_bodies = off;

CREATE OR REPLACE FUNCTION public.create_sample_invoice_data(target_account_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  carrier_id uuid;
  organization_id uuid;
  activity_ocean_freight_id uuid;
  activity_doc_fee_id uuid;
  activity_thc_id uuid;
  invoice_id uuid;
  line_item_1_id uuid;
  line_item_2_id uuid;
  line_item_3_id uuid;
  usd_currency_id uuid;
  teu_unit_id uuid;
  lot_unit_id uuid;
BEGIN
  -- Get currency and unit IDs
  SELECT id INTO usd_currency_id FROM public.currencies WHERE currency_code = 'USD';
  SELECT id INTO teu_unit_id FROM public.units_of_measurement WHERE unit_of_measurement = 'TEU';
  SELECT id INTO lot_unit_id FROM public.units_of_measurement WHERE unit_of_measurement = 'LOT';

  -- Create sample carrier
  INSERT INTO public.carriers (account_id, carrier_name, description)
  VALUES (target_account_id, 'Ocean Freight Inc.', 'Major ocean freight carrier')
  RETURNING id INTO carrier_id;

  -- Create sample organization
  INSERT INTO public.organizations (
    account_id, org_name, org_street_address_1, city, state, country,
    contact_first_name, contact_last_name, email_address, phone_number
  ) VALUES (
    target_account_id, 'Acme Shipping Co.', '123 Harbor Blvd', 'Los Angeles', 'CA', 'USA',
    'John', 'Smith', 'john.smith@acme.com', '+1-555-0123'
  ) RETURNING id INTO organization_id;

  -- Create sample activities
  INSERT INTO public.activities (account_id, activity_name, description, category, sub_category)
  VALUES 
    (target_account_id, 'Ocean Freight', 'Main ocean freight charges', 'Transportation', 'Ocean'),
    (target_account_id, 'Documentation Fee', 'Document processing fees', 'Administrative', 'Documentation'),
    (target_account_id, 'Terminal Handling', 'Terminal handling charges', 'Port Charges', 'Handling')
  RETURNING id INTO activity_ocean_freight_id;
  
  SELECT id INTO activity_doc_fee_id FROM public.activities 
  WHERE account_id = target_account_id AND activity_name = 'Documentation Fee';
  
  SELECT id INTO activity_thc_id FROM public.activities 
  WHERE account_id = target_account_id AND activity_name = 'Terminal Handling';

  -- Create sample invoice
  INSERT INTO public.invoices (
    account_id, invoice_number, bol_number, awb_number,
    booking_date, bol_date, invoice_date,
    carrier_id, organization_id, currency_id,
    total_amount, status,
    email_subject, email_sender, email_received_at,
    file_name, file_type, processing_notes
  ) VALUES (
    target_account_id, 'INV-2024-001', 'BOL7824692', NULL,
    '2024-01-10'::date, '2024-01-12'::date, '2024-01-15'::date,
    carrier_id, organization_id, usd_currency_id,
    4850.75, 'discrepancy_found',
    'Invoice INV-2024-001 from Ocean Freight Inc.', 'billing@oceanfreight.com', 
    '2024-01-16T10:30:00Z'::timestamptz,
    'INV-2024-001.pdf', 'application/pdf',
    'Invoice received via email integration. Validation completed with discrepancies found.'
  ) RETURNING id INTO invoice_id;

  -- Create sample line items
  INSERT INTO public.invoice_line_items (
    invoice_id, line_number, activity_id, description,
    quantity, unit_rate, total_amount, currency_id, unit_of_measurement_id
  ) VALUES 
    (invoice_id, 1, activity_ocean_freight_id, 'Ocean Freight - Shanghai to Los Angeles',
     2, 1250.00, 2500.00, usd_currency_id, teu_unit_id),
    (invoice_id, 2, activity_doc_fee_id, 'Documentation Processing Fee',
     1, 150.00, 150.00, usd_currency_id, lot_unit_id),
    (invoice_id, 3, activity_thc_id, 'Terminal Handling Charges',
     2, 300.00, 600.00, usd_currency_id, teu_unit_id)
  RETURNING id INTO line_item_1_id;

  SELECT id INTO line_item_2_id FROM public.invoice_line_items 
  WHERE invoice_id = invoice_id AND line_number = 2;
  
  SELECT id INTO line_item_3_id FROM public.invoice_line_items 
  WHERE invoice_id = invoice_id AND line_number = 3;

  -- Create sample validations (with discrepancies)
  INSERT INTO public.invoice_validations (
    invoice_id, line_item_id, expected_rate, invoiced_rate,
    rate_difference, expected_amount, invoiced_amount, amount_difference,
    discrepancy_type, is_discrepancy, validation_notes
  ) VALUES 
    (invoice_id, line_item_1_id, 1200.00, 1250.00, 50.00, 2400.00, 2500.00, 100.00,
     'rate_mismatch', true, 'Rate higher than contracted rate of $1,200 per TEU'),
    (invoice_id, line_item_2_id, 150.00, 150.00, 0.00, 150.00, 150.00, 0.00,
     NULL, false, 'Rate matches expected documentation fee'),
    (invoice_id, line_item_3_id, 275.00, 300.00, 25.00, 550.00, 600.00, 50.00,
     'rate_mismatch', true, 'Terminal handling rate higher than expected $275 per TEU');

  -- Create sample audit trail entries
  INSERT INTO public.invoice_audit_trail (
    invoice_id, table_name, record_id, action, changed_data, user_id
  ) VALUES 
    (invoice_id, 'invoices', invoice_id::text, 'INSERT', 
     jsonb_build_object('status', 'received', 'source', 'email_integration'), 
     auth.uid()),
    (invoice_id, 'invoices', invoice_id::text, 'UPDATE',
     jsonb_build_object('old_status', 'received', 'new_status', 'processing'),
     auth.uid()),
    (invoice_id, 'invoice_validations', line_item_1_id::text, 'INSERT',
     jsonb_build_object('discrepancy_found', true, 'amount_difference', 100.00),
     auth.uid()),
    (invoice_id, 'invoices', invoice_id::text, 'UPDATE',
     jsonb_build_object('old_status', 'processing', 'new_status', 'discrepancy_found'),
     auth.uid());

  RAISE NOTICE 'Sample invoice data created successfully for account %', target_account_id;
END;
$function$
;

grant delete on table "public"."discrepancy_resolutions" to "anon";

grant insert on table "public"."discrepancy_resolutions" to "anon";

grant references on table "public"."discrepancy_resolutions" to "anon";

grant select on table "public"."discrepancy_resolutions" to "anon";

grant trigger on table "public"."discrepancy_resolutions" to "anon";

grant truncate on table "public"."discrepancy_resolutions" to "anon";

grant update on table "public"."discrepancy_resolutions" to "anon";

grant delete on table "public"."discrepancy_resolutions" to "authenticated";

grant insert on table "public"."discrepancy_resolutions" to "authenticated";

grant references on table "public"."discrepancy_resolutions" to "authenticated";

grant select on table "public"."discrepancy_resolutions" to "authenticated";

grant trigger on table "public"."discrepancy_resolutions" to "authenticated";

grant truncate on table "public"."discrepancy_resolutions" to "authenticated";

grant update on table "public"."discrepancy_resolutions" to "authenticated";

grant delete on table "public"."discrepancy_resolutions" to "service_role";

grant insert on table "public"."discrepancy_resolutions" to "service_role";

grant references on table "public"."discrepancy_resolutions" to "service_role";

grant select on table "public"."discrepancy_resolutions" to "service_role";

grant trigger on table "public"."discrepancy_resolutions" to "service_role";

grant truncate on table "public"."discrepancy_resolutions" to "service_role";

grant update on table "public"."discrepancy_resolutions" to "service_role";

grant delete on table "public"."invoice_comments" to "anon";

grant insert on table "public"."invoice_comments" to "anon";

grant references on table "public"."invoice_comments" to "anon";

grant select on table "public"."invoice_comments" to "anon";

grant trigger on table "public"."invoice_comments" to "anon";

grant truncate on table "public"."invoice_comments" to "anon";

grant update on table "public"."invoice_comments" to "anon";

grant delete on table "public"."invoice_comments" to "authenticated";

grant insert on table "public"."invoice_comments" to "authenticated";

grant references on table "public"."invoice_comments" to "authenticated";

grant select on table "public"."invoice_comments" to "authenticated";

grant trigger on table "public"."invoice_comments" to "authenticated";

grant truncate on table "public"."invoice_comments" to "authenticated";

grant update on table "public"."invoice_comments" to "authenticated";

grant delete on table "public"."invoice_comments" to "service_role";

grant insert on table "public"."invoice_comments" to "service_role";

grant references on table "public"."invoice_comments" to "service_role";

grant select on table "public"."invoice_comments" to "service_role";

grant trigger on table "public"."invoice_comments" to "service_role";

grant truncate on table "public"."invoice_comments" to "service_role";

grant update on table "public"."invoice_comments" to "service_role";

create policy "discrepancy_resolutions_insert"
on "public"."discrepancy_resolutions"
as permissive
for insert
to authenticated
with check ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = discrepancy_resolutions.invoice_id) AND (has_permission(auth.uid(), i.account_id, 'invoices.approve'::app_permissions) OR has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) OR is_account_owner(i.account_id))))));


create policy "discrepancy_resolutions_select"
on "public"."discrepancy_resolutions"
as permissive
for select
to authenticated
using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = discrepancy_resolutions.invoice_id) AND (has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) OR has_role_on_account(i.account_id))))));


create policy "discrepancy_resolutions_update"
on "public"."discrepancy_resolutions"
as permissive
for update
to authenticated
using (((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = discrepancy_resolutions.invoice_id) AND (has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) OR is_account_owner(i.account_id)))))));


create policy "invoice_comments_insert"
on "public"."invoice_comments"
as permissive
for insert
to authenticated
with check ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_comments.invoice_id) AND (has_permission(auth.uid(), i.account_id, 'invoices.process'::app_permissions) OR has_role_on_account(i.account_id))))));


create policy "invoice_comments_select"
on "public"."invoice_comments"
as permissive
for select
to authenticated
using ((EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_comments.invoice_id) AND (has_permission(auth.uid(), i.account_id, 'invoices.view'::app_permissions) OR has_role_on_account(i.account_id))))));


create policy "invoice_comments_update"
on "public"."invoice_comments"
as permissive
for update
to authenticated
using (((created_by = auth.uid()) OR (EXISTS ( SELECT 1
   FROM invoices i
  WHERE ((i.id = invoice_comments.invoice_id) AND (has_permission(auth.uid(), i.account_id, 'invoices.admin'::app_permissions) OR is_account_owner(i.account_id)))))));


-- Triggers removed as they already exist in the main schema



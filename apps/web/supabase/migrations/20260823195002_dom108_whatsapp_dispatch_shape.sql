-- 108 · TRZ-SVC · what a WhatsApp dispatch carries that an email does not, and the screen that offers it.
--
-- DEC-21 REVERSED, 9 OCTOBER 2026 (the WhatsApp exclusion only; see 107). Requires 107's label to
-- have COMMITTED, which is why that is a file of its own.
--
-- RANGE ORDER (rule 9): references public.notification_dispatches (021), public.customer_contacts
-- (020) and public.trz_notification_settings (065, replaced by 066). All LOWER than 108.
--
-- 1 · THE SHAPE OF A WHATSAPP SEND
--   A business-initiated WhatsApp message cannot be free text. It must be a template Meta has
--   approved: a name, a language code and ordered variables (packages/domain/src/whatsappTemplates.ts).
--   An email has none of that, so three columns are added, all null for email and in_app.
--
-- 2 · THE CHECK, ONE CONSTRAINT, PER CHANNEL
--     email, in_app   all three columns null. A template on an email would be a false record of what
--                     was sent.
--     whatsapp        all three present: a non-blank name, a non-blank language, and the variables as
--                     a JSON ARRAY (order is the contract, and a JSON object has none).
--   One exception, on purpose: a WhatsApp row that is SKIPPED may carry no template. A skipped
--   dispatch records that nothing was sent (a configuration with no reachable contact, or a notice
--   kind that has no approved template yet), so it need not be a message, and for the second case
--   there is no template to name. It may carry a whole template or none; never half of one.
--   The channel is compared as text so the constraint does not depend on the label from 107 having
--   committed before this statement is parsed.
--
-- 3 · rendered_subject AND rendered_body STAY NOT NULL, AND A WHATSAPP ROW FILLS BOTH
--   WhatsApp has no subject, so the choice was between keeping both columns populated with a
--   human-readable preview and relaxing the constraint. They stay populated, for three reasons:
--     · the ops desktop reads them. The dispatch list and the "what was this recipient sent" view
--       (/svc/dispatches and /ops/masters) select both columns, and would need a second path for one
--       channel if WhatsApp rows were empty there;
--     · the manual-paste fallback reads the body. Until the channel was reversed, the settings
--       screen said "Pre-alert text is generated for manual paste", and a person who pastes a notice
--       into WhatsApp by hand takes it from the body;
--     · relaxing NOT NULL would weaken a guard on every channel in order to serve one, and would put
--       a nullable column behind readers that assume text.
--   What is stored is the template with its variables put in (renderTemplatePreview), produced from
--   the very variables that are sent, so the preview cannot drift from the message. The subject is the
--   email subject line for the same notice, so lists read the same across channels. NEITHER is
--   transmitted: a WhatsApp send is template_name, template_language and template_variables, and
--   nothing else. The preview is for people.
--
-- 4 · THE ADMIN SCREEN
--   public.trz_notification_settings is replaced as 066 left it (that is the live body; 065's own
--   header says 066 supersedes it, and 065's text is kept as history) with two changes. First,
--   unavailable_channels no longer lists WhatsApp, so the Notifications screen offers it as a real
--   choice. The grid is built from enum_range(notification_channel), so the column appears because 107
--   put the label in the enum. Second, each contact now carries its phone, because a channel that is
--   sent to a number is not a choice anybody can make blind. Nothing else in the function changed;
--   its gate (trz_has_any), its definer rights and its search_path are exactly 066's, and the
--   statements after it restate the grants.
--
-- ROLLING THIS BACK. scripts/generate-reverse.py writes a no-op for this file. It only alters a table
-- and a function that earlier migrations own, and that generator drops objects; it does not take columns
-- back. That is the documented limit of the per-file reverse for alter-only migrations, not a claim that
-- nothing needs undoing. The change is additive and the previous application keeps working against it:
-- the columns are nullable, the check constrains only WhatsApp rows (there are none until the channel
-- is used) and the settings function only gains a key and empties a list. If the columns do have to go,
-- in this order (rehearsed on a clean room, fingerprint compared before and after):
--     alter table public.notification_dispatches drop constraint if exists notification_dispatches_template_shape_chk;
--     alter table public.notification_dispatches drop column if exists template_variables,
--       drop column if exists template_language, drop column if exists template_name;
--   then run only the function statement and the grants from migration 066 again (the rest of that file
--   would fail on objects that already exist), which restores the previous body of the settings function.
-- Any WhatsApp dispatch rows lose their template columns with them: remove them first, or keep the columns.

alter table public.notification_dispatches
  add column if not exists template_name     text,
  add column if not exists template_language text,
  add column if not exists template_variables jsonb;

comment on column public.notification_dispatches.template_name is
  'WhatsApp only (null for email and in_app): the Meta-approved template this dispatch sends. The catalogue is packages/domain/src/whatsappTemplates.ts.';
comment on column public.notification_dispatches.template_language is
  'WhatsApp only: the language code of that template, e.g. en. A translation is a separate approved template.';
comment on column public.notification_dispatches.template_variables is
  'WhatsApp only: the ORDERED values for the template placeholders, a JSON array of strings. Element 0 fills {{1}}. This, with the name and language, is the whole message; rendered_subject and rendered_body are a preview of it.';
comment on column public.notification_dispatches.rendered_subject is
  'What a person reads as the subject. For email, the subject sent. For WhatsApp, which has no subject, the email subject line for the same notice: a preview, never transmitted.';
comment on column public.notification_dispatches.rendered_body is
  'What a person reads as the body. For email and in_app, the body sent. For WhatsApp, the template with its variables put in: a preview of what the recipient will see, never transmitted. Kept NOT NULL on purpose (108).';
comment on column public.notification_dispatches.provider is
  'The adapter that handled the attempt: demo_sink | in_app | resend | whatsapp_cloud.';

alter table public.notification_dispatches drop constraint if exists notification_dispatches_template_shape_chk;
alter table public.notification_dispatches add constraint notification_dispatches_template_shape_chk check (
  case
    when channel::text = 'whatsapp' then
      (    template_name is not null and btrim(template_name) <> ''
       and template_language is not null and btrim(template_language) <> ''
       and template_variables is not null and jsonb_typeof(template_variables) = 'array')
      or
      (    status::text = 'skipped'
       and template_name is null and template_language is null and template_variables is null)
    else template_name is null and template_language is null and template_variables is null
  end
);
comment on constraint notification_dispatches_template_shape_chk on public.notification_dispatches is
  'An email or in-app dispatch carries no template. A WhatsApp dispatch carries a whole one (name, language, ordered variables), unless it was skipped, in which case it carries a whole one or none. 108.';

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- The settings read, as 066 left it, with unavailable_channels emptied and the contacts' phones added.
create or replace function public.trz_notification_settings(p_account uuid, p_customer uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare out jsonb;
begin
  if not public.trz_has_any(p_account, array['notifications.view','notifications.manage','notifications.dispatch']) then
    raise exception using errcode = '42501',
      message = 'You need notifications.view on this account to read notification settings.';
  end if;

  select jsonb_build_object(
    'settings_owner', public.trz_notification_settings_owner(p_account),
    'can_manage', public.trz_has_any(p_account, array['notifications.manage']),
    'customers', coalesce((
      select jsonb_agg(jsonb_build_object(
        'customer_id', cr.id, 'customer_code', cr.customer_code, 'customer_name', cr.customer_name,
        'contacts', coalesce((
          select jsonb_agg(jsonb_build_object('id', cc.id, 'kind', cc.kind, 'name', cc.name,
                                              'email', cc.email, 'phone', cc.phone, 'is_default', cc.is_default,
                                              'is_active', cc.is_active) order by cc.kind, cc.name)
            from public.customer_contacts cc
           where cc.account_id = p_account and cc.customer_id = cr.id), '[]'::jsonb),
        'configs', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'event_type', e.event_type,
                   'client_label', e.client_label,
                   'our_label', e.our_label,
                   'client_ref', e.client_ref,
                   'on_client_list', e.client_label is not null,
                   'channel', ch.channel,
                   'id', nc.id,
                   'enabled', coalesce(nc.enabled, false),
                   'configured', nc.id is not null,
                   'contact_ids', coalesce(nc.contact_ids, '{}'::uuid[]))
                 order by e.sort_order, ch.channel)
            from (
              -- the catalogue, UNION anything already configured for this customer that is not in
              -- it. The union is the part that matters: a configured event must never be invisible
              -- on the screen that claims to show the configuration.
              select t.event_type, t.client_label, t.our_label, t.client_ref, t.sort_order
                from public.trz_notifiable_events t
              union
              select c.event_type, null, c.event_type,
                     'configured on this account but not in the notifiable-event catalogue', 900
                from public.notification_configs c
               where c.account_id = p_account and c.customer_id = cr.id
                 and not exists (select 1 from public.trz_notifiable_events t2 where t2.event_type = c.event_type)
            ) e
           cross join (select unnest(enum_range(null::public.notification_channel)) as channel) ch
            left join public.notification_configs nc
              on nc.account_id = p_account and nc.customer_id = cr.id
             and nc.event_type = e.event_type and nc.channel = ch.channel), '[]'::jsonb)
      ) order by cr.customer_code)
        from public.customer_relationships cr
       where cr.lsp_account_id = p_account
         and (p_customer is null or cr.id = p_customer)), '[]'::jsonb),
    -- Channels the client asked for that the build withholds. Empty since WhatsApp joined the enum
    -- (107, DEC-21 reversed 9 October 2026): the grid above is built from
    -- enum_range(notification_channel), so WhatsApp is a column like the other two and a real choice.
    -- The key stays, as an empty list, because the screen reads it on every load and a missing key
    -- would break that screen the day a channel next has to be withheld.
    'unavailable_channels', '[]'::jsonb
  ) into out;
  return out;
end $$;
comment on function public.trz_notification_settings(uuid, uuid) is
  'AT-SVC-010 · every notifiable event x channel per customer, configured or not, plus anything configured that the catalogue does not know about, so a setting can never be hidden by the screen that claims to show it. Channels are the notification_channel enum (email, in_app, and whatsapp since 107); unavailable_channels lists any the build withholds, and is empty. Contacts carry their phone, which is what WhatsApp is sent to.';
revoke all on function public.trz_notification_settings(uuid, uuid) from public;
grant execute on function public.trz_notification_settings(uuid, uuid) to authenticated, service_role;

-- dom189 · TRZ-297 · one-off redaction: the recipient addresses stored in old PRE_ALERT_SENT event payloads are removed.
--
-- TRZ-297 CLOSES WITH THIS REDACTION. dom142 (20260823200034) gates the stored text of a message and the processor stopped copying the
-- address into the event, but events written before that change still held `recipient` in every element of payload.recipients, and
-- public.domain_events is readable by any signed-in member of a tenant whatever the role (its SELECT policy is tenant isolation and
-- nothing else). The choice recorded for the ticket is this redaction and not a read gate on domain_events: the ledger holds the history
-- of every entity and the field screens read it, so a gate would blind seats it is not meant to blind, and the only message text it ever
-- held was this one field. The address is still on public.notification_dispatches, behind notification_dispatches_read_gated, and every
-- element keeps dispatch_id, which is the key to it for a seat that may read that table.
--
-- WHAT IT DOES. For every event_type = 'PRE_ALERT_SENT' row whose payload.recipients is an array, it removes the key `recipient` from each
-- element that is an object, in place and in order. Nothing else in the payload changes, no other event type is touched, no row is inserted
-- or deleted, and the event version, the id and the timestamps stay as they were: the shape every consumer reads (dispatch_id, channel,
-- role, status) is unchanged. A row that carries no address is not written at all, so running the file twice changes nothing the second time.
--
-- WHY AN UPDATE ON AN APPEND-ONLY TABLE. domain_events is append-only for the application roles (no UPDATE or DELETE policy, and
-- authenticated holds select and insert only), which is a rule about what a session may do. A migration runs as the table's owner and is
-- not subject to it. This is the one rewrite the ledger takes: a correction to the stored events themselves, made because the rows hold
-- something the ledger should never have carried, and not a corrected event, which would be a new row. No trigger on domain_events
-- exists to refuse it (checked against every migration).
--
-- DATA. Staging holds made-up data only and there is no production database yet, so no address removed here belongs to a real person. The
-- addresses are not kept anywhere: the generated per-file reverse of this file is an honest no-op (it creates no object, so there is
-- nothing to drop), and it restores nothing. It stays in the August block with the other
-- domestic migrations (ADR-016), after dom188, because it writes to a domestic table: a file outside that block is applied by the
-- apply-and-reverse rehearsal to its platform-only baseline, where public.domain_events does not exist.
--
-- TO CHECK IT RAN. Expect zero rows from:
--   select count(*) from public.domain_events e, jsonb_array_elements(e.payload -> 'recipients') r
--    where e.event_type = 'PRE_ALERT_SENT' and jsonb_typeof(e.payload -> 'recipients') = 'array'
--      and jsonb_typeof(r) = 'object' and r ? 'recipient';
--
-- DEPLOYING. Like every domestic migration its slot sorts before the platform's October and November files, so an environment that already
-- holds those needs `supabase db push --include-all`, together with dom142 (20260823200034) in the one run described in
-- docs/infra/01-devops.md, section 9. It is the last of that set to apply (dom189 sorts after dom142), which is the order it needs.

-- Written without a table alias on purpose: scripts/generate-reverse.py finds a data rewrite by the shape `update public.<table> set`, and an
-- alias (`update public.domain_events e set`) is not read, so neither REVERSE.sql nor this file's own reverse would say that the rows are
-- not put back.
update public.domain_events
   set payload = jsonb_set(
         domain_events.payload,
         '{recipients}',
         (select coalesce(jsonb_agg(case when jsonb_typeof(r.elem) = 'object' then r.elem - 'recipient' else r.elem end order by r.ord),
                          '[]'::jsonb)
            from jsonb_array_elements(domain_events.payload -> 'recipients') with ordinality as r(elem, ord)))
 where domain_events.event_type = 'PRE_ALERT_SENT'
   and jsonb_typeof(domain_events.payload -> 'recipients') = 'array'
   and exists (select 1
                 from jsonb_array_elements(domain_events.payload -> 'recipients') r(elem)
                where jsonb_typeof(r.elem) = 'object' and r.elem ? 'recipient');

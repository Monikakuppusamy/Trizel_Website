/**
 * TRZ-SVC lane routes · SVC-05 Daily Status Report + SVC-02/04 dispatch visibility.
 *
 *   GET  /svc/dsr?date=&customer=&mode=&status=   the DSR rows (docs/01 §16), filters per the client scope
 *   GET  /svc/dispatches?lr=                      what was rendered and to whom, for one LR or MAWB
 *   GET  /svc/pre-alerts?master=&mawb=            the pre-alert documents themselves (rendered body included)
 *   POST /svc/outbox/run                          drain the session's own tenant's outbox once (operations/supervisor, and a seat holding notifications.dispatch)
 *
 * Every read goes through asUser(sess, …) so RLS applies exactly as it does for the mobile app;
 * the DSR is a security_invoker view, so a customer's rows never leak across tenants (pgTAP NEG-07).
 */
import type { LaneMount } from '../server';
import { runOutboxOnce, type SessionTx } from '../../domain/src/outboxProcessor';
import { requireAny, PermissionDeniedError } from '../../domain/src/authz';

const OPS_PERSONAS = new Set(['operations', 'supervisor']);
/**
 * The permission string public.trz_write_paths records for POST /svc/outbox/run and the dom124 and dom126 gates ask for. The route asks
 * with trz_has_any (authz.requireAny); the gates use trz_may_see, which also admits a caller acting on their own personal account,
 * and a domestic session's account is a team account. Nothing in the database enforces that last part (a persona row can exist
 * without a membership), so a persona placed on a personal account would be refused by the route where the gate admits it; no
 * seeded seat is like that.
 */
const OUTBOX_RUN = ['notifications.dispatch'] as const;

export const mountSvc: LaneMount = async ({ req, res, url, sess, asUser, json, rec }) => {
  /* ── SVC-05 · Daily Status Report ─────────────────────────────────────────── */
  if (req.method === 'GET' && url.pathname === '/svc/dsr') {
    const date = url.searchParams.get('date');          // IST calendar day of the last activity (YYYY-MM-DD)
    const customer = url.searchParams.get('customer');  // customer_code, customer id, or a name fragment
    const mode = url.searchParams.get('mode');
    const status = url.searchParams.get('status');
    const rows = await asUser(sess, async (q) => (await q(
      `select * from public.dsr_rows
        where ($1::date is null or activity_date_ist = $1::date)
          and ($2::text is null or customer_code = $2 or customer_id::text = $2 or customer_name ilike '%' || $2 || '%')
          and ($3::text is null or mode = $3)
          and ($4::text is null or status = $4)
        order by coalesce(last_event_at, created_at) desc, lr_number`,
      [date, customer, mode, status])).rows);
    rec(`DSR      ${sess.persona} date=${date ?? '*'} customer=${customer ?? '*'} mode=${mode ?? '*'} status=${status ?? '*'} -> ${rows.length} row(s)`);
    json(res, 200, { generated_at: new Date().toISOString(), filters: { date, customer, mode, status }, count: rows.length, rows });
    return true;
  }

  /* ── SVC-02 · what was dispatched, and what each recipient was sent ───────── */
  if (req.method === 'GET' && url.pathname === '/svc/dispatches') {
    const lr = url.searchParams.get('lr');              // LR number or house_record id
    const mawb = url.searchParams.get('mawb');
    const rows = await asUser(sess, async (q) => (await q(
      `select d.id, d.event_id, d.event_type, d.kind, d.channel::text as channel, d.recipient, d.recipient_name, d.recipient_role,
              d.status::text as status, d.attempts, d.sent_at, d.provider, d.provider_message_id, d.error,
              d.rendered_subject, d.rendered_body, d.created_at,
              pa.reference as pre_alert_reference, pa.mawb_number, hr.lr_number
       from public.notification_dispatches d
       left join public.pre_alerts pa on pa.id = d.pre_alert_id
       left join public.house_records hr on hr.id = d.house_record_id
       -- by LR: the LR's own milestone dispatches AND the pre-alert dispatches of the master it rides
       where ($1::text is null
              or hr.lr_number = $1 or d.house_record_id::text = $1
              or d.master_shipment_id = (select h.master_shipment_id from public.house_records h
                                          where h.lr_number = $1 or h.id::text = $1 limit 1))
         and ($2::text is null or pa.mawb_number = $2)
       order by d.created_at, d.recipient`,
      [lr, mawb])).rows);
    rec(`DISPATCH ${sess.persona} lr=${lr ?? '*'} mawb=${mawb ?? '*'} -> ${rows.length} row(s)`);
    json(res, 200, { count: rows.length, rows });
    return true;
  }

  /* ── SVC-04 · the pre-alert documents ─────────────────────────────────────── */
  if (req.method === 'GET' && url.pathname === '/svc/pre-alerts') {
    const master = url.searchParams.get('master');
    const mawb = url.searchParams.get('mawb');
    const rows = await asUser(sess, async (q) => (await q(
      `select pa.id, pa.reference, pa.status, pa.mawb_number, pa.generated_at, pa.sent_at, pa.house_record_ids,
              pa.source_event_ids, pa.rendered_subject, pa.rendered_body, ms.flight_number,
              (select count(*)::int from public.notification_dispatches d where d.pre_alert_id = pa.id) as dispatch_count,
              (select count(*)::int from public.notification_dispatches d where d.pre_alert_id = pa.id and d.status='sent') as sent_count
       from public.pre_alerts pa
       left join public.master_shipments ms on ms.id = pa.master_shipment_id
       where ($1::text is null or pa.master_shipment_id::text = $1)
         and ($2::text is null or pa.mawb_number = $2)
       order by pa.generated_at desc`,
      [master, mawb])).rows);
    rec(`PREALERT ${sess.persona} master=${master ?? '*'} mawb=${mawb ?? '*'} -> ${rows.length} document(s)`);
    json(res, 200, { count: rows.length, rows });
    return true;
  }

  /* ── SVC-01 · drain the outbox once, as this session, for the tenant the session was opened on ── */
  if (req.method === 'POST' && url.pathname === '/svc/outbox/run') {
    if (!OPS_PERSONAS.has(sess.persona)) {
      rec(`REJECT   /svc/outbox/run persona=${sess.persona}`);
      json(res, 403, { error: 'forbidden', message: `Your role (${sess.persona}) cannot run the notification processor. This was decided by the server, not the app.` });
      return true;
    }
    // The persona is a label the database never reads, so a seat whose platform role has drifted from it passes the check above
    // and is hidden from every row this run would write (dom124, dom126). Ask for the permission as well, the way the cfg, cus and
    // flt lanes do, so that seat gets a sentence naming it and nothing is claimed or sent.
    try {
      await asUser(sess, (q) => requireAny(q, sess.account_id, OUTBOX_RUN, 'run the notification processor'));
    } catch (e) {
      if (!(e instanceof PermissionDeniedError)) throw e;
      rec(`REJECT   /svc/outbox/run persona=${sess.persona} lacks=${OUTBOX_RUN.join(',')}`);
      json(res, 403, { error: 'forbidden', message: `${e.message} This was decided by the server, not the app.` });
      return true;
    }
    const tx: SessionTx = (fn) => asUser(sess, fn);
    // The tenant is the session's own and is named to the processor, so the claim does not depend on how many
    // tenants the underlying user can read. The request body is not consulted: a caller cannot ask for another.
    const summary = await runOutboxOnce(tx, { accountId: sess.account_id });
    rec(`OUTBOX   ${sess.persona} account=${sess.account_id} claimed=${summary.claimed} processed=${summary.processed} preAlerts=${summary.preAlertsCreated} dispatches=${summary.dispatchesCreated} skipped=${summary.skippedCreated} sent=${summary.sent} failed=${summary.failed} unclaimed=${summary.unclaimed} preAlertSent=${summary.preAlertSentEmitted}`);
    json(res, 200, summary);
    return true;
  }

  return false;   // not mine
};

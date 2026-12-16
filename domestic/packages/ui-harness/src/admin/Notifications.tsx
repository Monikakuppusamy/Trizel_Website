/**
 * AT-SVC-010 · the per-customer notification settings screen.
 *
 * The SVC lane built notification_configs, customer_contacts (including the destination agent), the
 * resolver and the dispatch pipeline. What did not exist was the screen, and one open question:
 * docs/15 left CUSTOMER-EDITABLE versus OPS-MANAGED undecided, and DEC-23 recorded it as the last
 * thing the portal lane could not settle.
 *
 * THIS BUILD SETTLES IT AS OPS-MANAGED, and the screen says so in plain words. The reversal is one
 * row: tenant_config key notifications.settings_owner = "customer_editable" for the account, which
 * the config-writing function reads on every call. It is recorded here and not on the screen, because
 * this screen is shown to the client.
 * Three facts decided it: the recipients are rows in an LSP-owned table; ADR-013/DEC-23 give the
 * portal surface SELECT and no write grant at all, deliberately; and the destination agent (DEC-21)
 * is a recipient the customer must not be able to remove, because meeting the consignment at the
 * other end is Broekman's obligation, not theirs.
 *
 * The grid shows EVERY event x channel, configured or not, because a list of existing rows hides
 * the half that matters to an operator: what is not configured and therefore silently sends nothing.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiError, getNotifications, setNotificationConfig, type NotificationSettings } from './api';
import { LoadState } from '../shell';

// NO LABEL MAP HERE, deliberately. The first version of this screen carried one, keyed on the
// client brief's §18.1 wording — and the build's canonical event names are different words for
// several of the same milestones, so the screen showed six rows that cannot occur and hid six that
// were configured. The labels now come from public.trz_notifiable_events (migration 066) alongside
// the event itself, so there is one catalogue and this file cannot disagree with it.

// Channels are different: notification_channel is a closed enum (email, in_app, and whatsapp since
// dom107), so they are labelled here. The header used to print 'Email' for every channel that was
// not in_app, which put WhatsApp under an Email column.
const CHANNEL_TEXT: Record<string, string> = { email: 'Email', in_app: 'In-app', whatsapp: 'WhatsApp' };

export function Notifications() {
  const [data, setData] = useState<NotificationSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const d = await getNotifications(); setData(d); setOpen((o) => o ?? d.customers[0]?.customer_id ?? null); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!data) return <LoadState what="the notification settings" error={error} onRetry={() => { setError(null); load(); }} />;

  const customer = data.customers.find((c) => c.customer_id === open) ?? data.customers[0];
  const channels = [...new Set(data.customers.flatMap((c) => c.configs.map((x) => x.channel)))];
  // one row per event, in catalogue order, with the label the catalogue gave it
  const events = (customer?.configs ?? []).reduce<Array<{ event_type: string; our_label: string; client_label: string | null; client_ref: string | null; on_client_list: boolean }>>(
    (acc, c) => (acc.some((e) => e.event_type === c.event_type) ? acc
      : [...acc, { event_type: c.event_type, our_label: c.our_label, client_label: c.client_label, client_ref: c.client_ref, on_client_list: c.on_client_list }]), []);

  async function toggle(customerId: string, event_type: string, channel: string, enabled: boolean) {
    const key = `${customerId}:${event_type}:${channel}`;
    setBusy(key);
    try { await setNotificationConfig({ customer_id: customerId, event_type, channel, enabled }); await load(); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(null); }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Notification settings</h1>
          <p>
            Which milestone sends what, on which channel, to which contact — per customer. The engine
            behind it resolves recipients at dispatch time, so a change here takes effect on the next
            event with no deploy.
          </p>
        </div>
        <span className={`pill ${data.can_manage ? 'on' : 'off'}`}>
          {data.can_manage ? 'You may change these' : 'Read only for your role'}
        </span>
      </div>

      <div className="banner">
        {data.settings_owner === 'customer_editable'
          ? <><b>Customer-editable.</b> Each customer may also change the settings for its own shipments.</>
          : <><b>Ops-managed.</b> Your team sets these, not the customer. The customer portal cannot change
              them, and your destination agent always stays on the list.</>}
      </div>

      {error && <p className="error-line">{error}</p>}

      <div className="tabs">
        {data.customers.map((c) => (
          <button key={c.customer_id} className={c.customer_id === customer?.customer_id ? 'current' : ''}
                  onClick={() => setOpen(c.customer_id)}>
            <span className="mono">{c.customer_code}</span> {c.customer_name}
            <span className="count num">{c.configs.filter((x) => x.enabled).length}</span>
          </button>
        ))}
      </div>

      {customer && (
        <section className="card">
          <div className="card-head">
            <h3>{customer.customer_name}</h3>
            <span className="muted">{customer.contacts.length} contact(s)</span>
          </div>
          <div className="card-body">
            {customer.contacts.length === 0 && (
              <p className="warn-line">
                This customer has no contacts, so every channel below would resolve to nobody. The engine
                records a visible <span className="mono">skipped</span> dispatch row rather than failing
                silently — but nothing is delivered until a contact exists.
              </p>
            )}
            <table className="grid matrix">
              <thead>
                <tr>
                  <th>Milestone</th>
                  {channels.map((ch) => <th key={ch} className="ch">{CHANNEL_TEXT[ch] ?? ch}</th>)}
                  {data.unavailable_channels.map((u) => <th key={u.channel} className="ch off" title={u.reason}>{CHANNEL_TEXT[u.channel] ?? u.channel}</th>)}
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.event_type}>
                    <td>
                      {e.our_label}
                      {!e.on_client_list && <span className="pill" title={e.client_ref ?? ''}>not on the client list</span>}
                      <br /><span className="mono muted small">{e.event_type}</span>
                      {e.client_label && e.client_label !== e.our_label &&
                        <><br /><span className="muted small">client brief: “{e.client_label}”</span></>}
                    </td>
                    {channels.map((ch) => {
                      const cell = customer.configs.find((c) => c.event_type === e.event_type && c.channel === ch)!;
                      const key = `${customer.customer_id}:${e.event_type}:${ch}`;
                      return (
                        <td key={ch} className="ch">
                          <button className={`toggle ${cell.enabled ? 'on' : cell.configured ? 'off-explicit' : 'unset'}`}
                                  disabled={!data.can_manage || busy === key}
                                  title={cell.configured ? (cell.enabled ? 'Sending' : 'Configured and switched off') : 'Never configured: nothing is sent'}
                                  onClick={() => toggle(customer.customer_id, e.event_type, ch, !cell.enabled)}>
                            {cell.enabled ? 'On' : cell.configured ? 'Off' : '—'}
                          </button>
                        </td>
                      );
                    })}
                    {data.unavailable_channels.map((u) => (
                      <td key={u.channel} className="ch off">
                        <button className="toggle unavailable" disabled title={u.reason}>later</button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="footnote">
              <b>—</b> means never configured, which is not the same as switched off: the difference is
              whether anybody decided. {data.unavailable_channels.map((u) => (
                <span key={u.channel}><b>{u.channel}</b> is shown disabled with its reason rather than
                omitted: {u.reason}</span>
              ))}
            </p>
            {customer.contacts.length > 0 && (
              <table className="grid">
                <thead><tr><th>Contact</th><th>Kind</th><th>Email</th><th>Default</th></tr></thead>
                <tbody>
                  {customer.contacts.map((c) => (
                    <tr key={c.id}>
                      <td>{c.name}</td>
                      <td><span className="pill">{c.kind.replace('_', ' ')}</span></td>
                      <td className="mono">{c.email ?? <span className="muted">·</span>}</td>
                      <td>{c.is_default ? 'Yes' : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
    </>
  );
}

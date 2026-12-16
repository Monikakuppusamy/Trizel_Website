/**
 * AT-COM-006 · the vendor list and detail, with the category filter and the validity windows.
 *
 * The COM lane built partner_vendors, vendor_rates and the resolver. What AT-COM-006 asks for and
 * nothing served is the DETAIL: one vendor with its rates and, on each rate, the window it is
 * valid for.
 *
 * THE WINDOW IS EVALUATED, NOT PRINTED. A screen that shows two dates makes the reader do the
 * arithmetic, and an expired rate that still looks active is how a shipment gets costed at last
 * year's price. public.trz_vendor_detail returns current / future / expired / inactive.
 *
 * BUY SIDE. Everything on this page is what Broekman pays, and CONF-07 makes that internal. It is
 * reachable only with a vendors permission, and migration 064's cost-visibility policy returns zero
 * rows to a session without one even if this page asked anyway.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiError, getVendor, getVendors, rupees, setRateWindow, type VendorDetail, type VendorRow } from './api';
import { LoadState } from '../shell';

const CATEGORIES = [
  { key: '', label: 'All' },
  { key: 'airline', label: 'Airline' },
  { key: 'pickup_transport', label: 'Pickup transport' },
  { key: 'delivery_transport', label: 'Delivery transport' },
  { key: 'interbranch', label: 'Interbranch' },
  { key: 'destination_agent', label: 'Destination agent or partner' },
  { key: 'terminal_handling', label: 'Airport terminal or CFS handling' },
];

const WINDOW_LABEL: Record<string, string> = {
  current: 'Current', future: 'Not yet in force', expired: 'Expired', inactive: 'Inactive',
};

export function Vendors() {
  const [category, setCategory] = useState('');
  const [rows, setRows] = useState<VendorRow[] | null>(null);
  const [detail, setDetail] = useState<VendorDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ rate_id: string; from: string; to: string } | null>(null);

  const load = useCallback(async (cat: string) => {
    try { const d = await getVendors(cat || undefined); setRows(d.vendors); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { load(category); }, [category, load]);

  async function open(id: string) {
    try { setDetail(await getVendor(id)); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }

  async function saveWindow(vendorId: string) {
    if (!edit) return;
    try {
      await setRateWindow(vendorId, {
        rate_id: edit.rate_id,
        effective_from: edit.from || null,
        // passed through AS GIVEN, including empty -> null: "open ended" is a real answer
        effective_to: edit.to || null,
      });
      setEdit(null); await open(vendorId); await load(category); setError(null);
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }

  if (!rows) return <LoadState what="the vendors" error={error} onRetry={() => { setError(null); load(category); }} />;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Partner network</h1>
          <p>
            Who Broekman buys from, and at what. <b>Buy side:</b> nothing on this page is reachable by a
            customer or by a field seat — not by a filter in this code, but because the rows are not
            returned to a session without a vendors permission.
          </p>
        </div>
      </div>

      <div className="tabs">
        {CATEGORIES.map((c) => (
          <button key={c.key} className={c.key === category ? 'current' : ''} onClick={() => { setCategory(c.key); setDetail(null); }}>
            {c.label}
          </button>
        ))}
      </div>

      {error && <p className="error-line">{error}</p>}

      <div className="split">
        <section className="card">
          <div className="card-head"><h3>Vendors</h3><span className="muted num">{rows.length}</span></div>
          <div className="card-body">
            <table className="grid">
              <thead><tr><th>Code</th><th>Name</th><th>Category</th><th className="num">Rates</th><th>Windows</th></tr></thead>
              <tbody>
                {rows.map((v) => (
                  <tr key={v.vendor_id} className={detail?.vendor.vendor_id === v.vendor_id ? 'held' : undefined}
                      onClick={() => open(v.vendor_id)} style={{ cursor: 'pointer' }}>
                    <td className="mono strong">{v.vendor_code}</td>
                    <td>{v.vendor_name}</td>
                    <td><span className="pill">{v.category.replace('_', ' ')}</span></td>
                    <td className="num">{v.rate_count}</td>
                    <td>
                      {v.rates_current > 0 && <span className="pill on">{v.rates_current} current</span>}
                      {v.rates_expired > 0 && <span className="pill bad">{v.rates_expired} expired</span>}
                      {v.rates_future > 0 && <span className="pill">{v.rates_future} future</span>}
                      {v.rate_count === 0 && <span className="muted">no rates</span>}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={5} className="muted">No vendor in this category.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        {detail && (
          <section className="card">
            <div className="card-head">
              <div>
                <h3>{detail.vendor.vendor_name}</h3>
                <span className="mono muted">{detail.vendor.vendor_code}</span>
              </div>
              <span className="pill">{detail.vendor.category.replace('_', ' ')}</span>
            </div>
            <div className="card-body">
              <dl className="pairs">
                <dt>Contact</dt><dd className="mono">{detail.vendor.contact_email ?? '·'}</dd>
                <dt>GSTIN</dt><dd className="mono">{detail.vendor.gstin ?? '·'}</dd>
                <dt>Active</dt><dd>{detail.vendor.is_active ? 'Yes' : 'No'}</dd>
              </dl>
              <h4 className="section-h">Buy rates and their validity windows</h4>
              <table className="grid">
                <thead><tr><th>Cost code</th><th>Lane</th><th>Basis</th><th className="num">Rate ₹</th><th className="num">Min ₹</th><th>From</th><th>To</th><th>Window</th><th /></tr></thead>
                <tbody>
                  {detail.rates.map((r) => (
                    <tr key={r.rate_id}>
                      <td className="mono strong">{r.cost_code}</td>
                      <td className="mono">{r.origin_code ?? '*'}–{r.destination_code ?? '*'}</td>
                      <td>{r.rate_basis.replace('_', ' ')}{r.bracket_count > 0 && <span className="muted"> · {r.bracket_count} brackets</span>}</td>
                      <td className="num mono">{r.rate_paise === null ? (r.percent_bp ? `${r.percent_bp / 100}%` : '·') : rupees(r.rate_paise)}</td>
                      <td className="num mono">{rupees(r.minimum_charge_paise)}</td>
                      {edit?.rate_id === r.rate_id ? (
                        <>
                          <td><input type="date" value={edit.from} onChange={(e) => setEdit({ ...edit, from: e.target.value })} /></td>
                          <td><input type="date" value={edit.to} onChange={(e) => setEdit({ ...edit, to: e.target.value })} /></td>
                          <td colSpan={2}>
                            <button className="primary" onClick={() => saveWindow(detail.vendor.vendor_id)}>Save</button>{' '}
                            <button className="ghost" onClick={() => setEdit(null)}>Cancel</button>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="mono">{r.effective_from}</td>
                          <td className="mono">{r.effective_to ?? <span className="muted">open ended</span>}</td>
                          <td><span className={`pill ${r.window_state === 'current' ? 'on' : r.window_state === 'expired' ? 'bad' : 'off'}`}>{WINDOW_LABEL[r.window_state]}</span></td>
                          <td><button className="ghost" onClick={() => setEdit({ rate_id: r.rate_id, from: r.effective_from, to: r.effective_to ?? '' })}>Edit window</button></td>
                        </>
                      )}
                    </tr>
                  ))}
                  {detail.rates.length === 0 && <tr><td colSpan={9} className="muted">This vendor has no rates, so nothing auto-costs against it.</td></tr>}
                </tbody>
              </table>
              <p className="footnote">
                Leaving <b>To</b> empty means open ended, and it is written through as null rather than
                coalesced — otherwise a window could be closed but never reopened.
              </p>
            </div>
          </section>
        )}
      </div>
    </>
  );
}

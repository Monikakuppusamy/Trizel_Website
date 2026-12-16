/**
 * AT-FIN-004 · Spend-authorisation (Finance PO) register.
 *
 * Drop-in-shaped for the platform: react-hook-form + zodResolver, labelled
 * fields, typed server errors surfaced INLINE on the form (the duplicate-ACTIVE
 * rule most of all). On landing, the fetch() layer swaps for the server actions
 * from packages/actions/spend-authorisations.actions.ts and the field markup
 * swaps to @kit/ui primitives; the form logic and error mapping stay as-is.
 */
import { useCallback, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';

const FormSchema = z.object({
  customerId: z.string().uuid({ message: 'Pick a customer' }),
  poNumber: z.string().trim().min(1, 'PO number is required'),
  authorisedAmount: z.coerce.number().positive('Amount must be positive'),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  expiryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD'),
  alertThresholdPct: z.coerce.number().int().min(1).max(100).default(80),
});
type FormValues = z.input<typeof FormSchema>;

interface Row {
  id: string; po_number: string; authorised_amount: string;
  effective_date: string; expiry_date: string; alert_threshold_pct: number; status: string;
}
interface Customer { id: string; customer_name: string }

export function PORegister() {
  const [rows, setRows] = useState<Row[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const form = useForm<FormValues>({ resolver: zodResolver(FormSchema) });

  const refresh = useCallback(async () => {
    setRows(await (await fetch('/api/spend-auths')).json());
    setCustomers(await (await fetch('/api/customers')).json());
  }, []);
  useEffect(() => { refresh(); }, [refresh]);

  const onSubmit = form.handleSubmit(async (values) => {
    setBusy(true); setServerError(null);
    try {
      const res = await fetch('/api/spend-auths', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        const body = await res.json();
        // Typed errors from the service, surfaced inline — never a bare 500.
        setServerError(body.message ?? 'The server rejected this authorisation.');
        return;
      }
      form.reset();
      await refresh();
    } finally { setBusy(false); }
  });

  const err = (name: keyof FormValues) => form.formState.errors[name]?.message as string | undefined;

  return (
    <main style={{ maxWidth: 760, margin: '2rem auto', fontFamily: 'system-ui' }}>
      <h1>Finance PO register</h1>
      <p style={{ color: '#555' }}>
        One ACTIVE authorisation per customer. Consumption rules are an open client
        question and are not shown here.
      </p>

      <form onSubmit={onSubmit} aria-label="Create spend authorisation"
            style={{ display: 'grid', gap: 10, padding: 16, border: '1px solid #ddd', borderRadius: 8 }}>
        <label>Customer
          <select {...form.register('customerId')} data-testid="customer">
            <option value="">— pick —</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.customer_name}</option>)}
          </select>
          {err('customerId') && <span role="alert" style={{ color: '#a33' }}> {err('customerId')}</span>}
        </label>
        <label>PO number
          <input {...form.register('poNumber')} data-testid="poNumber" placeholder="e.g. BRK-PO-2026-001" />
          {err('poNumber') && <span role="alert" style={{ color: '#a33' }}> {err('poNumber')}</span>}
        </label>
        <label>Authorised amount (₹)
          <input {...form.register('authorisedAmount')} data-testid="amount" inputMode="decimal" />
          {err('authorisedAmount') && <span role="alert" style={{ color: '#a33' }}> {err('authorisedAmount')}</span>}
        </label>
        <label>Effective date
          <input {...form.register('effectiveDate')} data-testid="effective" placeholder="2026-08-22" />
          {err('effectiveDate') && <span role="alert" style={{ color: '#a33' }}> {err('effectiveDate')}</span>}
        </label>
        <label>Expiry date
          <input {...form.register('expiryDate')} data-testid="expiry" placeholder="2026-11-30" />
          {err('expiryDate') && <span role="alert" style={{ color: '#a33' }}> {err('expiryDate')}</span>}
        </label>
        <label>Alert threshold %
          <input {...form.register('alertThresholdPct')} data-testid="threshold" defaultValue={80} />
          {err('alertThresholdPct') && <span role="alert" style={{ color: '#a33' }}> {err('alertThresholdPct')}</span>}
        </label>

        {serverError && (
          <div role="alert" data-testid="server-error"
               style={{ background: '#fdecec', color: '#a33', padding: 10, borderRadius: 6 }}>
            {serverError}
          </div>
        )}
        <button type="submit" disabled={busy} data-testid="submit">
          {busy ? 'Saving…' : 'Create authorisation'}
        </button>
      </form>

      <h2 style={{ marginTop: 28 }}>Register</h2>
      <table data-testid="register" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr style={{ textAlign: 'left', borderBottom: '2px solid #333' }}>
          <th>PO</th><th>Amount</th><th>Valid</th><th>Alert at</th><th>Status</th>
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} style={{ borderBottom: '1px solid #eee' }}>
              <td>{r.po_number}</td>
              <td>₹{Number(r.authorised_amount).toLocaleString('en-IN')}</td>
              <td>{r.effective_date} → {r.expiry_date}</td>
              <td>{r.alert_threshold_pct}%</td>
              <td data-testid={`status-${r.po_number}`}>{r.status}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} style={{ color: '#777', padding: 12 }}>No authorisations yet.</td></tr>}
        </tbody>
      </table>
    </main>
  );
}

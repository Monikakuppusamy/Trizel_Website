/**
 * Ask before an act that cannot be taken back.
 *
 * The audit found the dangerous acts firing on one click: issuing an invoice (consumes a number, draws
 * down the PO), issuing a credit note, recording a receipt (the ledger is append-only, so a mistyped
 * amount can only be answered by a second row), assigning a MAWB (emails three parties), marking a whole
 * flight departed. Each now stops here first and says, in plain words, what will happen and with which
 * numbers, so the person agrees to the consequence and not to a button label.
 *
 *   const { ask, dialog } = useConfirm();
 *   ...
 *   onClick={async () => { if (await ask({ title, body, facts, confirmLabel })) doIt(); }}
 *   ...
 *   {dialog}
 *
 * The safe choice has the focus when the dialog opens, Escape and a click outside both mean "go back",
 * and Tab cannot leave the dialog.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export interface ConfirmRequest {
  title: string;
  /** The consequence, in plain words. */
  body: React.ReactNode;
  /** The numbers and names to check before agreeing: an amount, an invoice number, who will be emailed. */
  facts?: Array<{ label: string; value: React.ReactNode }> | undefined;
  confirmLabel: string;
  cancelLabel?: string | undefined;
  /** 'danger' paints the confirm button in the error colour; use it where the act is destructive. */
  tone?: 'primary' | 'danger' | undefined;
  /** Adds the sentence "This cannot be undone." unless the body already says how to undo it. */
  irreversible?: boolean | undefined;
}

export function ConfirmDialog({ request, busy, error, onConfirm, onCancel }: {
  request: ConfirmRequest;
  busy?: boolean | undefined;
  /** The server's refusal sentence when the confirmed act failed. The dialog stays open so the person reads it where they decided. */
  error?: string | null | undefined;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);
  const opener = useRef<Element | null>(null);
  const titleId = 'confirm-title-' + request.title.replace(/\W+/g, '-').toLowerCase().slice(0, 40);

  useEffect(() => {
    opener.current = document.activeElement;
    cancelBtn.current?.focus();
    return () => { (opener.current as HTMLElement | null)?.focus?.(); };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onCancel(); return; }
    if (e.key !== 'Tab' || !box.current) return;
    const focusable = Array.from(box.current.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'));
    if (focusable.length === 0) return;
    const first = focusable[0]!, last = focusable[focusable.length - 1]!;
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  return (
    <div className="confirm-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} className="confirm-box" role="dialog" aria-modal="true" aria-labelledby={titleId}
        onKeyDown={onKeyDown} data-testid="confirm-dialog">
        <h2 id={titleId} className="confirm-title">{request.title}</h2>
        <div className="confirm-body">{request.body}</div>
        {request.facts && request.facts.length > 0 && (
          <dl className="confirm-facts">
            {request.facts.map((f, i) => (<div key={i} className="confirm-fact"><dt>{f.label}</dt><dd>{f.value}</dd></div>))}
          </dl>
        )}
        {request.irreversible && !error && <p className="confirm-warn">This cannot be undone.</p>}
        {error && <div className="notice error" role="alert" data-testid="confirm-error" style={{ marginTop: 12, marginBottom: 0 }}><div className="notice-text">{error}</div></div>}
        <div className="confirm-actions">
          <button ref={cancelBtn} type="button" className="secondary" onClick={onCancel} disabled={busy} data-testid="confirm-no">
            {error ? 'Close' : request.cancelLabel ?? 'Go back'}
          </button>
          <button type="button" className={request.tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} disabled={busy} data-testid="confirm-yes">
            {busy ? 'Working…' : error ? 'Try again' : request.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Promise-shaped wrapper so an existing click handler gains a question with one `await`.
 *
 *   ask(request)         resolves true or false and the dialog closes at once; the caller then does the work.
 *   run(request, work)   the dialog STAYS OPEN, with both buttons disabled and the confirm button reading
 *                        "Working...", while `work` runs, so a second click cannot send the act twice. It
 *                        resolves true when the person confirmed and `work` finished, false if they went back.
 *                        If `work` throws, the dialog STAYS OPEN and shows the error's own message (the server's
 *                        refusal sentence, e.g. a document number over the GST limit) with Try again and Close,
 *                        so the person reads the reason where they decided and never a generic failure.
 */
export function useConfirm() {
  const [pending, setPending] = useState<{ request: ConfirmRequest; resolve: (ok: boolean) => void; work?: () => Promise<unknown>; reject?: (e: unknown) => void } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ask = useCallback((request: ConfirmRequest) => new Promise<boolean>((resolve) => {
    setPending((prev) => { prev?.resolve(false); return { request, resolve }; });
  }), []);
  const run = useCallback((request: ConfirmRequest, work: () => Promise<unknown>) => new Promise<boolean>((resolve, reject) => {
    setError(null);
    setPending((prev) => { prev?.resolve(false); return { request, resolve, work, reject }; });
  }), []);
  const settle = async (ok: boolean) => {
    const p = pending;
    if (!p) return;
    if (ok && p.work) {
      setBusy(true); setError(null);
      try { await p.work(); setPending(null); p.resolve(true); }
      catch (e) { setError(String((e as Error)?.message ?? e) || 'That could not be done.'); }
      finally { setBusy(false); }
      return;
    }
    setError(null); setPending(null); p.resolve(ok);
  };
  const dialog = pending
    ? <ConfirmDialog request={pending.request} busy={busy} error={error} onConfirm={() => { void settle(true); }} onCancel={() => { if (!busy) void settle(false); }} />
    : null;
  return { ask, run, dialog };
}

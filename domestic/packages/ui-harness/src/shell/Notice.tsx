/**
 * One notice component for every surface: error, ok, info. Errors are announced (role="alert"),
 * the rest are polite status messages. A notice can be dismissed, and a success notice can
 * dismiss itself so a result does not still sit on screen after the person has moved on.
 */
import { useEffect } from 'react';

export type NoticeKind = 'error' | 'ok' | 'info' | 'warn';

export function Notice({ kind, children, onDismiss, autoDismissMs, testId }: {
  kind: NoticeKind;
  children: React.ReactNode;
  onDismiss?: (() => void) | undefined;
  /** Success and info only. Errors never time out: a person has to be able to read them. */
  autoDismissMs?: number | undefined;
  testId?: string | undefined;
}) {
  useEffect(() => {
    if (!autoDismissMs || !onDismiss || kind === 'error') return;
    const t = setTimeout(onDismiss, autoDismissMs);
    return () => clearTimeout(t);
  }, [autoDismissMs, onDismiss, kind, children]);

  return (
    <div className={`notice ${kind}`} role={kind === 'error' ? 'alert' : 'status'} data-testid={testId ?? `notice-${kind}`}>
      <div className="notice-text">{children}</div>
      {onDismiss && <button type="button" className="notice-close" onClick={onDismiss} aria-label="Dismiss this message">×</button>}
    </div>
  );
}

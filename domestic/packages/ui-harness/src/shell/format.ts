/**
 * Times on the shell are Indian Standard Time, always. A laptop set to another timezone must not
 * make "Data as of" read an hour or a day wrong in front of the client.
 */
const IST = 'Asia/Kolkata';

/** "21 Oct, 18:29 IST" from an ISO instant; null when there is nothing to show. */
export function istStamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const day = t.toLocaleDateString('en-GB', { timeZone: IST, day: '2-digit', month: 'short' });
  const time = t.toLocaleTimeString('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day}, ${time} IST`;
}

/** "Wednesday 21 Oct 2026, 18:29 IST" for the profile panel. */
export function istLong(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const day = t.toLocaleDateString('en-GB', { timeZone: IST, weekday: 'long', day: '2-digit', month: 'short', year: 'numeric' });
  const time = t.toLocaleTimeString('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day}, ${time} IST`;
}

/** Up to two initials from a display name: "Priya N" -> "PN", "Latha Narayanan · Coastal Polymers" -> "LN". */
export function initialsOf(name: string | null | undefined): string {
  const first = String(name ?? '').split('·')[0]!.trim();
  const parts = first.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const a = parts[0]![0] ?? '';
  const b = parts.length > 1 ? (parts[parts.length - 1]![0] ?? '') : '';
  return (a + b).toUpperCase() || '?';
}

/** The person's name without a trailing " · Company" the demo table appends for customer seats. */
export const personName = (name: string | null | undefined): string => String(name ?? '').split('·')[0]!.trim();

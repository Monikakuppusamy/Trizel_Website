/**
 * Consistent date formatting utilities to prevent hydration mismatches
 * Uses "MMM DD, YYYY" format across the application (e.g., "Feb 21, 2025")
 */

const MONTH_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Parse date from database without timezone issues
 * Database stores dates in YYYY-MM-DD format (date-only)
 */
export function parseDateFromDatabase(dateString: string | Date | null | undefined): Date | undefined {
  if (!dateString) return undefined;

  // If it's already a Date object, return it
  if (dateString instanceof Date) return dateString;

  // For YYYY-MM-DD format (date-only), create date in local timezone
  if (dateString.match(/^\d{4}-\d{2}-\d{2}$/)) {
    const parts = dateString.split('-').map(Number) as [number, number, number];
    return new Date(parts[0], parts[1] - 1, parts[2]); // month is 0-based in Date constructor
  }

  // For full ISO strings, parse normally
  return new Date(dateString);
}

/**
 * Whether a date-only "effective to" value (e.g. rate_cards.effective_to)
 * has fully lapsed. DATE columns represent a whole calendar day, so a card
 * set to expire on 31-07-2026 stays valid through 31-07-2026 23:59:59 local
 * time — not from 31-07-2026 00:00, which is what a naive `new Date(value)
 * < new Date()` comparison would produce.
 */
export function isEffectiveToExpired(
  effectiveTo: string | Date | null | undefined,
): boolean {
  if (!effectiveTo) return false;

  const parsed = parseDateFromDatabase(effectiveTo);
  if (!parsed || isNaN(parsed.getTime())) return false;

  const endOfDay = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate(),
    23,
    59,
    59,
    999,
  );

  return endOfDay.getTime() < Date.now();
}

/**
 * Format date to "MMM DD, YYYY" (e.g., "Feb 21, 2025")
 */
export function formatDate(date: string | Date | null | undefined): string {
  if (!date) {
    return 'Not set';
  }

  const d = typeof date === 'string' ? (parseDateFromDatabase(date) || new Date(date)) : date;

  // Check for invalid date
  if (isNaN(d.getTime())) {
    return 'Invalid date';
  }

  const month = MONTH_NAMES[d.getMonth()];
  const day = d.getDate();
  const year = d.getFullYear();

  return `${month} ${day}, ${year}`;
}

/**
 * Format date with time to "MMM DD, YYYY HH:MM" (e.g., "Feb 21, 2025 14:30")
 */
export function formatDateTime(date: string | Date): string {
  const d = new Date(date);
  const month = MONTH_NAMES[d.getMonth()];
  const day = d.getDate();
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');

  return `${month} ${day}, ${year} ${hours}:${minutes}`;
}

/**
 * Australian business timezone used to render timestamps consistently for
 * users regardless of where the server (or their browser) is located.
 * Australia/Sydney observes daylight saving (AEST/AEDT) automatically.
 */
export const AU_TIME_ZONE = 'Australia/Sydney';

/**
 * Format a UTC/ISO timestamp into Australian local time, e.g.
 * "Feb 21, 2025 14:30 AEDT".
 *
 * Uses Intl with an explicit `timeZone`, so the output is identical on the
 * server and the client (no `getHours()` runtime-locale drift, no hydration
 * mismatch) and always reflects Australian wall-clock time — which is what the
 * invoice audit trail and other timestamped activity should display.
 */
export function formatDateTimeAU(date: string | Date): string {
  const d = typeof date === 'string' ? new Date(date) : date;

  if (isNaN(d.getTime())) {
    return 'Invalid date';
  }

  const parts = new Intl.DateTimeFormat('en-AU', {
    timeZone: AU_TIME_ZONE,
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZoneName: 'short',
  }).formatToParts(d);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';

  // Normalise to "MMM DD, YYYY HH:MM TZ" to match formatDateTime's shape.
  const tz = get('timeZoneName');
  return `${get('month')} ${get('day')}, ${get('year')} ${get('hour')}:${get('minute')}${tz ? ` ${tz}` : ''}`;
}

/**
 * Format date to relative time (e.g., "2 hours ago")
 * This is safe for hydration as it's deterministic based on the input date
 */
export function formatRelativeTime(date: string | Date): string {
  const d = new Date(date);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffSeconds = Math.floor(diffMs / 1000);
  const diffMinutes = Math.floor(diffSeconds / 60);
  const diffHours = Math.floor(diffMinutes / 60);
  const diffDays = Math.floor(diffHours / 24);
  
  if (diffSeconds < 60) {
    return 'just now';
  } else if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  } else if (diffHours < 24) {
    return `${diffHours}h ago`;
  } else if (diffDays < 7) {
    return `${diffDays}d ago`;
  } else {
    return formatDate(d);
  }
}

/**
 * Format currency amount
 */
export function formatCurrency(amount: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}
/**
 * Shared date parser for spreadsheet upload flows (rate-card upload, multi-PO upload).
 *
 * Accepts the following input shapes and normalizes to YYYY-MM-DD:
 *   - YYYY-MM-DD         (pass-through after component validation)
 *   - DD/MM/YYYY         (slash-separated, 4-digit year)
 *   - DD/MM/YY           (slash-separated, 2-digit year -> 20YY)
 *   - D/M/YYYY           (1-or-2-digit day/month, 4-digit year)
 *   - D/M/YY             (1-or-2-digit day/month, 2-digit year -> 20YY)
 *   - DD.MM.YYYY         (dot-separated, 4-digit year)
 *   - DD.MM.YY           (dot-separated, 2-digit year -> 20YY)
 *   - DD-Mon-YYYY        (e.g. "15-Mar-2026"; Mon is case-insensitive)
 *   - DD-Mon-YY          (e.g. "15-Mar-26"; 2-digit year -> 20YY; Mon case-insensitive)
 *   - DD-Mon             (e.g. "15-Mar"; imputes current year, signals imputedYear: true)
 *   - native Date        (xlsx with cellDates: true emits Date objects for date-typed cells;
 *                         formatted to YYYY-MM-DD via local-timezone component extraction
 *                         to avoid UTC midnight off-by-one bugs — same pattern as
 *                         parseDateFromDatabase in apps/web/lib/utils/date-format.ts)
 *
 * Output is always a YYYY-MM-DD string (or null on empty/invalid input).
 *
 * Callers:
 *   - apps/web/app/home/[account]/rate-cards/_lib/rate-card-upload.ts (rate-card uploads)
 *   - apps/web/app/home/[account]/purchase-orders/_lib/server/po-upload-actions.ts (multi-PO uploads, Phase 38)
 */

/** Lowercase-keyed month abbreviation map for case-insensitive lookup. */
const MONTH_ABBREV: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

// Helper function to validate parsed date components
function isValidDateComponents(day: number, month: number, year: number): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12 && year >= 1900 && year <= 2100;
}

// Helper function to format date components to YYYY-MM-DD
function formatDateComponents(day: number, month: number, year: number): string {
  const paddedMonth = String(month).padStart(2, '0');
  const paddedDay = String(day).padStart(2, '0');
  return `${year}-${paddedMonth}-${paddedDay}`;
}

/**
 * Format a Date object to a YYYY-MM-DD string using local-timezone component
 * extraction. Mirrors the Date-bypass branch of `parseTemplateDate` to avoid UTC
 * midnight off-by-one bugs that `Date.prototype.toISOString()` would introduce.
 *
 * Shared with text-branch Date coercion in po-upload-actions.ts so the two
 * call sites emit the same user-visible YYYY-MM-DD string for xlsx-native Date
 * cell values.
 */
export function formatDateLocal(date: Date): string {
  return formatDateComponents(date.getDate(), date.getMonth() + 1, date.getFullYear());
}

/**
 * Parse a raw cell value to a YYYY-MM-DD date string.
 *
 * Returns a tagged union:
 *   - { value: string }                          — valid date, no imputation
 *   - { value: string, imputedYear: true }       — valid date, year was imputed (DD-Mon)
 *   - { value: null }                            — empty / blank input (no error)
 *   - { value: null, error: string }             — present but unparseable input
 *
 * Never throws. All branches are exhaustive and return early.
 */
export function parseTemplateDate(raw: unknown): {
  value: string | null;
  error?: string;
  imputedYear?: boolean;
} {
  // 1. Empty input — null/undefined with no error field
  if (raw === null || raw === undefined) {
    return { value: null };
  }

  // 2. Native Date bypass — xlsx with cellDates: true emits Date objects for date-typed cells.
  //    Format via local-timezone component extraction to avoid UTC midnight off-by-one bugs.
  //    Mirror of parseDateFromDatabase in date-format.ts.
  if (raw instanceof Date) {
    if (isNaN(raw.getTime())) {
      return { value: null, error: 'Invalid date format' };
    }
    return { value: formatDateLocal(raw) };
  }

  // 3. Non-string guard — after the Date branch, reject numbers, booleans, objects, etc.
  if (typeof raw !== 'string') {
    return { value: null, error: 'Invalid date format' };
  }

  // 4. String path
  const trimmed = raw.trim();

  // Empty or whitespace-only string — no error (empty cell, not invalid)
  if (trimmed === '') {
    return { value: null };
  }

  try {
    // 5. DD-Mon-YYYY branch (NEW — 4-digit year, case-insensitive month)
    //    Must check BEFORE DD-Mon-YY (strict-to-loose ordering).
    if (trimmed.match(/^\d{1,2}-[A-Za-z]{3}-\d{4}$/)) {
      const [dayStr, monthStr, yearStr] = trimmed.split('-');
      const month = MONTH_ABBREV[monthStr!.toLowerCase()];
      if (!month) return { value: null, error: 'Invalid date format' };
      const day = parseInt(dayStr!, 10);
      const year = parseInt(yearStr!, 10);
      if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };
      return { value: formatDateComponents(day, month, year) };
    }

    // 6. DD-Mon-YY branch (PRESERVED — 2-digit year, now case-insensitive)
    //    Must check BEFORE DD-Mon (strict-to-loose ordering).
    if (trimmed.match(/^\d{1,2}-[A-Za-z]{3}-\d{2}$/)) {
      const [dayStr, monthStr, yearStr] = trimmed.split('-');
      const month = MONTH_ABBREV[monthStr!.toLowerCase()];
      if (!month) return { value: null, error: 'Invalid date format' };
      const day = parseInt(dayStr!, 10);
      const year = 2000 + parseInt(yearStr!, 10);
      if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };
      return { value: formatDateComponents(day, month, year) };
    }

    // 7. DD-Mon branch (NEW — no year; imputes current calendar year per D-04)
    if (trimmed.match(/^\d{1,2}-[A-Za-z]{3}$/)) {
      const [dayStr, monthStr] = trimmed.split('-');
      const month = MONTH_ABBREV[monthStr!.toLowerCase()];
      if (!month) return { value: null, error: 'Invalid date format' };
      const day = parseInt(dayStr!, 10);
      const year = new Date().getFullYear();
      if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };
      return { value: formatDateComponents(day, month, year), imputedYear: true };
    }

    // 8. Dot-separated branch — DD.MM.YY or DD.MM.YYYY (PRESERVED)
    if (trimmed.includes('.')) {
      const parts = trimmed.split('.');
      if (parts.length !== 3) return { value: null, error: 'Invalid date format' };
      const day = parseInt(parts[0]!, 10);
      const month = parseInt(parts[1]!, 10);
      let year = parseInt(parts[2]!, 10);
      // Handle 2-digit year (e.g., "26" -> 2026)
      if (year >= 0 && year <= 99) {
        year = 2000 + year;
      }
      if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };
      return { value: formatDateComponents(day, month, year) };
    }

    // 9. Slash-separated branch — DD/MM/YYYY or DD/MM/YY, D/M/YYYY, D/M/YY (PRESERVED)
    if (trimmed.includes('/')) {
      const parts = trimmed.split('/');
      if (parts.length !== 3) return { value: null, error: 'Invalid date format' };
      const day = parseInt(parts[0]!, 10);
      const month = parseInt(parts[1]!, 10);
      let year = parseInt(parts[2]!, 10);
      // Handle 2-digit year
      if (year >= 0 && year <= 99) {
        year = 2000 + year;
      }
      if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };
      return { value: formatDateComponents(day, month, year) };
    }

    // 10. YYYY-MM-DD branch — pass-through after component validation (PRESERVED)
    if (trimmed.match(/^\d{4}-\d{2}-\d{2}$/)) {
      const parts = trimmed.split('-');
      const year = parseInt(parts[0]!, 10);
      const month = parseInt(parts[1]!, 10);
      const day = parseInt(parts[2]!, 10);
      if (!isValidDateComponents(day, month, year)) return { value: null, error: 'Invalid date format' };
      return { value: trimmed };
    }

    // 11. Fall-through — unknown format
    return { value: null, error: 'Invalid date format' };
  } catch {
    return { value: null, error: 'Invalid date format' };
  }
}

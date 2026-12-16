/**
 * FIN-07 · "grand total in words" (docs/01 §14 mandatory invoice content).
 *
 * Indian numbering: ones, tens, hundred, thousand, lakh (10^5), crore (10^7). Amounts arrive
 * as INTEGER PAISE (the chain's money unit, see migration 012) so there is no float rounding
 * between the stored total and the printed words.
 *
 *   rupeesInWords(769020)  -> "Rupees Seven Thousand Six Hundred Ninety and Paise Twenty Only"
 *   rupeesInWords(100)     -> "Rupees One Only"
 *   rupeesInWords(0)       -> "Rupees Zero Only"
 */

const ONES = [
  'Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function below100(n: number): string {
  if (n < 20) return ONES[n]!;
  const t = Math.floor(n / 10), o = n % 10;
  return o === 0 ? TENS[t]! : `${TENS[t]} ${ONES[o]}`;
}

function below1000(n: number): string {
  const h = Math.floor(n / 100), r = n % 100;
  if (h === 0) return below100(r);
  return r === 0 ? `${ONES[h]} Hundred` : `${ONES[h]} Hundred ${below100(r)}`;
}

/** Whole number (>= 0) in words using the Indian lakh/crore scale. */
export function integerInWords(n: number): string {
  if (!Number.isInteger(n) || n < 0) throw new Error(`integerInWords: expected a non-negative integer, got ${n}`);
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 1_00_00_000);
  if (crore > 0) parts.push(`${integerInWords(crore)} Crore`);
  n %= 1_00_00_000;
  const lakh = Math.floor(n / 1_00_000);
  if (lakh > 0) parts.push(`${below100(lakh)} Lakh`);
  n %= 1_00_000;
  const thousand = Math.floor(n / 1000);
  if (thousand > 0) parts.push(`${below100(thousand)} Thousand`);
  n %= 1000;
  if (n > 0) parts.push(below1000(n));
  return parts.join(' ');
}

/** Integer paise -> "Rupees ... and Paise ... Only". */
export function rupeesInWords(paise: number): string {
  if (!Number.isSafeInteger(paise) || paise < 0) throw new Error(`rupeesInWords: expected non-negative integer paise, got ${paise}`);
  const rupees = Math.floor(paise / 100), p = paise % 100;
  const head = `Rupees ${integerInWords(rupees)}`;
  return p === 0 ? `${head} Only` : `${head} and Paise ${below100(p)} Only`;
}

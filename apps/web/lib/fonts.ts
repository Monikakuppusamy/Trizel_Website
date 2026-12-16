import {
  Space_Grotesk as HeadingFont,
  Inter as SansFont,
} from 'next/font/google';

import { cn } from '@kit/ui/utils';

/**
 * The Trizel brand fonts (Brand Book v1.0, section 11; the design system is docs/design-system/DESIGN_SYSTEM.md).
 * These two are the only fonts the product uses (the Brand Book names no other). Identifiers (LR, MAWB and flight numbers) are
 * Inter with tabular numerals: see `font-mono` in apps/web/styles/theme.css. The design-token check fails a `next/font/google`
 * import of any other font.
 *
 * The CSS variable names below are kept from the previous fonts, so the stylesheets that read them did not change:
 * `--font-sans-fallback` feeds `--font-sans` (apps/web/styles/shadcn-ui.css) and `--font-heading` feeds the headings.
 */

/**
 * @sans
 * @description The interface font: Inter.
 * The brand uses 400, 500 and 600. 700 is also loaded because `font-bold` is used in many places, and without it the browser
 * would draw those at 600.
 */
const sans = SansFont({
  subsets: ['latin'],
  variable: '--font-sans-fallback',
  fallback: ['system-ui', 'Helvetica Neue', 'Helvetica', 'Arial'],
  preload: true,
  weight: ['400', '500', '600', '700'],
});

/**
 * @heading
 * @description Headings and large metrics: Space Grotesk, 700 (500 for medium).
 * Space Grotesk has no weight above 700, so a request for 800 or 900 draws at 700, and the 600 the headings ask for draws at 700.
 */
const heading = HeadingFont({
  subsets: ['latin'],
  variable: '--font-heading',
  fallback: ['system-ui', 'Helvetica Neue', 'Helvetica', 'Arial'],
  preload: true,
  weight: ['500', '700'],
});

// we export these fonts into the root layout
export { sans, heading };

/**
 * @name getFontsClassName
 * @description Get the class name for the root layout.
 * @param theme
 */
export function getFontsClassName(theme?: string) {
  const dark = theme === 'dark';
  const light = !dark;

  const font = [sans.variable, heading.variable].reduce<string[]>(
    (acc, curr) => {
      if (acc.includes(curr)) return acc;

      return [...acc, curr];
    },
    [],
  );

  return cn(...font, {
    dark,
    light,
  });
}

import { dark, light } from '@kit/design-tokens/tokens';

import './marketing-theme.css';

/**
 * The public site's colours: the Trizel brand tokens (packages/design-tokens, the same palette as the Trizel front
 * door), in light and in dark, for every marketing page. The signed-in app keeps its own theme.
 *
 * The page's semantic colours (background, card, primary, border and the rest) are pointed at the tokens here. The
 * values come from @kit/design-tokens/tokens, so no colour is written in this file. Each one is set twice on the
 * wrapper, once for light (--lt-*) and once for dark (--dk-*), and marketing-theme.css picks the pair by the `.dark`
 * class next-themes sets.
 *
 * The footer is the one band that does not follow the appearance: it is the dark navy of the dark palette, with its
 * light text, in light and in dark alike. It has its own four colours (--footer-*), taken from the dark tokens for both
 * appearances (FOOTER below).
 */
type Token = keyof typeof light;

const darkValue = (token: Token): string =>
  (dark as Partial<Record<Token, string>>)[token] ?? light[token];

/** [semantic colour, light token, dark token] */
const COLOURS: Array<[string, Token, Token]> = [
  ['background', 'bg-muted', 'canvas'],
  ['foreground', 'text-primary', 'text-primary'],
  ['card', 'canvas', 'bg-subtle'],
  ['card-foreground', 'text-primary', 'text-primary'],
  ['popover', 'canvas', 'bg-subtle'],
  ['popover-foreground', 'text-primary', 'text-primary'],
  ['primary', 'trizel-blue', 'trizel-blue'],
  ['primary-foreground', 'on-accent', 'on-accent'],
  ['secondary', 'bg-muted', 'bg-muted'],
  ['secondary-foreground', 'text-primary', 'text-primary'],
  ['muted', 'bg-muted', 'bg-muted'],
  ['muted-foreground', 'text-muted', 'text-muted'],
  ['accent', 'bg-subtle', 'bg-muted'],
  ['accent-foreground', 'text-primary', 'text-primary'],
  ['destructive', 'error', 'error'],
  ['border', 'border', 'border'],
  ['input', 'border-strong', 'border'],
  ['ring', 'trizel-blue', 'trizel-blue'],
  // the page's own surface (cards, panels, the white band), named so the app's global dark-mode card rule, which matches
  // any class containing "card" and paints a gradient and a shadow, does not reach it
  ['surface', 'canvas', 'bg-subtle'],
  // the light tints, as the wash tokens rather than an opacity of the colour
  ['primary-wash', 'trizel-blue-wash', 'trizel-blue-wash'],
  ['error-wash', 'error-wash', 'error-wash'],
  // status, for the pictures of the app: the ink in light, the bright status colour in dark (the dark palette has no ink)
  ['ok-ink', 'ok-ink', 'ok'],
  ['ok-wash', 'ok-wash', 'ok-wash'],
  ['warn-ink', 'warn-ink', 'warn'],
  ['warn-wash', 'warn-wash', 'warn-wash'],
  // the colour of the shadows, as the front door draws them: the ink (#0F172A) in light, near-black (the honesty bar's
  // navy, #020617) in dark, where a navy shadow would not show on the navy page
  ['shadow-ink', 'text-primary', 'bar-bg'],
];

/**
 * The footer band, its headings, its links and its dividing line: the dark palette's lifted navy (bg-muted) and its
 * light text, in both appearances, so the footer is dark navy whether the page is light or dark.
 */
const FOOTER: Array<[string, Token]> = [
  ['footer', 'bg-muted'],
  ['footer-foreground', 'text-primary'],
  ['footer-muted', 'text-muted'],
  ['footer-line', 'border'],
];

/**
 * The theme's variables, for MarketingTheme and for anything it renders outside its own box: a menu or a dialog is
 * portalled to the end of the page, so it takes these and the `marketing-theme` class itself.
 */
export function marketingThemeStyle(): React.CSSProperties {
  const variables: Record<string, string> = {};

  for (const [name, lightToken, darkToken] of COLOURS) {
    variables[`--lt-${name}`] = light[lightToken];
    variables[`--dk-${name}`] = darkValue(darkToken);
  }

  for (const [name, token] of FOOTER) {
    variables[`--lt-${name}`] = darkValue(token);
    variables[`--dk-${name}`] = darkValue(token);
  }

  // Filled controls (buttons, icon tiles) keep the true brand blue with white text in both appearances, as the front
  // door draws them; blue text and lines use --primary, which is lifted in dark so it reads on navy.
  variables['--primary-solid'] = light['trizel-blue'];
  variables['--primary-solid-hover'] = light['trizel-blue-hover'];
  variables['--primary-solid-foreground'] = light['on-accent'];

  return variables as React.CSSProperties;
}

export function MarketingTheme(props: React.PropsWithChildren) {
  return (
    <div
      className="marketing-theme bg-background text-foreground"
      style={marketingThemeStyle()}
    >
      {props.children}
    </div>
  );
}

# Trizel design system

| | |
|---|---|
| Status | Decided 24 Nov 2026, in force from the day this lands |
| Owner | Sai. Every change to a token or to this page needs Sai's approval (`.github/CODEOWNERS`), except `baseline.json`, which Sai or Monika may approve because CI proves it can only shrink |
| Tokens | [`packages/design-tokens/tokens.json`](../../packages/design-tokens/tokens.json) is the only place a colour, font or size is written |
| Check | `node packages/design-tokens/scripts/check-design-tokens.mjs` |
| Last reviewed | 25 Nov 2026 |

## The one rule

Anyone who builds a screen for Trizel, by hand or with an AI tool, builds it from this system. Use its
tokens and its components. Do not invent colours, fonts, sizes, or a new version of a component that
already exists.

The thesis of the look is **calm control**: quiet surfaces, one accent, colour that means something.

**It applies to everything a person sees, with zero tolerance:** the web app (LSP Web, Shipper Web,
Admin Web), the domestic desks, the field app, the public website pages, generated documents, and the
emails the system sends. The only exceptions are named in `packages/design-tokens/allowlist.json`
(see "Documents that follow an external form").

## Principles

1. **Trizel Blue is the only accent.** Nothing else is used to decorate.
2. **Green, amber and red mean status, and only status.** They never decorate. Info (in transit) is the one status drawn in Trizel Blue, as the Brand Book defines it; blue is still never used to decorate.
3. **No gradients. No glassmorphism or blur.**
4. **Flat surfaces with a 1px border.** Elevation is for floating layers only: menus, dialogs and focus rings.
5. **Motion is functional:** 150 ms ease-out, to show a state change. The one continuous motion is the pulse on live state.
6. **Identifiers have aligned digits:** LR numbers, MAWB numbers, flight numbers are set in Inter with tabular numerals, as the Brand Book shows them. Numbers in columns align.
7. **Status words are the operator's, not the database's** (`out_for_delivery` reads "Out for delivery"), and the colour follows what the status means. One map, used everywhere.
8. **Be honest about state.** Say what the system knows: show sync state, say when a value is computed, never invent a number when a query fails.
9. **Dark mode, where it exists, is brand navy, never black.** It is defined in the tokens but not shipped in Release 1.1.

## The ten rules for anyone building a screen

1. Use tokens only. No hex, `rgb()`, `hsl()` or `oklch()` value in component code.
2. One accent, `--trizel-blue`. Green, amber and red mean status only; Info is the one status drawn in the accent.
3. No gradients, no blur.
4. Identifiers (LR, MAWB, flight numbers) use `--font-mono`, which is Inter with tabular numerals.
5. Status comes from the shared tone map and status vocabulary. Do not add a status colour.
6. Font sizes come from the type scale, spacing from the space scale, radius from the radius tokens.
7. Flat surfaces with a 1px border. Shadows only on menus and dialogs.
8. Motion is 150 ms ease-out, and only to show a state change or a live state.
9. Use an existing component. If none fits, add it to the system first, then use it.
10. Every UI pull request carries before and after screenshots.

## Tokens

`tokens.json` lists every token with its light value, its dark value where there is one, and what it is for.
`tokens.css` (CSS variables) and `tokens.ts` (the same values as literals) are generated from it with
`node packages/design-tokens/scripts/build.mjs`. Never edit the generated files by hand: CI fails if they are stale.

| Group | Variables |
|---|---|
| Brand | `--trizel-blue`, `--trizel-blue-hover`, `--trizel-blue-wash` |
| Text | `--text-primary`, `--text-secondary`, `--text-muted`, `--text-tertiary`, `--on-accent` |
| Surfaces and lines | `--canvas`, `--bg-subtle`, `--bg-muted`, `--border` (cards, tables), `--border-strong` (controls) (`--white` is a legacy alias of `--canvas`) |
| Status | `--ok`, `--warn`, `--error`, each with `-wash`, `-ink` and `-border`; and `--info`, `--info-wash`, `--info-ink`, `--info-border` |
| Honesty bar | `--bar-bg`, `--bar-text`, `--bar-action` |
| Type | `--font-heading`, `--font-ui`, `--font-mono`, `--font-email`, `--font-size-xs` to `--font-size-display` |
| Space and shape | `--space-1` to `--space-6` (4, 8, 12, 16, 24, 32 px), `--radius`, `--radius-lg`, `--radius-xl`, `--radius-pill` (dots only), `--icon-stroke` 1.75px |
| Elevation, motion, layout | `--shadow-menu`, `--shadow-dialog`, `--focus-ring`, `--motion`, `--topbar-height`, `--rail-width` |

The name of the error colour is `error` everywhere. `bad` is retired.

**Info is drawn in the accent.** Brand Book v1.0 defines Info / In-Transit as `#0076CC`, which is Trizel Blue, so `--info` is an
alias of `--trizel-blue`. The info wash (`#F0F8FF`) and border (`#B0D7F5`) are the book's own values. Text on the wash is
`--info-ink`, an alias of the darker `--trizel-blue-hover` `#0063AD` (5.8:1): the book's `#0076CC` on its own wash is 4.4:1, under the
WCAG AA minimum of 4.5:1 for small text, and the book says to preserve WCAG. That is a deliberate difference.

**Two lines.** `--border` is the light line of cards, tables and dividers. `--border-strong` (`#CBD5E1`) is the border of controls:
secondary buttons, form fields and the pending step of a timeline.

**Badges** are slightly rounded rectangles (`--radius`), as the Brand Book shows them. `--radius-pill` is for dots and live
indicators only. A badge label is drawn in capitals (`text-transform: uppercase`), so DELIVERED and IN-TRANSIT match the book, while
the stored words stay the operator's (principle 7).

### How to use them, by surface

| Surface | How |
|---|---|
| **Web app** | Tailwind semantic classes (`bg-background`, `text-muted-foreground`, `border-border`, `bg-card`). The theme is being pointed at these tokens in the Release 1.1 sweep, so a semantic class is always the right thing to write. For a status colour, use the variable: `text-[var(--ok-ink)]`, `bg-[var(--ok-wash)]`, `border-[var(--ok-border)]`. Never a raw palette class. |
| **Desks** (`domestic/packages/ui-harness`) | CSS variables from `ops/theme.css` today. 22 of its 23 tokens are identical to `tokens.json` and the 23rd (`--white`) has the same value, so the file is replaced by the shared tokens with no visual change. Add no new custom property and no colour. |
| **Emails, PDFs, generated documents, image generation** | These cannot read a CSS variable. Import the literals: `import { light } from '@kit/design-tokens/tokens'`. The package is not yet a dependency of those workspaces; adding it (and to `INTERNAL_PACKAGES` in `apps/web/next.config.mjs`) is part of the sweep. |
| **Field app** (`trizel-mobile`) | Its palette is regenerated from `tokens.json` so the two cannot drift. Until then, change a colour in both places or not at all. |

### Dark mode

The dark values are the field app's, which follow the Brand Book rule: a navy canvas (`#0B1628`), the accent lifted to
`#3B9BE8`, and dark text on the accent because white on that blue fails contrast. The status `-ink` and `-border` tokens
have **no dark value yet**, so dark mode must not ship until they do.

### Against Brand Book v1.0

Checked section by section on 25 Nov 2026. Monika compared the tokens with the book (pixel-measured from the PDF) and reported 11
decisions; Sai decided each item below on 25 Nov 2026.

| Brand Book v1.0 | This system | Status |
|---|---|---|
| Colours: Trizel Blue, the neutrals, the semantic colours | Identical values | Matches |
| Motion: 150 ms ease-out, functional only, a pulse on live data | Same | Matches |
| Fonts: Space Grotesk for headings, Inter for body and UI | Same | Matches |
| H1 2.0rem (32px), H2 1.5rem (24px), display 2.5rem (40px), metric 2.25rem (36px) | `--font-size-h1`, `-h2`, `-display`, `-metric` | Matches |
| Info / In-Transit: `#0076CC`, wash `#F0F8FF`, border `#B0D7F5` | `--info` is the accent, wash and border the book's, text `#0063AD` | Matches, except the text: **deliberate** (contrast) |
| Exception badge border `#FCA5A5` | `--error-border` `#FCA5A5` | Matches |
| Control border `#CBD5E1` | `--border-strong` | Added |
| Icon stroke 1.75px | `--icon-stroke` | Added |
| Badges are slightly rounded rectangles | `--radius` for badges, `--radius-pill` for dots only | Matches |
| Body 0.95rem (15.2px), body large 1.15rem (18.4px) | `--font-size-base` 14px, `--font-size-lg` 16px | **Deliberate difference.** The desks and tables are built on 14px and 16px, and moving to 15.2px and 18.4px would touch every screen. Revisit after Release 1.1. |
| No monospace font is named; the book shows its identifier example in Inter | Identifiers use Inter with tabular numerals | **Decided: follow the book.** `--font-mono` is Inter and `font-mono` carries `font-variant-numeric: tabular-nums` (`apps/web/styles/globals.css`). The web no longer loads JetBrains Mono. The desks and the field app still draw it until the sweep. |
| "Do not use excessive gradients or glassmorphism" | No gradients, no blur, the check fails any | **Deliberate: stricter than the book.** |
| No dark mode is defined (dark appears only for the logo, where contrast meets WCAG AAA) | Navy dark values taken from the field app | **Extension of the book.** Defined, not shipped in Release 1.1. Before it ships it needs the status inks and borders to have dark values and a Brand Book addendum. |
| "Do not introduce unapproved brand colours" | Extra tokens: hover and wash blues, the status inks and borders, the honesty bar, spacing, radius, shadows, the focus ring, layout sizes, text sizes 11, 12, 13 and 20px, and all dark values | **Approved by Sai on 25 Nov 2026 as deliberate extensions.** They add no hue: each is a tint or shade of a book colour, or a size or shape. |

## Components and patterns

One shared set; add to it before you build a one-off.

- **Badge and StatusBadge** with five tones: `neutral`, `info`, `ok`, `warn`, `error`. The status word and tone come from one map.
- **Ident**: an identifier in Inter with tabular numerals.
- **Alert** (`error`, `ok`, `info`), **Card** (head, body), **KPI tile**, **page head**, **tabs**, **empty state**, **load state**, **notice**.
- **Confirm dialog**: an irreversible action states the facts it will change.
- **App shell**: top bar (`--topbar-height`), left rail (`--rail-width`), content; **user menu**; **sign-in**.
- **Form field** (label, hint, error) and form section.
- **Live dot**, **timeline** and **journey**, the **flight board**, the **ops wall display**, the **honesty bar**.

## How it is enforced

`check-design-tokens.mjs` fails on a hex colour, a colour function with literal numbers, a named colour (`white`, `red`, `navy`, in any letter case) used as the value of `color`,
`background`, `border`, `fill`, `stroke`, a shadow and similar, or in a Tailwind arbitrary value (`text-[red]`), a Tailwind raw-palette class
(`bg-white`, `text-gray-500`, `border-blue-600/50`), a gradient, a backdrop blur, and a font family named outside the
tokens (including a `next/font/google` font outside Inter and Space Grotesk). It scans the web app
(marketing pages included), `packages/` (the UI kit and email templates) and the desks.

- **It is a ratchet to zero.** `packages/design-tokens/baseline.json` records today's violations per file and rule. A count
  that rises fails. A count that falls passes, and `--update` lowers the baseline (it never raises it). **On Thu 17 Dec 2026
  the baseline file is deleted and the check is strict everywhere.**
- **A new rule starts from today's count.** `baseline.json` lists the rules it covers. A rule the target branch's baseline does not yet list is new, so its first counts are not a raise, and from the next merge on they can only fall. Adding a rule means editing the checker, which is Sai's path, so it needs Sai's approval. `named-color` was added this way on 25 Nov 2026 with 22 existing violations in 6 files. A rule the target covers can never be dropped from the `rules` list: CI refuses it, because dropping it would switch the ratchet off.
- **If it fails,** use a token. Do not raise the baseline: CI fails a `baseline.json` that is higher than the target branch's copy. A change that lowers it is approved by Sai or Monika. If your branch is behind the target, update it from the target first, because a sweep that lowered the baseline there can make an older branch look as if it raised it.
- **A single line** can be excused with a comment `design-ok: <reason of at least 11 characters>` on the same or the previous line. Use it for a third-party mark, never to skip a token. The check lists every excused line in its output, and deleting the baseline on 17 Dec does not remove them.
- Run it locally before you push: `node packages/design-tokens/scripts/check-design-tokens.mjs`.

### Documents that follow an external form

Where a client, carrier or regulator dictates a document's layout, the tokens still apply, except to the parts the form fixes:
its field layout, its wording, and a font that can print Chinese. Each exception is listed by name, with its reason, in
`packages/design-tokens/allowlist.json`. Nothing is listed yet. The shipper's letter of instruction on the DSV Shanghai
booking form (TRZ-410, TRZ-411) is added when it is built; statutory invoice formats are listed by Monika.

## Changing a token

1. Edit `tokens.json` (Sai approves, through CODEOWNERS).
2. Run `node packages/design-tokens/scripts/build.mjs` and commit `tokens.css` and `tokens.ts` with it.
3. `pnpm --filter @kit/design-tokens test` checks the build and the check itself.

## Still to do

- The desks and the field app drop JetBrains Mono and draw identifiers in Inter with tabular numerals. In the web, screens that draw an identifier in bold, or a rate or amount in `font-mono`, move to Inter (Monika's list on #693: `shipment-detail-header`, `mbl-detail`, `container-section`, `delete-container-dialog`, `exchange-rate-summary`, `rate-card-exchange-rate-info`, `charge-markup-dialog`, `page-option3`).
- Status badges become rectangles (`--radius`) with capital labels; the desks and web badges follow in the sweep.
- Revisit the body size (15.2px) after Release 1.1.
- The web theme is pointed at the tokens, the web fonts change, and `modern-theme.css` is removed.
- The desks merge their stylesheets and three copies of `ui.tsx` onto one shared set.
- The field app's palette is generated from `tokens.json`.
- The public website pages, generated documents and emails are brought onto the system.
- The baseline file is deleted on 17 Dec 2026.

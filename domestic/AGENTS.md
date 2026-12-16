# Domestic desks: design system rules

The desks (`domestic/packages/ui-harness`) are a Vite and React 19 front end with plain CSS, next to a Node API. They are the
reference for how Trizel looks. Every screen here follows `docs/design-system/DESIGN_SYSTEM.md` (read it first), with zero
tolerance. Other conventions for this folder are in the root `CLAUDE.md` and in `domestic/docs/`.

- **Tokens.** Colours, fonts, sizes and spacing come from CSS variables. Today they are defined in `src/ops/theme.css`. 22 of its 23 tokens are identical to `packages/design-tokens/tokens.json` and the 23rd (`--white`) has the same value, so the file is replaced by the shared tokens with no visual change. Add no custom property and no colour of your own.
- **Never** write a hex, `rgb()` or `oklch()` value, a named colour (`white`, `red`), a gradient, a blur, or a font family in a stylesheet or component. Use `var(--...)`. For a translucent colour use `color-mix(in srgb, var(--token) 35%, transparent)`.
- **One accent**, `--trizel-blue`. Green, amber and red mean status only (Info is drawn in the accent). Status text and borders use `--ok-ink`, `--warn-ink`, `--error-ink` and the matching `-border` tokens.
- **Name the error tone `error`**, never `bad`.
- **Identifiers** (LR, MAWB, flight numbers) use the `Ident` component or `.mono`.
- **Components.** Do not write a fourth copy of a shared component. `ui.tsx` exists in `ops`, `fin` and `portal` and they have drifted; reuse the existing `Badge`, `StatusBadge`, `Ident` and `Alert`, and the status map in `ops/ui.tsx`, until they are merged into one shared set.
- **Check.** Run `node packages/design-tokens/scripts/check-design-tokens.mjs` before you push. It scans this folder.
- A UI pull request carries before and after screenshots.

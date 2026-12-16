/**
 * @name getRootTheme
 * @description The theme the server renders first. The website always starts in
 * light mode. A visitor's own choice (the theme toggle) is kept in the browser by
 * next-themes under the key set in root-providers.tsx and applied before paint,
 * so no cookie or deployment setting is read here.
 */
export async function getRootTheme() {
  return 'light' as const;
}

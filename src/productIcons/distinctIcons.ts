/**
 * Product icon ids that must not look the same: a state and its variant, or two actions VS Code shows side by side
 * (fork issue #108: "Open Preview to the Side" and "Open as Preview" drew one glyph in the Markdown title bar). Each
 * pair is `[base, variant]`: when a theme draws both the same, the variant gives way (its icon comes from a lower layer,
 * or VS Code draws its codicon). Only ids with a codicon of their own are listed: `star`/`star-empty` or
 * `person`/`person-filled` share one codicon, so VS Code draws them the same too.
 */
export const DISTINCT_ICONS: ReadonlyArray<readonly [base: string, variant: string]> = [
  ['open-preview', 'preview'],
  ['bell', 'bell-dot'],
  ['folder', 'folder-opened'],
  ['save', 'save-all'],
  ['pass', 'pass-filled'],
  ['filter', 'filter-filled'],
  ['pinned', 'pinned-dirty'],
  ['verified', 'verified-filled'],
  ['compass-dot', 'compass-active'],
  ['layers-dot', 'layers-active'],
  ['bracket-dot', 'bracket-error'],
  ['debug-stackframe-active', 'debug-stackframe-focused'],
  ['layout-sidebar-left', 'layout-activitybar-left'],
  ['layout-sidebar-right', 'layout-activitybar-right'],
  ['thumbsup', 'request-changes'],
];

/**
 * The definitions without the variants a theme draws like their base, so VS Code draws those with its codicon
 * @param sameGlyph whether two definitions of the theme draw the same glyph
 */
export const withoutSharedVariants = <T>(definitions: Record<string, T>, sameGlyph: (base: T, variant: T) => boolean): Record<string, T> => {
  const result = { ...definitions };
  for (const [base, variant] of DISTINCT_ICONS) {
    if (Object.hasOwn(result, base) && Object.hasOwn(result, variant) && sameGlyph(result[base], result[variant])) delete result[variant];
  }
  return result;
};

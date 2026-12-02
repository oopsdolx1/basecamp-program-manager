export const kiosk = Object.freeze({
  contentMaxWidth: 1360,
  primaryActionHeight: 68,
  standardControlHeight: 60,
  compactTouchTarget: 56,
  pageTitle: 36,
  heroTitle: 44,
  bodyText: 18,
  secondaryText: 16,
  portraitContentWidth: 920,
  portraitSpacing: 32,
} as const);

/**
 * Shared shell spacing for the operating screens (theme spacing unit = 4px, see theme/basecampTheme.ts).
 * Portrait (xs/md, primary 1080x1920) values come first; lg restores the denser landscape values.
 * Wide landscape screens use the full shell width; long text keeps its own inner max width.
 */
export const kioskLayout = Object.freeze({
  /** Page shell width cap: wide enough that 1920px screens are not centre-only. */
  shellMaxWidth: 1840,
  shellPaddingX: { xs: 2, md: 3, lg: 4 },
  shellPaddingY: { xs: 1.5, md: 2.5 },
  /** Gap between the step indicator, the toolbar and the body. */
  sectionGap: { xs: 1.5, md: 3, lg: 2 },
  /** Gap between columns inside a body. */
  columnGap: { xs: 1.5, md: 3, lg: 2 },
  cardGap: { xs: 1.25, md: 2.5, lg: 1.25 },
  panelPadding: { xs: 2, md: 4, lg: 2.5 },
  /** Right-hand summary/action panel width on landscape desktop (lg+). */
  sidePanelWidth: "clamp(320px, 26%, 440px)",
} as const);

/** Typography hierarchy for the operating screens: hierarchy over raw size. */
export const kioskText = Object.freeze({
  pageTitle: { xs: 26, md: 30, xl: 34 },
  sectionTitle: { xs: 18, md: 20 },
  primaryValue: { xs: 22, md: 24 },
  body: { xs: 16, md: 18 },
  meta: { xs: 14, md: 15 },
  helper: { xs: 14, md: 16 },
} as const);

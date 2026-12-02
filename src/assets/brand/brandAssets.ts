/**
 * Single source for BaseCamp brand assets.
 *
 * Drop the official PNG into this folder and every screen that renders <BasecampLogo /> picks it up:
 *   basecamp-logo.png        default logo (required to activate the image logo)
 *   basecamp-logo-dark.png   optional: version made for dark backgrounds (preferred by the dark UI)
 *   basecamp-logo-light.png  optional: version made for light backgrounds (preferred by print/preview)
 *
 * Files are discovered at build time, so a missing file never breaks the build: until the official logo
 * exists the header keeps the text wordmark and the other logo slots stay hidden. No placeholder art.
 */
const discovered = import.meta.glob<string>("./basecamp-logo*.png", { eager: true, query: "?url", import: "default" });

const assetUrl = (fileName: string): string | null => discovered[`./${fileName}`] ?? null;

export const brandAssets = Object.freeze({
  productName: "Program Manager",
  /** Text wordmark used while no logo image is present. */
  wordmark: "BASECAMP",
  logoAlt: "BaseCamp",
  logo: Object.freeze({
    default: assetUrl("basecamp-logo.png"),
    onDark: assetUrl("basecamp-logo-dark.png"),
    onLight: assetUrl("basecamp-logo-light.png"),
  }),
});

export type BrandSurface = "dark" | "light";

/** The logo for a surface: its dedicated variant when provided, otherwise the default logo. */
export const resolveBrandLogo = (surface: BrandSurface): string | null =>
  (surface === "light" ? brandAssets.logo.onLight : brandAssets.logo.onDark) ?? brandAssets.logo.default;

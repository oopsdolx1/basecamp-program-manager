import { Box, Typography } from "@mui/material";
import { brandAssets, resolveBrandLogo, type BrandSurface } from "../../../assets/brand/brandAssets";

export type BasecampLogoVariant = "header" | "compact" | "dialog" | "print";

interface BasecampLogoProps {
  variant?: BasecampLogoVariant;
  /** Decorative marks (repeated next to a visible title) are hidden from the accessibility tree. */
  decorative?: boolean;
}

// Height drives the size; width follows the PNG's own aspect ratio (never forced).
const logoHeight: Record<BasecampLogoVariant, number | Record<string, number>> = {
  header: { xs: 22, md: 24, xl: 28 },
  compact: { xs: 24, md: 28, xl: 32 },
  dialog: { xs: 18, md: 22 },
  print: 28,
};
const logoMaxWidth: Record<BasecampLogoVariant, number | Record<string, number>> = {
  header: { xs: 120, md: 160, xl: 190 },
  compact: { xs: 140, md: 180 },
  dialog: 140,
  print: 200,
};
const surfaceOf: Record<BasecampLogoVariant, BrandSurface> = { header: "dark", compact: "dark", dialog: "dark", print: "light" };

/**
 * The only place that renders the BaseCamp logo. With no official PNG in src/assets/brand the header shows
 * the existing text wordmark and every other variant renders nothing (no placeholder artwork).
 */
export const BasecampLogo = ({ variant = "header", decorative = variant !== "header" }: BasecampLogoProps): JSX.Element | null => {
  const source = resolveBrandLogo(surfaceOf[variant]);
  if (!source) {
    if (variant !== "header") return null;
    return <Typography component="span" data-brand-logo="wordmark" sx={{ fontSize: 16, fontWeight: 900, letterSpacing: "0.08em", lineHeight: 1, whiteSpace: "nowrap" }}>{brandAssets.wordmark}</Typography>;
  }
  return (
    <Box
      alt={decorative ? "" : brandAssets.logoAlt}
      aria-hidden={decorative ? true : undefined}
      component="img"
      data-brand-logo={variant}
      draggable={false}
      src={source}
      sx={{ display: "block", flex: "none", height: logoHeight[variant], maxWidth: logoMaxWidth[variant], objectFit: "contain", objectPosition: "left center", width: "auto" }}
    />
  );
};


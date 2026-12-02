import { Box, Stack, Typography } from "@mui/material";
import type { ReactNode } from "react";
import { kioskText } from "../../../../design-system/tokens/kiosk";
import { palette } from "../../../../theme/palette";

interface KioskSidePanelProps {
  ariaLabel: string;
  label: string;
  children?: ReactNode;
  actions?: ReactNode;
}

/**
 * Summary + primary action area shared by the Quick Print steps (presentation only).
 * Portrait kiosk first (below lg, primary 1080x1920): a bottom action bar pinned to the viewport — compact summary on
 * the left, the primary action on the right (stacked on phones).
 * Landscape (lg+) enhancement: a full-height right column, the summary scrolls and the actions stay at its bottom.
 */
export const KioskSidePanel = ({ ariaLabel, label, children, actions }: KioskSidePanelProps): JSX.Element => (
  <Box
    aria-label={ariaLabel}
    component="aside"
    data-kiosk-panel=""
    sx={{
      alignItems: { lg: "stretch", sm: "center", xs: "stretch" },
      bgcolor: palette.surfaceSection,
      border: 1,
      borderColor: "divider",
      borderRadius: `${palette.radiusMd}px`,
      borderTop: { lg: 1, xs: `2px solid ${palette.primaryGold}` },
      boxShadow: { lg: "none", xs: "0 -12px 28px rgba(0, 0, 0, 0.45)" },
      display: "flex",
      flexDirection: { lg: "column", sm: "row", xs: "column" },
      gap: { lg: 0, xs: 1.5 },
      height: { lg: "100%" },
      minHeight: 0,
      minWidth: 0,
      overflow: "hidden",
      p: { lg: 0, md: 2, xs: 1.5 },
    }}
  >
    <Box sx={{ flex: "1 1 auto", maxHeight: { lg: "none", xs: "24vh" }, minHeight: 0, minWidth: 0, overflowY: "auto", p: { lg: 2.5, xs: 0 } }}>
      <Typography sx={{ color: "text.secondary", fontSize: kioskText.meta, fontWeight: 800, letterSpacing: "0.06em", mb: { lg: 1.25, xs: 0.75 } }}>{label}</Typography>
      {children}
    </Box>
    {actions ? <Stack spacing={1} sx={{ borderColor: "divider", borderTop: { lg: 1, xs: 0 }, flex: "none", minWidth: { lg: 0, md: 420, sm: 340 }, p: { lg: 2.5, xs: 0 } }}>{actions}</Stack> : null}
  </Box>
);

import { AppBar, Box, Button, Toolbar, Typography } from "@mui/material";
import { Link as RouterLink, useLocation } from "react-router-dom";
import { routeBuilder } from "../../../app/routeBuilder";
import { routes } from "../../../app/routes";
import { kioskLayout } from "../../../design-system/tokens/kiosk";
import { palette } from "../../../theme/palette";
import { BasecampLogo } from "../../brand/BasecampLogo";

const navItems = [
  { id: "recommend-print", label: "추천 출력", to: routeBuilder.print(), matches: [routeBuilder.print(), routeBuilder.quickPrint(), routeBuilder.dashboard()] },
  { id: "workout-history", label: "이전 운동기록", to: routeBuilder.workoutSessions(), matches: [routes.workoutSessions, routes.workoutSessionDetail, routes.printHistory] },
  { id: "home", label: "처음으로", to: routeBuilder.print(), matches: [] },
];

export const AppHeader = (): JSX.Element => {
  const location = useLocation();

  return (
    <AppBar
      position="sticky"
      sx={{
        bgcolor: "rgba(17, 17, 17, 0.94)",
        borderBottom: `1px solid ${palette.borderStrong}`,
        color: "text.primary",
        flex: "none",
        zIndex: 50,
      }}
    >
      <Toolbar sx={{ gap: 2, height: { lg: 52, md: 64, xs: 52 }, maxWidth: kioskLayout.shellMaxWidth, minHeight: "0 !important", mx: "auto", px: kioskLayout.shellPaddingX, width: "100%" }}>
        <Box sx={{ alignItems: "center", display: "flex", gap: 1.25, minWidth: 0, userSelect: "none" }}>
          <BasecampLogo variant="header" />
          <Typography color="text.secondary" fontSize={11} fontWeight={700} letterSpacing="0.12em" sx={{ display: { sm: "block", xs: "none" }, lineHeight: 1, whiteSpace: "nowrap" }}>PROGRAM MANAGER</Typography>
        </Box>

        <Box sx={{ flexGrow: 1 }} />

        <Box sx={{ display: "flex", gap: { sm: 1, xs: 0.5 } }}>
          {navItems.map((item) => {
            const active = item.matches.some(
              (match) => location.pathname === match || location.pathname.startsWith(`${match}/`),
            );
            return (
              <Button
                component={RouterLink}
                reloadDocument={item.label === "처음으로"}
                key={`${item.id}-${item.to}`}
                size="small"
                to={item.to}
                variant={active ? "contained" : "text"}
                sx={{
                  bgcolor: "transparent",
                  borderBottom: active ? `2px solid ${palette.primaryGold}` : "2px solid transparent",
                  borderRadius: 0,
                  color: active ? "text.primary" : "text.secondary",
                  fontSize: { sm: 13, xs: 12 },
                  minHeight: { lg: 52, md: 64, xs: 52 },
                  minWidth: { sm: 76, xs: 58 },
                  px: { sm: 1.25, xs: 0.75 },
                  "&:hover": {
                    bgcolor: "transparent",
                    color: "text.primary",
                  },
                }}
              >
                {item.label}
              </Button>
            );
          })}
        </Box>
      </Toolbar>
    </AppBar>
  );
};

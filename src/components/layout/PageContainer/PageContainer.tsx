import { Container } from "@mui/material";
import type { PropsWithChildren } from "react";
import { kioskLayout } from "../../../design-system/tokens/kiosk";

export const PageContainer = ({ children }: PropsWithChildren): JSX.Element => (
  <Container maxWidth={false} sx={{ boxSizing: "border-box", display: "flex", flex: 1, flexDirection: "column", marginInline: "auto", maxWidth: kioskLayout.shellMaxWidth, minHeight: 0, px: kioskLayout.shellPaddingX, py: kioskLayout.shellPaddingY, width: "100%" }}>
    {children}
  </Container>
);

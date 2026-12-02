import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Typography } from "@mui/material";
import { createRecommendationBuilderHistory, type RecommendedProgram } from "../printing/services/recommendationBuilderService";
import { createRecommendationCardExercises, formatRecommendationSets } from "../printing/services/recommendationCardPresentationService";
import { BasecampLogo } from "../../components/brand/BasecampLogo";
import { kioskText } from "../../design-system/tokens/kiosk";
import { palette } from "../../theme/palette";

interface Props { open: boolean; program: RecommendedProgram | null; onUse: (program: RecommendedProgram) => void; onDecline: () => void; }
// Portrait kiosk (primary) gets the largest touch targets; landscape (lg+) is slightly tighter for the shorter screen.
const touchButton = { borderRadius: 3, flex: 1, fontSize: { md: 24, xs: 20 }, fontWeight: 800, m: "0 !important", minHeight: { lg: 80, md: 92, xs: 68 } };
const gutterX = { md: 4, xs: 2.5 };

export const TrainerRecommendationDialog = ({ open, program, onUse, onDecline }: Props): JSX.Element => {
  const exercises = program ? createRecommendationCardExercises(createRecommendationBuilderHistory(program).present.exercises) : [];
  const totalSets = exercises.reduce((sum, exercise) => sum + exercise.plannedSets, 0);
  return <Dialog aria-describedby="trainer-recommendation-message" aria-labelledby="trainer-recommendation-title" disableEscapeKeyDown fullWidth maxWidth={false} open={open && Boolean(program)} scroll="paper" PaperProps={{ sx: { bgcolor: palette.surface, backgroundImage: "none", border: 2, borderColor: "primary.main", borderRadius: 4, m: { md: 4, xs: 1.5 }, maxHeight: { md: "calc(100% - 64px)", xs: "calc(100% - 24px)" }, maxWidth: 1120, width: { md: "calc(100% - 64px)", xs: "calc(100% - 24px)" } } }}>
    <Box sx={{ flex: "none", pb: { md: 3, xs: 2 }, pt: { md: 4, xs: 2.5 }, px: gutterX }}>
      <Stack alignItems="center" direction="row" spacing={1.25}><BasecampLogo variant="dialog" /><DialogTitle id="trainer-recommendation-title" sx={{ color: "primary.main", fontSize: { md: 20, xs: 17 }, fontWeight: 900, letterSpacing: "0.02em", p: 0 }}>트레이너 추천 프로그램</DialogTitle></Stack>
      {program ? <Typography component="p" sx={{ fontSize: { lg: 36, md: 38, xs: 26 }, fontWeight: 900, letterSpacing: "-0.01em", lineHeight: 1.2, mt: 1.5, overflowWrap: "anywhere" }}>{program.name}</Typography> : null}
      <Stack alignItems={{ sm: "baseline" }} columnGap={2} direction={{ sm: "row", xs: "column" }} flexWrap="wrap" rowGap={0.5} sx={{ mt: 1 }}>
        <Typography color="text.secondary" id="trainer-recommendation-message" sx={{ fontSize: { md: 20, xs: 17 } }}>트레이너가 준비한 프로그램입니다. 이 구성으로 진행하시겠습니까?</Typography>
        {program ? <Typography aria-hidden="true" color="text.secondary" sx={{ fontSize: kioskText.body, fontWeight: 800, whiteSpace: "nowrap" }}>{exercises.length}개 운동 · {totalSets}세트</Typography> : null}
      </Stack>
    </Box>
    <DialogContent dividers sx={{ borderColor: palette.borderAccent, px: gutterX, py: 0.5 }}><Stack aria-label="추천 운동 목록" component="ol" sx={{ listStyle: "none", m: 0, p: 0 }}>{exercises.map((exercise, index) => { const memo = program?.exercises.find((item) => item.order === exercise.order)?.memo; return <Box component="li" key={exercise.id} sx={{ alignItems: "baseline", borderColor: "divider", borderTop: index ? 1 : 0, display: "grid", gap: { md: 2, xs: 1.5 }, gridTemplateColumns: "auto minmax(0, 1fr) auto", py: { lg: 1.25, md: 1.75, xs: 1 } }}><Typography color="primary.main" fontWeight={900} sx={{ fontSize: kioskText.body, minWidth: 28 }}>{String(exercise.order).padStart(2, "0")}</Typography><Box sx={{ minWidth: 0 }}><Typography fontWeight={800} sx={{ fontSize: { lg: 20, md: 22, xs: 18 }, overflowWrap: "anywhere" }}>{exercise.name}</Typography>{memo ? <Typography color="text.secondary" sx={{ fontSize: { lg: 15, md: 16, xs: 14 }, lineHeight: 1.45, mt: 0.25 }}>{memo}</Typography> : null}</Box><Typography fontWeight={800} sx={{ fontSize: kioskText.body, whiteSpace: "nowrap" }}>{formatRecommendationSets(exercise)}</Typography></Box>; })}</Stack></DialogContent>
    <DialogActions sx={{ flexDirection: { sm: "row", xs: "column-reverse" }, gap: { md: 2, xs: 1.5 }, px: gutterX, py: { md: 3, xs: 2.5 } }}><Button color="inherit" fullWidth onClick={onDecline} sx={touchButton} variant="outlined">다른 운동 선택</Button>{program ? <Button fullWidth onClick={() => onUse(program)} sx={touchButton} variant="contained">추천 프로그램으로 진행</Button> : null}</DialogActions>
  </Dialog>;
};

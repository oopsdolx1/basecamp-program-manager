import AddIcon from "@mui/icons-material/Add";
import AccessibilityNewIcon from "@mui/icons-material/AccessibilityNew";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import Battery20Icon from "@mui/icons-material/Battery20";
import Battery60Icon from "@mui/icons-material/Battery60";
import BatteryFullIcon from "@mui/icons-material/BatteryFull";
import BedtimeIcon from "@mui/icons-material/Bedtime";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import FitnessCenterIcon from "@mui/icons-material/FitnessCenter";
import PrintIcon from "@mui/icons-material/Print";
import HistoryIcon from "@mui/icons-material/History";
import HotelIcon from "@mui/icons-material/Hotel";
import LocalBarIcon from "@mui/icons-material/LocalBar";
import NoDrinksIcon from "@mui/icons-material/NoDrinks";
import TrendingDownIcon from "@mui/icons-material/TrendingDown";
import TrendingFlatIcon from "@mui/icons-material/TrendingFlat";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import WarningAmberIcon from "@mui/icons-material/WarningAmber";
import { Alert, Box, Button, Card, CardActionArea, CardContent, Chip, CircularProgress, Collapse, Dialog, DialogActions, DialogContent, DialogTitle, Grid, LinearProgress, Stack, Typography } from "@mui/material";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { routeBuilder } from "../../../../app/routeBuilder";
import { EmptyState } from "../../../../components/common/EmptyState";
import { ErrorState } from "../../../../components/common/ErrorState";
import { LoadingState } from "../../../../components/common/LoadingState";
import { SearchField } from "../../../../components/common/SearchField";
import type { AppId } from "../../../../types/brandedIds";
import { useExerciseCatalog } from "../../../exercise-catalog";
import { toCatalogOptions } from "../../../exercise-catalog/services/exerciseCatalogService";
import { ExercisePicker } from "../../../programs/components/ExercisePicker/ExercisePicker";
import type { MemberSelectionItem } from "../../../members";
import { getKoreanInitial, KOREAN_INITIALS, type MemberInitialFilter } from "../../../members/utils/koreanInitial";
import { getCategoryLabel, getDifficultyLabel } from "../../../programs/config/programOptions";
import { usePrograms } from "../../../programs/hooks/usePrograms";
import { hydrateProgramExerciseKnowledge, resolveProgramExerciseKnowledge } from "../../../../shared-knowledge/resolveProgramExercises";
import { sanitizeProgramForm, validateProgramForm } from "../../../programs/services/programService";
import type { Program, ProgramCategory, ProgramFormValues } from "../../../programs/types/program.types";
import type { MemberProvider } from "../../providers/memberProvider";
import type { RecommendationProvider } from "../../providers/recommendationProvider";
import type { WorkoutHistoryRecord } from "../../providers/workoutHistoryProvider";
import { analyzeMemberIntelligence } from "../../services/memberIntelligenceService";
import { analyzePeriodization } from "../../services/periodizationEngine";
import { buildRecommendationReason, recommendProgram } from "../../services/conditionRecommendationService";
import { buildRecommendationSummary } from "../../services/recommendationSummaryService";
import { savePrintSnapshot } from "../../services/printSnapshotSession";
import { createRecommendationBuilderHistory, isRecommendationEdited, type RecommendedProgram } from "../../services/recommendationBuilderService";
import { getDefaultKioskRecommendationClient } from "../../../kiosk-recommendations/kioskFirebaseIdentity";
import { useKioskRecommendation } from "../../../kiosk-recommendations/useKioskRecommendation";
import { getDefaultKioskMemberSessionRuntime } from "../../../kiosk-session/defaultKioskMemberSession";
import { useKioskSessionScope } from "../../../kiosk-session/kioskSessionScope";
import { kioskMemberListErrorMessage } from "../../../kiosk-session/kioskErrorMessages";
import { requestKioskDeviceRecovery, useKioskDeviceRecoveryEpoch } from "../../../kiosk-session/useKioskDeviceRecovery";
import { TrainerRecommendationDialog } from "../../../kiosk-recommendations/TrainerRecommendationDialog";
import { decideTrainerPrompt, trainerPromptMemory } from "../../../kiosk-recommendations/trainerRecommendationPrompt";
import { createMergedSnapshotBuilderHistory, createSnapshotBuilderHistory, createSnapshotBuilderState, snapshotBuilderService, type SnapshotBuilderExercise, type SnapshotBuilderHistory } from "../../services/snapshotBuilderService";
import { createManualWorkoutBuilderHistory } from "../../services/manualWorkoutBuilderService";
import type { AlcoholStatus, ConditionInput, ConditionStatus, FatigueArea, MemberIntelligenceMetadata, MemberIntelligenceSummary, PeriodizationSummary, RecommendationResult, RecommendationTrace, RecentWorkoutSummary, SleepQuality, TargetFatigue, WorkoutTarget } from "../../types/condition.types";
import { palette } from "../../../../theme/palette";
import { createWorkoutSession } from "../../../workout-sessions/services/workoutSessionService";
import { mapSessionPrescriptionExercises } from "../../../workout-sessions/services/sessionPrescriptionMapper";
import { kiosk, KioskMemberKeyboard, kioskLayout, kioskText } from "../../../../design-system";
import { BasecampLogo } from "../../../../components/brand/BasecampLogo";
import { KioskSidePanel } from "./KioskSidePanel";
import { SnapshotExerciseBuilderRow } from "../SnapshotExerciseBuilderRow/SnapshotExerciseBuilderRow";
import { addExerciseBatch, buildExerciseAddCandidates } from "../../services/exerciseAddCandidateService";
import { filterQuickPrintMembers } from "../../services/memberSelectionFilterService";
import { getSingleTargetRecommendationAlternatives } from "../../services/singleTargetRecommendationSelectionService";
import { toggleWorkoutTarget } from "../../services/workoutTargetSelectionService";
import { createRecommendationCardExercises, formatRecommendationSets, programPlannedSetTotal, programPrescriptionSets } from "../../services/recommendationCardPresentationService";

type PrintStep = 1 | 2 | 3 | 4 | 5;
type IntelligenceStatus = "idle" | "loading" | "ready" | "error";
type MemberLoadStatus = "loading" | "ready" | "error";
type TargetRecommendationGroup = { target: WorkoutTarget; recommendation: RecommendationResult; rankedPrograms: Program[]; selectedProgramId: string };

interface QuickPrintFlowProps {
  appId: AppId;
  memberProvider: MemberProvider;
  recommendationProvider: RecommendationProvider;
}

const stepLabels = ["회원 선택", "컨디션 확인", "프로그램 추천", "운동 구성", "출력"];
const kioskInitialDebugEnabled = (): boolean => {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("kioskDebug") === "1"
      || window.localStorage.getItem("basecamp:kiosk-debug") === "1";
  } catch {
    return false;
  }
};
const maskMemberId = (memberId: string): string => `***${memberId.slice(-4)}`;
const maskMemberName = (displayName: string): string => `${displayName.trim().slice(0, 1) || "?"}**`;
const firstCodePoint = (displayName: string): string | null => {
  const first = displayName.codePointAt(0);
  return first === undefined ? null : `U+${first.toString(16).toUpperCase().padStart(4, "0")}`;
};
const welcomeCopyOptions = [
  { headline: "오늘도 시작해볼까요?", subtitle: "컨디션에 맞는 오늘의 운동을 바로 추천해드릴게요." },
  { headline: "오늘의 운동을 준비했어요.", subtitle: "간단한 선택만으로 오늘의 운동을 확인할 수 있습니다." },
  { headline: "지금 몸 상태에 맞는 운동을 찾아보세요.", subtitle: "오늘 상태에 맞는 프로그램을 빠르게 추천해드립니다." },
  { headline: "오늘의 루틴을 확인해볼까요?", subtitle: "필요한 운동을 확인하고 바로 출력해보세요." },
  { headline: "내 몸에 맞는 운동으로 시작해보세요.", subtitle: "컨디션에 맞는 오늘의 운동을 바로 추천해드릴게요." },
] as const;
const MinimalFitnessMark = ({ size = 48 }: { size?: number }): JSX.Element => <Box aria-hidden="true" component="svg" viewBox="0 0 64 64" sx={{ display: "block", height: size, width: size }}>
  <path d="M8 25v14M14 21v22M50 21v22M56 25v14M14 32h36" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="5" />
</Box>;
const KioskWelcomeScreen = ({
  headline,
  subtitle,
  onHistory,
  onStart,
}: {
  headline: string;
  subtitle: string;
  onHistory: () => void;
  onStart: () => void;
}): JSX.Element => <Box sx={{ alignItems: "center", background: "radial-gradient(ellipse 42% 36% at 0% 0%, rgba(196, 157, 57, 0.035), transparent 72%), radial-gradient(ellipse 40% 32% at 100% 100%, rgba(196, 157, 57, 0.035), transparent 72%), #050505", display: "flex", flexDirection: "column", height: "100%", justifyContent: "center", minHeight: 0, overflow: "hidden", position: "relative", px: { md: 6, xs: 2 }, py: { md: 5, xs: 3 }, width: "100%" }}>
  <Box aria-hidden="true" sx={{ border: "1px solid rgba(196, 157, 57, 0.32)", borderRadius: "50%", height: { md: 760, xs: 500 }, left: { md: -390, xs: -280 }, pointerEvents: "none", position: "absolute", top: { md: -430, xs: -290 }, width: { md: 760, xs: 500 } }} />
  <Box aria-hidden="true" sx={{ border: "1px solid rgba(196, 157, 57, 0.28)", borderRadius: "50%", bottom: { md: -430, xs: -300 }, height: { md: 800, xs: 540 }, pointerEvents: "none", position: "absolute", right: { md: -430, xs: -300 }, width: { md: 800, xs: 540 } }} />
  <Stack alignItems="center" justifyContent="center" spacing={{ md: 4, xs: 2.5 }} sx={{ maxWidth: 680, position: "relative", textAlign: "center", width: "100%", zIndex: 1 }}>
    <Stack alignItems="center" spacing={{ md: 1.75, xs: 1.25 }}><Box sx={{ alignItems: "center", bgcolor: "rgba(196, 157, 57, 0.035)", border: 1, borderColor: "primary.main", borderRadius: "50%", boxShadow: "0 4px 12px rgba(196, 157, 57, 0.07)", color: "primary.main", display: "flex", height: { md: 104, xs: 78 }, justifyContent: "center", width: { md: 104, xs: 78 } }}><MinimalFitnessMark size={48} /></Box><Typography color="primary.main" sx={{ fontSize: { md: 16, xs: 12 }, fontWeight: 900, letterSpacing: "0.2em" }}>BASECAMP PROGRAM STATION</Typography></Stack>
    <Box sx={{ width: "100%" }}><Box sx={{ alignItems: "center", display: "flex", height: { md: 132, xs: 86 }, justifyContent: "center", width: "100%" }}><Typography sx={{ WebkitBoxOrient: "vertical", WebkitLineClamp: 2, display: "-webkit-box", fontSize: { md: 54, xs: 30 }, fontWeight: 900, letterSpacing: "-0.05em", lineHeight: 1.15, maxWidth: "100%", overflow: "hidden", overflowWrap: "normal", textAlign: "center", whiteSpace: "normal", wordBreak: "keep-all" }}>{headline}</Typography></Box><Box sx={{ alignItems: "center", display: "flex", justifyContent: "center", minHeight: { md: 74, xs: 56 }, mt: { md: 2, xs: 1.25 } }}><Typography color="text.secondary" sx={{ fontSize: { md: 24, xs: 18 }, fontWeight: 600, lineHeight: 1.55 }}>{subtitle}</Typography></Box></Box>
    <Stack spacing={{ md: 3, xs: 1.75 }} sx={{ maxWidth: 620, width: "100%" }}><CardActionArea aria-label="프로그램 시작" onClick={onStart} sx={{ background: "linear-gradient(135deg, #F2D56B 0%, #DDB84A 100%)", borderRadius: "26px", boxShadow: "0 12px 30px rgba(196, 157, 57, 0.2)", color: "#17130a", minHeight: { md: 120, xs: 100 }, px: { md: 4, xs: 3 }, textAlign: "center", "&:hover": { background: "linear-gradient(135deg, #f7df82 0%, #e5c35c 100%)", boxShadow: "0 15px 34px rgba(196, 157, 57, 0.26)" }, "&:focus-visible": { outline: `3px solid ${palette.primaryGoldGlowStrong}`, outlineOffset: 5 } }}><Stack alignItems="center" direction="row" justifyContent="center" spacing={1.25}><Typography sx={{ fontSize: { md: 32, xs: 25 }, fontWeight: 800, lineHeight: 1.15 }}>프로그램 시작</Typography><ArrowForwardIcon aria-hidden="true" sx={{ flex: "0 0 auto", fontSize: { md: 30, xs: 24 } }} /></Stack></CardActionArea><CardActionArea aria-label="이전 운동 기록 보기" onClick={onHistory} sx={{ border: 1, borderColor: "rgba(196, 157, 57, 0.56)", borderRadius: "22px", color: "text.primary", minHeight: { md: 78, xs: 68 }, px: { md: 3, xs: 2 }, "&:hover": { bgcolor: "rgba(196, 157, 57, 0.06)", borderColor: "primary.main" }, "&:focus-visible": { outline: `3px solid ${palette.primaryGoldGlowStrong}`, outlineOffset: 3 } }}><Stack alignItems="center" direction="row" justifyContent="center" spacing={1}><HistoryIcon color="primary" sx={{ fontSize: { md: 24, xs: 21 } }} /><Typography sx={{ fontSize: { md: 22, xs: 18 }, fontWeight: 700 }}>이전 운동 기록 보기</Typography><ArrowForwardIcon color="primary" sx={{ fontSize: { md: 20, xs: 18 } }} /></Stack></CardActionArea></Stack>
  </Stack>
</Box>;
const ConditionChoiceLabel = ({ icon, label, selected }: { icon?: ReactNode; label: string; selected: boolean }): JSX.Element => <Stack alignItems="center" direction="row" justifyContent="center" spacing={1.25} sx={{ width: "100%" }}>{icon ? <Box sx={{ color: selected ? "inherit" : "primary.main", display: "flex", "& .MuiSvgIcon-root": { fontSize: { md: 36, xs: 30 } } }}>{icon}</Box> : null}<Typography component="span" sx={{ fontSize: { md: 24, xs: 20 }, fontWeight: 800 }}>{label}</Typography><Box sx={{ display: "flex", height: { md: 24, xs: 20 }, width: { md: 24, xs: 20 } }}><CheckCircleIcon sx={{ fontSize: { md: 24, xs: 20 }, opacity: selected ? 1 : 0 }} /></Box></Stack>;
const ConditionGroupTitle = ({ complete, number, title }: { complete: boolean; number: number; title: string }): JSX.Element => <Stack alignItems="center" direction="row" spacing={1.25}><Box sx={{ alignItems: "center", bgcolor: complete ? "primary.main" : "transparent", border: 1, borderColor: complete ? "primary.main" : "divider", borderRadius: "50%", color: complete ? "primary.contrastText" : "text.secondary", display: "flex", fontSize: 16, fontWeight: 900, height: 30, justifyContent: "center", width: 30 }}>{complete ? <CheckCircleIcon sx={{ fontSize: 20 }} /> : number}</Box><Typography sx={{ fontSize: kioskText.sectionTitle, fontWeight: 900 }}>{title}</Typography></Stack>;
const conditionOptions: Array<{ value: ConditionStatus; label: string; icon: string; description: string }> = [
  { value: "GOOD", label: "좋음", icon: "😊", description: "최상의 컨디션입니다." },
  { value: "NORMAL", label: "보통", icon: "🙂", description: "평소와 비슷합니다." },
  { value: "BAD", label: "피로", icon: "☹️", description: "회복이 필요한 상태입니다." },
];
const sleepOptions: Array<{ value: SleepQuality; label: string; icon: string; description: string }> = [
  { value: "ENOUGH", label: "충분함", icon: "🌙", description: "7시간 이상" },
  { value: "NORMAL", label: "보통", icon: "🛏️", description: "5~7시간" },
  { value: "LACK", label: "부족함", icon: "😴", description: "5시간 미만" },
];
const alcoholOptions: Array<{ value: AlcoholStatus; label: string; icon: string }> = [
  { value: "NO", label: "없음", icon: "🚫" },
  { value: "YES", label: "있음", icon: "🍷" },
];
const fatigueOptions: Array<{ value: FatigueArea; label: string }> = [
  { value: "CHEST", label: "가슴" },
  { value: "BACK", label: "등" },
  { value: "SHOULDER", label: "어깨" },
  { value: "ARMS", label: "팔" },
  { value: "LOWER_BODY", label: "하체" },
];
const targetFatigueOptions: Array<{ value: TargetFatigue; label: string; description: string; stress: number }> = [
  { value: "LOW", label: "낮음", description: "운동하기 편안한 상태", stress: 1 },
  { value: "NORMAL", label: "보통", description: "평균적인 피로 상태", stress: 3 },
  { value: "HIGH", label: "높음", description: "강도 조절이 필요한 상태", stress: 5 },
];
const defaultCondition: ConditionInput = { condition: null, sleep: null, workoutTarget: null, workoutTargets: [], targetFatigue: null, fatigueAreas: [], fatigueTargets: [], stress: 3, alcohol: null };
// The workflow steps deliberately use different readable widths. Keep those widths,
// but center every bounded step within the full PageContainer on desktop.
const centeredWorkflowSx = (maxWidth: number) => ({ marginInline: "auto", maxWidth, width: "100%" });
// Steps 1-3: header/toolbar on top, a body row that takes the remaining height; lists scroll inside the body.
const stepFrameSx = { display: "flex", flex: "1 1 auto", flexDirection: "column", gap: kioskLayout.sectionGap, minHeight: 0, width: "100%" } as const;
// Body grid, portrait first (primary device: 1080x1920 kiosk): the content row takes the long height and scrolls,
// the action bar is pinned to the bottom of the viewport. Landscape (lg+) adds a right-hand summary/action column.
const stepBodyGridSx = { display: "grid", flex: "1 1 auto", gap: kioskLayout.columnGap, gridTemplateRows: { lg: "minmax(0, 1fr)", xs: "minmax(0, 1fr) auto" }, minHeight: 0 } as const;
// Portrait touch sizes are the base; landscape (lg+) tightens them to fit the shorter screen.
const portraitPrimaryActionSx = { fontSize: { lg: 22, md: 24, xs: 20 }, lineHeight: 1.25, minHeight: { lg: 84, md: 92, xs: 72 }, px: 2 } as const;
const pageTitleSx = { fontSize: kioskText.pageTitle, fontWeight: 900, letterSpacing: "-0.01em", lineHeight: 1.15 } as const;
const largeChoiceCardSx = (active: boolean) => ({
  bgcolor: active ? palette.selectedFill : palette.surfaceInteractive,
  border: 1,
  borderColor: active ? "primary.main" : "divider",
  borderRadius: `${palette.radiusMd}px`,
  boxShadow: active ? `inset 0 0 0 1px ${palette.primaryGold}` : "none",
  color: active ? palette.selectedLabel : "text.primary",
  ...(active ? { "& .MuiSvgIcon-root": { color: palette.primaryGold }, "& span.MuiTypography-root": { color: palette.selectedDescription } } : {}),
  height: "100%",
  minHeight: { lg: 96, md: 164, xl: 112, xs: 96 },
  p: { lg: 1.5, md: 3, xl: 2, xs: 1.5 },
  position: "relative",
  textAlign: "left",
  transition: "border-color 150ms ease, background-color 150ms ease, box-shadow 150ms ease, transform 150ms ease",
  "&:hover": { borderColor: "primary.main", transform: "translateY(-1px)", ...(active ? { bgcolor: palette.selectedFill } : {}) },
  "&:focus-visible": { outline: `3px solid ${palette.primaryGoldGlowStrong}`, outlineOffset: 3 },
  "& > .MuiStack-root > .MuiSvgIcon-root": { bottom: 14, opacity: active ? 1 : 0, pointerEvents: "none", position: "absolute", right: 14 },
});
const MuscleSilhouette = ({ area, active, large = false }: { area: FatigueArea | "NONE"; active: boolean; large?: boolean }): JSX.Element => {
  const base = active ? palette.primaryGoldBorder : palette.borderStrong;
  const highlight = active ? palette.primaryGold : palette.primaryGoldHover;
  const muted = palette.surfaceRaised;
  return <Box aria-hidden="true" component="svg" viewBox="0 0 80 96" sx={{ height: large ? 132 : 80, width: large ? 110 : 68 }}>
    <circle cx="40" cy="11" fill={muted} stroke={base} strokeWidth="2" r="8" />
    <path d="M29 22 Q40 17 51 22 L56 54 Q49 61 40 61 Q31 61 24 54 Z" fill={area === "CHEST" || area === "BACK" ? highlight : muted} opacity={area === "BACK" ? 0.72 : 1} stroke={base} strokeWidth="2" />
    <path d="M28 25 L17 32 L11 57 L19 60 L28 40" fill={area === "ARMS" ? highlight : muted} stroke={base} strokeWidth="2" />
    <path d="M52 25 L63 32 L69 57 L61 60 L52 40" fill={area === "ARMS" ? highlight : muted} stroke={base} strokeWidth="2" />
    <path d="M31 59 L25 89 L36 89 L41 63" fill={area === "LOWER_BODY" ? highlight : muted} stroke={base} strokeWidth="2" />
    <path d="M49 59 L55 89 L44 89 L39 63" fill={area === "LOWER_BODY" ? highlight : muted} stroke={base} strokeWidth="2" />
    {area === "CHEST" ? <path d="M30 29 Q40 24 50 29 L49 40 Q40 44 31 40 Z" fill={palette.primaryGoldDark} opacity="0.72" /> : null}
    {area === "BACK" ? <path d="M30 26 L40 32 L50 26 L49 48 L40 54 L31 48 Z" fill={palette.primaryGoldDark} opacity="0.7" /> : null}
    {area === "SHOULDER" ? <><circle cx="25" cy="29" fill={highlight} r="6" /><circle cx="55" cy="29" fill={highlight} r="6" /></> : null}
  </Box>;
};
const ConditionBodyMap = ({ areas, onSelect }: { areas: FatigueArea[]; onSelect: (area: FatigueArea) => void }): JSX.Element => {
  const selected = (area: FatigueArea) => areas.includes(area);
  const fill = (area: FatigueArea) => selected(area) ? palette.primaryGold : palette.surfaceRaised;
  return <Box aria-label={areas.length > 0 ? `선택한 운동 부위: ${areas.map((area) => fatigueOptions.find((item) => item.value === area)?.label).join(", ")}` : "선택한 운동 부위 없음"} component="svg" role="img" viewBox="0 0 180 260" sx={{ filter: areas.length > 0 ? `drop-shadow(0 0 12px ${palette.primaryGoldGlowStrong})` : "none", height: { lg: "100%", md: 312, xs: 220 }, inset: { lg: 0 }, m: { lg: "auto" }, maxHeight: 390, position: { lg: "absolute" }, width: { lg: "100%", xs: "auto" } }}>
    <circle cx="90" cy="25" fill={palette.surfaceRaised} stroke={palette.borderStrong} strokeWidth="3" r="18" />
    <path d="M58 55 Q90 42 122 55 L129 137 Q111 154 90 154 Q69 154 51 137 Z" fill={selected("CHEST") || selected("BACK") ? palette.primaryGoldMuted : palette.surfaceRaised} stroke={palette.borderStrong} strokeWidth="3" />
    <path d="M58 59 L36 72 L19 142 L37 148 L58 92" fill={fill("ARMS")} stroke={palette.borderStrong} strokeWidth="3" />
    <path d="M122 59 L144 72 L161 142 L143 148 L122 92" fill={fill("ARMS")} stroke={palette.borderStrong} strokeWidth="3" />
    <circle cx="53" cy="66" fill={fill("SHOULDER")} r="14" /><circle cx="127" cy="66" fill={fill("SHOULDER")} r="14" />
    <path d="M65 151 L52 239 L79 239 L91 160" fill={fill("LOWER_BODY")} stroke={palette.borderStrong} strokeWidth="3" />
    <path d="M115 151 L128 239 L101 239 L89 160" fill={fill("LOWER_BODY")} stroke={palette.borderStrong} strokeWidth="3" />
    {selected("CHEST") ? <path d="M62 72 Q90 57 118 72 L114 103 Q90 114 66 103 Z" fill={palette.primaryGold} opacity="0.9" /> : null}
    {selected("BACK") ? <path d="M62 62 L90 78 L118 62 L114 126 L90 143 L66 126 Z" fill={palette.primaryGold} opacity="0.76" /> : null}
    <path aria-label="가슴 선택" d="M62 70 Q90 55 118 70 L114 101 Q90 112 66 101 Z" fill="transparent" onClick={() => onSelect("CHEST")} role="button" style={{ cursor: "pointer" }} />
    <path aria-label="등 선택" d="M66 104 L114 104 L112 139 Q90 153 68 139 Z" fill="transparent" onClick={() => onSelect("BACK")} role="button" style={{ cursor: "pointer" }} />
    <path aria-label="어깨 선택" d="M36 51 H144 V82 H36 Z" fill="transparent" onClick={() => onSelect("SHOULDER")} role="button" style={{ cursor: "pointer" }} />
    <path aria-label="팔 선택" d="M14 72 H45 V150 H14 Z M135 72 H166 V150 H135 Z" fill="transparent" onClick={() => onSelect("ARMS")} role="button" style={{ cursor: "pointer" }} />
    <path aria-label="하체 선택" d="M48 148 H132 V246 H48 Z" fill="transparent" onClick={() => onSelect("LOWER_BODY")} role="button" style={{ cursor: "pointer" }} />
  </Box>;
};
const categoryMap = { CHEST: "CHEST", BACK: "BACK", SHOULDER: "SHOULDER", ARMS: "ARMS", LOWER_BODY: "LOWER_BODY" } as const;
const categoryToBodyArea = (category: ProgramCategory): FatigueArea | "NONE" => categoryMap[category as keyof typeof categoryMap] ?? "NONE";
const buildDisplayRecommendationSummary = (program: Program | null, input: ConditionInput, recent: RecentWorkoutSummary | null): string => {
  if (!program) return "선택한 회원 상태에 맞는 프로그램입니다.";
  const target = getCategoryLabel(program.category);
  const conditionLabel = conditionOptions.find((item) => item.value === input.condition)?.label ?? "현재";
  if (!recent?.category) return `오늘 컨디션(${conditionLabel})과 선택한 운동 부위와 피로도를 고려해 ${target} 중심 프로그램을 추천했습니다.`;
  const recentTarget = getCategoryLabel(recent.category);
  return recent.category === program.category
    ? `최근 ${recentTarget} 운동의 연속성과 오늘 컨디션(${conditionLabel})을 고려한 프로그램입니다.`
    : `최근 ${recentTarget} 운동과 주요 부위 중복을 낮추고 오늘 컨디션(${conditionLabel})에 맞춘 ${target} 중심 프로그램입니다.`;
};
const infoCardSx = {
  bgcolor: palette.surfaceSection,
  border: 1,
  borderColor: "divider",
  borderRadius: `${palette.radiusMd}px`,
  boxShadow: palette.shadowCard,
  height: "100%",
};
const formatDaysAgo = (daysAgo: number | null): string => (daysAgo === null ? "운동 기록 없음" : daysAgo === 0 ? "오늘" : daysAgo === 1 ? "1일 전" : `${daysAgo}일 전`);
const formatRatio = (value: number): string => `${Math.round(value * 100)}%`;
const scoreColor = (value: number, goodHigh: boolean): "success" | "warning" | "error" => goodHigh ? (value >= 70 ? "success" : value >= 40 ? "warning" : "error") : (value >= 70 ? "error" : value >= 40 ? "warning" : "success");
const recoveryTrendLabel = (trend: PeriodizationSummary["recoveryTrend"]): string => trend === "UP" ? "Improving" : trend === "DOWN" ? "Down" : "Stable";
const modeLabel = (mode: PeriodizationSummary["recommendedMode"]): string => ({ NORMAL: "Normal", VARIATION: "Variation", RECOVERY: "Recovery", DELOAD: "Deload", RESTART: "Restart" })[mode];

const parseExerciseMemo = (memo: string): Pick<SnapshotBuilderExercise, "memo" | "reps" | "weight" | "restSeconds"> => {
  const segments = memo.split("|").map((segment) => segment.trim()).filter(Boolean);
  let reps = "";
  let weight = "0";
  let restSeconds = 60;
  const notes: string[] = [];
  segments.forEach((segment) => {
    if (segment.startsWith("Reps ")) { reps = segment.replace("Reps ", "").trim(); return; }
    if (segment.startsWith("Weight ")) { weight = segment.replace("Weight ", "").trim() || "0"; return; }
    if (segment.startsWith("Rest ")) { const match = segment.match(/Rest\s+(\d+)/i); if (match) restSeconds = Number(match[1]); return; }
    notes.push(segment);
  });
  return { memo: notes.join(" | "), reps, weight, restSeconds };
};

const historyToProgram = (source: Program, values: ProgramFormValues): Program => ({
  ...source,
  title: values.title,
  category: values.category,
  difficulty: values.difficulty,
  memo: values.memo,
  favorite: values.favorite,
  exercises: values.exercises.map((exercise, index) => {
    const parsed = parseExerciseMemo(exercise.memo);
    return { id: exercise.id, name: exercise.name, displayName: exercise.displayName ?? exercise.name, catalogExerciseId: exercise.catalogExerciseId, sets: Math.max(1, exercise.sets), memo: [parsed.memo, parsed.reps ? `Reps ${parsed.reps}` : "", parsed.weight !== "0" ? `Weight ${parsed.weight}` : "", parsed.restSeconds > 0 ? `Rest ${parsed.restSeconds}s` : ""].filter(Boolean).join(" | "), order: index + 1 };
  }),
});

const StepIndicator = ({ currentStep }: { currentStep: PrintStep }): JSX.Element => <Box aria-label="진행 단계" component="nav" sx={{ flex: "none", width: "100%" }}><Box component="ol" sx={{ display: "grid", gap: { md: 1, xs: 0.5 }, gridTemplateColumns: `repeat(${stepLabels.length}, minmax(0, 1fr))`, listStyle: "none", m: 0, p: 0 }}>{stepLabels.map((label, index) => { const step = (index + 1) as PrintStep; const active = currentStep === step; const complete = currentStep > step; return <Box aria-current={active ? "step" : undefined} component="li" key={label} sx={{ alignItems: "center", borderColor: active ? "primary.main" : complete ? palette.primaryGoldBorderStrong : "divider", borderTop: 3, color: active ? "primary.main" : complete ? "text.primary" : "text.secondary", display: "flex", gap: { md: 1.5, xs: 1 }, minWidth: 0, pb: { lg: 0, md: 1 }, pt: { lg: 0.75, md: 2, xs: 0.75 } }}><Typography component="span" sx={{ flex: "none", fontSize: { lg: 15, md: 17, xs: 13 }, fontWeight: 900 }}>{complete ? "✓" : String(step).padStart(2, "0")}</Typography><Typography component="span" noWrap sx={{ display: { sm: "block", xs: active ? "block" : "none" }, fontSize: { lg: 16, md: 18, xs: 14 }, fontWeight: active ? 900 : 700, minWidth: 0 }}>{label}</Typography></Box>; })}</Box></Box>;
const MemberIntelligenceCard = ({ intelligence, status }: { intelligence: MemberIntelligenceSummary | null; status: IntelligenceStatus }): JSX.Element => <Card sx={infoCardSx}><CardContent><Stack spacing={2}><Stack direction="row" justifyContent="space-between" spacing={1}><Typography variant="h2">Member Intelligence</Typography>{status === "loading" ? <Chip label="분석 중" size="small" /> : null}</Stack>{status === "loading" ? <LinearProgress /> : null}{!intelligence ? <Typography color="text.secondary">운동 이력을 분석하면 회복, 위험, 빈도, 운동 부위 정보를 표시합니다.</Typography> : <Grid container spacing={1.5}><Grid item md={3} xs={6}><Chip color={scoreColor(intelligence.recoveryScore, true)} label={`Recovery ${intelligence.recoveryScore}`} /></Grid><Grid item md={3} xs={6}><Chip color={scoreColor(intelligence.riskScore, false)} icon={<WarningAmberIcon />} label={`Risk ${intelligence.riskScore}`} /></Grid><Grid item md={3} xs={6}><Chip label={`최근 7일 ${intelligence.frequency7}회`} variant="outlined" /></Grid><Grid item md={3} xs={6}><Chip label={`최근 30일 ${intelligence.frequency30}회`} variant="outlined" /></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">최근 운동</Typography><Typography fontWeight={900}>{formatDaysAgo(intelligence.recentWorkoutDaysAgo)}</Typography></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">운동 간격</Typography><Typography fontWeight={900}>{intelligence.gapDays === null ? "없음" : `${intelligence.gapDays}일`}</Typography></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">Program 반복</Typography><Typography fontWeight={900}>{intelligence.repeatedProgramCount}회</Typography></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">다양성</Typography><Typography fontWeight={900}>P {intelligence.diversity10.programCount} / C {intelligence.diversity10.categoryCount}</Typography></Grid><Grid item xs={12}><Typography color="text.secondary">운동 부위</Typography><Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 0.5 }}>{intelligence.bodyPartBias.length > 0 ? intelligence.bodyPartBias.slice(0, 4).map((item) => <Chip key={item.category} label={`${getCategoryLabel(item.category)} ${formatRatio(item.ratio)}`} size="small" />) : <Chip label="운동 기록이 없습니다" size="small" variant="outlined" />}</Stack></Grid></Grid>}</Stack></CardContent></Card>;
const TrainingTrendCard = ({ periodization, status }: { periodization: PeriodizationSummary | null; status: IntelligenceStatus }): JSX.Element => <Card sx={infoCardSx}><CardContent><Stack spacing={2}><Stack direction="row" justifyContent="space-between" spacing={1}><Typography variant="h2">Training Trend</Typography>{status === "loading" ? <Chip label="분석 중" size="small" /> : null}</Stack>{status === "loading" ? <LinearProgress /> : null}{!periodization ? <Typography color="text.secondary">최근 운동 흐름을 분석하면 Cycle, Plateau, Deload, 다음 추천을 표시합니다.</Typography> : <Grid container spacing={1.5}><Grid item md={3} xs={6}><Typography color="text.secondary">현재 Cycle</Typography><Typography fontWeight={900}>{periodization.currentCycle}</Typography></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">Recovery</Typography><Typography fontWeight={900}>{recoveryTrendLabel(periodization.recoveryTrend)}</Typography></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">Plateau</Typography><Typography fontWeight={900}>{periodization.plateau ? "Yes" : "No"}</Typography></Grid><Grid item md={3} xs={6}><Typography color="text.secondary">다음 추천</Typography><Typography fontWeight={900}>{periodization.nextProgramHint ?? "없음"}</Typography></Grid><Grid item md={3} xs={6}><Chip color="primary" label={modeLabel(periodization.recommendedMode)} /></Grid><Grid item md={3} xs={6}><Chip color={periodization.deload ? "warning" : "default"} label={periodization.deload ? "Deload" : "Normal Load"} variant={periodization.deload ? "filled" : "outlined"} /></Grid><Grid item md={3} xs={6}><Chip label={`주간 운동 ${periodization.weeklyFrequency}회`} variant="outlined" /></Grid><Grid item md={3} xs={6}><Chip label={`반복 ${periodization.repeatedProgramCount}회`} variant="outlined" /></Grid><Grid item xs={12}><Typography color="text.secondary">최근 Program</Typography><Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 0.5 }}>{periodization.recentProgramSequence.length > 0 ? periodization.recentProgramSequence.map((title) => <Chip key={title} label={title} size="small" />) : <Chip label="기록 없음" size="small" variant="outlined" />}</Stack></Grid></Grid>}</Stack></CardContent></Card>;

const factorDisplayLabel = (factor: RecommendationTrace["decisionFactors"][number]): string => factor.label;
const factorDisplayReason = (factor: RecommendationTrace["decisionFactors"][number]): string => factor.reason;

const RecommendationTraceCard = ({
  recommendation,
  trace,
  condition,
}: {
  recommendation: RecommendationResult | null;
  trace: RecommendationTrace | null;
  condition: ConditionInput;
}): JSX.Element => {
  if (!recommendation) {
    return <Card sx={infoCardSx}><CardContent><Typography color="text.secondary">추천 결과가 없습니다.</Typography></CardContent></Card>;
  }

  if (!trace) {
    return <Card sx={infoCardSx}><CardContent><Stack spacing={1}><Typography variant="h2">추천 근거</Typography><Typography color="text.secondary">추천 근거 정보가 없습니다.</Typography></Stack></CardContent></Card>;
  }

  const summary = buildRecommendationSummary({ condition, evidence: trace.evidence });
  const factorCardSx = {
    border: 1,
    borderColor: "divider",
    borderRadius: `${palette.radiusSm}px`,
    bgcolor: palette.surfaceInteractive,
    p: 1.5,
  };

  return <Card sx={infoCardSx}><CardContent><Stack spacing={2}>
    <Box><Typography variant="h2">추천 분석</Typography><Typography color="text.secondary">최근 운동기록과 오늘의 컨디션을 요약했습니다.</Typography></Box>
    <Stack spacing={2}><Stack spacing={1}><Typography fontWeight={900}>확인 사항</Typography>{summary.confirmations.length > 0 ? summary.confirmations.map((message) => <Box key={message} sx={factorCardSx}><Stack direction="row" spacing={1}><CheckCircleIcon color="success" fontSize="small" /><Typography fontWeight={700}>{message}</Typography></Stack></Box>) : <Typography color="text.secondary">최근 운동기록을 바탕으로 추천했습니다.</Typography>}</Stack><Stack spacing={1}><Typography fontWeight={900}>주의 사항</Typography>{summary.cautions.length > 0 ? summary.cautions.map((caution) => <Box key={caution.message} sx={{ ...factorCardSx, borderColor: caution.severity === "high" ? "warning.main" : "divider" }}><Stack direction="row" spacing={1}><WarningAmberIcon color="warning" fontSize="small" /><Typography fontWeight={700}>{caution.message}</Typography></Stack></Box>) : <Box sx={factorCardSx}><Typography color="text.secondary">특별한 주의 사항이 없습니다.</Typography></Box>}</Stack></Stack>
  </Stack></CardContent></Card>;
};

const RecommendationSummarySplit = ({ condition, recommendation, trace }: { condition: ConditionInput; recommendation: RecommendationResult | null; trace: RecommendationTrace | null }): JSX.Element => {
  const summary = recommendation && trace ? buildRecommendationSummary({ condition, evidence: trace.evidence }) : null;
  const blockSx = { bgcolor: palette.surfaceInteractive, borderLeft: 3, borderRadius: `${palette.radiusSm}px`, lineHeight: 1.6, p: { lg: 1.5, md: 3.5, xs: 2 }, "& .MuiTypography-root": { lineHeight: 1.6 } } as const;
  return <Stack spacing={1.25}><Typography color="text.secondary" sx={{ fontSize: kioskText.helper }}>최근 운동기록과 오늘의 컨디션을 함께 확인하세요.</Typography><Box sx={{ display: "grid", gap: { lg: 1.25, md: 2.5, xs: 1.25 }, gridTemplateColumns: { lg: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))", xs: "minmax(0, 1fr)" } }}><Stack spacing={1.25} sx={{ ...blockSx, borderLeftColor: "success.main" }}><Typography fontWeight={900}>확인사항</Typography>{summary?.confirmations.length ? summary.confirmations.slice(0, 2).map((message) => <Stack key={message} direction="row" spacing={1}><CheckCircleIcon color="success" fontSize="small" /><Typography fontWeight={700}>{message}</Typography></Stack>) : <Typography color="text.secondary">최근 운동기록을 바탕으로 추천했습니다.</Typography>}</Stack><Stack spacing={1.25} sx={{ ...blockSx, borderLeftColor: summary?.cautions.length ? "warning.main" : "divider" }}><Typography fontWeight={900}>주의사항</Typography>{summary?.cautions.length ? summary.cautions.slice(0, 2).map((caution) => <Stack key={caution.message} direction="row" spacing={1}><WarningAmberIcon color="warning" fontSize="small" /><Typography fontWeight={700}>{caution.message}</Typography></Stack>) : <Typography color="text.secondary">특별한 주의 사항이 없습니다.</Typography>}</Stack></Box></Stack>;
};

const RecommendationAlternativeCards = ({
  condition,
  rankedPrograms,
  selectedProgramId,
  onSelect,
}: {
  condition: ConditionInput;
  rankedPrograms: Array<{ program: Program }>;
  selectedProgramId: Program["id"];
  onSelect: (program: Program) => void;
}): JSX.Element | null => {
  const alternatives = getSingleTargetRecommendationAlternatives(rankedPrograms, selectedProgramId);
  if (alternatives.length === 0) return null;

  return <Box>
    <Typography sx={{ fontSize: kioskText.sectionTitle, fontWeight: 900, mb: 1 }}>다른 추천 프로그램</Typography>
    <Stack spacing={1}>
      {alternatives.map(({ program, rank }) => {
        const isBest = rank === 1;
        const selected = selectedProgramId === program.id;
        return <CardActionArea key={program.id} aria-label={`${rank}순위 ${program.title} 선택`} aria-pressed={selected} onClick={() => onSelect(program)} sx={{ bgcolor: selected ? palette.primaryGoldMuted : palette.surfaceInteractive, border: 1, borderColor: selected ? "primary.main" : "divider", borderRadius: `${palette.radiusSm}px`, minHeight: { lg: 68, md: 88, xs: 62 }, px: { lg: 2, md: 3, xs: 1.5 }, py: { lg: 0, md: 1.5, xs: 0 }, "&:hover": { borderColor: "primary.main" }, "&:focus-visible": { outline: `3px solid ${palette.primaryGoldGlowStrong}`, outlineOffset: 3 } }}>
          <Stack alignItems="center" direction="row" justifyContent="space-between" spacing={1.5}>
            <Stack alignItems="center" direction="row" spacing={1.25} sx={{ minWidth: 0 }}>
              <Typography color="primary.main" sx={{ fontSize: { md: 19, xs: 17 }, fontWeight: 900 }}>{String(rank).padStart(2, "0")} {isBest ? "BEST" : ""}</Typography>
              <Box sx={{ minWidth: 0 }}><Typography noWrap sx={{ fontSize: { md: 20, xs: 17 }, fontWeight: 800 }}>{program.title}</Typography><Typography color="text.secondary" noWrap sx={{ fontSize: { md: 14, xs: 12 } }}>{getCategoryLabel(program.category)} · {getDifficultyLabel(program.difficulty)} · {program.exercises.length}개 운동 · {programPlannedSetTotal(program, condition)}세트</Typography></Box>
            </Stack>
            {selected ? <CheckCircleIcon color="primary" sx={{ fontSize: 25 }} /> : null}
          </Stack>
        </CardActionArea>;
      })}
    </Stack>
  </Box>;
};

const MultiTargetRecommendations = ({ condition, groups, onSelect, onProceed, onBack }: { condition: ConditionInput; groups: TargetRecommendationGroup[]; onSelect: (target: WorkoutTarget, programId: string) => void; onProceed: () => void; onBack: () => void }): JSX.Element => (
  <Box sx={{ ...centeredWorkflowSx(1080), display: "flex", flex: 1, flexDirection: "column", justifyContent: "center", minHeight: 0, overflow: "hidden" }}>
    <Stack spacing={2} sx={{ flex: "0 1 auto", maxHeight: "100%", minHeight: 0, width: "100%" }}>
      <Stack direction="row" justifyContent="space-between"><Box><Typography sx={{ fontSize: { md: 42, xs: 30 }, fontWeight: 900 }}>오늘의 추천 프로그램</Typography><Typography color="text.secondary">부위별 추천을 각각 선택해 주세요.</Typography></Box><Button onClick={onBack} variant="outlined">컨디션 수정</Button></Stack>
      <Stack spacing={2} sx={{ maxHeight: { md: 720, xs: "58vh" }, minHeight: 0, overflowY: "auto", pr: { md: 1, xs: 0 } }}>
        {groups.map((group) => {
          const selectedProgram = group.rankedPrograms.find((program) => program.id === group.selectedProgramId) ?? group.rankedPrograms[0];
          return <Card key={group.target} sx={{ flex: "0 0 auto" }}><CardContent sx={{ p: { md: 2, xs: 1.5 } }}><Stack spacing={1.25}><Typography color="primary.main" fontWeight={900}>{getCategoryLabel(group.target)} 추천</Typography>
            <Box sx={{ alignItems: "stretch", display: "flex", gap: 1.25 }}>
              <Box sx={{ alignItems: "center", bgcolor: palette.surfaceInteractive, border: 1, borderColor: "divider", borderRadius: `${palette.radiusSm}px`, display: "flex", flex: "0 0 15%", justifyContent: "center", minWidth: 106 }}><MuscleSilhouette active area={categoryToBodyArea(group.target as ProgramCategory)} /></Box>
              <Box sx={{ display: "grid", flex: 1, gap: 1, gridTemplateColumns: "repeat(3, minmax(0, 1fr))", minWidth: 0 }}>{group.rankedPrograms.slice(0, 3).map((program, index) => { const selected = group.selectedProgramId === program.id; return <CardActionArea aria-pressed={selected} key={program.id} onClick={() => onSelect(group.target, program.id)} sx={{ bgcolor: selected ? palette.primaryGoldMuted : palette.surfaceInteractive, border: 1, borderColor: selected ? "primary.main" : "divider", borderRadius: `${palette.radiusSm}px`, minHeight: 108, p: 1.1, "&:hover": { borderColor: "primary.main" } }}><Stack justifyContent="space-between" spacing={0.5} sx={{ height: "100%" }}><Stack direction="row" justifyContent="space-between" spacing={0.5}><Typography color="primary.main" fontWeight={900}>{String(index + 1).padStart(2, "0")} {index === 0 ? "BEST" : ""}</Typography>{selected ? <CheckCircleIcon color="primary" sx={{ fontSize: 21 }} /> : null}</Stack><Typography noWrap sx={{ fontSize: { md: 17, xs: 14 }, fontWeight: 900 }}>{program.title}</Typography><Typography color="text.secondary" sx={{ fontSize: { md: 13, xs: 11 }, lineHeight: 1.3 }}>{getDifficultyLabel(program.difficulty)} · {program.exercises.length}개 운동 · {programPlannedSetTotal(program, condition)}세트</Typography></Stack></CardActionArea>; })}</Box>
            </Box>
            {selectedProgram ? <Stack spacing={0} sx={{ bgcolor: palette.surfaceInteractive, border: 1, borderColor: "divider", borderRadius: `${palette.radiusSm}px`, overflow: "hidden" }}>{((prescription) => selectedProgram.exercises.map((exercise, index) => <Stack key={exercise.id} alignItems="center" direction="row" justifyContent="space-between" sx={{ borderTop: index ? 1 : 0, borderColor: "divider", minHeight: 36, px: 1.25 }}><Typography fontWeight={800}>{String(index + 1).padStart(2, "0")} {exercise.displayName ?? exercise.name}</Typography><Typography color="text.secondary" fontWeight={800}>{formatRecommendationSets(prescription[index] ?? { baseSets: exercise.sets, plannedSets: exercise.sets })}</Typography></Stack>))(programPrescriptionSets(selectedProgram, condition))}</Stack> : null}
          </Stack></CardContent></Card>;
        })}
      </Stack>
      <Button disabled={groups.some((group) => !group.selectedProgramId)} endIcon={<ArrowForwardIcon />} onClick={onProceed} sx={{ minHeight: 76 }}>선택한 2개 프로그램으로 진행하기</Button>
    </Stack>
  </Box>
);

export const QuickPrintFlow = ({ appId, memberProvider, recommendationProvider }: QuickPrintFlowProps): JSX.Element => {
  const navigate = useNavigate();
  const { programState, programs } = usePrograms(appId);
  const { catalogState } = useExerciseCatalog(appId);
  const runtimePrograms = useMemo(() => hydrateProgramExerciseKnowledge(programs), [programs, catalogState.data]);
  const catalogOptions = useMemo(() => toCatalogOptions(catalogState.data), [catalogState.data]);
  const [started, setStarted] = useState(false);
  const [welcomeCopy] = useState(() => welcomeCopyOptions[Math.floor(Math.random() * welcomeCopyOptions.length)]);
  const [memberStatus, setMemberStatus] = useState<MemberLoadStatus>("loading");
  const [memberError, setMemberError] = useState("");
  const [members, setMembers] = useState<MemberSelectionItem[]>([]);
  const [currentStep, setCurrentStep] = useState<PrintStep>(1);
  const [memberQuery, setMemberQuery] = useState("");
  const [memberInitial, setMemberInitial] = useState<MemberInitialFilter | null>(null);
  const [selectedMember, setSelectedMember] = useState<MemberSelectionItem | null>(null);
  const [condition, setCondition] = useState<ConditionInput>(defaultCondition);
  const [recentWorkout, setRecentWorkout] = useState<RecentWorkoutSummary | null>(null);
  const [workoutHistory, setWorkoutHistory] = useState<WorkoutHistoryRecord[]>([]);
  const [intelligenceStatus, setIntelligenceStatus] = useState<IntelligenceStatus>("idle");
  const [intelligence, setIntelligence] = useState<MemberIntelligenceSummary | null>(null);
  const [intelligenceMetadata, setIntelligenceMetadata] = useState<MemberIntelligenceMetadata | null>(null);
  const [periodization, setPeriodization] = useState<PeriodizationSummary | null>(null);
  const [recommendation, setRecommendation] = useState<RecommendationResult | null>(null);
  const [recommendationTrace, setRecommendationTrace] = useState<RecommendationTrace | null>(null);
  const [recommendationReason, setRecommendationReason] = useState("");
  const [targetRecommendationGroups, setTargetRecommendationGroups] = useState<TargetRecommendationGroup[]>([]);
  const [snapshotSourceProgram, setSnapshotSourceProgram] = useState<Program | null>(null);
  const [builderHistory, setBuilderHistory] = useState<SnapshotBuilderHistory | null>(null);
  const [showRecommendationBasis, setShowRecommendationBasis] = useState(false);
  const [sessionSaving, setSessionSaving] = useState(false);
  const sessionSubmissionInFlight = useRef(false);
  const [sessionError, setSessionError] = useState("");
  const [addPickerOpen, setAddPickerOpen] = useState(false);
  const [manualPickerOpen, setManualPickerOpen] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [overflowDialogOpen, setOverflowDialogOpen] = useState(false);
  const [targetDialogMessage, setTargetDialogMessage] = useState<string | null>(null);
  // Trainer recommendation chosen on the Kiosk; the builder holds a copy, the original is never changed.
  const [recommendationSource, setRecommendationSource] = useState<RecommendedProgram | null>(null);
  const kioskRecommendationClient = useMemo(() => getDefaultKioskRecommendationClient(), []);
  // Reloads the member list when the device identity recovers (agent started after the browser).
  const deviceRecoveryEpoch = useKioskDeviceRecoveryEpoch();
  const kioskRecommendation = useKioskRecommendation(kioskRecommendationClient, selectedMember?.memberId ?? null);
  const trainerPromptDecision = decideTrainerPrompt(kioskRecommendation.state, selectedMember?.memberId ?? null, selectedMember ? trainerPromptMemory.has(selectedMember.memberId) : false);
  const [trainerPrompt, setTrainerPrompt] = useState<{ memberId: string; program: RecommendedProgram; open: boolean } | null>(null);
  // Kiosk member session (memory only): follows the selected member; leaving the flow ends it.
  const kioskSessionRuntime = useMemo(() => getDefaultKioskMemberSessionRuntime(), []);
  const selectedMemberIdRef = useRef<string | null>(null);
  selectedMemberIdRef.current = selectedMember?.memberId ?? null;
  useEffect(() => {
    if (!kioskSessionRuntime) return;
    if (selectedMember) kioskSessionRuntime.sessions.select(selectedMember.memberId);
    else kioskSessionRuntime.sessions.clear();
  }, [kioskSessionRuntime, selectedMember]);
  // Leaving the flow ends the session, except when handing the member over to the print preview.
  const handoffKioskSession = useKioskSessionScope(kioskSessionRuntime);
  const promptProgram = trainerPromptDecision.kind === "prompt" ? trainerPromptDecision.program : null;
  const trainerPromptChecking = trainerPromptDecision.kind === "checking";
  useEffect(() => {
    if (currentStep !== 2 || !selectedMember || !promptProgram) return;
    trainerPromptMemory.mark(selectedMember.memberId);
    setTrainerPrompt({ memberId: selectedMember.memberId, program: promptProgram, open: true });
  }, [currentStep, promptProgram, selectedMember]);
  useEffect(() => {
    setTrainerPrompt((current) => current && current.open && current.memberId !== selectedMember?.memberId ? { ...current, open: false } : current);
  }, [selectedMember]);
  const hasSearchQuery = memberQuery.trim().length > 0;
  const filteredMembers = useMemo(() => filterQuickPrintMembers(members, memberQuery, memberInitial), [memberInitial, memberQuery, members]);
  useEffect(() => {
    if (!kioskInitialDebugEnabled() || (!memberInitial && !hasSearchQuery)) return;
    const details = members.map((member) => {
      const calculatedInitial = getKoreanInitial(member.displayName);
      return {
        memberId: maskMemberId(String(member.memberId)),
        displayName: maskMemberName(member.displayName),
        firstCodePoint: firstCodePoint(member.displayName),
        calculatedInitial,
        matched: memberInitial ? calculatedInitial === memberInitial : filteredMembers.some(({ memberId }) => memberId === member.memberId),
      };
    });
    console.info("[KioskInitialDebug]", {
      memberInitial,
      memberQuery,
      membersCount: members.length,
      filteredCount: filteredMembers.length,
      members: details,
      jsxCardCount: filteredMembers.length,
      renderedSample: filteredMembers.slice(0, 6).map((member) => ({ memberId: maskMemberId(String(member.memberId)), displayName: maskMemberName(member.displayName) })),
    });
  }, [filteredMembers, hasSearchQuery, memberInitial, memberQuery, members]);
  const rankedPrograms = useMemo(() => (recommendationTrace?.candidatePrograms ?? [])
    .map((candidate) => ({ candidate, program: runtimePrograms.find((program) => program.id === candidate.programId) }))
    .filter((item): item is { candidate: RecommendationTrace["candidatePrograms"][number]; program: Program } => Boolean(item.program))
    .slice(0, 3), [recommendationTrace, runtimePrograms]);
  const builderState = builderHistory?.present ?? null;
  const addCandidates = useMemo(() => buildExerciseAddCandidates(catalogOptions, builderState?.exercises ?? []), [builderState?.exercises, catalogOptions]);
  const duplicateCatalogIds = useMemo(() => new Set(addCandidates.filter(({ eligibility }) => !eligibility.allowed).map(({ candidate }) => candidate.id)), [addCandidates]);
  const displayRecommendationReason = useMemo(() => buildDisplayRecommendationSummary(snapshotSourceProgram ?? recommendation?.program ?? null, condition, recentWorkout), [condition, recentWorkout, recommendation?.program, snapshotSourceProgram]);
  const selectedRecommendationProgram = snapshotSourceProgram ?? recommendation?.program ?? null;
  const selectedRecommendationRank = useMemo(() => {
    if (!selectedRecommendationProgram) return 1;
    const index = rankedPrograms.findIndex(({ program }) => program.id === selectedRecommendationProgram.id);
    return index >= 0 ? index + 1 : 1;
  }, [rankedPrograms, selectedRecommendationProgram]);
  const selectedRecommendationFactors = useMemo(() => {
    if (!selectedRecommendationProgram) return [];
    return recommendationTrace?.candidatePrograms.find((candidate) => candidate.programId === selectedRecommendationProgram.id)?.factors
      ?? recommendationTrace?.decisionFactors
      ?? [];
  }, [recommendationTrace, selectedRecommendationProgram]);
  const selectedRecommendationExercises = useMemo(() => {
    if (!selectedRecommendationProgram) return [];
    // Reuse the same snapshot that becomes the session whenever it belongs to
    // the selected program. This keeps both order and today's prescription in
    // lockstep with the session builder.
    const preview = snapshotSourceProgram?.id === selectedRecommendationProgram.id && builderState
      ? builderState
      : createSnapshotBuilderState(selectedRecommendationProgram, condition);
    return createRecommendationCardExercises(preview.exercises);
  }, [builderState, condition, selectedRecommendationProgram, snapshotSourceProgram]);
  const selectedRecommendationPlannedSetCount = selectedRecommendationExercises.reduce((sum, exercise) => sum + exercise.plannedSets, 0);
  const snapshotValues = useMemo(() => (builderState ? snapshotBuilderService.toProgramFormValues(builderState) : null), [builderState]);
  const snapshotValidation = useMemo(() => (snapshotValues ? validateProgramForm(snapshotValues) : { valid: false, errors: ["Snapshot이 준비되지 않았습니다."] }), [snapshotValues]);
  const selectedTargets = condition.workoutTargets?.length ? condition.workoutTargets : condition.workoutTarget ? [condition.workoutTarget] : [];
  const activeWorkoutTargets = selectedTargets;
  const activeWorkoutTargetLabel = activeWorkoutTargets.map((target) => getCategoryLabel(target)).join(" · ");
  const canRecommend = Boolean(selectedMember && selectedTargets.length && condition.targetFatigue && condition.condition && condition.sleep && condition.alcohol);
  const completedConditionCount = [selectedTargets.length, condition.targetFatigue, condition.condition, condition.sleep, condition.alcohol].filter(Boolean).length;
  useEffect(() => {
    let active = true;
    setMemberStatus("loading");
    setMemberError("");
    void memberProvider.listMembers().then((items) => {
      if (!active) return;
      setMembers(items);
      setMemberStatus("ready");
    }).catch((error) => {
      if (!active) return;
      setMembers([]);
      setMemberStatus("error");
      // Never render the internal code (KIOSK_*, NETWORK_ERROR …): map it to Korean guidance.
      setMemberError(kioskMemberListErrorMessage(error));
    });
    return () => {
      active = false;
    };
  }, [memberProvider, deviceRecoveryEpoch]);

  useEffect(() => {
    if (!selectedMember) {
      setRecentWorkout(null);
      setWorkoutHistory([]);
      setIntelligence(null);
      setIntelligenceMetadata(null);
      setPeriodization(null);
      setIntelligenceStatus("idle");
      return;
    }
    let active = true;
    setIntelligenceStatus("loading");
    const contextCondition: ConditionInput = condition.condition && condition.sleep && condition.alcohol
      ? condition
      : { ...condition, condition: "NORMAL", sleep: "NORMAL", alcohol: "NO" };
    void recommendationProvider.getRecommendationContext(selectedMember.memberId, contextCondition).then((context) => {
      if (!active) return;
      setRecentWorkout(context.recentWorkout);
      setWorkoutHistory(context.workoutHistory);
      setIntelligence(context.intelligence);
      setIntelligenceMetadata(context.metadata);
      const analysisSource = analyzeMemberIntelligence(context.workoutHistory, contextCondition);
      setPeriodization(context.periodization ?? analyzePeriodization({ intelligence: context.intelligence, history: analysisSource.history, condition: contextCondition }));
      setIntelligenceStatus("ready");
    }).catch(() => {
      if (!active) return;
      setRecentWorkout(null);
      setWorkoutHistory([]);
      setIntelligence(null);
      setIntelligenceMetadata(null);
      setPeriodization(null);
      setIntelligenceStatus("error");
    });
    return () => {
      active = false;
    };
  }, [condition, recommendationProvider, selectedMember]);

  const resetRecommendationState = () => {
    setRecommendation(null);
    setRecommendationTrace(null);
    setRecommendationReason("");
    setSnapshotSourceProgram(null);
    setBuilderHistory(null);
    setTargetRecommendationGroups([]);
    setRecommendationSource(null);
  };

  const selectMember = (member: MemberSelectionItem) => {
    setSelectedMember(member);
    setCondition(defaultCondition);
    setRecentWorkout(null);
    setWorkoutHistory([]);
    setIntelligence(null);
    setIntelligenceMetadata(null);
    setPeriodization(null);
    resetRecommendationState();
  };

  const selectWorkoutTarget = (target: WorkoutTarget) => {
    setCondition((current) => {
      const targets = current.workoutTargets?.length ? current.workoutTargets : current.workoutTarget ? [current.workoutTarget] : [];
      const result = toggleWorkoutTarget(targets, target);
      if (result.message) { setTargetDialogMessage(result.message); return current; }
      if (result.directComposition) { setManualMode(false); setManualPickerOpen(true); }
      return { ...current, workoutTarget: result.targets[0] ?? null, workoutTargets: result.targets };
    });
  };

  const selectFatigueTarget = (target: FatigueArea) => {
    setCondition((current) => {
      const selected = current.fatigueTargets ?? [];
      if (selected.includes(target)) return { ...current, fatigueTargets: selected.filter((item) => item !== target) };
      if (selected.length >= 2) return current;
      return { ...current, fatigueTargets: [...selected, target] };
    });
  };

  const selectProgramForBuilder = (program: Program) => {
    setManualMode(false);
    setRecommendationSource(null);
    setSnapshotSourceProgram(program);
    setOverflowDialogOpen(program.exercises.length > 8);
    if (program.id !== recommendation?.program.id || !builderHistory) {
      setBuilderHistory(createSnapshotBuilderHistory(program, condition));
    }
    setRecommendationReason(program.id === recommendation?.program.id
      ? recommendationReason
      : "차순위 추천에서 트레이너가 선택한 프로그램입니다.");
  };
  const enterBuilderForProgram = (program: Program) => {
    selectProgramForBuilder(program);
    setCurrentStep(4);
  };

  const beginManualWorkout = () => {
    setManualMode(false);
    setManualPickerOpen(true);
  };
  const selectManualFirstExercise = (exercise: typeof catalogOptions[number]) => {
    setSnapshotSourceProgram(null);
    setRecommendationSource(null);
    setBuilderHistory(createManualWorkoutBuilderHistory(exercise, condition));
    setManualMode(true);
    setManualPickerOpen(false);
    setCurrentStep(4);
  };
  const cancelManualWorkout = () => {
    setManualPickerOpen(false);
    setManualMode(false);
  };

  /** "그대로 사용" goes to the print confirmation; "수정해서 사용" opens the existing editor. */
  const applyKioskRecommendation = (program: RecommendedProgram, edit: boolean) => {
    setManualMode(false);
    setSnapshotSourceProgram(null);
    setRecommendation(null);
    setRecommendationTrace(null);
    setRecommendationReason("트레이너가 설정한 추천 프로그램입니다.");
    setTargetRecommendationGroups([]);
    setBuilderHistory(createRecommendationBuilderHistory(program));
    setRecommendationSource(program);
    setOverflowDialogOpen(program.exercises.length > 8);
    setCurrentStep(edit ? 4 : 5);
  };

  const addExercisesToBuilder = (candidates: typeof catalogOptions) => {
    if (!builderHistory) return;
    setBuilderHistory(addExerciseBatch(builderHistory, candidates));
    setAddPickerOpen(false);
  };

  const runRecommendation = async () => {
    const next = recommendProgram(runtimePrograms, { ...condition, workoutTarget: selectedTargets[0] ?? null }, recentWorkout, intelligence, periodization, workoutHistory, catalogState.data);
    if (!next) {
      setRecommendation(null);
      setRecommendationReason("추천 가능한 프로그램을 찾을 수 없습니다.");
      setSnapshotSourceProgram(null);
      setBuilderHistory(null);
      setCurrentStep(3);
      return;
    }
    const ruleReason = buildRecommendationReason(next, condition, recentWorkout, intelligence, periodization);
    const grouped = selectedTargets.slice(1).map((target) => recommendProgram(runtimePrograms, { ...condition, workoutTarget: target }, recentWorkout, intelligence, periodization, workoutHistory, catalogState.data)).filter((item): item is RecommendationResult => Boolean(item));
    const allResults = [next, ...grouped];
    setTargetRecommendationGroups(allResults.map((result, index) => ({ target: selectedTargets[index], recommendation: result, rankedPrograms: result.trace.candidatePrograms.map((candidate) => runtimePrograms.find((program) => program.id === candidate.programId)).filter((program): program is Program => Boolean(program)).slice(0, 3), selectedProgramId: result.program.id })));
    const baseHistory = createMergedSnapshotBuilderHistory([next.program, ...grouped.map((item) => item.program)], condition);
    setRecommendation(next);
    setRecommendationTrace(next.trace);
    setRecommendationReason(ruleReason);
    setManualMode(false);
    setRecommendationSource(null);
    setSnapshotSourceProgram(next.program);
    setBuilderHistory(baseHistory);
    setCurrentStep(3);
  };

  const selectTargetRecommendation = (target: WorkoutTarget, programId: string) => setTargetRecommendationGroups((groups) => groups.map((group) => group.target === target ? { ...group, selectedProgramId: programId } : group));
  const enterMultiTargetBuilder = () => {
    const programs = targetRecommendationGroups.map((group) => group.rankedPrograms.find((program) => program.id === group.selectedProgramId)).filter((program): program is Program => Boolean(program));
    if (programs.length !== selectedTargets.length) return;
    const merged = createMergedSnapshotBuilderHistory(programs, condition);
    setManualMode(false); setRecommendationSource(null); setSnapshotSourceProgram(programs[0]); setBuilderHistory(merged); setCurrentStep(4); setOverflowDialogOpen(merged.present.exercises.length > 8);
  };

  const goPrintPreview = async () => {
    if (!selectedMember || !snapshotValues || sessionSaving || sessionSubmissionInFlight.current || (!manualMode && !recommendationSource && !snapshotSourceProgram)) return;
    const sanitized = sanitizeProgramForm(snapshotValues);
    if (sanitized.exercises.length > 8) {
      setSessionError("운동은 최대 8개까지 가능합니다.");
      return;
    }
    sessionSubmissionInFlight.current = true;
    setSessionSaving(true);
    setSessionError("");
    try {
      const builderOnly = manualMode || Boolean(recommendationSource);
      const resolved = builderOnly
        ? new Map((builderState?.exercises ?? []).map((exercise) => [exercise.id, { id: exercise.catalogExerciseId ?? exercise.id, name: exercise.name }]))
        : resolveProgramExerciseKnowledge(historyToProgram(snapshotSourceProgram!, sanitized));
      const source = recommendationSource
        ? { source: { type: "recommendation" as const, memberProgramId: recommendationSource.id, edited: isRecommendationEdited(recommendationSource, builderState?.exercises ?? []) } }
        : manualMode ? { source: { type: "manual" as const } } : { programId: snapshotSourceProgram!.id };
      const savingMemberId = selectedMember.memberId;
      const sessionId = await createWorkoutSession({
        appId,
        memberId: savingMemberId,
        memberName: selectedMember.displayName,
        programTitle: sanitized.title,
        category: builderOnly ? selectedTargets[0] ?? sanitized.category : sanitized.category,
        categories: selectedTargets,
        ...source,
        exercises: mapSessionPrescriptionExercises(builderState?.exercises ?? [], resolved),
      });
      // The selection changed or the flow was reset while saving: do not continue with the old member.
      if (selectedMemberIdRef.current !== savingMemberId) return;
      if (!builderOnly) savePrintSnapshot({ workoutSessionId: sessionId, sourceProgramId: snapshotSourceProgram!.id, sourceProgramTitle: snapshotSourceProgram!.title, recommendationReasons: recommendationReason ? [recommendationReason] : [], aiRecommendation: null, intelligence, metadata: intelligenceMetadata, periodization, recommendationTrace, condition, recentWorkout, formValues: sanitized });
      handoffKioskSession();
      navigate(routeBuilder.printPreviewSession(selectedMember.memberId, sessionId, true));
    } catch (caught) {
      setSessionError(caught instanceof Error ? caught.message : "운동 세션을 생성하지 못했습니다.");
    } finally {
      sessionSubmissionInFlight.current = false;
      setSessionSaving(false);
    }
  };

  if (!started) {
    return <KioskWelcomeScreen headline={welcomeCopy.headline} subtitle={welcomeCopy.subtitle} onHistory={() => navigate(routeBuilder.workoutSessions())} onStart={() => setStarted(true)} />;
  }
  return (
    <Stack alignItems="center" spacing={kioskLayout.sectionGap} sx={{ ...centeredWorkflowSx(kioskLayout.shellMaxWidth), flex: 1, minHeight: 0, overflow: "hidden", pb: 0 }}>
      <StepIndicator currentStep={currentStep} />
      {sessionError ? <Alert severity="error" sx={{ maxWidth: 1180, width: "100%" }}>{sessionError}</Alert> : null}
      {sessionSaving ? <Alert icon={<CircularProgress size={20} />} severity="info" sx={{ maxWidth: 1180, width: "100%" }}>운동 세션을 저장하고 있습니다.</Alert> : null}
      <Dialog open={overflowDialogOpen} onClose={() => setOverflowDialogOpen(false)}><DialogTitle>운동 종목을 조정해 주세요</DialogTitle><DialogContent><Typography>선택한 프로그램을 합치면 운동 종목이 최대 출력 가능 수를 초과합니다.</Typography><Typography sx={{ mt: 1 }} fontWeight={900}>현재 {builderState?.exercises.length ?? 0}개 / 최대 8개</Typography><Typography sx={{ mt: 1 }}>불필요한 운동을 삭제한 뒤 출력을 준비해 주세요.</Typography></DialogContent><DialogActions><Button onClick={() => setOverflowDialogOpen(false)}>운동 구성 수정하기</Button></DialogActions></Dialog>
      <Dialog open={Boolean(targetDialogMessage)} onClose={() => setTargetDialogMessage(null)}><DialogTitle>운동 부위 선택 안내</DialogTitle><DialogContent><Typography>{targetDialogMessage}</Typography></DialogContent><DialogActions><Button onClick={() => setTargetDialogMessage(null)}>확인</Button></DialogActions></Dialog>

      {currentStep === 1 ? (
        <Box data-kiosk-step="member" sx={stepFrameSx}>
          <Box sx={{ alignItems: "center", columnGap: kioskLayout.columnGap, display: "grid", flex: "none", gridTemplateAreas: { md: '"title search" "initials initials"', xl: '"title search initials"', xs: '"title" "search" "initials"' }, gridTemplateColumns: { md: "auto minmax(0, 1fr)", xl: "auto minmax(320px, 0.7fr) minmax(0, 1.6fr)", xs: "minmax(0, 1fr)" }, rowGap: { lg: 2, md: 3, xs: 1.5 } }}>
            <Stack spacing={0.25} sx={{ gridArea: "title", minWidth: 0 }}>
              <Stack alignItems="center" direction="row" spacing={1.25}><BasecampLogo variant="compact" /><Typography component="h1" sx={pageTitleSx}>회원 선택</Typography></Stack>
              <Typography color="text.secondary" sx={{ fontSize: kioskText.helper, whiteSpace: { md: "nowrap" } }}>이름이나 전화번호로 회원을 찾아보세요.</Typography>
            </Stack>
            {/* The keyboard field inherits its font and is 2.75em tall, so the portrait font size also matches the initial buttons. */}
            <Box sx={{ fontSize: { lg: 16, md: 26, xs: 16 }, gridArea: "search", minHeight: 56, minWidth: 0 }}><KioskMemberKeyboard value={memberQuery} onChange={(value) => { setMemberQuery(value); setMemberInitial(null); if (memberStatus === "error") requestKioskDeviceRecovery(); }} /></Box>
            <Box aria-label="초성 선택" role="group" sx={{ display: "grid", gap: 1, gridArea: "initials", gridTemplateColumns: { md: "repeat(15, minmax(0, 1fr))", sm: "repeat(8, minmax(0, 1fr))", xs: "repeat(5, minmax(0, 1fr))" } }}>{([...KOREAN_INITIALS.map((initial) => ({ value: initial, label: initial })), { value: "OTHER", label: "기타" }] as Array<{ value: MemberInitialFilter; label: string }>).map((option) => { const selected = !hasSearchQuery && memberInitial === option.value; return <Button key={option.value} aria-pressed={selected} color={selected ? "primary" : "inherit"} variant={selected ? "contained" : "outlined"} onClick={() => { setMemberInitial((current) => current === option.value ? null : option.value); setMemberQuery(""); if (memberStatus === "error") requestKioskDeviceRecovery(); }} sx={{ fontSize: { lg: 22, md: 24, xs: 20 }, fontWeight: 800, minHeight: { lg: kiosk.compactTouchTarget, md: 72, xl: 60, xs: kiosk.compactTouchTarget }, minWidth: 0, p: 0 }}>{option.label}</Button>; })}</Box>
          </Box>
          <Box sx={{ ...stepBodyGridSx, gridTemplateColumns: { lg: `minmax(0, 1fr) ${kioskLayout.sidePanelWidth}`, xs: "minmax(0, 1fr)" } }}>
            <Box aria-label="회원 검색 결과" component="section" sx={{ display: "flex", flexDirection: "column", gap: 1, minHeight: 0, minWidth: 0 }}>
              {memberStatus === "loading" ? <LoadingState message="회원 목록을 불러오는 중입니다." /> : null}
              {memberStatus === "error" ? <ErrorState message={memberError} /> : null}
              {memberStatus === "ready" && members.length === 0 ? <EmptyState title="등록된 회원이 없습니다." description="회원을 등록한 뒤 다시 시도해 주세요." /> : null}
              {memberStatus === "ready" && members.length > 0 && filteredMembers.length === 0 && (hasSearchQuery || memberInitial) ? <EmptyState title={hasSearchQuery ? "검색 결과가 없습니다." : `${memberInitial === "OTHER" ? "기타" : memberInitial}로 시작하는 회원이 없습니다.`} description={hasSearchQuery ? "다른 이름이나 전화번호로 다시 검색해 주세요." : "다른 초성을 선택해 주세요."} /> : null}
              {memberStatus === "ready" && filteredMembers.length > 0 ? <Typography color="text.secondary" sx={{ flex: "none", fontSize: kioskText.meta, fontWeight: 700 }}>검색 결과 {filteredMembers.length}명</Typography> : null}
              {memberStatus === "ready" && filteredMembers.length > 0 ? <Box data-kiosk-scroll="members" sx={{ flex: "1 1 auto", minHeight: 0, overflowY: "auto", pr: 0.75 }}><Box sx={{ display: "grid", gap: kioskLayout.cardGap, gridTemplateColumns: { lg: "repeat(auto-fill, minmax(240px, 1fr))", md: "repeat(3, minmax(0, 1fr))", xs: "repeat(auto-fill, minmax(180px, 1fr))" } }}>{filteredMembers.map((member) => { const selected = selectedMember?.memberId === member.memberId; return <CardActionArea key={member.memberId} aria-label={`${member.displayName} 회원 선택`} aria-pressed={selected} onClick={() => selectMember(member)} sx={{ bgcolor: selected ? palette.selectedFill : palette.surfaceInteractive, border: 1, borderColor: selected ? "primary.main" : "divider", borderRadius: `${palette.radiusSm}px`, boxShadow: selected ? `inset 0 0 0 1px ${palette.primaryGold}` : "none", minHeight: { lg: 72, md: 104, xs: 64 }, px: { lg: 2, md: 3, xs: 2 }, transition: "background-color 150ms ease, border-color 150ms ease", "&:hover": { bgcolor: selected ? palette.selectedFill : palette.surfaceRaised, borderColor: "primary.main" }, "&:focus-visible": { outline: `3px solid ${palette.primaryGoldGlowStrong}`, outlineOffset: 3 } }}><Stack alignItems="center" direction="row" justifyContent="space-between" spacing={1.5}><Typography noWrap sx={{ color: selected ? palette.selectedLabel : "text.primary", fontSize: { lg: 24, md: 30, xs: 22 }, fontWeight: 800, minWidth: 0, textAlign: "left" }}>{member.displayName}</Typography>{selected ? <CheckCircleIcon color="primary" sx={{ flex: "none", fontSize: 30 }} /> : <ArrowForwardIcon color="primary" sx={{ flex: "none", fontSize: 26, opacity: 0.7 }} />}</Stack></CardActionArea>; })}</Box></Box> : null}
              {memberStatus === "ready" && members.length > 0 && !hasSearchQuery && !memberInitial ? <Box sx={{ alignItems: "center", border: 1, borderColor: "divider", borderRadius: `${palette.radiusMd}px`, borderStyle: "dashed", display: "flex", flex: "1 1 auto", justifyContent: "center", minHeight: 120, p: 3 }}><Typography color="text.secondary" sx={{ fontSize: kioskText.body, textAlign: "center" }}>초성을 선택하거나 이름 또는 전화번호로 검색해 주세요.</Typography></Box> : null}
            </Box>
            <KioskSidePanel ariaLabel="선택한 회원" label="선택한 회원" actions={selectedMember ? <Button endIcon={<ArrowForwardIcon sx={{ fontSize: 28 }} />} fullWidth variant="contained" onClick={() => setCurrentStep(2)} sx={portraitPrimaryActionSx}>{selectedMember.displayName} 회원으로 계속하기</Button> : undefined}>
              {selectedMember ? <Stack spacing={1.25}><Typography sx={{ fontSize: { lg: 30, md: 34, xs: 26 }, fontWeight: 900, lineHeight: 1.15, overflowWrap: "anywhere" }}>{selectedMember.displayName}</Typography><Stack direction="row" flexWrap="wrap" gap={1}><Chip color="primary" icon={<CheckCircleIcon />} label="선택됨" size="small" sx={{ fontSize: { lg: 13, md: 15, xs: 13 }, fontWeight: 800, height: { md: 30 } }} variant="outlined" /><Chip icon={trainerPromptChecking ? <CircularProgress color="inherit" size={12} /> : undefined} label={trainerPromptChecking ? "추천 정보 확인 중" : "다음 단계 준비 완료"} size="small" sx={{ color: "text.secondary", fontSize: { lg: 13, md: 15, xs: 13 }, fontWeight: 700, height: { md: 30 } }} variant="outlined" /></Stack><Typography color="text.secondary" sx={{ display: { lg: "block", xs: "none" }, fontSize: kioskText.helper }}>다음 단계에서 오늘 컨디션을 확인합니다.</Typography></Stack> : <Typography color="text.secondary" sx={{ fontSize: kioskText.body }}>회원을 선택해 주세요.</Typography>}
            </KioskSidePanel>
          </Box>
        </Box>
      ) : null}

      <TrainerRecommendationDialog onDecline={() => setTrainerPrompt((current) => current && { ...current, open: false })} onUse={(program) => { setTrainerPrompt((current) => current && { ...current, open: false }); applyKioskRecommendation(program, false); }} open={currentStep === 2 && Boolean(trainerPrompt?.open && trainerPrompt.memberId === selectedMember?.memberId)} program={trainerPrompt?.program ?? null} />
      {currentStep === 2 ? (
        <Box data-kiosk-step="condition" sx={stepFrameSx}>
          <Stack alignItems={{ sm: "center", xs: "stretch" }} direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={1.5} sx={{ flex: "none" }}>
            <Box sx={{ minWidth: 0 }}><Stack alignItems="baseline" columnGap={1.5} direction="row" flexWrap="wrap" rowGap={0.25}><Typography component="h1" sx={pageTitleSx}>컨디션 확인</Typography><Typography color="text.secondary" sx={{ fontSize: kioskText.body }}>{selectedMember?.displayName ?? "회원"} 회원의 오늘 상태를 알려주세요.</Typography></Stack><Stack direction="row" flexWrap="wrap" gap={1} sx={{ mt: 0.75 }}>{recentWorkout ? <><Chip label={`최근 운동 부위: ${recentWorkout.category ? getCategoryLabel(recentWorkout.category) : "기록"}`} variant="outlined" /><Chip label={`최근 운동: ${formatDaysAgo(recentWorkout.daysAgo)}`} variant="outlined" /></> : <Chip label="최근 운동 기록 없음" variant="outlined" />}</Stack></Box>
            <Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => setCurrentStep(1)} sx={{ alignSelf: { sm: "center", xs: "flex-start" }, flex: "none", fontSize: 18, minHeight: kiosk.compactTouchTarget }}>회원 다시 선택</Button>
          </Stack>
          <Box sx={{ ...stepBodyGridSx, gridTemplateColumns: { lg: `minmax(280px, 0.72fr) minmax(0, 1.5fr) ${kioskLayout.sidePanelWidth}`, xs: "minmax(0, 1fr)" } }}>
            <Box data-kiosk-scroll="condition" sx={{ alignContent: "start", display: { lg: "contents", xs: "grid" }, gap: kioskLayout.columnGap, gridTemplateColumns: { md: "minmax(300px, 0.9fr) minmax(0, 1.25fr)", xs: "minmax(0, 1fr)" }, minHeight: 0, overflowY: "auto", "@media (orientation: portrait)": { gridTemplateColumns: "minmax(0, 1fr)" } }}>
              <Card sx={{ ...infoCardSx, boxShadow: "none", minHeight: 0, overflow: "hidden" }}><CardContent sx={{ display: "flex", flexDirection: "column", gap: 1.5, height: "100%", p: kioskLayout.panelPadding, "&:last-child": { pb: kioskLayout.panelPadding } }}><Stack spacing={1}><ConditionGroupTitle complete={activeWorkoutTargets.length > 0} number={1} title="오늘 운동 부위" /><Typography color="text.secondary" sx={{ fontSize: kioskText.helper }}>최대 3개까지 선택해 주세요.</Typography></Stack><Box sx={{ alignItems: "center", display: "flex", flex: "1 1 auto", justifyContent: "center", minHeight: { lg: 140, xs: 220 }, position: "relative" }}><ConditionBodyMap areas={activeWorkoutTargets.filter((target): target is FatigueArea => fatigueOptions.some(({ value }) => value === target))} onSelect={(area) => selectWorkoutTarget(area)} /></Box><Box sx={{ display: "grid", gap: 1, gridTemplateColumns: { lg: "repeat(3, minmax(0, 1fr))", sm: "repeat(4, minmax(0, 1fr))", xs: "repeat(2, minmax(0, 1fr))" } }}>{[...fatigueOptions, { value: "FULL_BODY" as WorkoutTarget, label: "전신" }, { value: "RECOVERY" as WorkoutTarget, label: "회복" }].map((option) => { const selected = activeWorkoutTargets.includes(option.value); return <Button key={option.value} aria-pressed={selected} color={selected ? "primary" : "inherit"} onClick={() => selectWorkoutTarget(option.value)} variant={selected ? "contained" : "outlined"} sx={{ fontSize: { md: 22, lg: 20, xs: 18 }, fontWeight: 900, minHeight: { lg: kiosk.compactTouchTarget, md: 84, xl: 64, xs: kiosk.compactTouchTarget }, minWidth: 0, px: 1 }}><Box component="span" sx={{ alignItems: "center", display: "inline-flex" }}><Typography component="span" sx={{ font: "inherit" }}>{option.label}</Typography><Box component="span" sx={{ display: "inline-flex", height: 21, ml: 0.75, width: 21 }}><CheckCircleIcon sx={{ fontSize: 21, opacity: selected ? 1 : 0 }} /></Box></Box></Button>; })}</Box></CardContent></Card>
              <Stack spacing={{ lg: 2, md: 4, xs: 2 }} sx={{ minHeight: 0, overflowY: { lg: "auto", xs: "visible" }, pr: { lg: 1, xs: 0 } }}>
                <Stack spacing={{ lg: 1.1, md: 2, xs: 1.1 }}><ConditionGroupTitle complete={Boolean(condition.targetFatigue)} number={2} title="선택한 부위의 피로도" /><Box sx={{ display: "grid", gap: { lg: 1.25, md: 2, xs: 1.25 }, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>{targetFatigueOptions.map((option) => { const selected = condition.targetFatigue === option.value; const icon = option.value === "LOW" ? <Battery20Icon /> : option.value === "NORMAL" ? <Battery60Icon /> : <BatteryFullIcon />; return <Button key={option.value} aria-pressed={selected} color={selected ? "primary" : "inherit"} onClick={() => setCondition((current) => ({ ...current, targetFatigue: option.value, stress: option.stress }))} variant={selected ? "contained" : "outlined"} sx={largeChoiceCardSx(selected)}><Stack alignItems="center" spacing={0.3}><Box sx={{ color: selected ? "inherit" : "primary.main", display: "flex", "& .MuiSvgIcon-root": { fontSize: 30 } }}>{icon}</Box><Typography sx={{ fontSize: { md: 21, xs: 19 }, fontWeight: 900 }}>{option.label}</Typography><Typography component="span" sx={{ color: selected ? "inherit" : "text.secondary", fontSize: { md: 15, xs: 13 } }}>{option.description}</Typography>{selected ? <CheckCircleIcon sx={{ fontSize: 20 }} /> : null}</Stack></Button>; })}</Box></Stack>
                <Stack spacing={{ lg: 1.1, md: 2, xs: 1.1 }}><ConditionGroupTitle complete={Boolean(condition.condition)} number={3} title="컨디션 상태" /><Box sx={{ display: "grid", gap: { lg: 1.25, md: 2, xs: 1.25 }, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>{conditionOptions.map((option) => { const selected = condition.condition === option.value; const icon = option.value === "GOOD" ? <TrendingUpIcon /> : option.value === "NORMAL" ? <TrendingFlatIcon /> : <TrendingDownIcon />; return <Button key={option.value} aria-pressed={selected} color={selected ? "primary" : "inherit"} onClick={() => setCondition((current) => ({ ...current, condition: option.value, fatigueTargets: option.value === "BAD" ? current.fatigueTargets ?? [] : [] }))} variant={selected ? "contained" : "outlined"} sx={largeChoiceCardSx(selected)}><Stack alignItems="center" spacing={0.3}><Box sx={{ color: selected ? "inherit" : "primary.main", display: "flex", "& .MuiSvgIcon-root": { fontSize: 30 } }}>{icon}</Box><Typography sx={{ fontSize: { md: 21, xs: 19 }, fontWeight: 900 }}>{option.label}</Typography><Typography component="span" sx={{ color: selected ? "inherit" : "text.secondary", fontSize: { md: 15, xs: 13 } }}>{option.description.replace("입니다.", "")}</Typography>{selected ? <CheckCircleIcon sx={{ fontSize: 20 }} /> : null}</Stack></Button>; })}</Box><Collapse in={condition.condition === "BAD"}><Card variant="outlined" sx={{ bgcolor: palette.surfaceInteractive, mt: 1.25 }}><CardContent sx={{ p: 1.5 }}><Typography fontWeight={900}>피로가 느껴지는 부위를 선택해 주세요.</Typography><Typography color="text.secondary" sx={{ fontSize: 13, mb: 1 }}>최대 2개까지 선택할 수 있습니다.</Typography><Box sx={{ display: "grid", gap: 0.75, gridTemplateColumns: "repeat(5, minmax(0, 1fr))" }}>{fatigueOptions.map((option) => { const selectedFatigue = (condition.fatigueTargets ?? []).includes(option.value); return <Button key={option.value} aria-pressed={selectedFatigue} color={selectedFatigue ? "primary" : "inherit"} disabled={!selectedFatigue && (condition.fatigueTargets ?? []).length >= 2} onClick={() => selectFatigueTarget(option.value)} variant={selectedFatigue ? "contained" : "outlined"} sx={{ fontWeight: 800, minHeight: 42 }}>{option.label}</Button>; })}</Box></CardContent></Card></Collapse></Stack>
                <Stack spacing={{ lg: 1.1, md: 2, xs: 1.1 }}><ConditionGroupTitle complete={Boolean(condition.sleep)} number={4} title="수면 상태" /><Box sx={{ display: "grid", gap: { lg: 1.25, md: 2, xs: 1.25 }, gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>{sleepOptions.map((option) => { const selected = condition.sleep === option.value; const icon = option.value === "ENOUGH" ? <BedtimeIcon /> : option.value === "NORMAL" ? <HotelIcon /> : <BedtimeIcon />; return <Button key={option.value} aria-pressed={selected} color={selected ? "primary" : "inherit"} onClick={() => setCondition((current) => ({ ...current, sleep: option.value }))} variant={selected ? "contained" : "outlined"} sx={largeChoiceCardSx(selected)}><Stack alignItems="center" spacing={0.3}><Box sx={{ color: selected ? "inherit" : "primary.main", display: "flex", "& .MuiSvgIcon-root": { fontSize: 30 } }}>{icon}</Box><Typography sx={{ fontSize: { md: 21, xs: 19 }, fontWeight: 900 }}>{option.label}</Typography><Typography component="span" sx={{ color: selected ? "inherit" : "text.secondary", fontSize: { md: 15, xs: 13 } }}>{option.description}</Typography>{selected ? <CheckCircleIcon sx={{ fontSize: 20 }} /> : null}</Stack></Button>; })}</Box></Stack>
                <Stack spacing={{ lg: 1.1, md: 2, xs: 1.1 }}><ConditionGroupTitle complete={Boolean(condition.alcohol)} number={5} title="음주 여부" /><Box sx={{ display: "grid", gap: { lg: 1.25, md: 2, xs: 1.25 }, gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>{alcoholOptions.map((option) => { const selected = condition.alcohol === option.value; const icon = option.value === "NO" ? <NoDrinksIcon /> : <LocalBarIcon />; return <Button key={option.value} aria-pressed={selected} color={selected ? "primary" : "inherit"} onClick={() => setCondition((current) => ({ ...current, alcohol: option.value }))} variant="outlined" sx={{ ...largeChoiceCardSx(selected), minHeight: { lg: 88, md: 140, xl: 100, xs: 88 } }}><Stack alignItems="center" direction="row" justifyContent="center" spacing={1}><Box sx={{ color: selected ? "inherit" : "primary.main", display: "flex", "& .MuiSvgIcon-root": { fontSize: 36 } }}>{icon}</Box><Box sx={{ textAlign: "left" }}><Typography sx={{ fontSize: { md: 21, xs: 19 }, fontWeight: 900 }}>{option.label}</Typography><Typography component="span" sx={{ color: selected ? "inherit" : "text.secondary", fontSize: { md: 15, xs: 13 } }}>{option.value === "NO" ? "금주" : "음주함"}</Typography></Box></Stack><CheckCircleIcon sx={{ bottom: 14, fontSize: 20, opacity: selected ? 1 : 0, pointerEvents: "none", position: "absolute", right: 14 }} /></Button>; })}</Box></Stack>
              </Stack>
            </Box>
            <KioskSidePanel ariaLabel="오늘 상태 요약" label={`오늘 상태 요약 ${completedConditionCount} / 5`} actions={<><Button aria-busy={trainerPromptChecking} disabled={!canRecommend || programState.status !== "ready" || trainerPromptChecking} endIcon={<ArrowForwardIcon sx={{ fontSize: 28 }} />} fullWidth startIcon={trainerPromptChecking ? <CircularProgress color="inherit" size={24} /> : <AutoAwesomeIcon sx={{ fontSize: 26 }} />} variant="contained" onClick={() => void runRecommendation()} sx={portraitPrimaryActionSx}>{trainerPromptChecking ? "트레이너 추천 확인 중" : "프로그램 추천 받기"}</Button>{trainerPromptChecking ? <Typography color="text.secondary" role="status" sx={{ fontSize: kioskText.helper, textAlign: { lg: "center" } }}>트레이너 추천 프로그램을 확인하고 있습니다.</Typography> : !canRecommend ? <Typography color="text.secondary" sx={{ fontSize: kioskText.helper, textAlign: { lg: "center" } }}>남은 항목을 선택하면 추천을 확인할 수 있습니다.</Typography> : null}</>}>
              <Stack spacing={1.5}>
                <Box sx={{ display: "flex", flexDirection: { lg: "column", xs: "row" }, flexWrap: "wrap", gap: { lg: 0, xs: 1 } }}>{[["운동 부위", activeWorkoutTargetLabel || "미선택"], ["피로도", targetFatigueOptions.find((item) => item.value === condition.targetFatigue)?.label ?? "미선택"], ["컨디션", conditionOptions.find((item) => item.value === condition.condition)?.label ?? "미선택"], ["수면", sleepOptions.find((item) => item.value === condition.sleep)?.label ?? "미선택"], ["음주", alcoholOptions.find((item) => item.value === condition.alcohol)?.label ?? "미선택"]].map(([label, value]) => <Box key={label} sx={{ alignItems: "center", border: { lg: "none", xs: 1 }, borderBottom: { lg: 1 }, borderColor: value === "미선택" ? "divider" : { lg: "divider", xs: "primary.main" }, borderRadius: { lg: 0, xs: 999 }, display: "flex", gap: 1.5, justifyContent: "space-between", px: { lg: 0, xs: 1.25 }, py: { lg: 1, xs: 0.5 } }}><Typography color="text.secondary" sx={{ fontSize: kioskText.meta, fontWeight: 700 }}>{label}</Typography><Typography sx={{ color: value === "미선택" ? "text.secondary" : "primary.main", fontSize: kioskText.body, fontWeight: 900, textAlign: "right" }}>{value}</Typography></Box>)}</Box>
                {trainerPromptDecision.kind === "error" ? <Alert action={<Button color="inherit" onClick={kioskRecommendation.retry}>다시 확인</Button>} severity="warning">트레이너 추천 프로그램을 확인하지 못했습니다. 평소처럼 운동을 선택할 수 있습니다.</Alert> : null}
                {programState.status === "error" ? <Alert severity="error">{programState.message}</Alert> : null}
                {programState.status === "ready" && runtimePrograms.length === 0 ? <EmptyState title="현재 조건에 맞는 추천 프로그램이 없습니다." description="컨디션을 조정하거나 Condition Lab에서 프로그램을 추가해 주세요." /> : null}
              </Stack>
            </KioskSidePanel>
          </Box>
        </Box>
      ) : null}

      {currentStep === 3 && selectedTargets.length > 1 ? <MultiTargetRecommendations condition={condition} groups={targetRecommendationGroups} onBack={() => setCurrentStep(2)} onProceed={enterMultiTargetBuilder} onSelect={selectTargetRecommendation} /> : null}
      {currentStep === 3 && selectedTargets.length <= 1 ? <Box data-kiosk-step="recommendation" sx={stepFrameSx}>
        <Stack alignItems={{ sm: "center", xs: "stretch" }} direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={1.5} sx={{ flex: "none" }}><Stack alignItems="baseline" columnGap={1.5} direction="row" flexWrap="wrap" rowGap={0.25} sx={{ minWidth: 0 }}><Typography component="h1" sx={pageTitleSx}>오늘의 추천 프로그램</Typography><Typography color="text.secondary" sx={{ fontSize: kioskText.body }}>컨디션을 기준으로 가장 적합한 프로그램입니다.</Typography></Stack><Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => setCurrentStep(2)} sx={{ alignSelf: { sm: "center", xs: "flex-start" }, flex: "none", fontSize: 18, minHeight: kiosk.compactTouchTarget }}>컨디션 수정</Button></Stack>
        {/* Landscape (lg+): the right column is content-sized — analysis row (shrinks and scrolls when the viewport is short), CTA directly below it, leftover height in a trailing empty row instead of stretching the analysis box. */}
        {recommendation && selectedRecommendationProgram ? <Box sx={{ ...stepBodyGridSx, gridTemplateAreas: { lg: '"main insights" "main actions" "main ."', xs: '"scroll" "actions"' }, gridTemplateColumns: { lg: `minmax(0, 1fr) ${kioskLayout.sidePanelWidth}`, xs: "minmax(0, 1fr)" }, gridTemplateRows: { lg: "minmax(0, auto) auto minmax(0, 1fr)", xs: "minmax(0, 1fr) auto" } }}>
          <Box data-kiosk-scroll="recommendation" sx={{ display: { lg: "contents", xs: "flex" }, flexDirection: "column", gap: kioskLayout.columnGap, gridArea: "scroll", minHeight: 0, overflowY: "auto" }}>
            <Box aria-label="추천 프로그램" component="section" sx={{ alignSelf: { lg: "start" }, bgcolor: palette.surfaceSection, border: 1, borderColor: "primary.main", borderRadius: `${palette.radiusMd}px`, display: "flex", flex: "none", flexDirection: "column", gridArea: "main", maxHeight: { lg: "100%" }, minHeight: 0, minWidth: 0, overflow: "hidden" }}>
              <Stack alignItems="center" direction="row" spacing={2} sx={{ bgcolor: palette.primaryGoldMuted, borderBottom: 1, borderColor: palette.borderAccent, flex: "none", px: kioskLayout.panelPadding, py: { lg: 1.5, md: 3, xs: 1.5 } }}><Box sx={{ alignItems: "center", bgcolor: "rgba(0,0,0,.16)", border: 1, borderColor: "primary.main", borderRadius: `${palette.radiusSm}px`, display: { sm: "flex", xs: "none" }, flex: "none", justifyContent: "center", p: 0.5 }}><MuscleSilhouette active area={categoryToBodyArea(selectedRecommendationProgram.category)} /></Box><Box sx={{ minWidth: 0 }}><Typography color="primary.main" fontWeight={900} sx={{ fontSize: kioskText.meta, letterSpacing: "0.08em" }}>{selectedRecommendationRank === 1 ? "BEST" : `${String(selectedRecommendationRank).padStart(2, "0")} · 추천 프로그램`}</Typography><Typography component="h2" sx={{ fontSize: { md: 34, xs: 28 }, fontWeight: 900, lineHeight: 1.2, overflowWrap: "anywhere" }}>{selectedRecommendationProgram.title}</Typography><Typography color="text.secondary" sx={{ fontSize: kioskText.body, fontWeight: 700 }}>{getCategoryLabel(selectedRecommendationProgram.category)} · {getDifficultyLabel(selectedRecommendationProgram.difficulty)} · {selectedRecommendationExercises.length}개 운동 · {selectedRecommendationPlannedSetCount}세트</Typography></Box></Stack>
              <Box aria-hidden="true" sx={{ borderBottom: 1, borderColor: "divider", color: "text.secondary", display: "grid", flex: "none", fontSize: kioskText.meta, fontWeight: 800, gap: 1.5, gridTemplateColumns: "48px minmax(0, 1fr) auto", px: kioskLayout.panelPadding, py: { lg: 0.75, md: 1.5, xs: 0.75 } }}><span>순서</span><span>운동</span><span>세트</span></Box>
              <Box data-kiosk-scroll="recommendation-exercises" sx={{ flex: "1 1 auto", minHeight: 0, overflowY: { lg: "auto", xs: "visible" } }}>{selectedRecommendationExercises.map((exercise, index) => <Box key={exercise.id} sx={{ alignItems: "center", borderColor: "divider", borderTop: index ? 1 : 0, display: "grid", gap: 1.5, gridTemplateColumns: "48px minmax(0, 1fr) auto", minHeight: { lg: 52, md: 92, xs: 52 }, px: kioskLayout.panelPadding, py: { lg: 1, md: 2, xs: 1 } }}><Typography color="primary.main" fontWeight={900} sx={{ fontSize: kioskText.body }}>{String(exercise.order).padStart(2, "0")}</Typography><Typography sx={{ fontSize: { lg: 20, md: 25, xs: 18 }, fontWeight: 800, lineHeight: 1.35, overflowWrap: "anywhere" }}>{exercise.name}</Typography><Typography color="text.secondary" fontWeight={800} sx={{ fontSize: { lg: 18, md: 20, xs: 16 }, letterSpacing: "0.01em", pl: 1, whiteSpace: "nowrap" }}>{formatRecommendationSets(exercise)}</Typography></Box>)}</Box>
            </Box>
            <Box aria-label="추천 분석" component="aside" sx={{ bgcolor: palette.surfaceSection, border: 1, borderColor: "divider", borderRadius: `${palette.radiusMd}px`, flex: "none", gridArea: "insights", minHeight: 0, overflowY: { lg: "auto" }, p: kioskLayout.panelPadding }}>
              <Typography sx={{ color: "text.secondary", fontSize: kioskText.meta, fontWeight: 800, letterSpacing: "0.06em", mb: 1.25 }}>추천 분석</Typography>
              <Stack spacing={2}>
                <RecommendationSummarySplit condition={condition} recommendation={recommendation} trace={recommendationTrace} />
                <RecommendationAlternativeCards condition={condition} rankedPrograms={rankedPrograms} selectedProgramId={selectedRecommendationProgram.id} onSelect={selectProgramForBuilder} />
              </Stack>
            </Box>
          </Box>
          <Box data-kiosk-actions="" sx={{ bgcolor: palette.surfaceSection, border: 1, borderColor: "divider", borderRadius: `${palette.radiusMd}px`, borderTop: { lg: 1, xs: `2px solid ${palette.primaryGold}` }, boxShadow: { lg: "none", xs: "0 -12px 28px rgba(0, 0, 0, 0.45)" }, alignItems: { lg: "stretch", sm: "center", xs: "stretch" }, display: "flex", flexDirection: { lg: "column", sm: "row", xs: "column" }, gap: 1.5, gridArea: "actions", p: { md: 2, xs: 1.5 } }}>
            <Box sx={{ display: { lg: "none", xs: "block" }, flex: "1 1 auto", minWidth: 0 }}><Typography color="primary.main" fontWeight={900} sx={{ fontSize: kioskText.meta }}>선택한 프로그램</Typography><Typography noWrap sx={{ fontSize: kioskText.primaryValue, fontWeight: 900 }}>{selectedRecommendationProgram.title}</Typography><Typography color="text.secondary" sx={{ fontSize: kioskText.meta, fontWeight: 700 }}>{selectedRecommendationExercises.length}개 운동 · {selectedRecommendationPlannedSetCount}세트</Typography></Box>
            <Stack spacing={1} sx={{ flex: "none", minWidth: { lg: 0, sm: 380 } }}><Button endIcon={<ArrowForwardIcon />} fullWidth variant="contained" onClick={() => enterBuilderForProgram(selectedRecommendationProgram)} sx={portraitPrimaryActionSx}>이 프로그램으로 진행하기</Button><Button color="inherit" fullWidth variant="outlined" onClick={() => setCurrentStep(4)} sx={{ color: "text.primary", fontSize: { lg: 16, md: 18, xs: 16 }, fontWeight: 800, minHeight: { lg: kiosk.compactTouchTarget, md: 64, xs: kiosk.compactTouchTarget } }}>운동 구성 편집하기</Button></Stack>
          </Box>
        </Box> : <EmptyState title="추천 프로그램이 없습니다." description="컨디션을 조정해 주세요." />}
      </Box> : null}
      {currentStep === 3 && selectedTargets.length <= 1 ? (
        <Box sx={{ ...centeredWorkflowSx(1080), display: "none", maxHeight: "100%", minHeight: 0, overflow: "hidden" }}>
          <Stack spacing={{ md: 3, xs: 2.5 }} sx={{ maxHeight: "100%" }}>
            <Stack direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={2}><Box><Typography sx={{ fontSize: { md: 46, xs: 34 }, fontWeight: 900, lineHeight: 1.15 }}>오늘의 추천 프로그램</Typography><Typography color="text.secondary" sx={{ fontSize: { md: 23, xs: 18 }, lineHeight: 1.5, mt: 1 }}>컨디션을 기준으로 가장 적합한 순서로 추천했어요.</Typography></Box><Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => setCurrentStep(2)} sx={{ alignSelf: { sm: "center", xs: "flex-start" }, fontSize: 18, minHeight: 58 }}>컨디션 수정</Button></Stack>
            {programState.status === "loading" ? <LoadingState message="운동 프로그램을 불러오는 중입니다." /> : null}
            {programState.status === "error" ? <ErrorState message={programState.message} /> : null}
            {recommendation && selectedRecommendationProgram ? <Stack spacing={{ md: 2.25, xs: 2 }} sx={{ flex: "1 1 auto", minHeight: 0, overflowY: { md: "auto", xs: "visible" }, pr: { md: 1, xs: 0 } }}>
<Card sx={{ bgcolor: palette.primaryGoldMuted, border: 2, borderColor: "primary.main", boxShadow: palette.shadowAccentStrong, flex: "0 0 auto" }}>
<CardContent sx={{ p: { md: 3.5, xs: 2.5 } }}>
<Stack spacing={2.25}>
<Stack direction="row" justifyContent="space-between">
<Typography color="primary.main" sx={{ fontSize: { md: 20, xs: 16 }, fontWeight: 900, letterSpacing: "0.13em" }}>{String(selectedRecommendationRank).padStart(2, "0")} · {selectedRecommendationRank === 1 ? "BEST MATCH" : "선택한 추천"}</Typography>
<Typography color="primary.main" fontWeight={900}>높은 적합도 ●●●</Typography>
</Stack>
<Stack direction={{ md: "row", xs: "column" }} spacing={3}>
<Box sx={{ alignItems: "center", bgcolor: "rgba(0, 0, 0, 0.16)", border: 1, borderColor: "primary.main", borderRadius: `${palette.radiusMd}px`, display: "flex", flex: "0 0 auto", justifyContent: "center", minHeight: { md: 205, xs: 150 }, minWidth: { md: 190, xs: "100%" } }}>
<MuscleSilhouette active area={categoryToBodyArea(selectedRecommendationProgram.category)} large />
</Box>
<Stack justifyContent="center" spacing={1.15} sx={{ minWidth: 0 }}>
<Typography sx={{ fontSize: { md: 44, xs: 33 }, fontWeight: 900, lineHeight: 1.18 }}>{selectedRecommendationProgram.title}</Typography>
<Typography color="text.secondary" sx={{ fontSize: { md: 21, xs: 17 }, fontWeight: 700 }}>{getCategoryLabel(selectedRecommendationProgram.category)} · {getDifficultyLabel(selectedRecommendationProgram.difficulty)} · {selectedRecommendationExercises.length}개 운동 · {selectedRecommendationPlannedSetCount}세트</Typography>
<Typography color="text.secondary" sx={{ fontSize: { md: 21, xs: 17 }, lineHeight: 1.45 }}>오늘 가장 추천하는 프로그램입니다.</Typography>
</Stack>
</Stack>
<Button endIcon={<ArrowForwardIcon sx={{ fontSize: 34 }} />} variant="contained" onClick={() => { selectProgramForBuilder(selectedRecommendationProgram); setCurrentStep(4); }} sx={{ fontSize: { md: 31, xs: 24 }, fontWeight: 900, minHeight: { md: 98, xs: 80 } }}>이 프로그램으로 시작하기</Button>
</Stack>
</CardContent>
</Card>
<Grid container spacing={2}>
<Grid item md={7} xs={12}>
<Card sx={{ ...infoCardSx, height: "100%" }}>
<CardContent sx={{ p: { md: 2.5, xs: 2 } }}>
<Typography sx={{ fontSize: { md: 23, xs: 20 }, fontWeight: 900 }}>운동 구성</Typography>
<Stack spacing={0} sx={{ maxHeight: { md: 320, xs: 260 }, mt: 1.25, overflowY: "auto" }}>{selectedRecommendationExercises.map((exercise, index) => <Stack key={exercise.id} alignItems="center" direction="row" justifyContent="space-between" spacing={1.25} sx={{ borderTop: index ? 1 : 0, borderColor: "divider", minHeight: 48, py: 0.75 }}>
<Stack alignItems="center" direction="row" spacing={1.25} sx={{ minWidth: 0 }}>
<FitnessCenterIcon color="primary" sx={{ fontSize: 22 }} />
<Typography color="primary.main" fontWeight={900}>{String(exercise.order).padStart(2, "0")}</Typography>
<Typography noWrap sx={{ fontSize: { md: 19, xs: 16 }, fontWeight: 800 }}>{exercise.name}</Typography>
</Stack>
<Typography color="text.secondary" fontWeight={800}>{formatRecommendationSets(exercise)}</Typography>
</Stack>)}</Stack>
</CardContent>
</Card>
</Grid>
<Grid item md={5} xs={12}>
<Card sx={{ ...infoCardSx, height: "100%" }}>
<CardContent sx={{ p: { md: 2.5, xs: 2 } }}>
<Typography sx={{ fontSize: { md: 23, xs: 20 }, fontWeight: 900 }}>추천 이유</Typography>
<Stack spacing={1} sx={{ mt: 1.25 }}>{selectedRecommendationFactors.slice(0, 3).map((factor) => <Stack key={`${factor.key}-${factor.reason}`} alignItems="center" direction="row" spacing={1.1} sx={{ bgcolor: palette.surfaceInteractive, border: 1, borderColor: "divider", borderRadius: `${palette.radiusSm}px`, minHeight: 46, px: 1.25 }}>
<CheckCircleIcon color="primary" sx={{ fontSize: 22 }} />
<Box>
<Typography sx={{ fontSize: { md: 17, xs: 15 }, fontWeight: 900 }}>{factorDisplayLabel(factor)}</Typography>
<Typography color="text.secondary" sx={{ fontSize: { md: 14, xs: 12 } }}>{factorDisplayReason(factor)}</Typography>
</Box>
</Stack>)}</Stack>
</CardContent>
</Card>
</Grid>
</Grid>
<Box>
<Typography sx={{ fontSize: { md: 22, xs: 19 }, fontWeight: 900, mb: 1.25 }}>다른 추천</Typography>
<Stack spacing={1.1}>{getSingleTargetRecommendationAlternatives(rankedPrograms, selectedRecommendationProgram.id).map(({ program, rank }) => { const isBest = rank === 1; const selected = selectedRecommendationProgram.id === program.id; return <CardActionArea key={program.id} aria-pressed={selected} onClick={() => selectProgramForBuilder(program)} sx={{ bgcolor: selected ? palette.primaryGoldMuted : palette.surfaceInteractive, border: 1, borderColor: selected ? "primary.main" : "divider", borderRadius: `${palette.radiusSm}px`, minHeight: { md: 88, xs: 76 }, px: { md: 2.5, xs: 2 }, "&:hover": { borderColor: "primary.main" }, "&:focus-visible": { outline: `3px solid ${palette.primaryGoldGlowStrong}`, outlineOffset: 3 } }}>
<Stack alignItems="center" direction="row" justifyContent="space-between" spacing={2}>
<Stack alignItems="center" direction="row" spacing={1.5} sx={{ minWidth: 0 }}>
<Typography color="primary.main" sx={{ fontSize: { md: 21, xs: 18 }, fontWeight: 900 }}>{String(rank).padStart(2, "0")} {isBest ? "BEST" : ""}</Typography>
<MuscleSilhouette active area={categoryToBodyArea(program.category)} />
<Box sx={{ minWidth: 0 }}>
<Typography noWrap sx={{ fontSize: { md: 27, xs: 21 }, fontWeight: 800 }}>{program.title}</Typography>
<Typography color="text.secondary" sx={{ fontSize: { md: 16, xs: 13 } }}>{getCategoryLabel(program.category)} · {getDifficultyLabel(program.difficulty)} · {program.exercises.length}개 운동</Typography>
</Box>
</Stack>{selected ? <CheckCircleIcon color="primary" sx={{ fontSize: 30 }} /> : <ArrowForwardIcon color="primary" sx={{ fontSize: 30 }} />}</Stack>
</CardActionArea>; })}</Stack>
</Box>
</Stack> : <EmptyState title={condition.workoutTarget === "RECOVERY" ? "현재 등록된 회복 프로그램이 없습니다." : "선택한 부위의 프로그램이 없습니다."} description="다른 운동 부위를 선택하거나 처음으로 돌아가 주세요." />}
            <Button endIcon={<ArrowForwardIcon />} variant="outlined" onClick={beginManualWorkout} sx={{ alignSelf: "center", borderColor: "primary.main", color: "text.primary", fontSize: { md: 21, xs: 18 }, minHeight: { md: 76, xs: 68 }, minWidth: { md: 360, xs: "100%" } }}>원하는 운동으로 직접 구성하기</Button>
            <ExercisePicker disabledExerciseIds={new Set()} errorMessage={catalogState.status === "error" ? catalogState.message : undefined} exercises={catalogOptions} loading={catalogState.status === "loading"} open={manualPickerOpen} onClose={cancelManualWorkout} onSelect={selectManualFirstExercise} />
          </Stack>
        </Box>
      ) : null}
      {currentStep === 4 ? (
        <Box sx={{ ...centeredWorkflowSx(1180), display: "flex", flexDirection: "column", height: "100%", minHeight: 0, overflow: "hidden", px: { md: 3, xs: 0 } }}>
          <Box sx={{ alignItems: "stretch", display: "flex", flex: "1 1 auto", flexDirection: "column", justifyContent: "center", minHeight: 0, overflow: "hidden", py: { md: 2, xs: 1 } }}>
            <Stack spacing={2.5} sx={{ flex: "0 1 auto", maxHeight: "100%", minHeight: 0, width: "100%" }}>
              <Stack direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={1.5}>
                <Stack spacing={0.75}>
                  <Typography sx={{ fontSize: { md: 46, xs: 34 }, fontWeight: 900, lineHeight: 1.15 }}>운동 구성</Typography>
                  <Typography color="text.secondary" sx={{ fontSize: { md: 23, xs: 18 }, lineHeight: 1.5 }}>추천된 운동을 확인하고 필요한 부분을 조정하세요.</Typography>
                </Stack>
                {recommendationSource
                  ? <Stack direction="row" spacing={1}><Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => { setCurrentStep(1); setRecommendationSource(null); setBuilderHistory(null); }}>추천 프로그램 다시 선택</Button></Stack>
                  : <Stack direction="row" spacing={1}><Button startIcon={<ArrowBackIcon />} variant="text" onClick={() => setCurrentStep(3)}>추천으로 돌아가기</Button><Button startIcon={<ArrowBackIcon />} variant="outlined" onClick={() => { setCurrentStep(3); if (manualMode) { setManualMode(false); setBuilderHistory(null); } }}>다른 프로그램 보기</Button></Stack>}
              </Stack>
              <Stack alignItems="center" direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={1} sx={{ bgcolor: palette.surfaceInteractive, borderBottom: 1, borderColor: "divider", px: { md: 2, xs: 1 }, py: 1.5 }}><Typography sx={{ fontSize: { md: 22, xs: 18 }, fontWeight: 800 }}>{builderState?.title}</Typography><Typography color="text.secondary" sx={{ fontSize: { md: 21, xs: 17 }, fontWeight: 700 }}>{builderState?.exercises.length ?? 0}개 운동 · {builderState?.exercises.reduce((sum, exercise) => sum + exercise.plannedSets, 0) ?? 0}세트</Typography></Stack>
              <Stack spacing={1.5} sx={{ maxHeight: { md: "42vh", xs: "36vh" }, minHeight: 0, overflowY: "auto", pr: { md: 1, xs: 0 } }}>
                {(builderState?.exercises ?? []).map((exercise, index, exercises) => (
                  <SnapshotExerciseBuilderRow
                    catalogOptions={catalogOptions}
                    exercise={exercise}
                    guided
                    index={index}
                    key={exercise.id}
                    onDelete={() => setBuilderHistory((current) => (current ? snapshotBuilderService.remove(current, exercise.id) : current))}
                    onDuplicate={() => undefined}
                    onMoveDown={() => setBuilderHistory((current) => (current ? snapshotBuilderService.move(current, exercise.id, "down") : current))}
                    onMoveUp={() => setBuilderHistory((current) => (current ? snapshotBuilderService.move(current, exercise.id, "up") : current))}
                    onPatch={(patch) => setBuilderHistory((current) => (current ? snapshotBuilderService.patchExercise(current, exercise.id, patch) : current))}
                    onPreset={() => undefined}
                    prescription
                    total={exercises.length}
                  />
                ))}
              </Stack>
              <Stack alignItems="center" spacing={1.5}><Button disabled={(builderState?.exercises.length ?? 0) >= 8} startIcon={<AddIcon sx={{ fontSize: 28 }} />} variant="outlined" onClick={() => setAddPickerOpen(true)} sx={{ fontSize: { md: 25, xs: 21 }, minHeight: { md: 78, xs: 68 }, minWidth: { md: 300, xs: "100%" } }}>{(builderState?.exercises.length ?? 0) >= 8 ? "운동은 최대 8개까지" : "운동 추가"}</Button>{(builderState?.exercises.length ?? 0) > 8 ? <Alert severity="warning">운동 {builderState?.exercises.length}개 / 최대 8개 — 운동 종목을 8개 이하로 조정해 주세요.</Alert> : null}<Button disabled={!builderState?.exercises.length || (builderState?.exercises.length ?? 0) > 8} endIcon={<ArrowForwardIcon sx={{ fontSize: 32 }} />} variant="contained" onClick={() => setCurrentStep(5)} sx={{ fontSize: { md: 30, xs: 24 }, minHeight: { md: 94, xs: 80 }, minWidth: { md: 540, xs: "100%" } }}>출력 준비하기</Button></Stack>
              <ExercisePicker disabledExerciseIds={duplicateCatalogIds} errorMessage={catalogState.status === "error" ? catalogState.message : undefined} exercises={catalogOptions} loading={catalogState.status === "loading"} open={addPickerOpen} onClose={() => setAddPickerOpen(false)} onConfirmSelection={addExercisesToBuilder} onSelect={() => undefined} selectionLimit={Math.max(0, 8 - (builderState?.exercises.length ?? 0))} selectionMode="multiple" />
            </Stack>
          </Box>
        </Box>
      ) : null}
      {currentStep === 5 ? (
        <Card sx={{ ...centeredWorkflowSx(kiosk.contentMaxWidth), display: "flex", flex: "1 1 auto", flexDirection: "column", minHeight: 0, overflow: "hidden", "@media (orientation: portrait)": { maxWidth: kiosk.portraitContentWidth } }}>
          <CardContent sx={{ display: "flex", flex: "1 1 auto", flexDirection: "column", minHeight: 0, overflow: "hidden", p: { md: 4, xs: 2.5 } }}>
            <Stack spacing={3} sx={{ height: "100%", justifyContent: "center", minHeight: 0 }}>
              <Stack direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={1.5}>
                <Stack spacing={0.75}>
                  <Typography variant="h1">추천 분석</Typography>
                  <Typography color="text.secondary">현재 상태와 실제 프로그램 구성을 함께 확인하세요.</Typography>
                </Stack>
              </Stack>
              <Card sx={{ ...infoCardSx, height: "auto" }}><CardContent sx={{ py: 1.5 }}><Stack direction="row" flexWrap="wrap" gap={1}><Chip label={selectedMember?.displayName ?? "회원"} /><Chip label={recentWorkout ? `${formatDaysAgo(recentWorkout.daysAgo)} · ${recentWorkout.title}` : "최근 운동 없음"} variant="outlined" /><Chip label={`오늘 ${condition.workoutTarget ? getCategoryLabel(condition.workoutTarget) : "미선택"}`} variant="outlined" /><Chip label={`피로도 ${targetFatigueOptions.find((item) => item.value === condition.targetFatigue)?.label ?? "미선택"}`} variant="outlined" /><Chip label={`수면 ${sleepOptions.find((item) => item.value === condition.sleep)?.label ?? "미선택"}`} variant="outlined" /><Chip label={`컨디션 ${conditionOptions.find((item) => item.value === condition.condition)?.label ?? "미선택"}`} variant="outlined" /><Chip label={condition.alcohol === "YES" ? "음주 있음" : "음주 없음"} variant="outlined" /></Stack></CardContent></Card>
              {!snapshotValidation.valid ? <Alert severity="warning">{snapshotValidation.errors[0]}</Alert> : null}
              {catalogState.status === "loading" ? <LoadingState message="Exercise Catalog를 불러오는 중입니다." /> : null}
              {catalogState.status === "error" ? <Alert severity="warning">{catalogState.message}</Alert> : null}
              <Grid container spacing={2.5} sx={{ minHeight: 0 }}>
                <Grid item md={4} xs={12}><RecommendationTraceCard condition={condition} recommendation={recommendation} trace={recommendationTrace} /></Grid>
                <Grid item md={8} xs={12}><Card sx={{ ...infoCardSx, borderColor: "primary.main", borderWidth: 2, boxShadow: palette.shadowAccent }}><CardContent sx={{ p: { md: 3, xs: 2 } }}><Stack spacing={2}><Stack direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={2}><Stack direction="row" spacing={1.5}><MuscleSilhouette active area={builderState ? categoryToBodyArea(builderState.category) : "NONE"} /><Box><Chip color="primary" label="BEST" size="small" /><Typography sx={{ fontSize: { md: 28, xs: 22 }, mt: 0.75 }} variant="h2">{builderState?.title}</Typography><Typography color="text.secondary">{builderState ? getCategoryLabel(builderState.category) : ""} · {builderState ? getDifficultyLabel(builderState.difficulty) : ""}</Typography></Box></Stack><Stack direction="row" flexWrap="wrap" gap={1}><Chip label={`${builderState?.exercises.length ?? 0}개 운동`} /><Chip label={`${builderState?.exercises.reduce((sum, item) => sum + item.plannedSets, 0) ?? 0}세트`} variant="outlined" /></Stack></Stack><Box sx={{ bgcolor: palette.primaryGoldMuted, borderRadius: `${palette.radiusMd}px`, p: 1.5 }}><Typography color="primary.main" fontWeight={900} variant="caption">추천 포인트</Typography><Typography sx={{ mt: 0.5 }}>{displayRecommendationReason}</Typography></Box><Box sx={{ border: 1, borderColor: "divider", borderRadius: `${palette.radiusMd}px`, maxHeight: { md: 290, xs: 260 }, overflowY: "auto" }}>{(builderState?.exercises ?? []).map((exercise) => <Box key={exercise.id} sx={{ alignItems: "center", bgcolor: palette.surfaceInteractive, borderTop: exercise.order > 1 ? 1 : 0, borderColor: "divider", display: "grid", gap: 1.5, gridTemplateColumns: { sm: "42px minmax(0, 1fr) auto", xs: "36px minmax(0, 1fr)" }, px: 2, py: 1.25 }}><Typography color="primary.main" fontWeight={900}>{String(exercise.order).padStart(2, "0")}</Typography><Box><Typography fontWeight={900}>{exercise.name}</Typography><Typography color="text.secondary" variant="body2">{exercise.memo || "운동 목표에 맞춰 정확한 자세로 진행하세요."}</Typography></Box><Chip label={`${exercise.plannedSets} SET`} size="small" sx={{ gridColumn: { sm: "auto", xs: "2" } }} variant="outlined" /></Box>)}</Box></Stack></CardContent></Card></Grid>
              </Grid>
              <Stack direction={{ sm: "row", xs: "column" }} justifyContent="space-between" spacing={1.5}><Button startIcon={<ArrowBackIcon />} variant="text" onClick={() => setCurrentStep(4)} sx={{ minHeight: kiosk.standardControlHeight }}>운동 구성 편집하기</Button><Button disabled={!snapshotValidation.valid || !selectedMember || !snapshotValues || (!manualMode && !recommendationSource && !snapshotSourceProgram)} endIcon={<ArrowForwardIcon />} startIcon={<PrintIcon />} variant="contained" onClick={goPrintPreview} sx={{ fontSize: 18, minHeight: kiosk.primaryActionHeight, minWidth: 300 }}>{manualMode ? "이 구성으로 진행하기" : "이 프로그램으로 진행하기"}</Button></Stack>
            </Stack>
          </CardContent>
        </Card>
      ) : null}
    </Stack>
  );
};

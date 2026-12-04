import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRecommendationCardExercises, formatRecommendationSets, programPlannedSetTotal, programPrescriptionSets, UNSPECIFIED_BASE_SETS } from "../src/features/printing/services/recommendationCardPresentationService";
import { createSnapshotBuilderState } from "../src/features/printing/services/snapshotBuilderService";
import { mapSessionPrescriptionExercises } from "../src/features/workout-sessions/services/sessionPrescriptionMapper";
import type { Program } from "../src/features/programs/types/program.types";

const program = (sets: number[]): Program => ({
  id: "recommendation-card-fixture" as Program["id"],
  title: "추천 카드 fixture",
  schemaVersion: 1,
  category: "CHEST",
  difficulty: "GENERAL",
  memo: "",
  favorite: false,
  exercises: sets.map((baseSets, index) => ({
    id: `row-${index + 1}`,
    catalogExerciseId: `exercise-${index + 1}`,
    name: `운동 ${index + 1}`,
    displayName: `운동 ${index + 1}`,
    order: index + 1,
    sets: baseSets,
    memo: "",
  })),
  createdAt: new Date(),
  updatedAt: new Date(),
  usageCount: 0,
  isArchived: false,
});

const neutral = { condition: "NORMAL" as const, sleep: "NORMAL" as const, alcohol: "NO" as const };
const sessionRows = (state: ReturnType<typeof createSnapshotBuilderState>) =>
  mapSessionPrescriptionExercises(state.exercises, new Map(state.exercises.map((exercise) => [exercise.id, { id: exercise.catalogExerciseId ?? exercise.id, name: exercise.name }])));

// Case A: all base sets are one (the Program Studio default), the neutral daily prescription is three.
const fourState = createSnapshotBuilderState(program([1, 1, 1, 1]), neutral);
const fourCard = createRecommendationCardExercises(fourState.exercises);
assert.equal(fourCard.length, 4);
assert.deepEqual(fourCard.map(({ order, baseSets, plannedSets }) => [order, baseSets, plannedSets]), [[1, 1, 3], [2, 1, 3], [3, 1, 3], [4, 1, 3]]);
assert.ok(fourCard.every((exercise) => formatRecommendationSets(exercise) === "3 SET"), "the default base 1 is never shown as 기본 1세트");
assert.deepEqual(sessionRows(fourState).map(({ order, plannedSets }) => [order, plannedSets]), fourCard.map(({ order, plannedSets }) => [order, plannedSets]));

// Case B: the presentation keeps every ordered row; its scroll container belongs to the UI, not this data model.
const sixState = createSnapshotBuilderState(program([1, 2, 3, 4, 5, 1]), neutral);
const sixCard = createRecommendationCardExercises(sixState.exercises);
assert.equal(sixCard.length, 6);
assert.deepEqual(sixCard.map(({ order }) => order), [1, 2, 3, 4, 5, 6]);
assert.deepEqual(sessionRows(sixState).map(({ order, plannedSets }) => [order, plannedSets]), sixCard.map(({ order, plannedSets }) => [order, plannedSets]));

// Case C: the concise label is used when base and today values already agree.
const equalState = createSnapshotBuilderState(program([3]), neutral);
assert.equal(formatRecommendationSets(createRecommendationCardExercises(equalState.exercises)[0]), "3 SET");

// Case D: default base sets (1) carry no trainer intent and are hidden; real base sets stay visible.
assert.equal(UNSPECIFIED_BASE_SETS, 1, "matches Condition Lab DEFAULT_BASE_SETS");
assert.equal(formatRecommendationSets({ baseSets: 1, plannedSets: 3 }), "3 SET", "default base 1 hides the base label");
assert.equal(formatRecommendationSets({ baseSets: 1, plannedSets: 1 }), "1 SET", "default base 1 with planned 1");
assert.equal(formatRecommendationSets({ baseSets: 5, plannedSets: 4 }), "오늘 4세트 · 기본 5세트", "real base sets are still shown");
assert.equal(formatRecommendationSets({ baseSets: 2, plannedSets: 3 }), "오늘 3세트 · 기본 2세트", "a small non-default base is still shown");
assert.equal(formatRecommendationSets({ baseSets: 3, plannedSets: 3 }), "3 SET", "equal sets");

// Case E: production-shaped program (every row stored with the default 1) never mentions 기본 on the card.
const productionShape = createSnapshotBuilderState(program([1, 1, 1, 1, 1, 1]), neutral);
const productionLabels = createRecommendationCardExercises(productionShape.exercises).map(formatRecommendationSets);
assert.deepEqual(productionLabels, ["3 SET", "3 SET", "3 SET", "3 SET", "3 SET", "3 SET"]);
assert.ok(productionLabels.every((label) => !label.includes("기본")));

// Case F: trainer recommendations (base == planned) keep their own sets.
assert.deepEqual([2, 3, 4, 5].map((sets) => formatRecommendationSets({ baseSets: sets, plannedSets: sets })), ["2 SET", "3 SET", "4 SET", "5 SET"]);

// Case G: other-program and multi-target totals/rows use today's planned sets, the same basis as the selected card.
const fiveDefault = program([1, 1, 1, 1, 1]);
assert.equal(programPlannedSetTotal(fiveDefault, neutral), 15, "5 exercises x 3 today = 15 (was the base total 5)");
assert.equal(programPlannedSetTotal(program([1, 2, 3, 4, 5, 1]), neutral), sixCard.reduce((sum, exercise) => sum + exercise.plannedSets, 0), "same total as the selected card");
const best = { targetFatigue: "NORMAL" as const, condition: "GOOD" as const, sleep: "ENOUGH" as const, alcohol: "NO" as const };
assert.equal(programPlannedSetTotal(fiveDefault, best), 20, "condition is applied to alternatives too");
const multiRows = programPrescriptionSets(program([1, 1, 5]), neutral);
assert.deepEqual(multiRows.map(formatRecommendationSets), ["3 SET", "3 SET", "오늘 3세트 · 기본 5세트"], "multi-target rows follow program row order and show today's sets");

// Case H: display-only change: the prescription that becomes the session is unchanged.
assert.deepEqual(sessionRows(productionShape).map(({ plannedSets }) => plannedSets), [3, 3, 3, 3, 3, 3]);

const flow = readFileSync("src/features/printing/components/QuickPrintFlow/QuickPrintFlow.tsx", "utf8");
assert.doesNotMatch(flow, /selectedRecommendationProgram\.exercises\.slice\(0, 4\)/, "recommendation cards do not truncate the exercise list");
assert.match(flow, /selectedRecommendationExercises\.map\(/, "recommendation cards render the planned-prescription rows");
assert.match(flow, /maxHeight: \{ md: 320, xs: 260 \},[\s\S]*overflowY: "auto"/, "long recommendation lists scroll inside their card");
assert.doesNotMatch(flow, /reduce\(\(sum, exercise\) => sum \+ exercise\.sets, 0\)/, "no screen totals the stored base sets");
assert.doesNotMatch(flow, /\{exercise\.sets\} SET/, "multi-target rows do not print the stored base sets");
assert.equal((flow.match(/programPlannedSetTotal\(program, condition\)/g) ?? []).length, 2, "alternative and multi-target totals use today's sets");

console.log("Recommendation card prescription checks: PASS (4-row, 6-row, equal-set parity, default base hidden, today-set totals, full-list scroll UI)");

import assert from "node:assert/strict";
import { mapProgramDocument } from "../src/features/programs/mappers/programMapper";
import { isBaseSetsConfigured, isExplicitBaseSets } from "../src/features/programs/services/programBaseSets";
import { conditionAdjustment, createMergedSnapshotBuilderHistory, createSnapshotBuilderState, recommendBaseAwarePlannedSets, recommendPlannedSets } from "../src/features/printing/services/snapshotBuilderService";
import { createRecommendationCardExercises, formatRecommendationSets, programPlannedSetTotal, programPrescriptionSets } from "../src/features/printing/services/recommendationCardPresentationService";
import { mapSessionPrescriptionExercises } from "../src/features/workout-sessions/services/sessionPrescriptionMapper";
import { programFromSessionPrescription } from "../src/features/printing/services/printPreviewAuthorityResolver";
import type { Program } from "../src/features/programs/types/program.types";
import type { WorkoutSessionRecord } from "../src/features/workout-sessions/domain/workoutSession.types";

type Condition = NonNullable<Parameters<typeof recommendPlannedSets>[0]>;

/** recommendPlannedSets exactly as on main before this change (8f9c3b0), kept as the legacy reference. */
const legacyReference = (input: Condition): number => {
  let sets = 3;
  if (input.condition === "GOOD" && input.sleep === "ENOUGH" && input.alcohol !== "YES" && input.targetFatigue !== "HIGH") sets += 1;
  if (input.targetFatigue === "HIGH") sets -= 1;
  if (input.condition === "BAD" || input.sleep === "LACK" || input.alcohol === "YES") sets -= 1;
  return Math.max(2, Math.min(5, sets));
};

// Every condition combination the kiosk can send, including null and missing values.
const pick = <T,>(values: readonly T[]) => [...values, null, undefined];
const conditions: Condition[] = [];
for (const targetFatigue of pick(["LOW", "NORMAL", "HIGH"] as const))
  for (const condition of pick(["GOOD", "NORMAL", "BAD"] as const))
    for (const sleep of pick(["ENOUGH", "NORMAL", "LACK"] as const))
      for (const alcohol of pick(["YES", "NO"] as const))
        conditions.push(Object.fromEntries(Object.entries({ targetFatigue, condition, sleep, alcohol }).filter(([, value]) => value !== undefined)) as Condition);
conditions.push({});
assert.equal(conditions.length, 501);

const BEST: Condition = { condition: "GOOD", sleep: "ENOUGH", alcohol: "NO", targetFatigue: "NORMAL" };
const NEUTRAL: Condition = { condition: "NORMAL", sleep: "NORMAL", alcohol: "NO", targetFatigue: "NORMAL" };
const LOW: Condition = { condition: "BAD", sleep: "NORMAL", alcohol: "NO", targetFatigue: "NORMAL" };
const LOWEST: Condition = { condition: "BAD", sleep: "NORMAL", alcohol: "NO", targetFatigue: "HIGH" };
const LEVELS = [["최저", LOWEST], ["낮음", LOW], ["보통", NEUTRAL], ["최고", BEST]] as const;

/** A program exactly as GET /v1/kiosk/programs sends it, mapped by the kiosk program repository's mapper. */
type ApiExercise = { sets?: unknown; baseSetsExplicit?: unknown };
const apiProgram = (id: string, rows: ApiExercise[], extra: Record<string, unknown> = {}): Program => mapProgramDocument(id, {
  id, title: `Program ${id}`, category: "LOWER_BODY", difficulty: "GENERAL", memo: "", favorite: false, usageCount: 0, isArchived: false,
  createdAt: new Date(0), updatedAt: new Date(0),
  exercises: rows.map((row, index) => ({ id: `${id}-row-${index + 1}`, catalogExerciseId: `${id}-exercise-${index + 1}`, name: `운동 ${index + 1}`, displayName: `운동 ${index + 1}`, memo: "", order: index + 1, ...row })),
  ...extra,
});
const explicit = (...sets: number[]) => sets.map((value) => ({ sets: value, baseSetsExplicit: true }));
const planned = (program: Program, condition: Condition) => createSnapshotBuilderState(program, condition).exercises.map((exercise) => exercise.plannedSets);

// 1. Legacy formula: unchanged behavior for every condition combination (0 differences).
assert.deepEqual(conditions.filter((condition) => recommendPlannedSets(condition) !== legacyReference(condition)), [], "legacy formula unchanged");
assert.deepEqual(LEVELS.map(([, condition]) => conditionAdjustment(condition)), [-2, -1, 0, 1], "four condition steps");
assert.deepEqual([...new Set(conditions.map(conditionAdjustment))].sort(), [-1, -2, 0, 1].sort(), "conditionAdjustment only yields -2..+1");
assert.equal(recommendPlannedSets(BEST), 4, "legacy BEST");
assert.equal(recommendPlannedSets(NEUTRAL), 3, "legacy NEUTRAL");
assert.equal(recommendPlannedSets(LOW), 2, "legacy LOW");
assert.equal(recommendPlannedSets(LOWEST), 2, "legacy LOWEST");

// 2. Production-shaped invariance: 26 active programs, 143 exercises, every row sets 1 and baseSetsExplicit false.
const productionPrograms = Array.from({ length: 26 }, (_, index) => apiProgram(`prod-${index + 1}`, Array.from({ length: index < 13 ? 5 : 6 }, () => ({ sets: 1, baseSetsExplicit: false }))));
assert.equal(productionPrograms.reduce((sum, program) => sum + program.exercises.length, 0), 143);
let comparisons = 0;
const differences: string[] = [];
for (const program of productionPrograms) {
  assert.equal(isBaseSetsConfigured(program), false);
  for (const condition of conditions) {
    const state = createSnapshotBuilderState(program, condition);
    const expected = legacyReference(condition);
    for (const exercise of state.exercises) {
      comparisons += 1;
      if (exercise.plannedSets !== expected || exercise.sets !== 1) differences.push(`${program.id} ${JSON.stringify(condition)} ${exercise.sets}/${exercise.plannedSets}`);
    }
    if (programPlannedSetTotal(program, condition) !== expected * program.exercises.length) differences.push(`${program.id} total`);
    if (createRecommendationCardExercises(state.exercises).some((exercise) => formatRecommendationSets(exercise) !== `${expected} SET`)) differences.push(`${program.id} card`);
  }
}
assert.equal(comparisons, 143 * 501);
assert.deepEqual(differences, [], "production-shaped programs: 0 differences");

// 3. Fully explicit programs: the agreed table (base x 최저/낮음/보통/최고).
const TABLE: Array<[number, number[]]> = [[1, [1, 1, 1, 1]], [2, [1, 1, 2, 2]], [3, [2, 2, 3, 4]], [4, [2, 3, 4, 5]], [5, [3, 4, 5, 5]], [6, [4, 5, 5, 5]], [10, [5, 5, 5, 5]]];
for (const [base, expected] of TABLE) {
  assert.deepEqual(LEVELS.map(([, condition]) => recommendBaseAwarePlannedSets(base, condition)), expected, `formula base ${base}`);
  const program = apiProgram(`explicit-${base}`, explicit(base));
  assert.equal(isBaseSetsConfigured(program), true);
  assert.deepEqual(LEVELS.map(([, condition]) => planned(program, condition)[0]), expected, `snapshot base ${base}`);
}
// Every condition combination stays an integer in 1..5 and follows the step of its condition.
for (const base of [1, 2, 3, 4, 5, 6, 10, 99]) for (const condition of conditions) {
  const value = recommendBaseAwarePlannedSets(base, condition);
  assert.ok(Number.isInteger(value) && value >= 1 && value <= 5, `base ${base} ${JSON.stringify(condition)} -> ${value}`);
}

// 4. Multiple exercises keep their own base: mixed bases [1,3,5], all explicit.
const multi = apiProgram("multi", explicit(1, 3, 5));
assert.deepEqual(planned(multi, NEUTRAL), [1, 3, 5]);
assert.deepEqual(planned(multi, BEST), [1, 4, 5]);
assert.deepEqual(planned(multi, LOW), [1, 2, 4]);
assert.deepEqual(planned(multi, LOWEST), [1, 2, 3]);

// 5. Readiness: one legacy row keeps the whole program on the legacy rule (no per-row mixing).
const mixed = apiProgram("mixed", [{ sets: 5, baseSetsExplicit: true }, { sets: 3, baseSetsExplicit: true }, { sets: 1, baseSetsExplicit: false }]);
assert.equal(isBaseSetsConfigured(mixed), false);
assert.deepEqual(planned(mixed, NEUTRAL), [3, 3, 3], "mixed program uses the legacy rule for every row");
assert.deepEqual(planned(mixed, LOW), [2, 2, 2]);
const nowExplicit = apiProgram("mixed", explicit(5, 3, 1));
assert.deepEqual(planned(nowExplicit, NEUTRAL), [5, 3, 1], "once the last row is explicit");
const fourAndOne = apiProgram("four-and-one", [...explicit(4, 4, 4, 4), { sets: 4, baseSetsExplicit: false }]);
assert.deepEqual(planned(fourAndOne, BEST), [4, 4, 4, 4, 4], "explicit 4 + legacy 1 -> legacy BEST 4 everywhere");
assert.equal(isBaseSetsConfigured(apiProgram("empty", [])), false, "a program without exercises is not configured");

// 6. Missing field / old API payload / non-boolean flag -> legacy.
const oldApi = apiProgram("old-api", [{ sets: 5 }, { sets: 3 }]);
assert.deepEqual(oldApi.exercises.map((exercise) => exercise.baseSetsExplicit), [false, false]);
assert.deepEqual(planned(oldApi, NEUTRAL), [3, 3], "old API payload without baseSetsExplicit");
for (const flag of ["true", 1, null, {}, undefined]) {
  const program = apiProgram("flag", [{ sets: 5, baseSetsExplicit: flag }]);
  assert.equal(program.exercises[0].baseSetsExplicit, false, `flag ${JSON.stringify(flag)}`);
  assert.deepEqual(planned(program, NEUTRAL), [3]);
}

// 7. Invalid base sets on an explicit row -> that row is not explicit -> the whole program falls back to legacy.
for (const sets of [undefined, Number.NaN, 0, -2, 2.5, "3", "", null, Number.POSITIVE_INFINITY]) {
  const program = apiProgram("invalid", [{ sets: 5, baseSetsExplicit: true }, { sets, baseSetsExplicit: true }]);
  assert.equal(program.exercises[1].baseSetsExplicit, false, `invalid sets ${String(sets)}`);
  assert.equal(isBaseSetsConfigured(program), false);
  assert.deepEqual(planned(program, NEUTRAL), [3, 3], `invalid sets ${String(sets)} -> whole program legacy`);
}
assert.equal(isExplicitBaseSets({ sets: 3, baseSetsExplicit: true }), true);
assert.equal(isExplicitBaseSets({ sets: 3 }), false);

// 8. Projection: the Kiosk API field survives the mapper; nothing else about the row changes.
const projected = apiProgram("projection", [{ sets: 4, baseSetsExplicit: true }, { sets: 2, baseSetsExplicit: false }]);
assert.deepEqual(projected.exercises.map(({ sets, baseSetsExplicit }) => [sets, baseSetsExplicit]), [[4, true], [2, false]]);

// 9. Archived programs: mapping is unchanged (isArchived kept, archived base sets 1..5 without the field stay legacy).
const archived = apiProgram("archived", [{ sets: 2 }, { sets: 5 }], { isArchived: true });
assert.equal(archived.isArchived, true);
assert.deepEqual(archived.exercises.map((exercise) => exercise.sets), [2, 5]);
assert.deepEqual(planned(archived, NEUTRAL), [3, 3]);

// 10. Base above 5: the builder still shows the 1..5 `sets` (existing clamp), plannedSets uses the Program's base.
const six = createSnapshotBuilderState(apiProgram("six", explicit(6)), LOWEST).exercises[0];
assert.deepEqual([six.sets, six.plannedSets], [5, 4]);

// 11. Merged multi-target recommendations: the first program follows its own readiness; rows joined from the other
// programs keep main's existing add-row default (4), with or without explicit base sets (out of scope here).
const merged = (first: Program) => createMergedSnapshotBuilderHistory([first, apiProgram("b", [{ sets: 5, baseSetsExplicit: false }])], NEUTRAL).present.exercises.map((exercise) => exercise.plannedSets);
assert.deepEqual(merged(apiProgram("a", explicit(5, 2))), [5, 2, 4]);
assert.deepEqual(merged(apiProgram("a", [{ sets: 1, baseSetsExplicit: false }, { sets: 1, baseSetsExplicit: false }])), [3, 3, 4], "legacy merge unchanged");

// 12. Card presentation (formatter unchanged): real base sets now differ from today's sets and are shown.
const cardText = (program: Program, condition: Condition) => createRecommendationCardExercises(createSnapshotBuilderState(program, condition).exercises).map(formatRecommendationSets);
assert.deepEqual(cardText(apiProgram("card", explicit(5, 3, 1)), LOW), ["오늘 4세트 · 기본 5세트", "오늘 2세트 · 기본 3세트", "1 SET"]);
assert.deepEqual(cardText(apiProgram("card", explicit(5, 3, 1)), NEUTRAL), ["5 SET", "3 SET", "1 SET"]);
assert.deepEqual(programPrescriptionSets(apiProgram("card", explicit(5, 3)), BEST), [{ baseSets: 5, plannedSets: 5 }, { baseSets: 3, plannedSets: 4 }]);
assert.equal(programPlannedSetTotal(apiProgram("card", explicit(5, 3, 1)), NEUTRAL), 9);

// 13. Session and print: explicit base 5 + LOW -> 4 in the session; print reads the session; later program edits do not represcribe.
const sessionProgram = apiProgram("session", explicit(5, 3));
const state = createSnapshotBuilderState(sessionProgram, LOW);
const card = createRecommendationCardExercises(state.exercises);
const sessionExercises = mapSessionPrescriptionExercises(state.exercises, new Map(state.exercises.map((exercise) => [exercise.id, { id: exercise.catalogExerciseId ?? exercise.id, name: exercise.name }])));
assert.deepEqual(sessionExercises.map((exercise) => exercise.plannedSets), [4, 2], "session plannedSets");
assert.deepEqual(sessionExercises.map((exercise) => exercise.plannedSets), card.map((exercise) => exercise.plannedSets), "card/session parity");
const session = { sessionId: "ws-base-aware", memberId: "member", programId: "session", programSnapshot: { title: "Program session" }, prescription: { sourceProgramId: "session", sourceProgramName: "Program session", exercises: sessionExercises } } as unknown as WorkoutSessionRecord;
const printed = programFromSessionPrescription(session);
assert.deepEqual(printed.exercises.map((exercise) => exercise.sets), [4, 2], "print parity");
// The trainer later changes the program to base 2/2; the stored session still prints 4/2.
const editedProgram = apiProgram("session", explicit(2, 2));
assert.deepEqual(planned(editedProgram, LOW), [1, 1]);
assert.deepEqual(programFromSessionPrescription(session).exercises.map((exercise) => exercise.sets), [4, 2], "historical reprint unchanged");
// The program rebuilt for print carries no baseSetsExplicit, so it can never be represcribed with the base-aware rule.
assert.equal(isBaseSetsConfigured(printed), false);

console.log(`Base-aware plannedSets checks: PASS (${comparisons} production-shaped comparisons, 0 differences)`);

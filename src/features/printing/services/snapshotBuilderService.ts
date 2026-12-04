import type { Program, ProgramFormValues } from "../../programs/types/program.types";
import type { ExerciseCatalogOption } from "../../exercise-catalog";
import { normalizeText } from "../../../utils/normalizeText";
import { isBaseSetsConfigured } from "../../programs/services/programBaseSets";

export interface SnapshotBuilderExercise {
  id: string;
  name: string;
  displayName: string;
  catalogExerciseId?: string;
  sets: number;
  plannedSets: number;
  reps: string;
  weight: string;
  restSeconds: number;
  memo: string;
  order: number;
}

export interface SnapshotBuilderState {
  title: string;
  category: ProgramFormValues["category"];
  difficulty: ProgramFormValues["difficulty"];
  memo: string;
  favorite: boolean;
  exercises: SnapshotBuilderExercise[];
}

export interface SnapshotBuilderHistory {
  past: SnapshotBuilderState[];
  present: SnapshotBuilderState;
  future: SnapshotBuilderState[];
}

export type ExerciseAddCandidate = Pick<ExerciseCatalogOption, "id" | "name" | "displayName"> | string;
export type ExerciseAddEligibility = { allowed: true } | { allowed: false; reason: "duplicate" };

const HISTORY_LIMIT = 10;
const cloneState = (state: SnapshotBuilderState): SnapshotBuilderState => ({
  ...state,
  exercises: state.exercises.map((exercise) => ({ ...exercise })),
});

const clampSets = (value: number): number => Math.max(1, Math.min(5, Math.floor(value)));
type PrescriptionCondition = { targetFatigue?: "LOW" | "NORMAL" | "HIGH" | null; condition?: "GOOD" | "NORMAL" | "BAD" | null; sleep?: "ENOUGH" | "NORMAL" | "LACK" | null; alcohol?: "YES" | "NO" | null };

/**
 * Today's condition as one step from the usual prescription: +1 (최고), 0 (보통), -1 (낮음) or -2 (최저).
 * +1 needs a good condition with enough sleep, no alcohol and no high fatigue, so it never meets a -1.
 */
export const conditionAdjustment = (input: PrescriptionCondition): number => {
  let adjustment = 0;
  if (input.condition === "GOOD" && input.sleep === "ENOUGH" && input.alcohol !== "YES" && input.targetFatigue !== "HIGH") adjustment += 1;
  if (input.targetFatigue === "HIGH") adjustment -= 1;
  if (input.condition === "BAD" || input.sleep === "LACK" || input.alcohol === "YES") adjustment -= 1;
  return adjustment;
};

/** Legacy prescription, for a program whose base sets are not all explicit: 3 sets moved by the condition, 2..5. */
export const recommendPlannedSets = (input: PrescriptionCondition): number => Math.max(2, Math.min(5, 3 + conditionAdjustment(input)));

/**
 * Base-aware prescription, only for a program whose every exercise has explicit base sets (isBaseSetsConfigured):
 * the trainer's base sets moved by the condition. A base of 1-2 is never raised, a bad day keeps at least half of
 * the base (rounded up) and at least 1, and the result never exceeds 5. `baseSets` is the Program's own value as
 * mapped from the Kiosk API (a whole number >= 1, not the 1..5 builder `sets`).
 */
export const recommendBaseAwarePlannedSets = (baseSets: number, input: PrescriptionCondition): number => {
  const adjustment = baseSets <= 2 ? Math.min(conditionAdjustment(input), 0) : conditionAdjustment(input);
  return Math.min(5, Math.max(baseSets + adjustment, Math.ceil(baseSets / 2), 1));
};
const clampNonNegativeNumberString = (value: string): string => {
  if (!value.trim()) return "0";
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? String(parsed) : "0";
};

const reorder = (exercises: SnapshotBuilderExercise[]): SnapshotBuilderExercise[] =>
  exercises.map((exercise, index) => ({ ...exercise, order: index + 1 }));

const candidateIdentity = (candidate: ExerciseAddCandidate): { catalogExerciseId?: string; normalizedName: string } =>
  typeof candidate === "string"
    ? { normalizedName: normalizeText(candidate) }
    : { catalogExerciseId: candidate.id, normalizedName: normalizeText(candidate.name) };

export const evaluateExerciseAdd = (exercises: SnapshotBuilderExercise[], candidate: ExerciseAddCandidate): ExerciseAddEligibility => {
  const identity = candidateIdentity(candidate);
  const duplicate = exercises.some((exercise) => {
    if (identity.catalogExerciseId && exercise.catalogExerciseId) return identity.catalogExerciseId === exercise.catalogExerciseId;
    return !identity.catalogExerciseId && !exercise.catalogExerciseId && Boolean(identity.normalizedName) && identity.normalizedName === normalizeText(exercise.name);
  });
  return duplicate ? { allowed: false, reason: "duplicate" } : { allowed: true };
};

const pushHistory = (history: SnapshotBuilderHistory, next: SnapshotBuilderState): SnapshotBuilderHistory => ({
  past: [...history.past, cloneState(history.present)].slice(-HISTORY_LIMIT),
  present: cloneState(next),
  future: [],
});

const patchExerciseMemo = (exercise: SnapshotBuilderExercise, text: string): SnapshotBuilderExercise => ({
  ...exercise,
  memo: [exercise.memo.trim(), text].filter(Boolean).join(" | "),
});

/**
 * The builder snapshot a recommendation card, the session and the print are made from. plannedSets follows one
 * rule for the whole program: base-aware when every exercise has explicit base sets, otherwise the legacy rule.
 */
export const createSnapshotBuilderState = (program: Program, prescriptionInput?: Parameters<typeof recommendPlannedSets>[0]): SnapshotBuilderState => ({
  title: program.title,
  category: program.category,
  difficulty: program.difficulty ?? "GENERAL",
  memo: program.memo ?? "",
  favorite: program.favorite,
  exercises: reorder(
    program.exercises.map((exercise) => ({
      id: crypto.randomUUID(),
      name: exercise.name,
      displayName: exercise.displayName ?? exercise.name,
      catalogExerciseId: exercise.catalogExerciseId,
      sets: clampSets(exercise.sets),
      plannedSets: isBaseSetsConfigured(program) ? recommendBaseAwarePlannedSets(exercise.sets, prescriptionInput ?? {}) : recommendPlannedSets(prescriptionInput ?? {}),
      reps: "",
      weight: "0",
      restSeconds: 60,
      memo: exercise.memo ?? "",
      order: exercise.order,
    })),
  ),
});

export const createSnapshotBuilderHistory = (program: Program, prescriptionInput?: Parameters<typeof recommendPlannedSets>[0]): SnapshotBuilderHistory => ({
  past: [],
  present: createSnapshotBuilderState(program, prescriptionInput),
  future: [],
});

/** Joins recommendation programs without silently dropping duplicate or excess rows. */
export const createMergedSnapshotBuilderHistory = (programs: Program[], prescriptionInput?: Parameters<typeof recommendPlannedSets>[0]): SnapshotBuilderHistory => {
  const [first, ...rest] = programs;
  if (!first) throw new Error("병합할 프로그램이 없습니다.");
  let history = createSnapshotBuilderHistory(first, prescriptionInput);
  for (const program of rest) {
    for (const exercise of createSnapshotBuilderState(program, prescriptionInput).exercises) {
      const candidate = exercise.catalogExerciseId ? { id: exercise.catalogExerciseId, name: exercise.name, displayName: exercise.displayName } : exercise.name;
      const added = snapshotBuilderService.addExercise(history, candidate);
      history = added.history;
    }
  }
  return { ...history, present: { ...history.present, title: programs.map((program) => program.title).join(" · "), exercises: reorder(history.present.exercises) } };
};

export const snapshotBuilderService = {
  updateMeta(history: SnapshotBuilderHistory, patch: Partial<Omit<SnapshotBuilderState, "exercises">>): SnapshotBuilderHistory {
    return pushHistory(history, { ...history.present, ...patch });
  },
  replaceExercise(history: SnapshotBuilderHistory, exerciseId: string, option: ExerciseCatalogOption | string): SnapshotBuilderHistory {
    const next = cloneState(history.present);
    next.exercises = next.exercises.map((exercise) => {
      if (exercise.id !== exerciseId) return exercise;
      if (typeof option === "string") {
        return { ...exercise, name: option, displayName: option, catalogExerciseId: undefined };
      }
      return { ...exercise, name: option.name, displayName: option.displayName, catalogExerciseId: option.id };
    });
    return pushHistory(history, next);
  },
  patchExercise(history: SnapshotBuilderHistory, exerciseId: string, patch: Partial<SnapshotBuilderExercise>): SnapshotBuilderHistory {
    const next = cloneState(history.present);
    next.exercises = next.exercises.map((exercise) =>
      exercise.id === exerciseId
        ? {
            ...exercise,
            ...patch,
            sets: patch.sets !== undefined ? clampSets(patch.sets) : exercise.sets,
            plannedSets: patch.plannedSets !== undefined ? clampSets(patch.plannedSets) : exercise.plannedSets,
            weight: patch.weight !== undefined ? clampNonNegativeNumberString(patch.weight) : exercise.weight,
            restSeconds: patch.restSeconds !== undefined ? Math.max(0, Math.floor(patch.restSeconds)) : exercise.restSeconds,
          }
        : exercise,
    );
    return pushHistory(history, { ...next, exercises: reorder(next.exercises) });
  },
  move(history: SnapshotBuilderHistory, exerciseId: string, direction: "up" | "down"): SnapshotBuilderHistory {
    const next = cloneState(history.present);
    const index = next.exercises.findIndex((exercise) => exercise.id === exerciseId);
    if (index < 0) return history;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= next.exercises.length) return history;
    const items = [...next.exercises];
    const [moved] = items.splice(index, 1);
    items.splice(targetIndex, 0, moved);
    next.exercises = reorder(items);
    return pushHistory(history, next);
  },
  duplicate(history: SnapshotBuilderHistory, exerciseId: string): SnapshotBuilderHistory {
    const next = cloneState(history.present);
    const index = next.exercises.findIndex((exercise) => exercise.id === exerciseId);
    if (index < 0) return history;
    const duplicate = { ...next.exercises[index], id: crypto.randomUUID() };
    next.exercises.splice(index + 1, 0, duplicate);
    next.exercises = reorder(next.exercises);
    return pushHistory(history, next);
  },
  remove(history: SnapshotBuilderHistory, exerciseId: string): SnapshotBuilderHistory {
    if (history.present.exercises.length <= 1) return history;
    const next = cloneState(history.present);
    next.exercises = reorder(next.exercises.filter((exercise) => exercise.id !== exerciseId));
    return pushHistory(history, next);
  },
  addBlank(history: SnapshotBuilderHistory): SnapshotBuilderHistory {
    const next = cloneState(history.present);
    next.exercises.push({
      id: crypto.randomUUID(),
      name: "",
      displayName: "",
      sets: 4,
      plannedSets: 4,
      reps: "",
      weight: "0",
      restSeconds: 60,
      memo: "",
      order: next.exercises.length + 1,
    });
    next.exercises = reorder(next.exercises);
    return pushHistory(history, next);
  },
  addExercise(history: SnapshotBuilderHistory, candidate: ExerciseAddCandidate): { history: SnapshotBuilderHistory; eligibility: ExerciseAddEligibility } {
    const eligibility = evaluateExerciseAdd(history.present.exercises, candidate);
    if (!eligibility.allowed) return { history, eligibility };
    const next = snapshotBuilderService.addBlank(history);
    const addedId = next.present.exercises[next.present.exercises.length - 1].id;
    const patch = typeof candidate === "string"
      ? { name: candidate, displayName: candidate, catalogExerciseId: undefined }
      : { name: candidate.name, displayName: candidate.displayName, catalogExerciseId: candidate.id };
    return { history: snapshotBuilderService.patchExercise(next, addedId, patch), eligibility };
  },
  applyPreset(history: SnapshotBuilderHistory, exerciseId: string, preset: string): SnapshotBuilderHistory {
    const presets: Record<string, (exercise: SnapshotBuilderExercise) => SnapshotBuilderExercise> = {
      plus_set: (exercise) => ({ ...exercise, sets: exercise.sets + 1 }),
      minus_set: (exercise) => ({ ...exercise, sets: Math.max(1, exercise.sets - 1) }),
      reps_8_10: (exercise) => ({ ...exercise, reps: "8~10" }),
      reps_10_12: (exercise) => ({ ...exercise, reps: "10~12" }),
      reps_12_15: (exercise) => ({ ...exercise, reps: "12~15" }),
      reps_15_20: (exercise) => ({ ...exercise, reps: "15~20" }),
      failure: (exercise) => patchExerciseMemo({ ...exercise, reps: "Failure" }, "Failure"),
      drop_set: (exercise) => patchExerciseMemo(exercise, "Drop Set"),
      super_set: (exercise) => patchExerciseMemo(exercise, "Super Set"),
      tempo: (exercise) => patchExerciseMemo(exercise, "Tempo"),
      rest_pause: (exercise) => patchExerciseMemo(exercise, "Rest Pause"),
    };
    const transform = presets[preset];
    if (!transform) return history;
    const next = cloneState(history.present);
    next.exercises = next.exercises.map((exercise) => (exercise.id === exerciseId ? transform(exercise) : exercise));
    next.exercises = reorder(next.exercises);
    return pushHistory(history, next);
  },
  applyGlobal(history: SnapshotBuilderHistory, action: string, sourceProgram: Program): SnapshotBuilderHistory {
    const next = cloneState(history.present);
    switch (action) {
      case "sets_plus":
        next.exercises = next.exercises.map((exercise) => ({ ...exercise, sets: exercise.sets + 1 }));
        break;
      case "sets_minus":
        next.exercises = next.exercises.map((exercise) => ({ ...exercise, sets: Math.max(1, exercise.sets - 1) }));
        break;
      case "rest_plus":
        next.exercises = next.exercises.map((exercise) => ({ ...exercise, restSeconds: exercise.restSeconds + 30 }));
        break;
      case "rest_minus":
        next.exercises = next.exercises.map((exercise) => ({ ...exercise, restSeconds: Math.max(0, exercise.restSeconds - 30) }));
        break;
      case "clear_memo":
        next.memo = "";
        next.exercises = next.exercises.map((exercise) => ({ ...exercise, memo: "" }));
        break;
      case "restore":
        return createSnapshotBuilderHistory(sourceProgram);
      default:
        return history;
    }
    return pushHistory(history, next);
  },
  undo(history: SnapshotBuilderHistory): SnapshotBuilderHistory {
    const previous = history.past.length > 0 ? history.past[history.past.length - 1] : undefined;
    if (!previous) return history;
    return {
      past: history.past.slice(0, -1),
      present: cloneState(previous),
      future: [cloneState(history.present), ...history.future].slice(0, HISTORY_LIMIT),
    };
  },
  redo(history: SnapshotBuilderHistory): SnapshotBuilderHistory {
    const [next, ...future] = history.future;
    if (!next) return history;
    return {
      past: [...history.past, cloneState(history.present)].slice(-HISTORY_LIMIT),
      present: cloneState(next),
      future,
    };
  },
  canUndo(history: SnapshotBuilderHistory): boolean {
    return history.past.length > 0;
  },
  canRedo(history: SnapshotBuilderHistory): boolean {
    return history.future.length > 0;
  },
  toProgramFormValues(state: SnapshotBuilderState): ProgramFormValues {
    return {
      title: state.title.trim(),
      category: state.category,
      difficulty: state.difficulty,
      memo: state.memo.trim(),
      favorite: state.favorite,
      exercises: state.exercises.map((exercise, index) => ({
        id: exercise.id,
        name: exercise.name.trim(),
        displayName: exercise.displayName.trim() || exercise.name.trim(),
        catalogExerciseId: exercise.catalogExerciseId,
        sets: clampSets(exercise.sets),
        memo: [exercise.memo.trim(), exercise.reps ? `Reps ${exercise.reps}` : "", exercise.weight !== "0" ? `Weight ${exercise.weight}` : "", exercise.restSeconds > 0 ? `Rest ${exercise.restSeconds}s` : ""].filter(Boolean).join(" | "),
        order: index + 1,
      })),
    };
  },
};


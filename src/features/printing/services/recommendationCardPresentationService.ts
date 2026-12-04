import type { Program } from "../../programs/types/program.types";
import { createSnapshotBuilderState, type SnapshotBuilderExercise } from "./snapshotBuilderService";

/**
 * The recommendation card is a prescription preview, not a Program-template
 * preview. Keep the template's base sets and today's planned sets distinct so
 * the card and the session built from the same snapshot agree.
 */
export interface RecommendationCardExercise {
  id: string;
  name: string;
  order: number;
  baseSets: number;
  plannedSets: number;
}

/**
 * Base sets that carry no trainer intent: Condition Lab Program Studio and its staff API store
 * `DEFAULT_BASE_SETS = 1` for every new exercise row (src/features/programStudio/programBaseSets.js), and
 * today's planned sets do not use base sets yet. A stored 1 cannot be told apart from "not entered", so it is
 * never shown as "기본 1세트". Switch this to an explicit "unset" check once Program Studio can store one.
 */
export const UNSPECIFIED_BASE_SETS = 1;

export const createRecommendationCardExercises = (exercises: SnapshotBuilderExercise[]): RecommendationCardExercise[] =>
  [...exercises]
    .sort((left, right) => left.order - right.order)
    .map((exercise) => ({
      id: exercise.id,
      name: exercise.displayName || exercise.name,
      order: exercise.order,
      baseSets: exercise.sets,
      plannedSets: exercise.plannedSets,
    }));

export const formatRecommendationSets = ({ baseSets, plannedSets }: Pick<RecommendationCardExercise, "baseSets" | "plannedSets">): string =>
  baseSets === plannedSets || baseSets === UNSPECIFIED_BASE_SETS ? `${plannedSets} SET` : `오늘 ${plannedSets}세트 · 기본 ${baseSets}세트`;

type PrescriptionInput = Parameters<typeof createSnapshotBuilderState>[1];

/**
 * Today's base/planned sets for every exercise of a program, in the program's own row order, computed exactly like
 * the selected recommendation card (createSnapshotBuilderState with the same condition). Display only: nothing here
 * is stored, and the session is still built from the builder snapshot.
 */
export const programPrescriptionSets = (program: Program, prescriptionInput?: PrescriptionInput): Array<Pick<RecommendationCardExercise, "baseSets" | "plannedSets">> =>
  createSnapshotBuilderState(program, prescriptionInput).exercises.map((exercise) => ({ baseSets: exercise.sets, plannedSets: exercise.plannedSets }));

/** Total of today's planned sets for a program (the same basis as the selected card's "N세트"). */
export const programPlannedSetTotal = (program: Program, prescriptionInput?: PrescriptionInput): number =>
  programPrescriptionSets(program, prescriptionInput).reduce((sum, exercise) => sum + exercise.plannedSets, 0);

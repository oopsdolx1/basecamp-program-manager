import type { Program } from "../types/program.types";

/** A base-sets value the base-aware prescription can use: a whole number of 1 or more. */
export const isValidBaseSets = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1;

/**
 * Whether one exercise's base sets (기본 세트) were set on purpose in Condition Lab Program Studio. The Kiosk API
 * sends `baseSetsExplicit: true | false` per exercise (Condition Lab PR #28/#29). Only boolean `true` on a valid
 * `sets` value counts: false, a missing field (an older API), any other type, or an explicit flag on a missing / NaN /
 * zero / negative / fractional / string `sets` is legacy.
 */
export const isExplicitBaseSets = (exercise: { baseSetsExplicit?: unknown; sets?: unknown }): boolean =>
  exercise.baseSetsExplicit === true && isValidBaseSets(exercise.sets);

/**
 * Program readiness for the base-aware prescription: at least one exercise, and every exercise has explicit base
 * sets. A program is prescribed by one rule only. A mixed program (any legacy or invalid row) keeps the legacy
 * plannedSets for every row, so no program is ever partly base-aware.
 */
export const isBaseSetsConfigured = (program: Pick<Program, "exercises">): boolean =>
  program.exercises.length > 0 && program.exercises.every(isExplicitBaseSets);

// مكتبة التمارين: واجهة عامة. البيانات في data/exercises (تولَّد بـ tools/exercises/import.mjs).
export { normalizeSearchText, searchTokens } from "./normalize";
export { createLibrary, matchesFilters, type ExerciseLibrary } from "./library";
export {
  alternativesFor,
  byMuscles,
  getExercise,
  getExerciseEntry,
  loadExerciseIndex,
  loadExerciseLibrary,
  loadOwnerProgramMap,
  resolveExerciseId,
  searchExercises,
} from "./load";
export type {
  ExerciseDetail,
  ExerciseDetailChunk,
  ExerciseFilters,
  ExerciseIndexEntry,
  ExerciseMechanic,
  OwnerProgramLink,
} from "./types";

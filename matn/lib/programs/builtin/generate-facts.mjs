// يولّد facts.ts من فهرس المكتبة للتمارين المذكورة في men.ts و women.ts: node lib/programs/builtin/generate-facts.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const lib = JSON.parse(fs.readFileSync(root + "/data/exercises/index.json", "utf8"));
const byId = new Map(lib.map((e) => [e.id, e]));
const src = ["men.ts", "women.ts"].map((f) => fs.readFileSync(root + "/lib/programs/builtin/" + f, "utf8")).join("\n");
const ids = [...new Set([...src.matchAll(/"([a-z0-9]+(?:-[a-z0-9]+)*)"/g)].map((m) => m[1]))].filter((id) => byId.has(id)).sort();
const unknown = [...new Set([...src.matchAll(/(?:reps|hold)\("([^"]+)"/g)].map((m) => m[1]))].filter((id) => !byId.has(id));
if (unknown.length) { console.error("UNKNOWN", unknown); process.exit(1); }
let out = `/**
 * حقائق التمارين المستخدمة في البرامج الجاهزة، منسوخة من data/exercises/index.json
 * حتى لا تُحمَّل المكتبة كاملة مع شاشة اليوم وحتى يُكيَّف البرنامج (إصابات، معدات) بلا انتظار.
 * اختبار programs-builtin يفشل إذا اختلفت عن المكتبة. يُولَّد بسكربت؛ لا يُعدَّل يدويًا.
 */
import type { EquipmentId, ExerciseCategory, Joint, Level, LoadType, Localized, MuscleId, Place } from "@/lib/domain/types";

export interface ExerciseFact {
  id: string;
  name: Localized;
  category: ExerciseCategory;
  primary: MuscleId[];
  secondary: MuscleId[];
  equipment: EquipmentId[];
  loadType: LoadType;
  level: Level;
  places: Place[];
  stressedJoints: Joint[];
  popularity?: number;
}

const f = (
  id: string,
  ar: string,
  en: string,
  category: ExerciseCategory,
  primary: MuscleId[],
  secondary: MuscleId[],
  equipment: EquipmentId[],
  loadType: LoadType,
  level: Level,
  places: Place[],
  stressedJoints: Joint[],
  popularity?: number,
): ExerciseFact => ({ id, name: { ar, en }, category, primary, secondary, equipment, loadType, level, places, stressedJoints, ...(popularity === undefined ? {} : { popularity }) });

const LIST: readonly ExerciseFact[] = [\n`;
const j = JSON.stringify;
for (const id of ids) {
  const e = byId.get(id);
  out += `  f(${j(id)}, ${j(e.name.ar)}, ${j(e.name.en)}, ${j(e.category)}, ${j(e.primary)}, ${j(e.secondary)}, ${j(e.equipment)}, ${j(e.loadType)}, ${j(e.level)}, ${j(e.places)}, ${j(e.stressedJoints)}${e.popularity === undefined ? "" : ", " + e.popularity}),\n`;
}
out += `];

export const EXERCISE_FACTS: Readonly<Record<string, ExerciseFact>> = Object.fromEntries(LIST.map((e) => [e.id, e]));
export const FACT_LIST: readonly ExerciseFact[] = LIST;
`;
fs.writeFileSync(root + "/lib/programs/builtin/facts.ts", out);
console.log("facts:", ids.length);

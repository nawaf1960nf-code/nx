/**
 * «المدرب يبني برنامجًا»: من إجابات الملف الشخصي + قائمة تمارين → برنامج صالح.
 * الهدف هو الذي يقود البرنامج (التقسيم، المدى، الراحة). الجنس لا يغيّر شيئًا في الهيكل:
 * لا نفترض أن النساء يردن أوزانًا خفيفة. وزن البداية يأتي من جلسة التجربة لكل شخص.
 * الدالة حتمية: نفس الدخل = نفس البرنامج (لا عشوائية ولا ساعة).
 */
import {
  MUSCLES,
  type EquipmentId,
  type Goal,
  type Joint,
  type Level,
  type Localized,
  type MuscleId,
  type Place,
  type Program,
  type ProgramBlock,
  type ProgramDay,
  type ProgramItem,
  type ProgramPhase,
  type Sex,
  type Target,
} from "@/lib/domain/types";
import { stressesJoints } from "./injury";
import { programClearance, type ClearanceInput } from "./safety";
import { MINOR_MUSCLES, PRIMARY_SET_CREDIT, SECONDARY_SET_CREDIT, VOLUME_RANGE } from "./volume";
import type { ExerciseInfo, Reason } from "./types";

export interface BuilderProfile {
  sex: Sex;
  goal: Goal;
  /** الخبرة (أو نقطة البداية بعد اختبار المستوى). */
  level: Level;
  daysPerWeek: number;
  sessionMinutes: number;
  place: Place;
  /** فارغة في النادي = كل المعدات متاحة. وزن الجسم متاح دائمًا. */
  equipment: readonly EquipmentId[];
  injuries: readonly Joint[];
  dislikedExerciseIds: readonly string[];
  clearance?: ClearanceInput;
}

export type BuildResult =
  | {
      ok: true;
      program: Program;
      /** المجموعات الأسبوعية المخططة لكل عضلة (أساسي 1، ثانوي 0.5). */
      weeklySets: Record<MuscleId, number>;
      /** عضلات رئيسية لم تصل الحد الأدنى (وقت قليل أو معدات ناقصة). تُعرض بصراحة. */
      volumeGaps: MuscleId[];
      warnings: Reason[];
    }
  | { ok: false; reason: Reason };

type Role = "compound" | "accessory";
interface Slot {
  muscle: MuscleId;
  role: Role;
}
type TemplateId = "full_a" | "full_b" | "full_c" | "upper" | "lower" | "push" | "pull" | "legs" | "glutes_a" | "glutes_b";

const c = (muscle: MuscleId): Slot => ({ muscle, role: "compound" });
const a = (muscle: MuscleId): Slot => ({ muscle, role: "accessory" });

/** خانات كل يوم مرتبة بالأولوية: ما لا يكفيه الوقت يُحذف من آخر القائمة. */
export const DAY_TEMPLATES: Record<TemplateId, { name: Localized; slots: Slot[] }> = {
  full_a: { name: { ar: "جسم كامل أ", en: "Full body A" }, slots: [c("quads"), c("chest"), c("lats"), c("hamstrings"), a("side_delts"), a("abs"), a("biceps"), a("triceps")] },
  full_b: { name: { ar: "جسم كامل ب", en: "Full body B" }, slots: [c("glutes"), c("upper_back"), c("front_delts"), a("quads"), a("chest"), a("abs"), a("triceps"), a("biceps")] },
  full_c: { name: { ar: "جسم كامل ج", en: "Full body C" }, slots: [c("quads"), c("lats"), c("chest"), a("glutes"), a("rear_delts"), a("calves"), a("biceps"), a("triceps")] },
  upper: { name: { ar: "الجزء العلوي", en: "Upper body" }, slots: [c("chest"), c("lats"), c("front_delts"), c("upper_back"), a("side_delts"), a("biceps"), a("triceps"), a("rear_delts")] },
  lower: { name: { ar: "الجزء السفلي", en: "Lower body" }, slots: [c("quads"), c("hamstrings"), c("glutes"), a("quads"), a("calves"), a("abs"), a("hamstrings")] },
  push: { name: { ar: "دفع", en: "Push" }, slots: [c("chest"), c("front_delts"), a("chest"), a("side_delts"), a("triceps"), a("triceps")] },
  pull: { name: { ar: "سحب", en: "Pull" }, slots: [c("lats"), c("upper_back"), a("lats"), a("rear_delts"), a("biceps"), a("biceps")] },
  legs: { name: { ar: "أرجل", en: "Legs" }, slots: [c("quads"), c("hamstrings"), c("glutes"), a("quads"), a("calves"), a("abs")] },
  glutes_a: { name: { ar: "مؤخرة وخلفية", en: "Glutes & hamstrings" }, slots: [c("glutes"), c("hamstrings"), a("glutes"), a("abductors"), a("hamstrings"), a("abs")] },
  glutes_b: { name: { ar: "أمامية ومؤخرة", en: "Quads & glutes" }, slots: [c("quads"), c("glutes"), a("quads"), a("glutes"), a("adductors"), a("calves")] },
};

const GENERAL_SPLIT: Record<number, TemplateId[]> = {
  2: ["full_a", "full_b"],
  3: ["full_a", "full_b", "full_c"],
  4: ["upper", "lower", "upper", "lower"],
  5: ["upper", "lower", "push", "pull", "legs"],
  6: ["push", "pull", "legs", "push", "pull", "legs"],
};

const GLUTES_SPLIT: Record<number, TemplateId[]> = {
  2: ["glutes_a", "full_b"],
  3: ["glutes_a", "upper", "glutes_b"],
  4: ["glutes_a", "upper", "glutes_b", "upper"],
  5: ["glutes_a", "upper", "glutes_b", "upper", "glutes_a"],
  6: ["glutes_a", "push", "glutes_b", "pull", "glutes_a", "upper"],
};

/** خانات أيام التمرين في الأسبوع (السبت 0). الجمعة راحة دائمًا. */
export const WEEK_PATTERN: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
  6: [0, 1, 2, 3, 4, 5],
};

export function splitFor(goal: Goal, days: number): TemplateId[] {
  return (goal === "glutes" ? GLUTES_SPLIT : GENERAL_SPLIT)[days];
}

interface Prescription {
  sets: number;
  min: number;
  max: number;
  restSec: number;
  rir: number;
}

type GoalFamily = "strength" | "hypertrophy" | "conditioning" | "mobility";

function goalFamily(goal: Goal): GoalFamily {
  if (goal === "strength") return "strength";
  if (goal === "fat_loss" || goal === "fitness") return "conditioning";
  if (goal === "mobility") return "mobility";
  return "hypertrophy";
}

/** الوصفة حسب الهدف والدور. المبتدئ: مجموعات أقل و RIR أعلى بواحد. */
export function prescriptionFor(goal: Goal, role: Role, level: Level): Prescription {
  const beginner = level === "beginner";
  const table: Record<GoalFamily, Record<Role, Prescription>> = {
    strength: {
      compound: beginner ? { sets: 3, min: 5, max: 8, restSec: 150, rir: 3 } : { sets: 4, min: 3, max: 6, restSec: 180, rir: 2 },
      accessory: { sets: 3, min: 8, max: 12, restSec: 90, rir: beginner ? 3 : 2 },
    },
    hypertrophy: {
      compound: { sets: 3, min: 6, max: 10, restSec: 120, rir: beginner ? 3 : 2 },
      accessory: { sets: beginner ? 2 : 3, min: 10, max: 15, restSec: 60, rir: beginner ? 3 : 2 },
    },
    conditioning: {
      compound: { sets: 3, min: 8, max: 12, restSec: 90, rir: beginner ? 3 : 2 },
      accessory: { sets: 2, min: 12, max: 15, restSec: 60, rir: beginner ? 3 : 2 },
    },
    mobility: {
      compound: { sets: 2, min: 10, max: 15, restSec: 60, rir: 3 },
      accessory: { sets: 2, min: 12, max: 15, restSec: 45, rir: 3 },
    },
  };
  return table[goalFamily(goal)][role];
}

export const WARMUP_MINUTES = 5;
/** زمن تنفيذ المجموعة التقديري بالثواني. */
export const SET_WORK_SEC = 45;
export const SETUP_MINUTES = 1;
export const MIN_SESSION_MINUTES = 20;
export const MAX_SESSION_MINUTES = 120;
export const MAX_ITEM_SETS = 5;
export const MIN_ITEM_SETS = 2;
const FINISHER_MINUTES = 7;
const MOBILITY_MINUTES = 6;

const LEVEL_RANK: Record<Level, number> = { beginner: 0, intermediate: 1, advanced: 2 };

export function itemMinutes(sets: number, restSec: number): number {
  return (sets * (SET_WORK_SEC + restSec)) / 60 + SETUP_MINUTES;
}

function isCompound(ex: ExerciseInfo): boolean {
  return ex.secondary.length > 0 && ex.loadType !== "time" && ex.loadType !== "distance";
}

export interface EligibilityFilter {
  level: Level;
  place: Place;
  equipment: readonly EquipmentId[];
  injuries: readonly Joint[];
  dislikedExerciseIds: readonly string[];
}

/** التمارين المسموحة لهذا المستخدم: معدات، مكان، مستوى، إصابات، وما لا يحبه. */
export function eligibleExercises(exercises: readonly ExerciseInfo[], f: EligibilityFilter): ExerciseInfo[] {
  const allEquipment = f.place === "gym" && f.equipment.length === 0;
  return exercises.filter(
    (e) =>
      e.places.includes(f.place) &&
      LEVEL_RANK[e.level] <= LEVEL_RANK[f.level] &&
      (allEquipment || e.equipment.every((q) => q === "bodyweight" || f.equipment.includes(q))) &&
      !stressesJoints(e, f.injuries) &&
      !f.dislikedExerciseIds.includes(e.id),
  );
}

function pick(pool: readonly ExerciseInfo[], slot: Slot, usedInDay: Set<string>, usedInWeek: Set<string>): ExerciseInfo | null {
  const candidates = pool.filter((e) => e.category === "strength" && e.primary.includes(slot.muscle) && !usedInDay.has(e.id));
  if (candidates.length === 0) return null;
  const rank = (e: ExerciseInfo): number[] => [
    (slot.role === "compound") === isCompound(e) ? 0 : 1,
    e.primary[0] === slot.muscle ? 0 : 1,
    usedInWeek.has(e.id) ? 1 : 0,
    e.popularity ?? 9999,
  ];
  return [...candidates].sort((x, y) => {
    const rx = rank(x);
    const ry = rank(y);
    for (let i = 0; i < rx.length; i++) if (rx[i] !== ry[i]) return rx[i] - ry[i];
    return x.id.localeCompare(y.id);
  })[0];
}

function targetFor(ex: ExerciseInfo, p: Prescription): Target {
  if (ex.loadType === "time") return { kind: "time", seconds: 30 };
  if (ex.loadType === "distance") return { kind: "distance", meters: 20 };
  return { kind: "reps", min: p.min, max: p.max };
}

function alternativesFor(ex: ExerciseInfo, pool: readonly ExerciseInfo[], exclude: Set<string>): string[] {
  const ids = new Set(pool.map((e) => e.id));
  const listed = (ex.alternativeIds ?? []).filter((id) => ids.has(id) && !exclude.has(id));
  if (listed.length >= 2) return listed.slice(0, 3);
  const same = pool
    .filter((e) => e.id !== ex.id && e.category === ex.category && e.primary[0] === ex.primary[0] && !exclude.has(e.id) && !listed.includes(e.id))
    .sort((x, y) => (x.popularity ?? 9999) - (y.popularity ?? 9999) || x.id.localeCompare(y.id))
    .map((e) => e.id);
  return [...listed, ...same].slice(0, 3);
}

interface PlannedItem {
  item: ProgramItem;
  ex: ExerciseInfo;
  role: Role;
}

interface PlannedDay {
  id: string;
  name: Localized;
  items: PlannedItem[];
  extraBlocks: ProgramBlock[];
  extraMinutes: number;
  budget: number;
}

function dayMinutes(d: PlannedDay): number {
  return d.items.reduce((sum, p) => sum + itemMinutes(p.item.sets, p.item.restSec), 0) + d.extraMinutes;
}

function buildDayItems(input: {
  dayId: string;
  slots: readonly Slot[];
  pool: readonly ExerciseInfo[];
  goal: Goal;
  level: Level;
  budget: number;
  restFactor: number;
  usedInWeek: Set<string>;
}): PlannedItem[] {
  const usedInDay = new Set<string>();
  const items: PlannedItem[] = [];
  let minutes = 0;
  for (const slot of input.slots) {
    const ex = pick(input.pool, slot, usedInDay, input.usedInWeek);
    if (!ex) continue;
    const role: Role = isCompound(ex) && slot.role === "compound" ? "compound" : "accessory";
    const p = prescriptionFor(input.goal, role, input.level);
    const restSec = Math.max(30, Math.round((p.restSec * input.restFactor) / 15) * 15);
    let sets = p.sets;
    while (sets > MIN_ITEM_SETS && minutes + itemMinutes(sets, restSec) > input.budget) sets--;
    // أول تمرين يدخل دائمًا حتى لو الوقت ضيق؛ غيره يُتخطى إذا ما كفى الوقت.
    if (items.length > 0 && minutes + itemMinutes(sets, restSec) > input.budget) continue;
    usedInDay.add(ex.id);
    minutes += itemMinutes(sets, restSec);
    items.push({
      ex,
      role,
      item: {
        id: `${input.dayId}-i${items.length + 1}`,
        exerciseId: ex.id,
        sets,
        target: targetFor(ex, p),
        restSec,
        rir: p.rir,
        alternativeIds: [],
      },
    });
  }
  for (const p of items) {
    input.usedInWeek.add(p.ex.id);
    p.item.alternativeIds = alternativesFor(p.ex, input.pool, usedInDay);
  }
  return items;
}

function emptyCounts(): Record<MuscleId, number> {
  const out = {} as Record<MuscleId, number>;
  for (const m of MUSCLES) out[m] = 0;
  return out;
}

function plannedWeeklySets(days: readonly PlannedDay[]): Record<MuscleId, number> {
  const out = emptyCounts();
  for (const d of days) {
    for (const p of d.items) {
      for (const m of p.ex.primary) out[m] += p.item.sets * PRIMARY_SET_CREDIT;
      for (const m of p.ex.secondary) if (!p.ex.primary.includes(m)) out[m] += p.item.sets * SECONDARY_SET_CREDIT;
    }
  }
  return out;
}

const MAJOR_MUSCLES: MuscleId[] = MUSCLES.filter((m) => !MINOR_MUSCLES.includes(m));

/**
 * موازنة الحجم على ثلاث مراحل (كلها محدودة بعدّاد حتى تنتهي دائمًا):
 *  1. عضلة فوق الحد الأعلى: تُنقص مجموعة من أكثر بنودها مجموعات؛ وإذا كل بنودها عند الحد الأدنى
 *     يُحذف آخر بند مساعد لها (واليوم يبقى فيه بندان على الأقل).
 *  2. عضلة رئيسية تحت الحد الأدنى: تُزاد مجموعة حيث يسمح الوقت ولا يتجاوز غيرها الحد الأعلى.
 *  3. إذا ما بقي وقت: تُنقل مجموعة داخل نفس اليوم من عضلة حالها أفضل بمجموعتين على الأقل
 *     إلى العضلة الأقل (فيتقارب النقص بدل أن يتركز في عضلة واحدة).
 */
function balanceVolume(days: PlannedDay[], level: Level): void {
  const range = VOLUME_RANGE[level];
  // سقف البند: المركّب 5 (المبتدئ 4)، والمساعد 4. والمركّب لا يتبرع بمجموعة إذا نزل تحت 3.
  const maxSetsOf = (p: PlannedItem): number => (p.role === "accessory" || level === "beginner" ? MAX_ITEM_SETS - 1 : MAX_ITEM_SETS);
  const donorFloor = (p: PlannedItem): number => (p.role === "compound" ? 3 : MIN_ITEM_SETS);
  const all = (): { d: PlannedDay; p: PlannedItem }[] => days.flatMap((d) => d.items.map((p) => ({ d, p })));
  const credit = (p: PlannedItem, m: MuscleId): number =>
    p.ex.primary.includes(m) ? PRIMARY_SET_CREDIT : p.ex.secondary.includes(m) ? SECONDARY_SET_CREDIT : 0;
  const muscles = (p: PlannedItem): MuscleId[] => [...new Set([...p.ex.primary, ...p.ex.secondary])];
  const setMinutes = (p: PlannedItem): number => (SET_WORK_SEC + p.item.restSec) / 60;

  for (let guard = 0; guard < 300; guard++) {
    const counts = plannedWeeklySets(days);
    const over = MUSCLES.filter((m) => counts[m] > range.max).sort((x, y) => counts[y] - counts[x])[0];
    if (!over) break;
    const bySets = (x: { p: PlannedItem }, y: { p: PlannedItem }) => y.p.item.sets - x.p.item.sets;
    const shrink =
      all().filter(({ p }) => p.ex.primary.includes(over) && p.item.sets > MIN_ITEM_SETS).sort(bySets)[0] ??
      all().filter(({ p }) => p.ex.secondary.includes(over) && p.item.sets > MIN_ITEM_SETS).sort(bySets)[0];
    if (shrink) {
      shrink.p.item.sets--;
      continue;
    }
    const removable = all()
      .filter(({ d, p }) => credit(p, over) > 0 && d.items.length > 2)
      .sort((x, y) => Number(x.p.role === "compound") - Number(y.p.role === "compound") || credit(y.p, over) - credit(x.p, over));
    const victim = removable[removable.length ? 0 : -1];
    if (!victim) break;
    // نحذف من آخر القائمة (الأقل أولوية) بين المتساوين.
    const same = removable.filter((r) => r.p.role === victim.p.role && credit(r.p, over) === credit(victim.p, over));
    const last = same[same.length - 1];
    last.d.items = last.d.items.filter((x) => x !== last.p);
  }

  for (let guard = 0; guard < 300; guard++) {
    const counts = plannedWeeklySets(days);
    const lows = MAJOR_MUSCLES.filter((m) => counts[m] < range.min).sort((x, y) => counts[x] - counts[y]);
    let changed = false;
    for (const low of lows) {
      const fits = (p: PlannedItem, skip?: PlannedItem) =>
        muscles(p).every((m) => counts[m] - (skip ? credit(skip, m) : 0) + credit(p, m) <= range.max);
      const receivers = all()
        .filter(({ p }) => p.ex.primary.includes(low) && p.item.sets < maxSetsOf(p))
        .sort((x, y) => x.p.item.sets - y.p.item.sets || x.p.item.id.localeCompare(y.p.item.id));
      const direct = receivers.find(({ d, p }) => dayMinutes(d) + setMinutes(p) <= d.budget && fits(p));
      if (direct) {
        direct.p.item.sets++;
        changed = true;
        break;
      }
      for (const { d, p } of receivers) {
        const donor = d.items
          .filter(
            (q) =>
              q !== p &&
              q.item.sets > donorFloor(q) &&
              !q.ex.primary.includes(low) &&
              counts[q.ex.primary[0]] - 1 >= counts[low] + 1 &&
              dayMinutes(d) - setMinutes(q) + setMinutes(p) <= d.budget &&
              fits(p, q),
          )
          .sort(
            (x, y) =>
              Number(x.role === "compound") - Number(y.role === "compound") ||
              counts[y.ex.primary[0]] - counts[x.ex.primary[0]] ||
              x.item.id.localeCompare(y.item.id),
          )[0];
        if (donor) {
          donor.item.sets--;
          p.item.sets++;
          changed = true;
          break;
        }
      }
      if (changed) break;
    }
    if (!changed) break;
  }
}

function heavyTags(items: readonly PlannedItem[]): ("legs" | "back" | "push")[] {
  const tags: ("legs" | "back" | "push")[] = [];
  const has = (muscles: MuscleId[]) => items.some((p) => p.role === "compound" && muscles.includes(p.ex.primary[0]));
  if (has(["quads", "glutes", "hamstrings"])) tags.push("legs");
  if (has(["lats", "upper_back", "lower_back"])) tags.push("back");
  if (has(["chest", "front_delts"])) tags.push("push");
  return tags;
}

function focusOf(items: readonly PlannedItem[]): MuscleId[] {
  const out: MuscleId[] = [];
  for (const p of items) if (!out.includes(p.ex.primary[0])) out.push(p.ex.primary[0]);
  return out;
}

function toProgramDay(d: PlannedDay): ProgramDay {
  const day: ProgramDay = {
    id: d.id,
    name: d.name,
    focus: focusOf(d.items),
    estMinutes: Math.round(dayMinutes(d) + WARMUP_MINUTES),
    blocks: [{ id: `${d.id}-b1`, type: "straight", items: d.items.map((p) => p.item) }, ...d.extraBlocks],
  };
  const heavy = heavyTags(d.items);
  if (heavy.length) day.heavy = heavy;
  return day;
}

export const BUILT_PROGRAM_WEEKS = 8;

function buildPhases(level: Level): ProgramPhase[] {
  const baseRir = level === "beginner" ? 3 : 2;
  const phases: ProgramPhase[] = [
    {
      id: "p1",
      name: { ar: "تأسيس", en: "Foundation" },
      weekFrom: 1,
      weekTo: 2,
      intent: { ar: "تثبيت الأداء واختيار أوزان البداية من جلسات التجربة.", en: "Groove technique and set starting weights from trial sessions." },
      rirTarget: baseRir + 1,
    },
  ];
  if (level === "beginner") {
    phases.push({
      id: "p2",
      name: { ar: "بناء", en: "Build" },
      weekFrom: 3,
      weekTo: 7,
      intent: { ar: "تدرج مزدوج: زد التكرارات ثم الوزن.", en: "Double progression: add reps, then load." },
      rirTarget: baseRir,
    });
  } else {
    phases.push(
      {
        id: "p2",
        name: { ar: "بناء", en: "Build" },
        weekFrom: 3,
        weekTo: 5,
        intent: { ar: "تدرج مزدوج: زد التكرارات ثم الوزن.", en: "Double progression: add reps, then load." },
        rirTarget: baseRir,
      },
      {
        id: "p3",
        name: { ar: "ضغط", en: "Push" },
        weekFrom: 6,
        weekTo: 7,
        intent: { ar: "أقرب للحد مع الحفاظ على الأداء النظيف.", en: "Closer to the limit while keeping reps clean." },
        rirTarget: baseRir - 1,
      },
    );
  }
  phases.push({
    id: "deload",
    name: { ar: "تخفيف", en: "Deload" },
    weekFrom: 8,
    weekTo: 8,
    intent: { ar: "أسبوع خفيف للاستشفاء قبل الدورة التالية.", en: "Light week to recover before the next cycle." },
    deload: true,
  });
  return phases;
}

const GOAL_TITLE: Record<Goal, Localized> = {
  lean: { ar: "تنشيف مع الحفاظ على العضل", en: "Lean out" },
  muscle: { ar: "بناء عضل", en: "Muscle building" },
  strength: { ar: "قوة", en: "Strength" },
  fat_loss: { ar: "نزول دهون", en: "Fat loss" },
  fitness: { ar: "لياقة", en: "Fitness" },
  glutes: { ar: "تركيز مؤخرة وأرجل", en: "Glutes & legs focus" },
  mobility: { ar: "مرونة وحركة", en: "Mobility" },
  general: { ar: "لياقة عامة", en: "General fitness" },
};

function clampInt(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(v)));
}

export function buildProgram(profile: BuilderProfile, exercises: readonly ExerciseInfo[], opts: { id?: string } = {}): BuildResult {
  if (profile.clearance) {
    const clearance = programClearance(profile.clearance);
    if (!clearance.canBuildProgram) return { ok: false, reason: clearance.reason };
  }
  const days = clampInt(profile.daysPerWeek, 2, 6);
  const minutes = clampInt(profile.sessionMinutes, MIN_SESSION_MINUTES, MAX_SESSION_MINUTES);
  const pool = eligibleExercises(exercises, profile);
  const strengthPool = pool.filter((e) => e.category === "strength");
  if (strengthPool.length < 3) return { ok: false, reason: { key: "builder.no_exercises" } };

  const warnings: Reason[] = [];
  if (days !== profile.daysPerWeek) warnings.push({ key: "builder.days_clamped", vars: { days } });
  if (minutes !== profile.sessionMinutes) warnings.push({ key: "builder.minutes_clamped", vars: { minutes } });

  const family = goalFamily(profile.goal);
  const conditioning = pool.filter((e) => e.category === "conditioning").sort((x, y) => (x.popularity ?? 9999) - (y.popularity ?? 9999) || x.id.localeCompare(y.id));
  const mobility = pool.filter((e) => e.category === "mobility" || e.category === "stretch").sort((x, y) => (x.popularity ?? 9999) - (y.popularity ?? 9999) || x.id.localeCompare(y.id));
  const wantsFinisher = family === "conditioning" && conditioning.length > 0 && minutes >= 30;
  const wantsMobility = family === "mobility" && mobility.length > 0;
  const restFactor = minutes <= 30 ? 0.75 : 1;

  const split = splitFor(profile.goal, days);
  const usedInWeek = new Set<string>();
  const planned: PlannedDay[] = split.map((templateId, i) => {
    const template = DAY_TEMPLATES[templateId];
    const id = `d${i + 1}`;
    const extraBlocks: ProgramBlock[] = [];
    let extraMinutes = 0;
    if (wantsFinisher) {
      const ex = conditioning[i % conditioning.length];
      extraMinutes += FINISHER_MINUTES;
      extraBlocks.push({
        id: `${id}-b2`,
        type: "interval",
        title: { ar: "خاتمة لياقة", en: "Conditioning finisher" },
        rounds: 6,
        workSec: 30,
        restSec: 30,
        items: [{ id: `${id}-f1`, exerciseId: ex.id, sets: 1, target: { kind: "time", seconds: 30 }, restSec: 30, alternativeIds: conditioning.filter((e) => e.id !== ex.id).slice(0, 2).map((e) => e.id) }],
      });
    }
    if (wantsMobility) {
      extraMinutes += MOBILITY_MINUTES;
      const picks = [0, 1, 2].map((k) => mobility[(i * 3 + k) % mobility.length]).filter((e, k, arr) => arr.indexOf(e) === k);
      extraBlocks.push({
        id: `${id}-b3`,
        type: "straight",
        title: { ar: "مرونة", en: "Mobility" },
        items: picks.map((ex, k) => ({ id: `${id}-m${k + 1}`, exerciseId: ex.id, sets: 2, target: { kind: "time", seconds: 40 }, restSec: 15, alternativeIds: [] })),
      });
    }
    const budget = minutes - WARMUP_MINUTES;
    const sameBefore = split.slice(0, i).filter((t) => t === templateId).length;
    const name: Localized = split.filter((t) => t === templateId).length > 1
      ? { ar: `${template.name.ar} ${sameBefore + 1}`, en: `${template.name.en} ${sameBefore + 1}` }
      : template.name;
    const items = buildDayItems({ dayId: id, slots: template.slots, pool, goal: profile.goal, level: profile.level, budget: budget - extraMinutes, restFactor, usedInWeek });
    return { id, name, items, extraBlocks, extraMinutes, budget };
  });

  if (planned.some((d) => d.items.length === 0)) return { ok: false, reason: { key: "builder.no_exercises" } };

  balanceVolume(planned, profile.level);
  const weeklySets = plannedWeeklySets(planned);
  const range = VOLUME_RANGE[profile.level];
  const volumeGaps = MAJOR_MUSCLES.filter((m) => weeklySets[m] < range.min);
  if (volumeGaps.length > 0) warnings.push({ key: "builder.volume_gaps", vars: { count: volumeGaps.length, min: range.min } });
  if (profile.injuries.length > 0) warnings.push({ key: "builder.injury_note", vars: { count: profile.injuries.length } });

  const defaultWeek: (string | null)[] = Array.from({ length: 7 }, () => null);
  WEEK_PATTERN[days].forEach((slot, i) => (defaultWeek[slot] = planned[i].id));

  const title = GOAL_TITLE[profile.goal];
  const program: Program = {
    id: opts.id ?? `coach-${profile.goal}-${days}d-${minutes}m-${profile.level}`,
    version: 1,
    title: { ar: `${title.ar} — ${days} أيام`, en: `${title.en} — ${days} days` },
    summary: {
      ar: `برنامج بناه المدرب: ${days} أيام في الأسبوع، حوالي ${minutes} دقيقة للجلسة.`,
      en: `Coach-built program: ${days} days a week, about ${minutes} minutes per session.`,
    },
    audience: profile.sex,
    goal: profile.goal,
    level: profile.level,
    place: profile.place,
    weeks: BUILT_PROGRAM_WEEKS,
    daysPerWeek: days,
    phases: buildPhases(profile.level),
    days: planned.map(toProgramDay),
    defaultWeek,
    source: "coach",
  };
  return { ok: true, program, weeklySets, volumeGaps, warnings };
}

/* ---------- تمرين من عضلات مختارة ---------- */

export type WorkoutResult = { ok: true; day: ProgramDay; warnings: Reason[] } | { ok: false; reason: Reason };

/**
 * «ابنِ لي تمرينًا من هذي العضلات»: جولة تمارين مركّبة لكل عضلة بالترتيب،
 * ثم جولات تمارين مساعدة إلى أن ينتهي الوقت. عضلة بلا تمرين متاح تظهر في التحذيرات.
 */
export function buildWorkoutFromMuscles(input: {
  muscles: readonly MuscleId[];
  minutes: number;
  goal: Goal;
  level: Level;
  place: Place;
  equipment: readonly EquipmentId[];
  injuries: readonly Joint[];
  dislikedExerciseIds: readonly string[];
  exercises: readonly ExerciseInfo[];
  id?: string;
}): WorkoutResult {
  const muscles = [...new Set(input.muscles)];
  if (muscles.length === 0) return { ok: false, reason: { key: "builder.no_muscles" } };
  const minutes = clampInt(input.minutes, 10, MAX_SESSION_MINUTES);
  const pool = eligibleExercises(input.exercises, input);
  const id = input.id ?? "custom";
  const slots: Slot[] = [...muscles.map(c), ...muscles.map(a), ...muscles.map(a)];
  const items = buildDayItems({
    dayId: id,
    slots,
    pool,
    goal: input.goal,
    level: input.level,
    budget: minutes - WARMUP_MINUTES,
    restFactor: minutes <= 30 ? 0.75 : 1,
    usedInWeek: new Set(),
  });
  if (items.length === 0) return { ok: false, reason: { key: "builder.no_exercises" } };
  const covered = new Set(items.flatMap((p) => p.ex.primary));
  const warnings: Reason[] = muscles.filter((m) => !covered.has(m)).map((m) => ({ key: "builder.muscle_unavailable", vars: { muscle: m } }));
  const planned: PlannedDay = {
    id,
    name: { ar: "تمرين من اختيارك", en: "Your custom workout" },
    items,
    extraBlocks: [],
    extraMinutes: 0,
    budget: minutes - WARMUP_MINUTES,
  };
  return { ok: true, day: toProgramDay(planned), warnings };
}

/* ---------- التحقق من صحة برنامج ---------- */

/** يرجع قائمة مشاكل (فارغة = البرنامج صالح). يُستخدم للبرامج المبنية والمستوردة. */
export function validateProgram(program: Program, knownExerciseIds?: ReadonlySet<string>): string[] {
  const issues: string[] = [];
  const dayIds = new Set<string>();
  const itemIds = new Set<string>();
  for (const day of program.days) {
    if (dayIds.has(day.id)) issues.push(`duplicate day id ${day.id}`);
    dayIds.add(day.id);
    if (day.blocks.length === 0) issues.push(`day ${day.id} has no blocks`);
    for (const block of day.blocks) {
      if (block.items.length === 0) issues.push(`block ${block.id} is empty`);
      for (const item of block.items) {
        if (itemIds.has(item.id)) issues.push(`duplicate item id ${item.id}`);
        itemIds.add(item.id);
        if (!Number.isInteger(item.sets) || item.sets < 1) issues.push(`item ${item.id} has invalid sets`);
        if (item.target.kind === "reps" && (item.target.min < 1 || item.target.max < item.target.min)) issues.push(`item ${item.id} has invalid rep range`);
        if (item.restSec < 0) issues.push(`item ${item.id} has negative rest`);
        if (knownExerciseIds && !knownExerciseIds.has(item.exerciseId)) issues.push(`item ${item.id} references unknown exercise ${item.exerciseId}`);
        if (knownExerciseIds) for (const alt of item.alternativeIds) if (!knownExerciseIds.has(alt)) issues.push(`item ${item.id} has unknown alternative ${alt}`);
      }
    }
  }
  if (program.defaultWeek.length !== 7) issues.push("defaultWeek must have 7 slots");
  const scheduled = program.defaultWeek.filter((d): d is string => d !== null);
  for (const d of scheduled) if (!dayIds.has(d)) issues.push(`defaultWeek references unknown day ${d}`);
  if (scheduled.length !== program.daysPerWeek) issues.push("defaultWeek does not match daysPerWeek");
  if (program.weeks < 1) issues.push("weeks must be >= 1");
  const sorted = [...program.phases].sort((x, y) => x.weekFrom - y.weekFrom);
  let next = 1;
  for (const p of sorted) {
    if (p.weekFrom !== next) issues.push(`phase ${p.id} leaves a gap or overlaps at week ${next}`);
    if (p.weekTo < p.weekFrom) issues.push(`phase ${p.id} has weekTo < weekFrom`);
    next = p.weekTo + 1;
  }
  if (sorted.length > 0 && next - 1 !== program.weeks) issues.push("phases do not cover all weeks");
  return issues;
}

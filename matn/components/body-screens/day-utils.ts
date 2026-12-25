import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import type { Level, Localized, MuscleId, Program, ProgramDay, ProgramItem, Target, UserProgram } from "@/lib/domain/types";
import { WARMUP_MINUTES, itemMinutes } from "@/lib/engine";
import type { ExerciseIndexEntry } from "@/lib/exercises";

/** بادئة معرّف البرنامج المحفوظ من شاشة الجسم (تمرين يوم واحد من اختيار المستخدم). */
export const ADHOC_PREFIX = "adhoc-";

export function dayItems(day: ProgramDay): ProgramItem[] {
  return day.blocks.flatMap((block) => block.items);
}

export function daySets(day: ProgramDay): number {
  return dayItems(day).reduce((sum, item) => sum + item.sets, 0);
}

/** نفس معادلة المحرك (builder.ts): إحماء + (زمن المجموعة + الراحة) لكل مجموعة + تجهيز كل تمرين. */
export function estimateMinutes(items: readonly ProgramItem[]): number {
  if (items.length === 0) return 0;
  return Math.round(WARMUP_MINUTES + items.reduce((sum, item) => sum + itemMinutes(item.sets, item.restSec), 0));
}

function focusOf(items: readonly ProgramItem[], byId: (id: string) => ExerciseIndexEntry | undefined): MuscleId[] {
  const seen = new Set<MuscleId>();
  for (const item of items) for (const muscle of byId(item.exerciseId)?.primary ?? []) seen.add(muscle);
  return [...seen];
}

/** يعيد حساب المدة والعضلات بعد حذف أو تبديل تمرين. */
export function withItems(day: ProgramDay, items: ProgramItem[], byId: (id: string) => ExerciseIndexEntry | undefined): ProgramDay {
  const [first, ...rest] = day.blocks;
  const blocks = first ? [{ ...first, items }, ...rest.map((block) => ({ ...block, items: [] })).filter((block) => block.items.length > 0)] : [];
  return { ...day, blocks, focus: focusOf(items, byId), estMinutes: estimateMinutes(items) };
}

/** الهدف بعد التبديل: التمرين بالوقت أو المسافة له هدفه، وغيره يحتفظ بمدى التكرارات. */
export function targetAfterSwap(previous: Target, next: ExerciseIndexEntry): Target {
  if (next.loadType === "time") return previous.kind === "time" ? previous : { kind: "time", seconds: 30 };
  if (next.loadType === "distance") return previous.kind === "distance" ? previous : { kind: "distance", meters: 20 };
  return previous.kind === "reps" ? previous : { kind: "reps", min: 10, max: 15 };
}

export function dayNameFor(muscles: readonly MuscleId[]): Localized {
  const list = (locale: "ar" | "en") => muscles.slice(0, 3).map((m) => MUSCLE_NAMES[m][locale]).join(locale === "ar" ? "، " : ", ");
  return { ar: `تمرين: ${list("ar")}`, en: `Workout: ${list("en")}` };
}

/** يلفّ تمرين اليوم الواحد في برنامج مستخدم ليُحفظ في «تماريني المحفوظة». */
export function programFromDay(day: ProgramDay, level: Level): Program {
  return {
    id: `${ADHOC_PREFIX}${day.id}`,
    version: 1,
    title: day.name,
    summary: { ar: "تمرين من اختيار العضلات في شاشة الجسم.", en: "A workout built from muscles picked on the Body screen." },
    audience: "any",
    goal: "general",
    level,
    place: "gym",
    weeks: 1,
    daysPerWeek: 1,
    phases: [],
    days: [day],
    defaultWeek: [day.id, null, null, null, null, null, null],
    source: "user",
  };
}

export function isAdhocProgram(record: UserProgram): boolean {
  return record.program.id.startsWith(ADHOC_PREFIX) && record.program.days.length === 1;
}

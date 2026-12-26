import { MUSCLE_NAMES } from "@/components/body/muscle-names";
import type { Level, Localized, MuscleId, Program, ProgramDay, ProgramItem, Target, UserProgram } from "@/lib/domain/types";
import { WARMUP_MINUTES, itemMinutes } from "@/lib/engine";
import type { ExerciseIndexEntry } from "@/lib/exercises";
import { getTranslator } from "@/lib/i18n";
import { isUsableProgram } from "@/lib/programs/stored-schema";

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

/** الاسم باللغتين من lib/i18n (يُحفظ مع التمرين، فيُبنى بالصيغتين مرة واحدة). */
function bilingual(key: "adhoc.dayName" | "adhoc.summary", vars?: (locale: "ar" | "en") => Record<string, string>): Localized {
  const ar = getTranslator("ar-m");
  const en = getTranslator("en");
  // النص يُخزَّن ويُعرض لاحقًا داخل عناصر الصفحة، فلا حاجة لمحارف العزل الاتجاهي.
  const clean = (text: string) => text.replace(/[\u2068\u2069]/g, "");
  return { ar: clean(ar.t(key, vars?.("ar"))), en: clean(en.t(key, vars?.("en"))) };
}

export function dayNameFor(muscles: readonly MuscleId[]): Localized {
  const list = (locale: "ar" | "en") => muscles.slice(0, 3).map((m) => MUSCLE_NAMES[m][locale]).join(getTranslator(locale === "ar" ? "ar-m" : "en").t("list.separator"));
  return bilingual("adhoc.dayName", (locale) => ({ muscles: list(locale) }));
}

/** يلفّ تمرين اليوم الواحد في برنامج مستخدم ليُحفظ في «تماريني المحفوظة». */
export function programFromDay(day: ProgramDay, level: Level): Program {
  return {
    id: `${ADHOC_PREFIX}${day.id}`,
    version: 1,
    title: day.name,
    summary: bilingual("adhoc.summary"),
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
  // سجل وصل بشكل خاطئ (استيراد قديم أو جهاز آخر) لا يُعرض ولا يُسقط القائمة.
  return isUsableProgram(record.program) && record.program.id.startsWith(ADHOC_PREFIX) && record.program.days.length === 1;
}

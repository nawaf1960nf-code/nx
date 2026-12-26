/**
 * تكييف برنامج جاهز لصاحبه: يبدّل أو يحذف ما لا يناسب إصاباته ومعداته (بقواعد إصابات المحرك)،
 * ويحذف اليوم الاختياري لمن عنده أيام أقل. النسخة المعدّلة تأخذ معرّفًا مختلفًا
 * حتى تُقرأ من النسخة المحفوظة عند المستخدم لا من البرنامج الأصلي.
 */
import type { EquipmentId, Joint, Localized, MuscleId, Place, Program, ProgramDay, ProgramItem } from "@/lib/domain/types";
import { findSafeAlternative, stressesJoints, type ExerciseInfo } from "@/lib/engine";
import type { OnboardingProfile } from "./types";

/** ما نحتاجه عن التمرين للتبديل: معلومات المحرك + الاسم. */
export type AdaptExercise = ExerciseInfo & { name: Localized; primary: MuscleId[]; secondary: MuscleId[] };

export interface AdaptContext {
  place: Place;
  /** فارغة في النادي = كل المعدات. في البيت: المتوفر فقط (وزن الجسم متاح دائمًا). */
  equipment: readonly EquipmentId[];
  injuries: readonly Joint[];
}

export type SwapWhy = "injury" | "equipment";

export interface AdaptSwap {
  dayId: string;
  itemId: string;
  from: Localized;
  /** null = حُذف البند لأنه لا بديل آمن له. */
  to: Localized | null;
  why: SwapWhy;
}

export interface AdaptResult {
  program: Program;
  swaps: AdaptSwap[];
  /** أيام صارت بلا تمارين بعد الحذف: البرنامج لا يصلح لهذا المستخدم. */
  emptyDayIds: string[];
  changed: boolean;
}

export const CUSTOM_SUFFIX = ".custom";

export function contextOf(profile: Pick<OnboardingProfile, "place" | "homeExtras" | "injuries">): AdaptContext {
  const injuries = profile.injuries ?? [];
  if (profile.place === "home_dumbbell") return { place: "home", equipment: ["dumbbell", ...profile.homeExtras], injuries };
  if (profile.place === "home_bodyweight") return { place: "home", equipment: [], injuries };
  return { place: "gym", equipment: [], injuries };
}

function equipmentOk(ex: Pick<ExerciseInfo, "equipment" | "places">, ctx: AdaptContext): boolean {
  if (ctx.place === "gym") return true;
  return ex.places.includes(ctx.place) && ex.equipment.every((q) => q === "bodyweight" || ctx.equipment.includes(q));
}

function problemOf(ex: ExerciseInfo | undefined, ctx: AdaptContext): SwapWhy | null {
  if (!ex) return null; // تمرين خارج ما نعرفه: لا نلمسه
  if (!equipmentOk(ex, ctx)) return "equipment";
  if (stressesJoints(ex, ctx.injuries)) return "injury";
  return null;
}

function adaptDay(day: ProgramDay, ctx: AdaptContext, byId: Map<string, AdaptExercise>, pool: readonly AdaptExercise[], swaps: AdaptSwap[]): ProgramDay {
  const used = new Set(day.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)));
  const filter = {
    joints: ctx.injuries,
    ...(ctx.place === "gym" ? {} : { equipment: ctx.equipment, place: ctx.place }),
  };
  const blocks = day.blocks
    .map((block) => {
      const items: ProgramItem[] = [];
      for (const item of block.items) {
        const original = byId.get(item.exerciseId);
        const usableAlts = item.alternativeIds.filter((id) => problemOf(byId.get(id), ctx) === null && byId.has(id));
        const why = problemOf(original, ctx);
        if (why === null) {
          if (usableAlts.length === item.alternativeIds.length || !original) {
            items.push(item);
          } else {
            items.push({ ...item, alternativeIds: usableAlts, alternatives: usableAlts.map((id) => ({ exerciseId: id, name: byId.get(id)!.name })) });
          }
          continue;
        }
        const from = item.name ?? original?.name ?? { ar: item.exerciseId, en: item.exerciseId };
        const replacement = findSafeAlternative(item.exerciseId, pool, { ...filter, excludeIds: [...used] }, usableAlts) as AdaptExercise | null;
        if (!replacement) {
          swaps.push({ dayId: day.id, itemId: item.id, from, to: null, why });
          continue;
        }
        used.add(replacement.id);
        const rest = usableAlts.filter((id) => id !== replacement.id);
        const next: ProgramItem = {
          ...item,
          exerciseId: replacement.id,
          name: replacement.name,
          primaryMuscles: [...replacement.primary],
          secondaryMuscles: [...replacement.secondary],
          alternativeIds: rest,
          alternatives: rest.map((id) => ({ exerciseId: id, name: byId.get(id)!.name })),
        };
        // جملة التنفيذ مكتوبة للتمرين الأصلي؛ لا تُنقل لبديله.
        delete next.cue;
        items.push(next);
        swaps.push({ dayId: day.id, itemId: item.id, from, to: replacement.name, why });
      }
      return { ...block, items };
    })
    .filter((b) => b.items.length > 0);
  const blockIds = new Set(blocks.map((b) => b.id));
  const sections = day.sections
    ?.map((s) => ({ ...s, blockIds: s.blockIds.filter((id) => blockIds.has(id)) }))
    .filter((s) => s.blockIds.length > 0);
  return { ...day, blocks, ...(sections ? { sections } : {}) };
}

/** يبدّل ما لا يناسب الإصابات والمعدات. بلا تغيير يرجع البرنامج نفسه بمعرّفه. */
export function adaptProgram(program: Program, ctx: AdaptContext, pool: readonly AdaptExercise[]): AdaptResult {
  const byId = new Map(pool.map((e) => [e.id, e]));
  const swaps: AdaptSwap[] = [];
  const days = program.days.map((d) => adaptDay(d, ctx, byId, pool, swaps));
  const altsChanged = days.some((d, di) =>
    d.blocks.some((b, bi) => b.items.some((it, ii) => it !== program.days[di].blocks[bi]?.items[ii])),
  );
  const changed = swaps.length > 0 || altsChanged;
  const emptyDayIds = days.filter((d) => d.blocks.length === 0).map((d) => d.id);
  if (!changed) return { program, swaps, emptyDayIds, changed };
  return { program: { ...program, id: customId(program.id), days }, swaps, emptyDayIds, changed };
}

export function customId(id: string): string {
  return id.endsWith(CUSTOM_SUFFIX) ? id : `${id}${CUSTOM_SUFFIX}`;
}

export function baseId(id: string): string {
  return id.endsWith(CUSTOM_SUFFIX) ? id.slice(0, -CUSTOM_SUFFIX.length) : id;
}

/** يحذف الأيام الاختيارية من البرنامج (لمن عنده أيام أقل). */
export function dropDays(program: Program, dayIds: readonly string[]): Program {
  if (dayIds.length === 0 || !program.days.some((d) => dayIds.includes(d.id))) return program;
  const defaultWeek = program.defaultWeek.map((d) => (d !== null && dayIds.includes(d) ? null : d));
  return {
    ...program,
    id: customId(program.id),
    days: program.days.filter((d) => !dayIds.includes(d.id)),
    defaultWeek,
    daysPerWeek: defaultWeek.filter((d) => d !== null).length,
  };
}

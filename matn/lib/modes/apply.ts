/**
 * تطبيق الأوضاع على تمرين اليوم. دوال صافية.
 * الأرقام من المحرك: رمضان من ramadanAdjustment، والتبديل من findSafeAlternative (عبر adaptProgram)،
 * والتقصير يستخدم ثوابت المحرك لتقدير الزمن (itemMinutes / WARMUP_MINUTES / MIN_ITEM_SETS).
 * المحرك نفسه لا يحتوي دالة «تقصير جلسة»، فمنطق الاختيار هنا وله اختبارات بأرقام محسوبة يدويًا.
 */
import type { EquipmentId, ISODate, Joint, Localized, Program } from "@/lib/domain/types";
import { MIN_ITEM_SETS, WARMUP_MINUTES, itemMinutes, ramadanAdjustment, type Reason } from "@/lib/engine";
import { adaptProgram, type AdaptExercise } from "@/lib/onboarding/adapt";
import { NO_ADJUST, type PlanAdjust, type PlanSourceBlock, type PlanSourceDay, type PlanSourceItem } from "@/lib/workout/plan";
import { ramadanActive, shortActive, type ModesState, type TravelKit } from "./state";

/** زمن تنفيذ محطة في دائرة (ثوانٍ) عند غياب زمن مكتوب: نفس تقدير المحرك للمجموعة. */
const STATION_SEC = 45;
const MIN_ROUNDS = 2;

function blockMinutes(block: PlanSourceBlock, base: boolean): number {
  if (block.type === "interval") {
    const rounds = (base ? (block as { baseRounds?: number }).baseRounds : undefined) ?? block.rounds ?? 1;
    return (rounds * ((block.workSec ?? STATION_SEC) + (block.restSec ?? 0))) / 60;
  }
  if (block.type === "circuit") {
    const rounds = (base ? (block as { baseRounds?: number }).baseRounds : undefined) ?? block.rounds ?? 1;
    const station = block.workSec ?? STATION_SEC;
    return (rounds * (block.items.length * station + (block.restBetweenRoundsSec ?? 0))) / 60;
  }
  return block.items.reduce((sum, item) => sum + itemMinutes(base ? (item.baseSets ?? item.sets) : item.sets, item.restSec), 0);
}

/** تقدير زمن اليوم بالدقائق: إحماء المحرك + زمن كل بلوك. base = بمجموعات البرنامج قبل قواعد المرحلة. */
export function estimateMinutes(day: Pick<PlanSourceDay, "blocks">, base = false): number {
  return WARMUP_MINUTES + day.blocks.reduce((sum, b) => sum + blockMinutes(b, base), 0);
}

const round5 = (n: number) => Math.max(5, Math.round(n / 5) * 5);

/**
 * المدة المعروضة: المدة المكتوبة في البرنامج مضروبة في نسبة (زمن اليوم كما سيُنفَّذ ÷ زمنه الأصلي)،
 * مقرّبة لأقرب 5 دقائق. تعكس أسبوع التخفيف (نصف المجموعات) والتقصير. لا تزيد عن المكتوب.
 * إذا قُصّر اليوم لحد زمني نعرض نفس التقدير الذي قورن بالحد (notes)، حتى لا يظهر رقمان للمدة.
 */
export function displayDuration(original: PlanSourceDay, effective: PlanSourceDay = original, notes: readonly ModeNote[] = []): { min: number; max: number } {
  const cut = notes.find((n) => n.mode === "short");
  if (cut && cut.mode === "short" && (cut.cutSets > 0 || cut.removed > 0)) return { min: cut.minutes, max: cut.minutes };
  const authored = original.estMinutesRange ?? { min: original.estMinutes, max: original.estMinutes };
  const baseline = estimateMinutes(original, true);
  const now = estimateMinutes(effective);
  const factor = baseline > 0 ? Math.min(1, now / baseline) : 1;
  if (factor > 0.95) return authored;
  return { min: round5(authored.min * factor), max: round5(authored.max * factor) };
}

export interface ShortenResult {
  day: PlanSourceDay;
  /** الزمن المقدَّر بعد التقصير (دقائق، مقرّب). */
  minutes: number;
  cutSets: number;
  removedItemIds: string[];
  changed: boolean;
}

/**
 * يقصّر اليوم حتى يدخل في maxMinutes:
 *  1) ينقص مجموعة/جولة في كل مرة من البند الأكثر مجموعات (عند التعادل: الأخير في اليوم)، ولا ينزل تحت مجموعتين.
 *  2) إذا ما كفى: يحذف آخر بند في اليوم (التمارين الأساسية تُكتب أولًا)، ويبقى تمرين واحد على الأقل.
 */
export function shortenDay(day: PlanSourceDay, maxMinutes: number): ShortenResult {
  const blocks: PlanSourceBlock[] = day.blocks.map((b) => ({ ...b, items: b.items.map((i) => ({ ...i })) }));
  let cutSets = 0;
  const removed: string[] = [];
  const over = () => estimateMinutes({ blocks }) > maxMinutes;

  while (over()) {
    let best: { kind: "item"; item: PlanSourceItem } | { kind: "block"; block: PlanSourceBlock } | null = null;
    let bestCount = 0;
    for (const block of blocks) {
      if (block.type === "circuit" || block.type === "interval") {
        const rounds = block.rounds ?? 1;
        if (rounds > MIN_ROUNDS && rounds >= bestCount) {
          best = { kind: "block", block };
          bestCount = rounds;
        }
        continue;
      }
      for (const item of block.items) {
        if ((item.setUnit ?? "sets") !== "sets") continue;
        if (item.sets > MIN_ITEM_SETS && item.sets >= bestCount) {
          best = { kind: "item", item };
          bestCount = item.sets;
        }
      }
    }
    if (!best) break;
    if (best.kind === "item") best.item.sets -= 1;
    else best.block.rounds = (best.block.rounds ?? 1) - 1;
    cutSets += 1;
  }

  while (over()) {
    const total = blocks.reduce((n, b) => n + b.items.length, 0);
    if (total <= 1) break;
    const last = blocks[blocks.length - 1];
    const item = last.items.pop();
    if (item) removed.push(item.id);
    if (last.items.length === 0) blocks.pop();
  }

  const changed = cutSets > 0 || removed.length > 0;
  const blockIds = new Set(blocks.map((b) => b.id));
  const sections = day.sections?.map((s) => ({ ...s, blockIds: s.blockIds.filter((id) => blockIds.has(id)) })).filter((s) => s.blockIds.length > 0);
  return {
    day: changed ? { ...day, blocks, ...(sections ? { sections } : {}) } : day,
    minutes: Math.round(estimateMinutes({ blocks })),
    cutSets,
    removedItemIds: removed,
    changed,
  };
}

/** معدات كل عدّة سفر (وزن الجسم متاح دائمًا داخل adaptProgram). */
export const KIT_EQUIPMENT: Record<TravelKit, readonly EquipmentId[]> = {
  bodyweight: [],
  dumbbell: ["dumbbell"],
};

export interface TravelSwap {
  itemId: string;
  from: Localized;
  /** null = حُذف لأنه لا بديل له بهذه المعدات. */
  to: Localized | null;
}

/** يبدّل ما يحتاج معدات غير متوفرة ببدائل من المحرك (findSafeAlternative) لنفس العضلة. */
export function travelDay(day: PlanSourceDay, kit: TravelKit, pool: readonly AdaptExercise[], injuries: readonly Joint[]): { day: PlanSourceDay; swaps: TravelSwap[] } {
  const shell = { id: "travel", days: [day] } as unknown as Program;
  const result = adaptProgram(shell, { place: "home", equipment: KIT_EQUIPMENT[kit], injuries }, pool);
  const swaps = result.swaps.filter((s) => s.why === "equipment" || s.why === "injury").map((s) => ({ itemId: s.itemId, from: s.from, to: s.to }));
  return { day: (result.program.days[0] as PlanSourceDay | undefined) ?? day, swaps };
}

/** يطبّق تبديلات المستخدم الدائمة (من المدرب) على اليوم. تبديل لتمرين غير معروف يُتجاهل. */
export function applySwaps(day: PlanSourceDay, swaps: Readonly<Record<string, string>>, byId: (id: string) => AdaptExercise | undefined): { day: PlanSourceDay; applied: { itemId: string; from: Localized; to: Localized }[] } {
  const applied: { itemId: string; from: Localized; to: Localized }[] = [];
  if (Object.keys(swaps).length === 0) return { day, applied };
  const blocks = day.blocks.map((block) => ({
    ...block,
    items: block.items.map((item) => {
      const targetId = swaps[item.id];
      const target = targetId && targetId !== item.exerciseId ? byId(targetId) : undefined;
      if (!target) return item;
      const from = item.name ?? byId(item.exerciseId)?.name ?? { ar: item.exerciseId, en: item.exerciseId };
      const next: PlanSourceItem = {
        ...item,
        exerciseId: target.id,
        name: target.name,
        primaryMuscles: [...target.primary],
        secondaryMuscles: [...target.secondary],
        // الأصلي يبقى ضمن البدائل حتى يقدر المستخدم يرجع له وسط التمرين.
        alternativeIds: [item.exerciseId, ...item.alternativeIds.filter((id) => id !== target.id)],
      };
      delete next.cue;
      delete next.alternatives;
      delete next.variants;
      delete next.availableVariants;
      applied.push({ itemId: item.id, from, to: target.name });
      return next;
    }),
  }));
  return applied.length ? { day: { ...day, blocks }, applied } : { day, applied };
}

/** الأكثر تحفظًا من تعديلين: أقل مجموعات، أعلى RIR، أخف وزن. */
export function combineAdjust(a: PlanAdjust, b: PlanAdjust): PlanAdjust {
  return { setsDelta: Math.min(a.setsDelta, b.setsDelta), rirDelta: Math.max(a.rirDelta, b.rirDelta), loadFactor: Math.min(a.loadFactor, b.loadFactor) };
}

export type ModeNote =
  | { mode: "ramadan"; reason: Reason; startMin: number | null; droppedIntervals: number }
  | { mode: "travel"; kit: TravelKit; swaps: TravelSwap[] }
  | { mode: "short"; maxMinutes: number; minutes: number; cutSets: number; removed: number; fits: boolean }
  | { mode: "swap"; applied: { itemId: string; from: Localized; to: Localized }[] };

export interface ModesResult {
  day: PlanSourceDay;
  /** تعديل الأوضاع فقط (يُدمج مع تعديل الجاهزية بـ combineAdjust). */
  adjust: PlanAdjust;
  notes: ModeNote[];
}

/**
 * الترتيب: تبديلات المستخدم ← السفر (المعدات) ← رمضان (شدة ومدة) ← الوقت القصير.
 * الحد الزمني = الأصغر بين حد رمضان وحد الوقت القصير.
 */
export function applyModes(input: { day: PlanSourceDay; state: ModesState; today: ISODate; pool: readonly AdaptExercise[]; injuries: readonly Joint[] }): ModesResult {
  const { state, today, pool } = input;
  let day = input.day;
  let adjust = NO_ADJUST;
  const notes: ModeNote[] = [];

  if (Object.keys(state.swaps).length > 0) {
    const byId = new Map(pool.map((e) => [e.id, e]));
    const swapped = applySwaps(day, state.swaps, (id) => byId.get(id));
    if (swapped.applied.length) {
      day = swapped.day;
      notes.push({ mode: "swap", applied: swapped.applied });
    }
  }

  if (state.travel.on) {
    const t = travelDay(day, state.travel.kit, pool, input.injuries);
    day = t.day;
    notes.push({ mode: "travel", kit: state.travel.kit, swaps: t.swaps });
  }

  let cap: number | null = null;
  if (ramadanActive(state, today)) {
    const r = ramadanAdjustment({ timing: state.ramadan.timing, iftarMin: state.ramadan.iftarMin, fajrMin: state.ramadan.fajrMin });
    adjust = combineAdjust(adjust, { setsDelta: r.setsDelta, rirDelta: r.rirDelta, loadFactor: r.loadFactor });
    cap = r.maxMinutes;
    let dropped = 0;
    if (r.skipHighIntensityConditioning) {
      const kept = day.blocks.filter((b) => b.type !== "interval");
      // لا نفرّغ اليوم: إذا اليوم كله فترات يبقى كما هو والحد الزمني يكفي.
      if (kept.length > 0 && kept.length < day.blocks.length) {
        dropped = day.blocks.length - kept.length;
        const ids = new Set(kept.map((b) => b.id));
        const sections = day.sections?.map((s) => ({ ...s, blockIds: s.blockIds.filter((id) => ids.has(id)) })).filter((s) => s.blockIds.length > 0);
        day = { ...day, blocks: kept, ...(sections ? { sections } : {}) };
      }
    }
    notes.push({ mode: "ramadan", reason: r.reason, startMin: r.suggestedStartMin, droppedIntervals: dropped });
  }

  const shortOn = shortActive(state, today);
  if (shortOn) cap = cap === null ? state.shortTime.minutes : Math.min(cap, state.shortTime.minutes);
  if (cap !== null) {
    const s = shortenDay(day, cap);
    day = s.day;
    if (shortOn) notes.push({ mode: "short", maxMinutes: cap, minutes: s.minutes, cutSets: s.cutSets, removed: s.removedItemIds.length, fits: s.minutes <= cap });
  }

  return { day, adjust, notes };
}

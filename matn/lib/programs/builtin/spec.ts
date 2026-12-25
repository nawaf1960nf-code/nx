/**
 * وصف مختصر للبرنامج الجاهز ← Program كامل.
 * كل بند يحمل اسمه وعضلاته (من facts.ts) لأن شاشة اليوم ترسم الخطة قبل تحميل المكتبة.
 * المراحل بلا rules، فالحل يمر على محرك المدرب (setsDelta / rirTarget / deload).
 */
import type {
  EquipmentId,
  Goal,
  Level,
  MuscleId,
  Place,
  Program,
  ProgramBlock,
  ProgramDay,
  ProgramItem,
  ProgramItemKind,
  ProgramPhase,
  ProgramSection,
  Sex,
  Target,
  TargetSide,
} from "@/lib/domain/types";
import { CUES } from "./cues";
import { EXERCISE_FACTS } from "./facts";
import { localize, type GText } from "./text";

export interface ItemSpec {
  ex: string;
  sets: number;
  reps?: readonly [number, number];
  /** ثوانٍ: [أدنى، أعلى]. */
  sec?: readonly [number, number];
  perSide?: TargetSide;
  rest: number;
  alts: readonly string[];
  kind: ProgramItemKind;
  warmup?: boolean;
  note?: GText;
}

export interface GroupSpec {
  name: GText;
  /** circuit: كل البنود جولة واحدة تتكرر rounds مرة. */
  type?: "straight" | "circuit";
  rounds?: number;
  restBetweenRounds?: number;
  note?: GText;
  items: readonly ItemSpec[];
}

export interface DaySpec {
  key: string;
  name: GText;
  short: GText;
  minutes: readonly [number, number];
  intro: GText;
  coach: GText;
  heavy?: readonly ("legs" | "back" | "push")[];
  /** يوم اختياري: يُحذف من الأسبوع لمن عنده أيام أقل. */
  optional?: boolean;
  groups: readonly GroupSpec[];
}

export interface PhaseSpec {
  id: string;
  name: GText;
  weeks: readonly [number, number];
  intent: GText;
  /** ما يتغير فعلًا في هذه الأسابيع، يُعرض في ورقة المرحلة. */
  points: readonly GText[];
  rir?: number;
  setsDelta?: number;
  deload?: boolean;
}

export interface ProgramSpec {
  id: string;
  version: number;
  title: GText;
  summary: GText;
  audience: Sex;
  goal: Goal;
  level: Level;
  place: Place;
  /** المعدات المطلوبة. فارغة = نادٍ كامل. وزن الجسم متاح دائمًا. */
  equipment: readonly EquipmentId[];
  phases: readonly PhaseSpec[];
  /** من السبت: مفتاح يوم أو null للراحة. */
  week: readonly (string | null)[];
  days: readonly DaySpec[];
  tips: readonly { title: GText; body: GText }[];
  /** عضلات لا يمكن تمرينها بمعدات هذا البرنامج، مع السبب. */
  untrained?: { muscles: readonly MuscleId[]; reason: GText };
}

/** بند بتكرارات. */
export function reps(ex: string, sets: number, range: readonly [number, number], rest: number, alts: readonly string[], kind: ProgramItemKind, extra: Partial<Pick<ItemSpec, "perSide" | "warmup" | "note">> = {}): ItemSpec {
  return { ex, sets, reps: range, rest, alts, kind, ...extra };
}

/** بند بالوقت (ثبات أو لياقة). */
export function hold(ex: string, sets: number, range: readonly [number, number], rest: number, alts: readonly string[], kind: ProgramItemKind, extra: Partial<Pick<ItemSpec, "perSide" | "note">> = {}): ItemSpec {
  return { ex, sets, sec: range, rest, alts, kind, ...extra };
}

function targetOf(item: ItemSpec): Target {
  if (item.sec) {
    const [seconds, max] = item.sec;
    return { kind: "time", seconds, ...(max > seconds ? { maxSeconds: max } : {}), ...(item.perSide ? { perSide: item.perSide } : {}) };
  }
  const [min, max] = item.reps ?? [8, 12];
  return { kind: "reps", min, max, ...(item.perSide ? { perSide: item.perSide } : {}) };
}

function factsOf(id: string): (typeof EXERCISE_FACTS)[string] {
  const facts = EXERCISE_FACTS[id];
  if (!facts) throw new Error(`builtin program: exercise "${id}" is missing from facts.ts`);
  return facts;
}

function buildItem(spec: ItemSpec, id: string, voice: Sex): ProgramItem {
  const facts = factsOf(spec.ex);
  const item: ProgramItem = {
    id,
    exerciseId: spec.ex,
    sets: spec.sets,
    target: targetOf(spec),
    restSec: spec.rest,
    alternativeIds: [...spec.alts],
    name: facts.name,
    kind: spec.kind,
    primaryMuscles: [...facts.primary],
    secondaryMuscles: [...facts.secondary],
    alternatives: spec.alts.map((alt) => ({ exerciseId: alt, name: factsOf(alt).name })),
  };
  const cue = CUES[spec.ex];
  if (cue) item.cue = localize(cue, voice);
  if (spec.note) item.note = localize(spec.note, voice);
  if (spec.warmup) item.warmupSets = true;
  return item;
}

function focusOf(blocks: readonly ProgramBlock[]): MuscleId[] {
  const count = new Map<MuscleId, number>();
  for (const b of blocks) for (const it of b.items) for (const m of it.primaryMuscles ?? []) count.set(m, (count.get(m) ?? 0) + it.sets);
  return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([m]) => m);
}

function buildDay(spec: DaySpec, order: number, voice: Sex): ProgramDay {
  const blocks: ProgramBlock[] = [];
  const sections: ProgramSection[] = [];
  spec.groups.forEach((group, gi) => {
    const blockId = `${spec.key}.g${gi + 1}`;
    const items = group.items.map((it, ii) => buildItem(it, `${blockId}.${ii + 1}`, voice));
    const block: ProgramBlock = { id: blockId, type: group.type ?? "straight", items };
    if (group.type === "circuit") {
      block.rounds = group.rounds ?? 3;
      block.restBetweenRoundsSec = group.restBetweenRounds ?? 90;
      block.title = localize(group.name, voice);
    }
    if (group.note) block.note = localize(group.note, voice);
    blocks.push(block);
    sections.push({ id: blockId, name: localize(group.name, voice), blockIds: [blockId], ...(group.note ? { note: localize(group.note, voice) } : {}) });
  });
  const [min, max] = spec.minutes;
  const day: ProgramDay = {
    id: spec.key,
    name: localize(spec.name, voice),
    focus: focusOf(blocks),
    estMinutes: Math.round((min + max) / 2),
    blocks,
    order,
    shortName: localize(spec.short, voice),
    estMinutesRange: { min, max },
    intro: localize(spec.intro, voice),
    coachNote: localize(spec.coach, voice),
    sections,
  };
  if (spec.heavy?.length) day.heavy = [...spec.heavy];
  return day;
}

function buildPhase(spec: PhaseSpec, voice: Sex): ProgramPhase {
  const [weekFrom, weekTo] = spec.weeks;
  const phase: ProgramPhase = {
    id: spec.id,
    name: localize(spec.name, voice),
    weekFrom,
    weekTo,
    intent: localize(spec.intent, voice),
    weeksText:
      weekFrom === weekTo
        ? { ar: `الأسبوع ${weekFrom}`, en: `Week ${weekFrom}` }
        : { ar: `الأسابيع ${weekFrom} إلى ${weekTo}`, en: `Weeks ${weekFrom} to ${weekTo}` },
    itemsText: spec.points.map((p) => localize(p, voice)),
  };
  if (spec.rir !== undefined) phase.rirTarget = spec.rir;
  if (spec.setsDelta !== undefined) phase.setsDelta = spec.setsDelta;
  if (spec.deload) phase.deload = true;
  return phase;
}

/** الوصف ← Program بصيغة خطاب محددة. id اختياري لنسخة بصيغة غير صيغة جمهور البرنامج. */
export function materialize(spec: ProgramSpec, voice: Sex = spec.audience): Program {
  const days = spec.days.map((d, i) => buildDay(d, i + 1, voice));
  return {
    id: spec.id,
    version: spec.version,
    title: localize(spec.title, voice),
    summary: localize(spec.summary, voice),
    audience: spec.audience,
    goal: spec.goal,
    level: spec.level,
    place: spec.place,
    weeks: Math.max(...spec.phases.map((p) => p.weeks[1])),
    daysPerWeek: spec.week.filter((d) => d !== null).length,
    phases: spec.phases.map((p) => buildPhase(p, voice)),
    days,
    defaultWeek: [...spec.week],
    source: "builtin",
    tips: spec.tips.map((t) => ({ title: localize(t.title, voice), body: localize(t.body, voice) })),
  };
}

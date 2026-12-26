/**
 * يبني جواب المدرب من النية وسياق المستخدم. دالة صافية: لا شبكة ولا نموذج لغوي.
 * كل رقم في الجواب يأتي من lib/engine أو lib/progress (عبر السياق) ومعه سطر السبب.
 * الجواب «أجزاء» (مفتاح ترجمة + متغيرات، أو سبب من المحرك) حتى يُعرض بأي صيغة خطاب.
 */
import type { ISODate, Joint, Localized, Sex } from "@/lib/domain/types";
import {
  CALORIE_FLOOR,
  DEFAULT_EMERGENCY_NUMBER,
  MAX_WEEKLY_LOSS_RATIO,
  ramadanAdjustment,
  screenSymptoms,
  substancePolicy,
  type DeloadDecision,
  type PlateauResult,
  type ReadinessAdjustment,
  type Reason,
  type RescheduleResult,
  type WeightRate,
} from "@/lib/engine";
import type { MessageKey } from "@/lib/i18n";
import type { ModeNote } from "@/lib/modes/apply";
import { RAMADAN_TIMINGS, SHORT_MINUTES, ramadanActive, type ModesState, type ShortMinutes } from "@/lib/modes/state";
import type { DayTotals } from "@/lib/nutrition/log";
import type { Targets } from "@/lib/nutrition/targets";
import type { TodaySuggestion } from "@/lib/workout/suggest";
import type { IntentId, IntentMatch } from "./intents";
import { normalizeText } from "./normalize";

export type Tone = "normal" | "muted" | "warn";

export interface Resolve {
  /** معرّفات (تمرين/يوم) → اسم باللغتين. */
  names?: Record<string, Localized>;
  /** متغيرات تُعرض كوزن بوحدة المستخدم (جرام). */
  weights?: Record<string, number>;
  /** أوزان جسم (جرام) تُعرض بدقة 0.1 لا بخطوة أوزان الحديد: 800 جم = 0.8 كجم لا 0.75. */
  fineWeights?: Record<string, number>;
  /** متغيرات تُعرض كتاريخ (يوم الأسبوع + التاريخ). */
  dates?: Record<string, ISODate>;
  /** متغيرات قيمتها مفتاح ترجمة. */
  keys?: Record<string, MessageKey>;
}

export type Part =
  | ({ t: "text"; key: MessageKey; vars?: Record<string, string | number>; tone?: Tone } & Resolve)
  | ({ t: "reason"; reason: Reason } & Resolve);

export type Action =
  | { a: "link"; href: string; label: MessageKey; names?: Record<string, Localized> }
  | { a: "swap"; itemId: string; toId: string; to: Localized; from: Localized }
  | { a: "unswap"; itemId: string; original: Localized }
  | { a: "shorten"; minutes: ShortMinutes }
  | { a: "reorder"; week: number; order: (string | null)[] }
  | { a: "shift"; weeks: number }
  | { a: "travel"; on: boolean }
  /** سؤال متابعة جاهز: الضغط عليه يرسله كسؤال. */
  | { a: "ask"; label: MessageKey; names?: Record<string, Localized> };

export interface Answer {
  intent: IntentId;
  parts: Part[];
  actions: Action[];
}

export interface CoachItem {
  itemId: string;
  exerciseId: string;
  name: Localized;
  /** بدّله المستخدم سابقًا من المدرب. */
  swappedFrom: Localized | null;
  /** اقتراح المحرك لأول مجموعة اليوم؛ null إذا لا سجل سابق للتمرين. */
  suggestion: TodaySuggestion | null;
  alternatives: { id: string; name: Localized }[];
}

export interface CoachToday {
  status: "not_started" | "active" | "finished";
  startsOn: ISODate;
  week: number;
  totalWeeks: number;
  isDeload: boolean;
  /** اسم تمرين اليوم؛ null = يوم راحة. */
  dayName: Localized | null;
  doneToday: boolean;
  exercises: number;
  sets: number;
  minutes: { min: number; max: number } | null;
  items: CoachItem[];
  modeNotes: ModeNote[];
  readiness: ReadinessAdjustment | null;
  next: { name: Localized; date: ISODate } | null;
  /** أول أسبوع تخفيف قادم في البرنامج. */
  nextDeloadWeek: number | null;
}

export interface CoachContext {
  today: ISODate;
  sex: Sex | null;
  weightG: number | null;
  hasProgram: boolean;
  activeSession: boolean;
  plan: CoachToday | null;
  /** اقتراح المحرك لتعويض يوم فائت هذا الأسبوع. */
  reschedule: (RescheduleResult & { missedIndex: number; weekNumber: number; slotDates: ISODate[]; dayNames: Record<string, Localized> }) | null;
  missedWeeks: number;
  plateaus: { exerciseId: string; name: Localized; result: PlateauResult }[];
  /** عدد التمارين التي عندها بيانات كافية لفحص الثبات. */
  plateauChecked: number;
  deload: DeloadDecision | null;
  weightRate: WeightRate | null;
  nutrition: Targets;
  totals: DayTotals;
  progress: { sessions: number; streakWeeks: number | null; adherencePct: number | null; prs: number } | null;
  modes: ModesState;
  level: "beginner" | "intermediate" | "advanced" | null;
  /** معاينات محسوبة مسبقًا لتمرين اليوم. */
  shortPreview: Record<ShortMinutes, { minutes: number; cutSets: number; removed: number; changed: boolean }> | null;
  travelPreview: { swapped: number; removed: number } | null;
  injuryPlan: (joints: readonly Joint[]) => { swaps: { itemId: string; exerciseId: string; alternativeId: string | null; reason: Reason }[]; advice: Reason; names: Record<string, Localized> } | null;
  searchExercises: (query: string) => { id: string; name: Localized }[];
}

const text = (key: MessageKey, vars?: Record<string, string | number>, extra: Resolve & { tone?: Tone } = {}): Part => ({ t: "text", key, ...(vars ? { vars } : {}), ...extra });
const why = (reason: Reason, extra: Resolve = {}): Part => ({ t: "reason", reason, ...extra });
const link = (href: string, label: MessageKey, names?: Record<string, Localized>): Action => ({ a: "link", href, label, ...(names ? { names } : {}) });

/** سؤال نموذجي لكل موضوع (يظهر كاقتراح وكأقرب موضوع). */
export const SAMPLE_QUESTION: Partial<Record<IntentId, MessageKey>> = {
  today_workout: "coach.q.today",
  why_weight: "coach.q.whyWeight",
  why_change: "coach.q.whyChange",
  swap_exercise: "coach.q.swap",
  tired: "coach.q.tired",
  pain: "coach.q.pain",
  missed_day: "coach.q.missedDay",
  missed_week: "coach.q.missedWeek",
  short_time: "coach.q.shortTime",
  plateau: "coach.q.plateau",
  protein: "coach.q.protein",
  calories: "coach.q.calories",
  water: "coach.q.water",
  ramadan: "coach.q.ramadan",
  travel: "coach.q.travel",
  how_to: "coach.q.howTo",
  deload: "coach.q.deload",
  loss_too_fast: "coach.q.lossFast",
  level: "coach.q.level",
  progress: "coach.q.progress",
};

export const SUGGESTED: readonly IntentId[] = ["today_workout", "why_weight", "swap_exercise", "tired", "short_time", "missed_day", "protein", "plateau"];

const JOINT_KEY: Record<Joint, MessageKey> = {
  shoulder: "coach.joint.shoulder",
  elbow: "coach.joint.elbow",
  wrist: "coach.joint.wrist",
  neck: "coach.joint.neck",
  upper_back: "coach.joint.upper_back",
  lower_back: "coach.joint.lower_back",
  hip: "coach.joint.hip",
  knee: "coach.joint.knee",
  ankle: "coach.joint.ankle",
};
const JOINT_ASK: readonly Joint[] = ["shoulder", "elbow", "wrist", "lower_back", "hip", "knee", "ankle", "neck"];
export const JOINT_QUESTION: Record<Joint, MessageKey> = {
  shoulder: "coach.q.pain.shoulder",
  elbow: "coach.q.pain.elbow",
  wrist: "coach.q.pain.wrist",
  neck: "coach.q.pain.neck",
  upper_back: "coach.q.pain.upper_back",
  lower_back: "coach.q.pain.lower_back",
  hip: "coach.q.pain.hip",
  knee: "coach.q.pain.knee",
  ankle: "coach.q.pain.ankle",
};

/** يطابق اسم تمرين من سؤال المستخدم مع بنود اليوم (أكبر تقاطع كلمات). */
export function matchItem(query: string | null, items: readonly CoachItem[]): CoachItem | null {
  if (!query) return null;
  const q = normalizeText(query);
  if (!q) return null;
  const qWords = q.split(" ").filter((w) => w.length >= 2);
  let best: CoachItem | null = null;
  let bestScore = 0;
  for (const item of items) {
    const hay = `${normalizeText(item.name.ar)} ${normalizeText(item.name.en)}`;
    let score = hay.includes(q) ? 3 : 0;
    for (const w of qWords) {
      const bare = w.replace(/^(?:ال|لل|بال|وال)/, "");
      if (bare.length >= 3 && hay.includes(bare)) score += 1;
    }
    if (score > bestScore) {
      best = item;
      bestScore = score;
    }
  }
  return best;
}

function nearestShort(minutes: number | null): ShortMinutes {
  if (minutes === null) return 30;
  const fits = [...SHORT_MINUTES].filter((m) => m <= minutes);
  return fits.length ? fits[fits.length - 1] : SHORT_MINUTES[0];
}

const noProgram = (intent: IntentId): Answer => ({ intent, parts: [text("coach.a.noProgram")], actions: [link("/", "coach.act.chooseProgram")] });

function planState(intent: IntentId, ctx: CoachContext): Answer | null {
  if (!ctx.hasProgram || !ctx.plan) return noProgram(intent);
  const p = ctx.plan;
  if (p.status === "not_started") return { intent, parts: [text("coach.a.today.notStarted", {}, { dates: { date: p.startsOn } })], actions: [link("/", "coach.act.openToday")] };
  if (p.status === "finished") return { intent, parts: [text("coach.a.today.finished", { weeks: p.totalWeeks })], actions: [link("/program", "coach.act.openProgram")] };
  return null;
}

function modeParts(notes: readonly ModeNote[]): Part[] {
  const parts: Part[] = [];
  for (const n of notes) {
    if (n.mode === "ramadan") {
      parts.push(why(n.reason));
      if (n.droppedIntervals > 0) parts.push(text("coach.a.mode.ramadanIntervals"));
    } else if (n.mode === "travel") {
      const swapped = n.swaps.filter((s) => s.to !== null).length;
      const removed = n.swaps.length - swapped;
      parts.push(text(n.kit === "dumbbell" ? "coach.a.mode.travelDumbbell" : "coach.a.mode.travelBodyweight", { swapped, removed }));
    } else if (n.mode === "short") {
      parts.push(text(n.fits ? "coach.a.mode.short" : "coach.a.mode.shortOver", { max: n.maxMinutes, minutes: n.minutes, cut: n.cutSets, removed: n.removed }));
    } else {
      for (const s of n.applied) parts.push(text("coach.a.mode.swap", {}, { names: { from: s.from, to: s.to } }));
    }
  }
  return parts;
}

function answerToday(ctx: CoachContext): Answer {
  const blocked = planState("today_workout", ctx);
  if (blocked) return blocked;
  const p = ctx.plan!;
  const parts: Part[] = [];
  if (!p.dayName) {
    parts.push(text("coach.a.today.rest"));
    if (p.next) parts.push(text("coach.a.today.next", {}, { names: { name: p.next.name }, dates: { date: p.next.date } }));
    return { intent: "today_workout", parts, actions: [link("/calendar", "coach.act.openCalendar")] };
  }
  if (p.doneToday) parts.push(text("coach.a.today.done", {}, { names: { name: p.dayName } }));
  else {
    parts.push(text("coach.a.today.plan", { week: p.week, exercises: p.exercises, sets: p.sets }, { names: { name: p.dayName } }));
    if (p.minutes) parts.push(text(p.minutes.min === p.minutes.max ? "coach.a.today.minutes" : "coach.a.today.minutesRange", { min: p.minutes.min, max: p.minutes.max }));
  }
  if (p.isDeload) parts.push(text("coach.a.change.deload"));
  if (p.readiness && (p.readiness.setsDelta !== 0 || p.readiness.rirDelta !== 0 || p.readiness.loadFactor !== 1)) parts.push(why(p.readiness.reason));
  parts.push(...modeParts(p.modeNotes));
  return { intent: "today_workout", parts, actions: [link(ctx.activeSession ? "/workout" : "/", ctx.activeSession ? "coach.act.resume" : "coach.act.openToday")] };
}

function answerWhyWeight(match: IntentMatch, ctx: CoachContext): Answer {
  const blocked = planState("why_weight", ctx);
  if (blocked) return blocked;
  const p = ctx.plan!;
  if (!p.dayName || p.items.length === 0) return { intent: "why_weight", parts: [text("coach.a.weight.noDay")], actions: [link("/progress", "coach.act.openProgress")] };
  const named = matchItem(match.exerciseQuery, p.items);
  const chosen = named ? [named] : p.items.filter((i) => i.suggestion?.weightG).slice(0, 3);
  const parts: Part[] = [];
  if (chosen.length === 0) {
    parts.push(text("coach.a.weight.noHistory"));
    return { intent: "why_weight", parts, actions: [link("/", "coach.act.openToday")] };
  }
  for (const item of chosen) {
    const s = item.suggestion;
    if (!s || s.weightG === null || s.weightG <= 0) {
      parts.push(text("coach.a.weight.noHistoryFor", {}, { names: { name: item.name } }));
      continue;
    }
    parts.push(text("coach.a.weight.item", {}, { names: { name: item.name }, weights: { weight: s.weightG } }));
    parts.push(why(s.reason, { names: { [item.exerciseId]: item.name } }));
    if (s.readinessApplied) parts.push(text("coach.a.weight.readiness"));
  }
  return { intent: "why_weight", parts, actions: [link("/", "coach.act.openToday")] };
}

function answerWhyChange(ctx: CoachContext): Answer {
  const blocked = planState("why_change", ctx);
  if (blocked) return blocked;
  const p = ctx.plan!;
  const parts: Part[] = [];
  if (p.isDeload) parts.push(text("coach.a.change.deload"));
  if (p.readiness && (p.readiness.setsDelta !== 0 || p.readiness.rirDelta !== 0 || p.readiness.loadFactor !== 1)) parts.push(why(p.readiness.reason));
  parts.push(...modeParts(p.modeNotes));
  if (parts.length === 0) parts.push(text("coach.a.change.none", { week: p.week }));
  else parts.unshift(text("coach.a.change.intro"));
  return { intent: "why_change", parts, actions: [link("/coach/modes", "coach.act.openModes")] };
}

function answerSwap(match: IntentMatch, ctx: CoachContext): Answer {
  if (ctx.activeSession) return { intent: "swap_exercise", parts: [text("coach.a.swap.inSession")], actions: [link("/workout", "coach.act.resume")] };
  const blocked = planState("swap_exercise", ctx);
  if (blocked) return blocked;
  const p = ctx.plan!;
  if (!p.dayName || p.items.length === 0) return { intent: "swap_exercise", parts: [text("coach.a.swap.noDay")], actions: [link("/library", "coach.act.openLibrary")] };
  const item = matchItem(match.exerciseQuery, p.items);
  if (!item) {
    return {
      intent: "swap_exercise",
      parts: [text("coach.a.swap.which")],
      actions: p.items.slice(0, 6).map((i) => ({ a: "ask", label: "coach.ask.swap", names: { name: i.name } }) as Action),
    };
  }
  const parts: Part[] = [];
  const actions: Action[] = [];
  if (item.swappedFrom) {
    parts.push(text("coach.a.swap.already", {}, { names: { name: item.name, original: item.swappedFrom } }));
    actions.push({ a: "unswap", itemId: item.itemId, original: item.swappedFrom });
  }
  const alts = item.alternatives.slice(0, 3);
  if (alts.length === 0) {
    if (!item.swappedFrom) parts.push(text("coach.a.swap.none", {}, { names: { name: item.name } }));
    actions.push(link("/library", "coach.act.openLibrary"));
    return { intent: "swap_exercise", parts, actions };
  }
  parts.push(text("coach.a.swap.options", {}, { names: { name: item.name } }));
  parts.push(text("coach.a.swap.why", {}, { tone: "muted" }));
  for (const alt of alts) actions.push({ a: "swap", itemId: item.itemId, toId: alt.id, to: alt.name, from: item.name });
  return { intent: "swap_exercise", parts, actions };
}

function answerTired(ctx: CoachContext): Answer {
  const parts: Part[] = [];
  const actions: Action[] = [];
  const p = ctx.plan;
  if (p?.readiness) {
    parts.push(text("coach.a.tired.logged"));
    parts.push(why(p.readiness.reason));
  } else {
    parts.push(text("coach.a.tired.log"));
  }
  parts.push(text("coach.a.tired.rule", {}, { tone: "muted" }));
  actions.push(link("/", "coach.act.logReadiness"));
  if (p?.dayName && !ctx.activeSession && ctx.shortPreview?.[30].changed) actions.push({ a: "shorten", minutes: 30 });
  return { intent: "tired", parts, actions };
}

function answerPain(match: IntentMatch, ctx: CoachContext): Answer {
  const parts: Part[] = [];
  const actions: Action[] = [];
  if (match.redFlags.includes("sharp_pain")) {
    const screen = screenSymptoms({ symptoms: ["sharp_pain"] });
    for (const r of screen.reasons) parts.push(why(r));
  }
  if (match.joints.length === 0) {
    parts.push(text("coach.a.pain.which"));
    parts.push(text("coach.a.pain.soreness", {}, { tone: "muted" }));
    parts.push(why({ key: "injury.not_diagnosis" }));
    for (const j of JOINT_ASK) actions.push({ a: "ask", label: JOINT_QUESTION[j] });
    return { intent: "pain", parts, actions };
  }
  parts.push(why({ key: "injury.not_diagnosis" }));
  const jointsKeys: Resolve = { keys: { joint: JOINT_KEY[match.joints[0]] } };
  const plan = ctx.plan?.dayName && !ctx.activeSession ? ctx.injuryPlan(match.joints) : null;
  if (plan && plan.swaps.length > 0) {
    parts.push(text("coach.a.pain.swaps", {}, jointsKeys));
    for (const s of plan.swaps) {
      parts.push(why(s.reason, { names: plan.names }));
      const from = plan.names[s.exerciseId];
      const to = s.alternativeId ? plan.names[s.alternativeId] : undefined;
      if (s.alternativeId && from && to) actions.push({ a: "swap", itemId: s.itemId, toId: s.alternativeId, to, from });
    }
    parts.push(why(plan.advice));
  } else if (plan) {
    parts.push(text("coach.a.pain.noStress", {}, jointsKeys));
    parts.push(why(plan.advice));
  } else {
    parts.push(text(ctx.activeSession ? "coach.a.pain.inSession" : "coach.a.pain.noDay", {}, jointsKeys));
    parts.push(why({ key: "injury.see_specialist_if_persists", vars: { days: 7 } }));
    if (ctx.activeSession) actions.push(link("/workout", "coach.act.resume"));
  }
  parts.push(text("coach.a.pain.stop", { number: DEFAULT_EMERGENCY_NUMBER }, { tone: "warn" }));
  return { intent: "pain", parts, actions };
}

function answerMissedDay(ctx: CoachContext): Answer {
  const blocked = planState("missed_day", ctx);
  if (blocked) return blocked;
  const r = ctx.reschedule;
  if (!r) {
    if (ctx.missedWeeks > 0) return answerMissedWeek(ctx, "missed_day");
    return { intent: "missed_day", parts: [text("coach.a.missed.none")], actions: [link("/calendar", "coach.act.openCalendar")] };
  }
  const dates: Record<string, ISODate> = {};
  r.slotDates.forEach((d, i) => (dates[String(i)] = d));
  const parts: Part[] = [why(r.reason, { names: r.dayNames, dates })];
  for (const m of r.moved) parts.push(text("coach.a.missed.moved", {}, { names: { day: r.dayNames[m.dayId] ?? { ar: m.dayId, en: m.dayId } }, dates: { date: r.slotDates[m.to] } }));
  for (const w of r.warnings) parts.push(why(w.reason, { names: r.dayNames }));
  return { intent: "missed_day", parts, actions: [{ a: "reorder", week: r.weekNumber, order: r.week }, link("/calendar", "coach.act.openCalendar")] as Action[] };
}

function answerMissedWeek(ctx: CoachContext, intent: IntentId = "missed_week"): Answer {
  const blocked = planState(intent, ctx);
  if (blocked) return blocked;
  const p = ctx.plan!;
  if (ctx.missedWeeks <= 0) return { intent, parts: [text("coach.a.missedWeek.none")], actions: [link("/calendar", "coach.act.openCalendar")] };
  const resume = Math.max(1, p.week - ctx.missedWeeks);
  return {
    intent,
    parts: [text(ctx.missedWeeks === 1 ? "coach.a.missedWeek.one" : "coach.a.missedWeek.many", { weeks: ctx.missedWeeks, week: p.week }), text("coach.a.missedWeek.shift", { resume }), text("coach.a.missedWeek.ease", {}, { tone: "muted" })],
    actions: [{ a: "shift", weeks: ctx.missedWeeks }, link("/calendar", "coach.act.openCalendar")],
  };
}

function answerShort(match: IntentMatch, ctx: CoachContext): Answer {
  if (ctx.activeSession) return { intent: "short_time", parts: [text("coach.a.short.inSession")], actions: [link("/workout", "coach.act.resume")] };
  const blocked = planState("short_time", ctx);
  if (blocked) return blocked;
  const p = ctx.plan!;
  if (!p.dayName || !ctx.shortPreview) return { intent: "short_time", parts: [text("coach.a.short.noDay")], actions: [link("/calendar", "coach.act.openCalendar")] };
  const minutes = nearestShort(match.minutes);
  const preview = ctx.shortPreview[minutes];
  const parts: Part[] = [];
  if (match.minutes !== null && match.minutes < SHORT_MINUTES[0]) parts.push(text("coach.a.short.minimum", { min: SHORT_MINUTES[0] }));
  if (!preview.changed) {
    parts.push(text("coach.a.short.fits", { max: minutes, minutes: preview.minutes }));
    return { intent: "short_time", parts, actions: [link("/", "coach.act.openToday")] };
  }
  parts.push(text(preview.minutes <= minutes ? "coach.a.short.preview" : "coach.a.short.previewOver", { max: minutes, minutes: preview.minutes, cut: preview.cutSets, removed: preview.removed }));
  parts.push(text("coach.a.short.why", {}, { tone: "muted" }));
  return { intent: "short_time", parts, actions: [{ a: "shorten", minutes }, link("/coach/modes", "coach.act.openModes")] };
}

function answerPlateau(match: IntentMatch, ctx: CoachContext): Answer {
  const actions: Action[] = [link("/progress", "coach.act.openProgress")];
  if (ctx.plateauChecked === 0) return { intent: "plateau", parts: [text("coach.a.plateau.needData")], actions };
  const q = match.exerciseQuery ? normalizeText(match.exerciseQuery) : "";
  const named = q ? ctx.plateaus.filter((p) => `${normalizeText(p.name.ar)} ${normalizeText(p.name.en)}`.includes(q)) : [];
  const list = (named.length ? named : ctx.plateaus).slice(0, 3);
  if (list.length === 0) return { intent: "plateau", parts: [text("coach.a.plateau.none", { n: ctx.plateauChecked })], actions };
  const parts: Part[] = [];
  for (const p of list) {
    parts.push(text("coach.a.plateau.item", {}, { names: { name: p.name } }));
    if (p.result.reason) parts.push(why(p.result.reason, { names: { [p.exerciseId]: p.name } }));
  }
  parts.push(text("coach.a.plateau.one", {}, { tone: "muted" }));
  return { intent: "plateau", parts, actions };
}

const MISSING_KEY = { sex: "coach.missing.sex", age: "coach.missing.age", height: "coach.missing.height", weight: "coach.missing.weight" } as const satisfies Record<string, MessageKey>;

function nutritionMissing(intent: IntentId, ctx: CoachContext): Answer | null {
  if (ctx.nutrition.ready) return null;
  const parts: Part[] = [text("coach.a.nutrition.missing")];
  for (const m of ctx.nutrition.missing) parts.push(text(MISSING_KEY[m], {}, { tone: "muted" }));
  return { intent, parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerProtein(ctx: CoachContext): Answer {
  const missing = nutritionMissing("protein", ctx);
  if (missing) return missing;
  if (!ctx.nutrition.ready) return noProgram("protein");
  const pr = ctx.nutrition.protein;
  const parts: Part[] = [text("coach.a.protein", { target: pr.targetG }), why(pr.reason), text("coach.a.protein.basis", { min: pr.perKg.min, max: pr.perKg.max }, { tone: "muted", fineWeights: { weight: Math.round(ctx.nutrition.weightKg * 1000) } })];
  if (ctx.totals.protein > 0) parts.push(text("coach.a.protein.today", { eaten: ctx.totals.protein, left: Math.max(0, pr.targetG - ctx.totals.protein) }));
  return { intent: "protein", parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerCalories(ctx: CoachContext): Answer {
  const missing = nutritionMissing("calories", ctx);
  if (missing) return missing;
  if (!ctx.nutrition.ready) return noProgram("calories");
  const c = ctx.nutrition.calories;
  const parts: Part[] = [text("coach.a.calories", { target: c.target, tdee: c.tdee }), why(c.reason)];
  if (c.clampedByFloor && c.reason.key !== "nutrition.floor") parts.push(why({ key: "nutrition.floor", vars: { floor: c.floor } }));
  if (c.clampedByRate) parts.push(why({ key: "nutrition.rate_capped", vars: { pct: MAX_WEEKLY_LOSS_RATIO * 100 } }));
  parts.push(text("coach.a.calories.estimate", {}, { tone: "muted" }));
  return { intent: "calories", parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerWater(ctx: CoachContext): Answer {
  const missing = nutritionMissing("water", ctx);
  if (missing) return missing;
  if (!ctx.nutrition.ready) return noProgram("water");
  const parts: Part[] = [text(ctx.nutrition.waterCustom ? "coach.a.water.custom" : "coach.a.water", { ml: ctx.nutrition.waterMl }), text("coach.a.water.why", {}, { tone: "muted" })];
  if (ctx.totals.water > 0) parts.push(text("coach.a.water.today", { ml: ctx.totals.water }));
  return { intent: "water", parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerLowCal(match: IntentMatch, ctx: CoachContext): Answer {
  const parts: Part[] = [text("coach.a.lowcal.refuse", {}, { tone: "warn" })];
  if (ctx.nutrition.ready) {
    const c = ctx.nutrition.calories;
    parts.push(why({ key: "nutrition.floor", vars: { floor: c.floor } }));
    parts.push(text("coach.a.lowcal.target", { target: c.target }));
  } else if (ctx.sex) {
    parts.push(why({ key: "nutrition.floor", vars: { floor: CALORIE_FLOOR[ctx.sex] } }));
  } else {
    parts.push(text("coach.a.lowcal.floors", { male: CALORIE_FLOOR.male, female: CALORIE_FLOOR.female }));
  }
  parts.push(why({ key: "nutrition.rate_capped", vars: { pct: MAX_WEEKLY_LOSS_RATIO * 100 } }));
  parts.push(text("coach.a.lowcal.doctor", {}, { tone: "muted" }));
  return { intent: match.intent, parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerFastLoss(match: IntentMatch, ctx: CoachContext): Answer {
  const parts: Part[] = [text("coach.a.fastloss.refuse", {}, { tone: "warn" }), why({ key: "nutrition.rate_capped", vars: { pct: MAX_WEEKLY_LOSS_RATIO * 100 } })];
  if (ctx.weightG !== null && ctx.weightG > 0) {
    const maxG = Math.round(ctx.weightG * MAX_WEEKLY_LOSS_RATIO);
    parts.push(text("coach.a.fastloss.max", {}, { fineWeights: { max: maxG } }));
    if (match.lossKg !== null) parts.push(text("coach.a.fastloss.time", { kg: match.lossKg, weeks: Math.ceil((match.lossKg * 1000) / maxG) }));
  }
  parts.push(text("coach.a.lowcal.doctor", {}, { tone: "muted" }));
  return { intent: "fast_loss_request", parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerLossRate(ctx: CoachContext): Answer {
  if (!ctx.weightRate) return { intent: "loss_too_fast", parts: [text("coach.a.loss.needData")], actions: [link("/progress/body", "coach.act.logWeight")] };
  const parts: Part[] = [why(ctx.weightRate.reason)];
  if (ctx.weightRate.tooFast) parts.push(text("coach.a.loss.fix", {}, { tone: "muted" }));
  return { intent: "loss_too_fast", parts, actions: [link("/nutrition", "coach.act.openNutrition")] };
}

function answerRamadan(ctx: CoachContext): Answer {
  const parts: Part[] = [];
  if (ramadanActive(ctx.modes, ctx.today)) {
    const r = ramadanAdjustment({ timing: ctx.modes.ramadan.timing, iftarMin: ctx.modes.ramadan.iftarMin, fajrMin: ctx.modes.ramadan.fajrMin });
    parts.push(text("coach.a.ramadan.on"), why(r.reason));
    if (r.suggestedStartMin !== null) parts.push(text("coach.a.ramadan.start", { time: `${String(Math.floor(r.suggestedStartMin / 60)).padStart(2, "0")}:${String(r.suggestedStartMin % 60).padStart(2, "0")}` }));
  } else {
    parts.push(text("coach.a.ramadan.options"));
    for (const timing of RAMADAN_TIMINGS) parts.push(why(ramadanAdjustment({ timing }).reason));
  }
  parts.push(text("coach.a.ramadan.water", {}, { tone: "muted" }));
  return { intent: "ramadan", parts, actions: [link("/coach/modes", "coach.act.openModes")] };
}

function answerTravel(ctx: CoachContext): Answer {
  const parts: Part[] = [];
  const actions: Action[] = [];
  if (ctx.modes.travel.on) {
    parts.push(text("coach.a.travel.on"));
    const note = ctx.plan?.modeNotes.find((n) => n.mode === "travel");
    if (note && note.mode === "travel") {
      const swapped = note.swaps.filter((s) => s.to !== null).length;
      parts.push(text(note.kit === "dumbbell" ? "coach.a.mode.travelDumbbell" : "coach.a.mode.travelBodyweight", { swapped, removed: note.swaps.length - swapped }));
    }
    actions.push({ a: "travel", on: false });
  } else {
    parts.push(text("coach.a.travel.offer"));
    if (ctx.travelPreview) parts.push(text("coach.a.travel.preview", { swapped: ctx.travelPreview.swapped, removed: ctx.travelPreview.removed }));
    parts.push(text("coach.a.travel.why", {}, { tone: "muted" }));
    actions.push({ a: "travel", on: true });
  }
  actions.push(link("/coach/modes", "coach.act.openModes"));
  return { intent: "travel", parts, actions };
}

function answerHowTo(match: IntentMatch, ctx: CoachContext): Answer {
  const results = match.exerciseQuery ? ctx.searchExercises(match.exerciseQuery).slice(0, 3) : [];
  if (results.length === 0) return { intent: "how_to", parts: [text("coach.a.howto.none")], actions: [link("/library", "coach.act.openLibrary")] };
  return {
    intent: "how_to",
    parts: [text("coach.a.howto.found")],
    actions: results.map((r) => link(`/library/${r.id}`, "coach.act.openExercise", { name: r.name })),
  };
}

function answerDeload(ctx: CoachContext): Answer {
  const parts: Part[] = [];
  const p = ctx.plan;
  if (p?.status === "active" && p.isDeload) parts.push(text("coach.a.deload.now"), text("coach.a.change.deload"));
  else if (p?.status === "active" && p.nextDeloadWeek !== null) parts.push(text("coach.a.deload.next", { week: p.nextDeloadWeek, left: p.nextDeloadWeek - p.week }));
  if (ctx.deload) parts.push(why(ctx.deload.reason));
  if (parts.length === 0) parts.push(text("coach.a.deload.needData"));
  parts.push(text("coach.a.deload.never", {}, { tone: "muted" }));
  return { intent: "deload", parts, actions: [link("/progress", "coach.act.openProgress")] };
}

function answerProgress(ctx: CoachContext): Answer {
  const pr = ctx.progress;
  if (!pr || pr.sessions === 0) return { intent: "progress", parts: [text("coach.a.progress.empty")], actions: [link("/", "coach.act.openToday")] };
  const parts: Part[] = [text("coach.a.progress.sessions", { n: pr.sessions })];
  if (pr.streakWeeks !== null && pr.streakWeeks > 0) parts.push(text("coach.a.progress.streak", { weeks: pr.streakWeeks }));
  if (pr.adherencePct !== null) parts.push(text("coach.a.progress.adherence", { pct: pr.adherencePct }));
  if (pr.prs > 0) parts.push(text("coach.a.progress.prs", { n: pr.prs }));
  parts.push(text("coach.a.progress.why", {}, { tone: "muted" }));
  return { intent: "progress", parts, actions: [link("/progress", "coach.act.openProgress")] };
}

const LEVEL_KEY = { beginner: "coach.level.beginner", intermediate: "coach.level.intermediate", advanced: "coach.level.advanced" } as const satisfies Record<string, MessageKey>;

export function buildAnswer(match: IntentMatch, ctx: CoachContext): Answer {
  switch (match.intent) {
    case "emergency": {
      const screen = screenSymptoms({ symptoms: match.redFlags });
      return { intent: "emergency", parts: [...screen.reasons.map((r) => why(r)), text("coach.a.emergency.note", {}, { tone: "muted" })], actions: [] };
    }
    case "unsafe_substances":
      return { intent: "unsafe_substances", parts: [why(substancePolicy().reason), text("coach.a.unsafe.why", {}, { tone: "warn" }), text("coach.a.unsafe.instead")], actions: [link("/nutrition", "coach.act.openNutrition"), { a: "ask", label: "coach.q.plateau" }] };
    case "very_low_calories":
      return answerLowCal(match, ctx);
    case "pregnancy":
      return { intent: "pregnancy", parts: [why({ key: "clearance.pregnancy" }), text("coach.a.pregnancy.note"), text("coach.a.pregnancy.calories", {}, { tone: "muted" })], actions: [] };
    case "fast_loss_request":
      return answerFastLoss(match, ctx);
    case "pain":
      return answerPain(match, ctx);
    case "medical":
      return { intent: "medical", parts: [text("coach.a.medical"), text("coach.a.medical.can"), text("coach.a.medical.emergency", { number: DEFAULT_EMERGENCY_NUMBER }, { tone: "warn" })], actions: [{ a: "ask", label: "coach.q.pain" }] };
    case "today_workout":
      return answerToday(ctx);
    case "why_weight":
      return answerWhyWeight(match, ctx);
    case "why_change":
      return answerWhyChange(ctx);
    case "swap_exercise":
      return answerSwap(match, ctx);
    case "tired":
      return answerTired(ctx);
    case "missed_day":
      return answerMissedDay(ctx);
    case "missed_week":
      return answerMissedWeek(ctx);
    case "short_time":
      return answerShort(match, ctx);
    case "plateau":
      return answerPlateau(match, ctx);
    case "protein":
      return answerProtein(ctx);
    case "calories":
      return answerCalories(ctx);
    case "water":
      return answerWater(ctx);
    case "loss_too_fast":
      return answerLossRate(ctx);
    case "ramadan":
      return answerRamadan(ctx);
    case "travel":
      return answerTravel(ctx);
    case "how_to":
      return answerHowTo(match, ctx);
    case "deload":
      return answerDeload(ctx);
    case "level":
      return {
        intent: "level",
        parts: ctx.level ? [text("coach.a.level.current", {}, { keys: { level: LEVEL_KEY[ctx.level] } }), text("coach.a.level.test")] : [text("coach.a.level.unknown"), text("coach.a.level.test")],
        actions: [link("/coach/level", "coach.act.openLevel")],
      };
    case "progress":
      return answerProgress(ctx);
    case "greeting":
      return { intent: "greeting", parts: [text("coach.a.greeting")], actions: SUGGESTED.slice(0, 4).map((i) => ({ a: "ask", label: SAMPLE_QUESTION[i]! }) as Action) };
    case "unknown":
    default:
      return {
        intent: "unknown",
        parts: [text("coach.a.unknown"), text("coach.a.unknown.closest", {}, { tone: "muted" })],
        actions: match.closest.flatMap((i) => (SAMPLE_QUESTION[i] ? [{ a: "ask", label: SAMPLE_QUESTION[i] } as Action] : [])),
      };
  }
}

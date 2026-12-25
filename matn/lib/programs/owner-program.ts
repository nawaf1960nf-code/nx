/**
 * محوّل برنامج المالك: الملف الخام (JSON) ← Program داخلي. دالة صافية بلا قراءة ملفات ولا ساعة.
 * القاعدة: لا يُحذف شيء ولا يُخترع شيء. كل نص عربي يبقى حرفيًا، والأرقام تُستخرج بمحلّلات
 * ترمي خطأ إذا لم تفهم. اختبار التطابق في tests/unit/programs-fidelity.test.ts.
 */
import type {
  MuscleId,
  Program,
  ProgramBlock,
  ProgramDay,
  ProgramItem,
  ProgramPhase,
  ProgramSection,
} from "@/lib/domain/types";
import { freeText, label } from "./labels";
import {
  OWNER_BARBELL_FROM_WEEK,
  OWNER_INTERPRETATIONS,
  OWNER_PHASE_SPECS,
  OWNER_STRIDES,
  type RuleEvidence,
} from "./owner-rules";
import { mapMuscleId, parseDurationMinutes, parseKind, parseRest, parseSetUnit, parseTarget, parseWeeks } from "./parse";
import { parseRawProgram, ProgramFileError, type RawDay, type RawExercise, type RawGroup, type RawProgram } from "./schema";

export const OWNER_PROGRAM_ID = "owner-16w";

/** ربط تمرين الملف ببديله وخيار البار في المكتبة (data/exercises/owner-program-map.json). */
export interface OwnerExerciseLink {
  alternativeId: string | null;
  barbellOptionId: string | null;
  alternativeLabelAr?: string | null;
  barbellOptionLabelAr?: string | null;
}
export type OwnerExerciseLinks = Readonly<Record<string, OwnerExerciseLink>>;

const CIRCUIT_REST_RE = /ارتاح\s+(\d+)\s+إلى\s+(\d+)\s+دقائق/;

function isCircuitGroup(g: RawGroup): boolean {
  return (
    g.exercises.length > 1 &&
    g.exercises.every((e) => parseSetUnit(e.setLabelAr) === "rounds" && e.restAr === null && e.supersetNoteAr === null)
  );
}

/** بند لياقة يُكرَّر بجولات/مرات مع راحة بينها ← بلوك فترات. */
function isIntervalExercise(e: RawExercise): boolean {
  return parseKind(e.typeAr) === "conditioning" && e.restAr !== null && parseSetUnit(e.setLabelAr) !== "sets";
}

function buildItem(dayKey: string, e: RawExercise, links: OwnerExerciseLinks, at: string, issues: string[]): ProgramItem {
  const id = `${dayKey}.${e.id}`;
  const rest = parseRest(e.restAr);
  const link = links[e.id];
  const item: ProgramItem = {
    id,
    exerciseId: e.id,
    sets: e.sets,
    target: parseTarget(e.target, e.targetUnitAr),
    restSec: rest.sec,
    alternativeIds: [],
    name: { ar: e.nameAr, en: e.nameEn },
    cue: freeText(e.cueAr),
    kind: parseKind(e.typeAr),
    kindLabel: label(e.typeAr),
    setUnit: parseSetUnit(e.setLabelAr),
    warmupSets: e.warmupSets,
    primaryMuscles: e.primaryMuscles.map(mapMuscleId),
    secondaryMuscles: e.secondaryMuscles.map(mapMuscleId),
    source: {
      target: e.target,
      targetUnitAr: e.targetUnitAr,
      restAr: e.restAr,
      setLabelAr: e.setLabelAr,
      typeAr: e.typeAr,
    },
  };
  if (rest.range) item.restRangeSec = rest.range;

  if (!link?.alternativeId) {
    issues.push(`${at}.alternative: لا يوجد ربط للبديل «${e.alternative.nameAr}» في owner-program-map.json`);
  } else {
    item.alternativeIds = [link.alternativeId];
    item.alternatives = [{ exerciseId: link.alternativeId, name: { ar: e.alternative.nameAr, en: e.alternative.nameEn } }];
  }
  if (e.barbellOptionFromWeek5) {
    if (!link?.barbellOptionId) {
      issues.push(`${at}.barbellOptionFromWeek5: لا يوجد ربط لخيار البار «${e.barbellOptionFromWeek5.nameAr}» في owner-program-map.json`);
    } else {
      item.variants = [
        {
          id: `${id}.barbell`,
          kind: "barbell",
          exerciseId: link.barbellOptionId,
          name: { ar: e.barbellOptionFromWeek5.nameAr, en: e.barbellOptionFromWeek5.nameEn },
          cue: freeText(e.barbellOptionFromWeek5.cueAr),
          fromWeek: OWNER_BARBELL_FROM_WEEK,
          condition: "clean_technique",
        },
      ];
    }
  }
  if (e.supersetNoteAr !== null) item.supersetNote = freeText(e.supersetNoteAr);
  if (id === OWNER_STRIDES.itemId) item.fromWeek = OWNER_STRIDES.fromWeek;
  return item;
}

function buildGroup(
  day: RawDay,
  g: RawGroup,
  gi: number,
  links: OwnerExerciseLinks,
  at: string,
  issues: string[],
): { section: ProgramSection; blocks: ProgramBlock[] } {
  const blocks: ProgramBlock[] = [];
  const items = g.exercises.map((e, ei) => {
    const where = `${at}.exercises[${ei}]`;
    try {
      return buildItem(day.key, e, links, where, issues);
    } catch (err) {
      throw new Error(`${where} (${e.id}): ${err instanceof Error ? err.message : String(err)}`);
    }
  });
  const gid = `${day.key}.g${gi + 1}`;

  if (isCircuitGroup(g)) {
    const rounds = g.exercises[0].sets;
    if (g.exercises.some((e) => e.sets !== rounds)) issues.push(`${at}: محطات الدائرة تختلف في عدد الجولات`);
    const m = g.noteAr === null ? null : CIRCUIT_REST_RE.exec(g.noteAr);
    if (!m) issues.push(`${at}.noteAr: لم أجد راحة الدائرة بصيغة «ارتاح 2 إلى 3 دقائق»`);
    const restMin = m ? Number(m[1]) * 60 : 0;
    const restMax = m ? Number(m[2]) * 60 : 0;
    blocks.push({
      id: `${day.key}.circuit`,
      type: "circuit",
      title: label(g.nameAr),
      rounds,
      restBetweenRoundsSec: restMin,
      restBetweenRoundsRangeSec: { min: restMin, max: restMax },
      recordTotalTime: true,
      items,
    });
  } else {
    let straight: ProgramBlock | null = null;
    let straightCount = 0;
    for (let i = 0; i < items.length; i++) {
      const raw = g.exercises[i];
      if (raw.supersetNoteAr !== null) {
        const next = items[i + 1];
        if (!next) {
          issues.push(`${at}.exercises[${i}].supersetNoteAr: سوبر ست بلا تمرين بعده في نفس المجموعة`);
          continue;
        }
        straight = null;
        blocks.push({
          id: `${day.key}.ss.${raw.id}`,
          type: "superset",
          rounds: Math.max(items[i].sets, next.sets),
          // الراحة بعد الزوج = راحة التمرين الثاني كما كُتبت.
          restSec: next.restSec,
          items: [items[i], next],
        });
        i++;
      } else if (isIntervalExercise(raw)) {
        straight = null;
        const it = items[i];
        blocks.push({
          id: `${day.key}.iv.${raw.id}`,
          type: "interval",
          rounds: it.sets,
          ...(it.target.kind === "time" ? { workSec: it.target.seconds } : {}),
          restSec: it.restSec,
          items: [it],
        });
      } else {
        if (!straight) {
          straightCount++;
          straight = { id: straightCount === 1 ? gid : `${gid}.s${straightCount}`, type: "straight", items: [] };
          blocks.push(straight);
        }
        straight.items.push(items[i]);
      }
    }
  }

  const section: ProgramSection = { id: gid, name: label(g.nameAr), blockIds: blocks.map((b) => b.id) };
  if (g.noteAr !== null) {
    section.note = freeText(g.noteAr);
    if (blocks.length === 1) blocks[0].note = section.note;
  }
  return { section, blocks };
}

/**
 * تركيز اليوم: العضلات الأساسية التي يستهدفها بندان أو أكثر، الأكثر أولًا (وعند التعادل الأسبق ظهورًا).
 * إذا لم تتكرر أي عضلة تُرجَع كلها.
 */
function focusOf(blocks: readonly ProgramBlock[]): MuscleId[] {
  const count = new Map<MuscleId, number>();
  for (const b of blocks) for (const it of b.items) for (const m of it.primaryMuscles ?? []) count.set(m, (count.get(m) ?? 0) + 1);
  const sorted = [...count.entries()].sort((a, b) => b[1] - a[1]);
  const repeated = sorted.filter(([, n]) => n >= 2);
  return (repeated.length > 0 ? repeated : sorted).map(([m]) => m);
}

function buildDay(day: RawDay, di: number, links: OwnerExerciseLinks, issues: string[]): ProgramDay {
  const sections: ProgramSection[] = [];
  const blocks: ProgramBlock[] = [];
  day.groups.forEach((g, gi) => {
    const built = buildGroup(day, g, gi, links, `days[${di}].groups[${gi}]`, issues);
    sections.push(built.section);
    blocks.push(...built.blocks);
  });
  const range = parseDurationMinutes(day.durationAr);
  return {
    id: day.key,
    name: label(day.titleAr),
    focus: focusOf(blocks),
    estMinutes: Math.round((range.min + range.max) / 2),
    blocks,
    order: day.order,
    shortName: label(day.shortAr),
    durationText: freeText(day.durationAr),
    estMinutesRange: range,
    intro: freeText(day.introAr),
    coachNote: freeText(day.coachNoteAr),
    mobility: day.mobility.map((m) => ({ name: freeText(m.nameAr), dose: freeText(m.doseAr) })),
    sections,
  };
}

function readPath(raw: RawProgram, path: string): unknown {
  let cur: unknown = raw;
  for (const part of path.split(/[.[\]]+/).filter(Boolean)) {
    if (cur === null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[part];
  }
  return cur;
}

function checkEvidence(raw: RawProgram, ev: RuleEvidence, issues: string[]): void {
  const value = readPath(raw, ev.path);
  if (typeof value !== "string" || !value.includes(ev.includes)) {
    issues.push(`${ev.path}: القاعدة المبنية على «${ev.includes}» لم تعد تطابق النص؛ حدّث lib/programs/owner-rules.ts`);
  }
}

function buildPhases(raw: RawProgram, days: readonly ProgramDay[], issues: string[]): ProgramPhase[] {
  if (raw.phases.length !== OWNER_PHASE_SPECS.length) {
    issues.push(`phases: عدد المراحل ${raw.phases.length} والقواعد مكتوبة لـ ${OWNER_PHASE_SPECS.length}؛ حدّث lib/programs/owner-rules.ts`);
    return [];
  }
  const blockIds = new Set(days.flatMap((d) => d.blocks.map((b) => b.id)));
  const itemIds = new Set(days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.id))));
  return raw.phases.map((ph, pi) => {
    const spec = OWNER_PHASE_SPECS[pi];
    const weeks = parseWeeks(ph.weeksAr);
    for (const ev of spec.evidence) checkEvidence(raw, ev, issues);
    for (const id of [
      ...Object.keys(spec.rules.rounds ?? {}),
      ...Object.keys(spec.rules.roundsAlternative ?? {}),
      ...Object.keys(spec.rules.effort ?? {}),
      ...(spec.rules.focusTimeBlockIds ?? []),
    ]) {
      if (!blockIds.has(id)) issues.push(`phases[${pi}]: القاعدة تشير إلى بلوك غير موجود (${id})`);
    }
    for (const a of spec.rules.aerobic ?? []) {
      if (!itemIds.has(a.itemId)) issues.push(`phases[${pi}]: قاعدة الهوائي تشير إلى بند غير موجود (${a.itemId})`);
      if (a.weekFrom < weeks.weekFrom || a.weekTo > weeks.weekTo) issues.push(`phases[${pi}]: قاعدة الهوائي خارج أسابيع المرحلة`);
    }
    for (const r of spec.rules.rir ?? []) {
      if (r.weekFrom < weeks.weekFrom || r.weekTo > weeks.weekTo) issues.push(`phases[${pi}]: قاعدة RIR خارج أسابيع المرحلة`);
    }
    for (const n of spec.nutritionItems) {
      if (ph.itemsAr[n] === undefined) issues.push(`phases[${pi}].itemsAr[${n}]: بند التغذية غير موجود`);
    }
    const phase: ProgramPhase = {
      id: `phase-${pi + 1}`,
      name: label(ph.nameAr),
      weekFrom: weeks.weekFrom,
      weekTo: weeks.weekTo,
      // الملف لا يكتب «نيّة» مستقلة للمرحلة؛ البنود الحرفية في itemsText.
      intent: { ar: "", en: "" },
      weeksText: freeText(ph.weeksAr),
      itemsText: ph.itemsAr.map(freeText),
      nutritionNotes: spec.nutritionItems.filter((n) => ph.itemsAr[n] !== undefined).map((n) => freeText(ph.itemsAr[n])),
      rules: spec.rules,
    };
    if (spec.deload) phase.deload = true;
    return phase;
  });
}

/**
 * الملف الخام ← Program. يرمي ProgramFileError إذا كان الملف غير صالح، أو فيه نص لا تفهمه المحلّلات،
 * أو تمرين بلا ربط لبديله، أو تغيّر نص بُنيت عليه قاعدة مرحلة.
 */
export function ownerProgram(raw: unknown, links: OwnerExerciseLinks): Program {
  const data = parseRawProgram(raw);
  const issues: string[] = [];
  let days: ProgramDay[] = [];
  let phases: ProgramPhase[] = [];
  try {
    days = [...data.days]
      .map((d, di) => ({ d, di }))
      .sort((a, b) => a.d.order - b.d.order)
      .map(({ d, di }) => buildDay(d, di, links, issues));
    checkEvidence(data, OWNER_STRIDES.evidence, issues);
    if (!days.some((d) => d.blocks.some((b) => b.items.some((i) => i.id === OWNER_STRIDES.itemId)))) {
      issues.push(`بند الانطلاقات (${OWNER_STRIDES.itemId}) غير موجود`);
    }
    phases = buildPhases(data, days, issues);
  } catch (e) {
    issues.push(e instanceof Error ? e.message : String(e));
  }
  if (issues.length > 0) throw new ProgramFileError(issues);

  const weeks = Math.max(...phases.map((p) => p.weekTo));
  const defaultWeek: (string | null)[] = days.map((d) => d.id);
  while (defaultWeek.length < 7) defaultWeek.push(null);

  return {
    id: OWNER_PROGRAM_ID,
    version: data.schemaVersion,
    // العنوان والهدف والمستوى ليست في الملف (انظر التفسير app-metadata).
    title: { ar: "برنامجي: 16 أسبوع", en: "My program: 16 weeks" },
    summary: {
      ar: "أوزان 4 أيام، يوم هوائي، ويوم لياقة وظيفية.",
      en: "Four lifting days, one aerobic day and one functional fitness day.",
    },
    audience: "any",
    goal: "lean",
    level: "intermediate",
    place: "gym",
    weeks,
    daysPerWeek: days.length,
    phases,
    days,
    defaultWeek,
    defaultWeekBase: "start",
    source: "owner",
    tips: data.tips.map((t) => ({ title: freeText(t.titleAr), body: freeText(t.bodyAr) })),
    muscles: data.muscles.map((m) => ({ id: mapMuscleId(m.id), sourceId: m.id, name: label(m.nameAr) })),
    interpretations: [...OWNER_INTERPRETATIONS],
    sourceLanguage: data.language,
    sourceSchemaVersion: data.schemaVersion,
  };
}

import { describe, expect, it } from "vitest";
import type { EquipmentId, Goal, Level, Program } from "@/lib/domain/types";
import {
  MINOR_MUSCLES,
  VOLUME_RANGE,
  buildProgram,
  buildWorkoutFromMuscles,
  eligibleExercises,
  itemMinutes,
  normalizeWeek,
  prescriptionFor,
  resolveDay,
  resolvePhase,
  resolveWeek,
  scheduleWarnings,
  splitFor,
  validateProgram,
  type BuilderProfile,
} from "@/lib/engine";
import { MUSCLES } from "@/lib/domain/types";
import { LIBRARY, byId } from "./fixtures";

const L = (s: string) => ({ ar: s, en: s });

const PROGRAM: Program = {
  id: "p",
  version: 1,
  title: L("t"),
  summary: L("s"),
  audience: "any",
  goal: "muscle",
  level: "intermediate",
  place: "gym",
  weeks: 9,
  daysPerWeek: 1,
  phases: [
    { id: "base", name: L("base"), weekFrom: 1, weekTo: 4, intent: L("") },
    { id: "heavy", name: L("heavy"), weekFrom: 5, weekTo: 8, intent: L(""), setsDelta: 1, repsShift: -2, rirTarget: 1 },
    { id: "deload", name: L("deload"), weekFrom: 9, weekTo: 9, intent: L(""), deload: true },
  ],
  days: [
    {
      id: "d1",
      name: L("day"),
      focus: ["chest"],
      estMinutes: 45,
      blocks: [
        {
          id: "b1",
          type: "straight",
          items: [
            { id: "i1", exerciseId: "bb_bench", sets: 3, target: { kind: "reps", min: 8, max: 12 }, restSec: 120, rir: 2, alternativeIds: [] },
            { id: "i2", exerciseId: "plank", sets: 2, target: { kind: "time", seconds: 30 }, restSec: 45, alternativeIds: [] },
            { id: "i3", exerciseId: "cable_fly", sets: 5, target: { kind: "reps", min: 2, max: 3 }, restSec: 60, rir: 5, alternativeIds: [] },
          ],
        },
        { id: "b2", type: "circuit", rounds: 4, items: [{ id: "i4", exerciseId: "burpees", sets: 1, target: { kind: "amrap" }, restSec: 20, alternativeIds: [] }] },
      ],
    },
  ],
  defaultWeek: ["d1", null, null, null, null, null, null],
  source: "builtin",
};

describe("حل مرحلة البرنامج", () => {
  it("المرحلة حسب الأسبوع، وبعد النهاية تبدأ دورة جديدة", () => {
    expect(resolvePhase(PROGRAM, 1)?.id).toBe("base");
    expect(resolvePhase(PROGRAM, 4)?.id).toBe("base");
    expect(resolvePhase(PROGRAM, 5)?.id).toBe("heavy");
    expect(resolvePhase(PROGRAM, 9)?.id).toBe("deload");
    expect(normalizeWeek(PROGRAM, 10)).toBe(1);
    expect(normalizeWeek(PROGRAM, 18)).toBe(9);
    expect(normalizeWeek(PROGRAM, 0)).toBe(1);
    expect(resolvePhase(PROGRAM, 14)?.id).toBe("heavy");
  });

  it("مرحلة بلا معاملات: اليوم كما هو", () => {
    const d = resolveDay(PROGRAM, "d1", 2)!;
    expect(d.blocks[0].items[0]).toMatchObject({ sets: 3, target: { kind: "reps", min: 8, max: 12 }, rir: 2 });
    expect(d).toMatchObject({ week: 2, phaseId: "base", isDeload: false, loadFactor: 1 });
  });

  it("setsDelta و repsShift و rirTarget", () => {
    const d = resolveDay(PROGRAM, "d1", 6)!;
    // 3 + 1 = 4 مجموعات ؛ 8–12 − 2 = 6–10 ؛ RIR المرحلة 1 يتقدم على 2
    expect(d.blocks[0].items[0]).toMatchObject({ sets: 4, target: { kind: "reps", min: 6, max: 10 }, rir: 1 });
    // الوقت لا يتأثر بـ repsShift ؛ و RIR المرحلة يُطبق حتى على بند بلا RIR
    expect(d.blocks[0].items[1]).toMatchObject({ sets: 3, target: { kind: "time", seconds: 30 }, rir: 1 });
    // 2–3 − 2 → الحد الأدنى لا ينزل تحت 1
    expect(d.blocks[0].items[2].target).toEqual({ kind: "reps", min: 1, max: 1 });
    // جولات الدائرة 4 + 1 = 5
    expect(d.blocks[1].rounds).toBe(5);
  });

  it("أسبوع التخفيف: نصف المجموعات، RIR لا يقل عن 4، ووزن × 0.9", () => {
    const d = resolveDay(PROGRAM, "d1", 9)!;
    // ⌈3 × 0.5⌉ = 2 ؛ RIR max(2, 4) = 4
    expect(d.blocks[0].items[0]).toMatchObject({ sets: 2, rir: 4, target: { kind: "reps", min: 8, max: 12 } });
    expect(d.blocks[0].items[1]).toMatchObject({ sets: 1, rir: 4 });
    // ⌈5 × 0.5⌉ = 3 ؛ RIR 5 يبقى 5
    expect(d.blocks[0].items[2]).toMatchObject({ sets: 3, rir: 5 });
    expect(d.blocks[1].rounds).toBe(2);
    expect(d).toMatchObject({ isDeload: true, loadFactor: 0.9, phaseId: "deload" });
  });

  it("الأصل لا يتغير، واليوم المجهول null، والأسبوع 7 خانات", () => {
    resolveDay(PROGRAM, "d1", 6);
    expect(PROGRAM.days[0].blocks[0].items[0].sets).toBe(3);
    expect(resolveDay(PROGRAM, "nope", 1)).toBeNull();
    const week = resolveWeek(PROGRAM, 9);
    expect(week).toHaveLength(7);
    expect(week[0]?.isDeload).toBe(true);
    expect(week.slice(1).every((d) => d === null)).toBe(true);
  });

  it("خاصية: التخفيف لا يزيد مجموعات أي بند في أي أسبوع", () => {
    const d = resolveDay(PROGRAM, "d1", 9)!;
    d.blocks[0].items.forEach((it, i) => expect(it.sets).toBeLessThanOrEqual(PROGRAM.days[0].blocks[0].items[i].sets));
  });
});

const PROFILE: BuilderProfile = {
  sex: "female",
  goal: "muscle",
  level: "intermediate",
  daysPerWeek: 4,
  sessionMinutes: 60,
  place: "gym",
  equipment: [],
  injuries: [],
  dislikedExerciseIds: [],
};

const itemsOf = (p: Program) => p.days.flatMap((d) => d.blocks.flatMap((b) => b.items));
const IDS = new Set(LIBRARY.map((e) => e.id));

describe("المدرب يبني برنامجًا", () => {
  it("الوصفة يقودها الهدف", () => {
    expect(prescriptionFor("strength", "compound", "intermediate")).toEqual({ sets: 4, min: 3, max: 6, restSec: 180, rir: 2 });
    expect(prescriptionFor("muscle", "compound", "intermediate")).toEqual({ sets: 3, min: 6, max: 10, restSec: 120, rir: 2 });
    expect(prescriptionFor("fat_loss", "accessory", "intermediate")).toEqual({ sets: 2, min: 12, max: 15, restSec: 60, rir: 2 });
    // المبتدئ: RIR أعلى بواحد
    expect(prescriptionFor("muscle", "compound", "beginner").rir).toBe(3);
    // زمن البند: 3 × (45 + 120) ÷ 60 + 1 = 9.25 دقيقة
    expect(itemMinutes(3, 120)).toBe(9.25);
  });

  it("التقسيم حسب عدد الأيام", () => {
    expect(splitFor("muscle", 2)).toEqual(["full_a", "full_b"]);
    expect(splitFor("muscle", 4)).toEqual(["upper", "lower", "upper", "lower"]);
    expect(splitFor("strength", 6)).toEqual(["push", "pull", "legs", "push", "pull", "legs"]);
    expect(splitFor("glutes", 3)).toEqual(["glutes_a", "upper", "glutes_b"]);
  });

  const goals: Goal[] = ["lean", "muscle", "strength", "fat_loss", "fitness", "glutes", "mobility", "general"];
  const levels: Level[] = ["beginner", "intermediate", "advanced"];
  const combos = goals.flatMap((goal) => [2, 3, 4, 5, 6].flatMap((days) => levels.flatMap((level) => [30, 45, 60, 90].map((minutes) => ({ goal, days, level, minutes })))));

  it(`برنامج صالح لكل تركيبة (${combos.length} تركيبة): هيكل، وقت، حجم، جدول`, () => {
    for (const { goal, days, level, minutes } of combos) {
      const r = buildProgram({ ...PROFILE, goal, level, daysPerWeek: days, sessionMinutes: minutes }, LIBRARY);
      const tag = `${goal}/${days}d/${level}/${minutes}m`;
      expect(r.ok, tag).toBe(true);
      if (!r.ok) continue;
      const p = r.program;
      expect(validateProgram(p, IDS), tag).toEqual([]);
      expect(p.days, tag).toHaveLength(days);
      expect(p).toMatchObject({ goal, level, daysPerWeek: days, source: "coach", weeks: 8 });
      // أسبوع تخفيف واحد كل 8 أسابيع
      expect(p.phases.filter((ph) => ph.deload).map((ph) => [ph.weekFrom, ph.weekTo]), tag).toEqual([[8, 8]]);
      // الوقت: كل يوم ضمن مدة الجلسة (هامش دقيقة للتقريب)
      for (const d of p.days) expect(d.estMinutes, `${tag} ${d.id}`).toBeLessThanOrEqual(minutes + 1);
      // المستوى: لا تمرين أعلى من مستوى المستخدم
      const rank = { beginner: 0, intermediate: 1, advanced: 2 };
      for (const it of itemsOf(p)) expect(rank[byId(it.exerciseId).level], tag).toBeLessThanOrEqual(rank[level]);
      // لا تمرين مكرر داخل نفس اليوم
      for (const d of p.days) {
        const ids = d.blocks.flatMap((b) => b.items.map((i) => i.exerciseId));
        expect(new Set(ids).size, `${tag} ${d.id}`).toBe(ids.length);
      }
      // الحجم: لا عضلة فوق الحد الأعلى، وما تحت الحد الأدنى مُعلن بصراحة
      const range = VOLUME_RANGE[level];
      for (const m of MUSCLES) expect(r.weeklySets[m], `${tag} ${m}`).toBeLessThanOrEqual(range.max);
      const gaps = MUSCLES.filter((m) => !MINOR_MUSCLES.includes(m) && r.weeklySets[m] < range.min);
      expect(r.volumeGaps, tag).toEqual(gaps);
      expect(r.warnings.some((w) => w.key === "builder.volume_gaps"), tag).toBe(gaps.length > 0);
      // الجدول الافتراضي: لا يومان ثقيلان على نفس المنطقة ورا بعض، وفيه راحة
      const warnings = scheduleWarnings(p.days, p.defaultWeek).filter((w) => w.kind !== "same_muscle");
      expect(warnings, tag).toEqual([]);
    }
  });

  it("5 أيام × 60 دقيقة لمتوسط: العضلات الكبيرة داخل المدى 10–20", () => {
    const r = buildProgram({ ...PROFILE, daysPerWeek: 5 }, LIBRARY);
    if (!r.ok) throw new Error("build failed");
    for (const m of ["chest", "lats", "upper_back", "quads", "hamstrings", "glutes", "front_delts", "side_delts", "biceps", "triceps"] as const) {
      expect(r.weeklySets[m], m).toBeGreaterThanOrEqual(10);
      expect(r.weeklySets[m], m).toBeLessThanOrEqual(20);
    }
  });

  it("4 أيام × 60 دقيقة: النقص يُوزَّع ولا يتركز، ويُعلن بصراحة", () => {
    const r = buildProgram(PROFILE, LIBRARY);
    if (!r.ok) throw new Error("build failed");
    // الوقت لا يكفي لكل العضلات: الكبيرة لا تنزل تحت 8، والباقي في volumeGaps مع تحذير
    for (const m of ["chest", "lats", "upper_back", "quads", "hamstrings", "glutes"] as const) expect(r.weeklySets[m], m).toBeGreaterThanOrEqual(8);
    expect(r.volumeGaps.length).toBeGreaterThan(0);
    expect(r.warnings.find((w) => w.key === "builder.volume_gaps")?.vars).toEqual({ count: r.volumeGaps.length, min: 10 });
    // المركّب لا ينزل تحت 3 مجموعات لصالح غيره
    for (const d of r.program.days) expect(d.blocks[0].items[0].sets).toBeGreaterThanOrEqual(3);
    // يوما العلوي لا يكرران نفس التمرين الأول (تنويع)
    expect(r.program.days[0].blocks[0].items[0].exerciseId).not.toBe(r.program.days[2].blocks[0].items[0].exerciseId);
  });

  it("الجنس لا يغيّر البرنامج: نفس الأيام والمجموعات والتكرارات", () => {
    const f = buildProgram({ ...PROFILE, sex: "female", goal: "strength" }, LIBRARY);
    const m = buildProgram({ ...PROFILE, sex: "male", goal: "strength" }, LIBRARY);
    if (!f.ok || !m.ok) throw new Error("build failed");
    expect(f.program.days).toEqual(m.program.days);
    expect(f.program.phases).toEqual(m.program.phases);
    expect(f.program.audience).toBe("female");
    // امرأة هدفها القوة تأخذ مدى القوة الثقيل 3–6 مثل أي أحد
    const first = f.program.days[0].blocks[0].items[0];
    expect(first).toMatchObject({ target: { kind: "reps", min: 3, max: 6 }, restSec: 180, rir: 2 });
    expect(first.sets).toBeGreaterThanOrEqual(4);
    // ولا يوجد أي وزن في البرنامج: الأوزان من جلسة التجربة
    expect(JSON.stringify(f.program)).not.toMatch(/weightG/);
  });

  it("حتمي: نفس الدخل = نفس البرنامج", () => {
    expect(buildProgram(PROFILE, LIBRARY)).toEqual(buildProgram(PROFILE, [...LIBRARY].reverse()));
  });

  it("يحترم المعدات والمكان", () => {
    const equipment: EquipmentId[] = ["dumbbell", "bench"];
    const r = buildProgram({ ...PROFILE, place: "home", equipment, daysPerWeek: 3, sessionMinutes: 45 }, LIBRARY);
    if (!r.ok) throw new Error("build failed");
    for (const it of itemsOf(r.program)) {
      const ex = byId(it.exerciseId);
      expect(ex.places).toContain("home");
      expect(ex.equipment.every((e) => e === "bodyweight" || equipment.includes(e)), it.exerciseId).toBe(true);
      for (const alt of it.alternativeIds) expect(byId(alt).equipment.every((e) => e === "bodyweight" || equipment.includes(e)), alt).toBe(true);
    }
    // بلا معدات في البيت: وزن الجسم فقط
    const bw = buildProgram({ ...PROFILE, place: "home", equipment: [], daysPerWeek: 3 }, LIBRARY);
    if (!bw.ok) throw new Error("build failed");
    for (const it of itemsOf(bw.program)) expect(byId(it.exerciseId).equipment).toEqual(["bodyweight"]);
  });

  it("يحترم الإصابات وما لا يحبه المستخدم", () => {
    const disliked = ["bb_bench", "squat", "lat_pulldown"];
    const r = buildProgram({ ...PROFILE, injuries: ["knee", "lower_back"], dislikedExerciseIds: disliked }, LIBRARY);
    if (!r.ok) throw new Error("build failed");
    for (const it of itemsOf(r.program)) {
      const ex = byId(it.exerciseId);
      expect(ex.stressedJoints.some((j) => j === "knee" || j === "lower_back"), it.exerciseId).toBe(false);
      expect(disliked).not.toContain(it.exerciseId);
      for (const alt of it.alternativeIds) {
        expect(disliked).not.toContain(alt);
        expect(byId(alt).stressedJoints.some((j) => j === "knee" || j === "lower_back"), alt).toBe(false);
      }
    }
    expect(r.warnings.some((w) => w.key === "builder.injury_note")).toBe(true);
    expect(validateProgram(r.program, IDS)).toEqual([]);
  });

  it("هدف المؤخرة يرفع حجمها، وهدف نزول الدهون يضيف خاتمة لياقة", () => {
    const g = buildProgram({ ...PROFILE, goal: "glutes" }, LIBRARY);
    const m = buildProgram({ ...PROFILE, goal: "muscle" }, LIBRARY);
    if (!g.ok || !m.ok) throw new Error("build failed");
    expect(g.weeklySets.glutes).toBeGreaterThan(m.weeklySets.glutes);
    const fl = buildProgram({ ...PROFILE, goal: "fat_loss" }, LIBRARY);
    if (!fl.ok) throw new Error("build failed");
    for (const d of fl.program.days) {
      const finisher = d.blocks.find((b) => b.type === "interval");
      expect(finisher).toBeDefined();
      expect(byId(finisher!.items[0].exerciseId).category).toBe("conditioning");
    }
    const mob = buildProgram({ ...PROFILE, goal: "mobility" }, LIBRARY);
    if (!mob.ok) throw new Error("build failed");
    expect(mob.program.days.every((d) => d.blocks.some((b) => b.items.some((i) => ["mobility", "stretch"].includes(byId(i.exerciseId).category))))).toBe(true);
  });

  it("الحمل بدون موافقة طبيب: لا برنامج", () => {
    expect(buildProgram({ ...PROFILE, clearance: { pregnant: true } }, LIBRARY)).toEqual({ ok: false, reason: { key: "clearance.pregnancy" } });
    expect(buildProgram({ ...PROFILE, clearance: { pregnant: true, doctorCleared: true } }, LIBRARY).ok).toBe(true);
    expect(buildProgram({ ...PROFILE, clearance: { postpartumWeeks: 4 } }, LIBRARY).ok).toBe(false);
  });

  it("مدخلات خارج الحدود تُضبط وتُعلن، ومكتبة فاضية ترفض بوضوح", () => {
    const r = buildProgram({ ...PROFILE, daysPerWeek: 9, sessionMinutes: 5 }, LIBRARY);
    if (!r.ok) throw new Error("build failed");
    expect(r.program.daysPerWeek).toBe(6);
    expect(r.warnings.map((w) => w.key)).toEqual(expect.arrayContaining(["builder.days_clamped", "builder.minutes_clamped"]));
    expect(buildProgram(PROFILE, [])).toEqual({ ok: false, reason: { key: "builder.no_exercises" } });
  });

  it("التمارين المسموحة: مستوى ومكان", () => {
    const beginner = eligibleExercises(LIBRARY, { ...PROFILE, level: "beginner" });
    expect(beginner.some((e) => e.id === "pullup")).toBe(false);
    expect(eligibleExercises(LIBRARY, PROFILE).some((e) => e.id === "pullup")).toBe(true);
  });

  it("validateProgram يكشف البرنامج المعطوب", () => {
    const r = buildProgram(PROFILE, LIBRARY);
    if (!r.ok) throw new Error("build failed");
    const broken: Program = {
      ...r.program,
      defaultWeek: ["d1", "ghost", null, null, null, null],
      phases: [{ ...r.program.phases[0], weekFrom: 2 }],
      days: [{ ...r.program.days[0], blocks: [{ id: "x", type: "straight", items: [{ id: "dup", exerciseId: "nope", sets: 0, target: { kind: "reps", min: 5, max: 3 }, restSec: 60, alternativeIds: [] }] }] }],
    };
    const issues = validateProgram(broken, IDS).join(" | ");
    for (const expected of ["7 slots", "unknown day ghost", "invalid sets", "invalid rep range", "unknown exercise nope", "gap", "do not cover"]) expect(issues).toContain(expected);
  });
});

describe("تمرين من عضلات مختارة", () => {
  const base = { goal: "muscle" as const, level: "intermediate" as const, place: "gym" as const, equipment: [], injuries: [], dislikedExerciseIds: [], exercises: LIBRARY };

  it("يغطي العضلات المختارة ضمن الوقت", () => {
    const r = buildWorkoutFromMuscles({ ...base, muscles: ["chest", "biceps"], minutes: 40 });
    if (!r.ok) throw new Error("build failed");
    const items = r.day.blocks[0].items;
    const primaries = new Set(items.flatMap((i) => byId(i.exerciseId).primary));
    expect(primaries.has("chest")).toBe(true);
    expect(primaries.has("biceps")).toBe(true);
    for (const i of items) expect(["chest", "biceps"].some((m) => byId(i.exerciseId).primary.includes(m as "chest"))).toBe(true);
    expect(r.day.estMinutes).toBeLessThanOrEqual(41);
    expect(r.day.focus).toEqual(["chest", "biceps"]);
    expect(r.warnings).toEqual([]);
    expect(new Set(items.map((i) => i.exerciseId)).size).toBe(items.length);
  });

  it("وقت أطول = تمارين أكثر", () => {
    const short = buildWorkoutFromMuscles({ ...base, muscles: ["quads", "glutes"], minutes: 20 });
    const long = buildWorkoutFromMuscles({ ...base, muscles: ["quads", "glutes"], minutes: 60 });
    if (!short.ok || !long.ok) throw new Error("build failed");
    expect(long.day.blocks[0].items.length).toBeGreaterThan(short.day.blocks[0].items.length);
  });

  it("عضلة بلا تمرين متاح تُعلن، وبدون عضلات يرفض", () => {
    const r = buildWorkoutFromMuscles({ ...base, muscles: ["chest", "neck"], minutes: 40 });
    if (!r.ok) throw new Error("build failed");
    expect(r.warnings).toEqual([{ key: "builder.muscle_unavailable", vars: { muscle: "neck" } }]);
    expect(buildWorkoutFromMuscles({ ...base, muscles: [], minutes: 40 })).toEqual({ ok: false, reason: { key: "builder.no_muscles" } });
    // إصابة كتف + صدر فقط → لا تمرين متاح
    expect(buildWorkoutFromMuscles({ ...base, muscles: ["chest"], minutes: 40, injuries: ["shoulder"] })).toEqual({ ok: false, reason: { key: "builder.no_exercises" } });
  });
});

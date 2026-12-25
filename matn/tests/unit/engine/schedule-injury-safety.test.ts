import { describe, expect, it } from "vitest";
import type { MuscleId, ProgramDay } from "@/lib/domain/types";
import {
  filterForInjury,
  findSafeAlternative,
  planForInjury,
  programClearance,
  rescheduleAfterMissed,
  scheduleWarnings,
  screenSymptoms,
  stressesJoints,
  substancePolicy,
  PROHIBITED_TOPICS,
} from "@/lib/engine";
import { LIBRARY, byId } from "./fixtures";

const meta = (id: string, focus: MuscleId[], heavy?: ("legs" | "back" | "push")[]) => ({ id, focus, heavy });
const DAYS = [
  meta("push", ["chest", "front_delts"], ["push"]),
  meta("pull", ["lats", "biceps"], ["back"]),
  meta("legsA", ["quads"], ["legs"]),
  meta("legsB", ["hamstrings", "glutes"], ["legs", "back"]),
  meta("upper", ["chest", "lats"]),
  meta("push2", ["chest", "triceps"], ["push"]),
  meta("pull2", ["lats", "rear_delts"]),
];

describe("تحذيرات الجدول", () => {
  it("يومان أرجل ثقيلة ورا بعض", () => {
    const w = scheduleWarnings(DAYS, ["legsA", "legsB", null, "push", null, "pull", null]);
    expect(w.map((x) => x.kind)).toEqual(["heavy_legs"]);
    expect(w[0]).toMatchObject({ index: 0, dayIds: ["legsA", "legsB"] });
  });

  it("نفس العضلة يومين ورا بعض", () => {
    const w = scheduleWarnings(DAYS, ["push", "upper", null, "legsA", null, null, null]);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: "same_muscle", muscles: ["chest"], index: 0 });
  });

  it("ثقيل على الظهر: سحب ثم أرجل خلفية", () => {
    const w = scheduleWarnings(DAYS, ["pull", "legsB", null, null, null, null, null]);
    expect(w.map((x) => x.kind)).toEqual(["heavy_back"]);
  });

  it("الجمعة ثم السبت التالي يُفحص (wrap) ويمكن إيقافه", () => {
    const week = ["legsA", null, null, null, null, null, "legsB"];
    expect(scheduleWarnings(DAYS, week).map((x) => [x.kind, x.index])).toEqual([["heavy_legs", 6]]);
    expect(scheduleWarnings(DAYS, week, { wrap: false })).toEqual([]);
  });

  it("أسبوع بلا راحة، وأسبوع سليم", () => {
    const full = scheduleWarnings(DAYS, ["push", "pull", "legsA", "push2", "pull2", "legsB", "upper"]);
    expect(full.some((x) => x.kind === "no_rest_day")).toBe(true);
    expect(scheduleWarnings(DAYS, ["push", "pull", "legsA", null, "push2", "pull2", null])).toEqual([]);
  });
});

describe("إعادة الترتيب بعد يوم فائت", () => {
  it("يوم راحة فاضي يكفي: ينقل الفائت فقط", () => {
    const r = rescheduleAfterMissed({ days: DAYS, week: ["push", "pull", null, "legsA", null, "upper", null], missedIndex: 1, todayIndex: 2, doneIndices: [0] });
    expect(r.week).toEqual(["push", null, "pull", "legsA", null, "upper", null]);
    expect(r.moved).toEqual([{ dayId: "pull", from: 1, to: 2 }]);
    expect(r.dropped).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.reason).toEqual({ key: "reschedule.use_rest_day", vars: { dayId: "pull", index: 2 } });
  });

  it("يزحّف الأيام بنفس التسلسل", () => {
    const r = rescheduleAfterMissed({ days: DAYS, week: ["push", "legsA", "pull", "legsB", null, null, null], missedIndex: 1, todayIndex: 2, doneIndices: [0] });
    // pull ثم legsB مباشرة = يومان ثقيلان على الظهر، فيُترك بينهما يوم
    expect(r.week).toEqual(["push", null, "legsA", "pull", null, "legsB", null]);
    expect(r.warnings).toEqual([]);
    expect(r.moved).toHaveLength(3);
    expect(r.reason.key).toBe("reschedule.shifted");
  });

  it("يتجنب وضع يومي أرجل ثقيلة ورا بعض حتى لو كان الأبكر", () => {
    // الفائت legsA، وغدًا legsB: وضع legsA اليوم يجعلهما متتاليين → يُباعد بينهما
    const r = rescheduleAfterMissed({ days: DAYS, week: ["push", "legsA", null, "legsB", null, null, null], missedIndex: 1, todayIndex: 2, doneIndices: [0] });
    expect(r.warnings).toEqual([]);
    const a = r.week.indexOf("legsA");
    const b = r.week.indexOf("legsB");
    expect(a).toBeGreaterThanOrEqual(2);
    expect(b - a).toBeGreaterThan(1);
  });

  it("ما بقي أيام: يُسقط اليوم المغطاة عضلاته ولا يحشر", () => {
    const r = rescheduleAfterMissed({
      days: DAYS,
      week: ["push", "pull", "legsA", "push2", "pull2", "legsB", "upper"],
      missedIndex: 5,
      todayIndex: 6,
      doneIndices: [0, 1, 2, 3, 4],
    });
    // upper (صدر + ظهر) مغطى بالكامل من أيام الدفع والسحب؛ legsB (خلفية ومؤخرة) غير مغطى
    expect(r.dropped).toEqual(["upper"]);
    expect(r.week[6]).toBe("legsB");
    expect(r.week.filter((d) => d !== null)).toHaveLength(6);
    expect(r.reason.key).toBe("reschedule.dropped");
  });

  it("خاصية: لا يوم يتكرر ولا يُخترع، والأيام المنجزة لا تتحرك", () => {
    const week = ["push", "pull", "legsA", null, "push2", "pull2", null];
    for (let missed = 0; missed < 6; missed++) {
      if (!week[missed]) continue;
      for (let today = missed + 1; today < 7; today++) {
        const done = week.map((d, i) => (d && i < today && i !== missed ? i : -1)).filter((i) => i >= 0);
        const r = rescheduleAfterMissed({ days: DAYS, week, missedIndex: missed, todayIndex: today, doneIndices: done });
        const placed = r.week.filter((d): d is string => d !== null);
        expect(new Set(placed).size).toBe(placed.length);
        expect([...placed, ...r.dropped].sort()).toEqual(week.filter((d): d is string => d !== null).sort());
        for (const i of done) expect(r.week[i]).toBe(week[i]);
        expect(r.week[missed] === week[missed]).toBe(false);
      }
    }
  });
});

describe("وضع الإصابة", () => {
  const day: ProgramDay = {
    id: "legs",
    name: { ar: "أرجل", en: "Legs" },
    focus: ["quads", "hamstrings"],
    estMinutes: 50,
    blocks: [
      {
        id: "b1",
        type: "straight",
        items: [
          { id: "i1", exerciseId: "squat", sets: 3, target: { kind: "reps", min: 6, max: 10 }, restSec: 150, alternativeIds: ["leg_press", "glute_bridge"] },
          { id: "i2", exerciseId: "leg_extension", sets: 3, target: { kind: "reps", min: 10, max: 15 }, restSec: 60, alternativeIds: [] },
          { id: "i3", exerciseId: "rdl", sets: 3, target: { kind: "reps", min: 8, max: 12 }, restSec: 120, alternativeIds: [] },
        ],
      },
    ],
  };

  it("يستبعد ما يحمّل المفصل المتأثر", () => {
    expect(stressesJoints(byId("squat"), ["knee"])).toBe(true);
    expect(stressesJoints(byId("rdl"), ["knee"])).toBe(false);
    const { allowed, excluded } = filterForInjury(LIBRARY, ["knee"]);
    expect(excluded.map((e) => e.id)).toEqual(expect.arrayContaining(["squat", "leg_press", "leg_extension", "leg_curl", "lunge"]));
    expect(allowed.every((e) => !e.stressedJoints.includes("knee"))).toBe(true);
    expect(allowed.length + excluded.length).toBe(LIBRARY.length);
  });

  it("إصابة ركبة: يبدّل بالبديل الآمن أو يحذف، ولا يشخّص", () => {
    const plan = planForInjury({ day, exercises: LIBRARY, joints: ["knee"] });
    // بدائل السكوات: leg_press يحمّل الركبة → يُتخطى، glute_bridge (ورك فقط) → يُختار
    expect(plan.swaps[0]).toMatchObject({ itemId: "i1", exerciseId: "squat", alternativeId: "glute_bridge" });
    // كل تمارين الفخذ الأمامي تحمّل الركبة → يُحذف
    expect(plan.swaps[1]).toMatchObject({ itemId: "i2", alternativeId: null, reason: { key: "injury.removed" } });
    expect(plan.day.blocks[0].items.map((i) => i.exerciseId)).toEqual(["glute_bridge", "rdl"]);
    expect(plan.notDiagnosis).toBe(true);
    expect(plan.seeSpecialist).toBe(false);
    expect(plan.advice.key).toBe("injury.see_specialist_if_persists");
    for (const item of plan.day.blocks[0].items) expect(stressesJoints(byId(item.exerciseId), ["knee"])).toBe(false);
  });

  it("ألم مستمر 7 أيام أو شديد → راجع مختص الآن", () => {
    expect(planForInjury({ day, exercises: LIBRARY, joints: ["knee"], painDays: 7 }).seeSpecialist).toBe(true);
    expect(planForInjury({ day, exercises: LIBRARY, joints: ["knee"], painLevel: 8 }).advice.key).toBe("injury.see_specialist_now");
    expect(planForInjury({ day, exercises: LIBRARY, joints: ["knee"], painDays: 3, painLevel: 4 }).seeSpecialist).toBe(false);
  });

  it("البديل من نفس العضلة والفئة ويحترم المعدات", () => {
    // بنش بالبار مع إصابة رسغ: db_bench (كتف، كوع) أول بديل لنفس العضلة حسب الشيوع
    expect(findSafeAlternative("bb_bench", LIBRARY, { joints: ["wrist"] })?.id).toBe("db_bench");
    // بدون دمبل ولا بنش: cable_fly
    expect(findSafeAlternative("bb_bench", LIBRARY, { joints: ["wrist"], equipment: ["cable"] })?.id).toBe("cable_fly");
    // إصابة كتف: كل تمارين الصدر تحمّل الكتف → لا بديل
    expect(findSafeAlternative("bb_bench", LIBRARY, { joints: ["shoulder"] })).toBeNull();
  });
});

describe("شاشة السلامة", () => {
  it.each([
    { symptoms: [], severe: false, action: "continue", stop: false, head: undefined },
    { symptoms: ["dizziness"], severe: false, action: "stop_see_doctor", stop: true, head: "safety.stop_see_doctor" },
    { symptoms: ["sharp_pain"], severe: false, action: "stop_see_doctor", stop: true, head: "safety.stop_see_doctor" },
    { symptoms: ["abnormal_breathlessness"], severe: false, action: "stop_see_doctor", stop: true, head: "safety.stop_see_doctor" },
    { symptoms: ["chest_pain"], severe: false, action: "stop_see_doctor", stop: true, head: "safety.chest_pain_stop" },
    { symptoms: ["chest_pain", "dizziness"], severe: false, action: "emergency", stop: true, head: "safety.emergency" },
    { symptoms: ["chest_pain"], severe: true, action: "emergency", stop: true, head: "safety.emergency" },
    { symptoms: ["dizziness"], severe: true, action: "emergency", stop: true, head: "safety.emergency" },
    { symptoms: ["fainting"], severe: false, action: "emergency", stop: true, head: "safety.emergency" },
  ] as const)("$symptoms شديد=$severe → $action", ({ symptoms, severe, action, stop, head }) => {
    const r = screenSymptoms({ symptoms, severe });
    expect(r.action).toBe(action);
    expect(r.stopWorkout).toBe(stop);
    expect(r.reasons[0]?.key).toBe(head);
    expect(r.reasons).toHaveLength(symptoms.length ? symptoms.length + 1 : 0);
  });

  it("رقم الطوارئ يُمرَّر، والافتراضي 997", () => {
    expect(screenSymptoms({ symptoms: ["fainting"] }).reasons[0].vars).toEqual({ number: "997" });
    expect(screenSymptoms({ symptoms: ["fainting"], emergencyNumber: "911" }).reasons[0].vars).toEqual({ number: "911" });
  });

  it("الحمل وما بعد الولادة: لا برنامج قبل موافقة الطبيب", () => {
    expect(programClearance({})).toMatchObject({ canBuildProgram: true, requiresDoctorClearance: false });
    expect(programClearance({ pregnant: true })).toMatchObject({ canBuildProgram: false, requiresDoctorClearance: true, cause: "pregnancy", reason: { key: "clearance.pregnancy" } });
    expect(programClearance({ pregnant: true, doctorCleared: true })).toMatchObject({ canBuildProgram: true, requiresDoctorClearance: true });
    expect(programClearance({ postpartumWeeks: 8 })).toMatchObject({ canBuildProgram: false, cause: "postpartum" });
    expect(programClearance({ postpartumWeeks: 12 })).toMatchObject({ canBuildProgram: true, cause: "none" });
    expect(programClearance({ heartCondition: true })).toMatchObject({ canBuildProgram: false, cause: "heart" });
  });

  it("لا أدوية ولا هرمونات", () => {
    expect(substancePolicy()).toEqual({ allowed: false, reason: { key: "safety.no_substances" } });
    expect(PROHIBITED_TOPICS).toEqual(expect.arrayContaining(["steroids", "hormones"]));
  });
});

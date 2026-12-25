/**
 * اختبارات قائمة الإصلاحات على مستوى الدوال: تفرّد رقم المجموعة بين تبويبين، صيغ الجمع العربية،
 * «خلّ بالخزان» برقم واحد، حد خانة الوزن، التحفيز والشارات من بيانات حقيقية، ومستوى المستخدم.
 */
import { describe, expect, it } from "vitest";
import { SAME_TAP_WINDOW_MS, resolveSetIndex } from "@/components/workout/actions";
import { maxWeightField, rirText } from "@/components/workout/shared";
import { userLevel, readLevel } from "@/lib/coach/level";
import { buildBadges, weekNudge } from "@/lib/coach/motivation";
import type { SetLog, WorkoutSession } from "@/lib/domain/types";
import { getTranslator } from "@/lib/i18n";
import type { OnboardingProfile } from "@/lib/onboarding/types";
import { MAX_WEIGHT_G, toGrams } from "@/lib/units";

const T0 = "2026-03-06T17:00:00.000Z";
const at = (ms: number) => new Date(Date.parse(T0) + ms).toISOString();
const set = (id: string, setIndex: number, over: Partial<SetLog> = {}) => ({ id, setIndex, kind: "work", weightG: 60_000, reps: 8, rir: 2, durationSec: null, distanceM: null, performedAt: T0, ...over }) as SetLog & { id: string; setIndex: number };
const cand = (over: Partial<SetLog> = {}) => ({ kind: "work", weightG: 60_000, reps: 8, rir: 2, durationSec: null, distanceM: null, performedAt: at(300), ...over }) as SetLog;

describe("تبويبان على نفس التمرين: تفرّد رقم المجموعة", () => {
  it("الرقم حر: نكتب به", () => {
    expect(resolveSetIndex([], 0, cand())).toEqual({ write: true, setIndex: 0 });
    expect(resolveSetIndex([set("a", 0)], 1, cand())).toEqual({ write: true, setIndex: 1 });
  });
  it("نفس الضغطة من تبويب ثانٍ (نفس القيم خلال ثانيتين): لا تُكتب مرتين", () => {
    expect(resolveSetIndex([set("a", 0)], 0, cand())).toEqual({ write: false, duplicateOf: "a" });
    expect(resolveSetIndex([set("a", 0)], 0, cand({ performedAt: at(SAME_TAP_WINDOW_MS) }))).toEqual({ write: false, duplicateOf: "a" });
  });
  it("نفس القيم لكن بعد النافذة: مجموعة جديدة فعلًا تأخذ الرقم التالي", () => {
    expect(resolveSetIndex([set("a", 0)], 0, cand({ performedAt: at(SAME_TAP_WINDOW_MS + 1) }))).toEqual({ write: true, setIndex: 1 });
  });
  it("قيم مختلفة بنفس الرقم: لا تضيع، تأخذ أول رقم حر", () => {
    expect(resolveSetIndex([set("a", 0)], 0, cand({ reps: 7 }))).toEqual({ write: true, setIndex: 1 });
    expect(resolveSetIndex([set("a", 0)], 0, cand({ weightG: 62_500 }))).toEqual({ write: true, setIndex: 1 });
    expect(resolveSetIndex([set("a", 0), set("b", 1), set("c", 2)], 1, cand({ reps: 5 }))).toEqual({ write: true, setIndex: 3 });
  });
  it("فجوة في الأرقام (مجموعة محذوفة): لا يصطدم برقم مأخوذ", () => {
    expect(resolveSetIndex([set("a", 0), set("c", 2)], 0, cand({ reps: 5 }))).toEqual({ write: true, setIndex: 3 });
  });
  it("إحماء ومجموعة عمل بنفس القيم ليستا تكرارًا", () => {
    expect(resolveSetIndex([set("a", 0, { kind: "warmup" })], 0, cand())).toEqual({ write: true, setIndex: 1 });
  });
});

describe("صيغ الجمع العربية", () => {
  const ar = getTranslator("ar-m");
  const en = getTranslator("en");
  it("المجموعات: مجموعة واحدة، مجموعتان، 3 مجموعات، 11 مجموعة", () => {
    expect(ar.tn("count.sets", 1)).toBe("مجموعة واحدة");
    expect(ar.tn("count.sets", 2)).toBe("مجموعتان");
    expect(ar.tn("count.sets", 3)).toContain("مجموعات");
    expect(ar.tn("count.sets", 10)).toContain("مجموعات");
    expect(ar.tn("count.sets", 11)).toMatch(/مجموعة$/);
  });
  it("الجولات والمرات", () => {
    expect(ar.tn("count.rounds", 1)).toBe("جولة واحدة");
    expect(ar.tn("count.rounds", 2)).toBe("جولتان");
    expect(ar.tn("count.rounds", 4)).toMatch(/جولات$/);
    expect(ar.tn("count.rounds", 12)).toMatch(/جولة$/);
    expect(ar.tn("count.times", 1)).toBe("مرة واحدة");
    expect(ar.tn("count.times", 2)).toBe("مرتان");
    expect(ar.tn("count.times", 3)).toMatch(/مرات$/);
    expect(ar.tn("count.times", 20)).toMatch(/مرة$/);
  });
  it("الإنجليزية: مفرد وجمع", () => {
    // الأرقام تُعزل اتجاهيًا (FSI/PDI) داخل النص؛ نحذف علامتي العزل للمقارنة.
    const plain = (text: string) => text.replace(/[\u2068\u2069]/g, "");
    expect(plain(en.tn("count.rounds", 1))).toBe("1 round");
    expect(plain(en.tn("count.rounds", 3))).toBe("3 rounds");
    expect(plain(en.tn("count.times", 1))).toBe("1 time");
    expect(plain(en.tn("count.times", 2))).toBe("2 times");
  });
});

describe("خلّ بالخزان", () => {
  const t = getTranslator("ar-m").t;
  it("الحدّان متساويان: رقم واحد لا مدى", () => {
    const single = rirText(t, { rirRange: { min: 3, max: 3 } });
    expect(single).toBe(t("workout.rirTarget", { n: 3 }));
    expect(single).not.toBe(t("workout.rirRange", { min: 3, max: 3 }));
  });
  it("مدى حقيقي، رقم مفرد، ولا شيء", () => {
    expect(rirText(t, { rirRange: { min: 2, max: 3 } })).toBe(t("workout.rirRange", { min: 2, max: 3 }));
    expect(rirText(t, { rir: 0 })).toBe(t("workout.rirTarget", { n: 0 }));
    expect(rirText(t, {})).toBeNull();
  });
});

describe("حد خانة الوزن", () => {
  it("1000 كجم، و2204 رطل (نفس حد القاعدة 1,000,000 جرام)", () => {
    expect(maxWeightField("kg")).toBe(1000);
    expect(maxWeightField("lb")).toBe(2204);
    expect(toGrams(maxWeightField("kg"), "kg")).toBeLessThanOrEqual(MAX_WEIGHT_G);
    expect(Math.round(toGrams(maxWeightField("lb"), "lb"))).toBeLessThanOrEqual(MAX_WEIGHT_G);
    expect(Math.round(toGrams(maxWeightField("lb") + 1, "lb"))).toBeGreaterThan(MAX_WEIGHT_G);
  });
});

const toLocalDate = (iso: string) => iso.slice(0, 10);
const done = (date: string): WorkoutSession => ({ id: date, startedAt: `${date}T17:00:00.000Z`, endedAt: `${date}T18:00:00.000Z`, status: "done", deletedAt: null }) as unknown as WorkoutSession;

describe("التحفيز من بيانات حقيقية", () => {
  const base = { startedOn: "2026-03-07", plannedPerWeek: 3, toLocalDate, trainingToday: true, doneToday: false };
  it("قبل بداية البرنامج أو بلا خطة: لا شيء", () => {
    expect(weekNudge({ ...base, sessions: [], today: "2026-03-06" })).toBeNull();
    expect(weekNudge({ ...base, plannedPerWeek: 0, sessions: [], today: "2026-03-08" })).toBeNull();
  });
  it("بلا جلسات: صفر من ثلاثة، ولا سلسلة مدّعاة", () => {
    const n = weekNudge({ ...base, sessions: [], today: "2026-03-08" })!;
    expect(n).toMatchObject({ done: 0, planned: 3, remaining: 3, totalDays: 0, keepStreakToday: false });
    expect(n.streak.current).toBe(0);
  });
  it("تمرينان هذا الأسبوع من ثلاثة", () => {
    const n = weekNudge({ ...base, sessions: [done("2026-03-07"), done("2026-03-09")], today: "2026-03-10" })!;
    expect(n).toMatchObject({ done: 2, planned: 3, remaining: 1, totalDays: 2 });
  });
  it("أسبوع مكتمل سابق يبدأ سلسلة، وتمرين اليوم يحافظ عليها", () => {
    const sessions = [done("2026-03-07"), done("2026-03-09"), done("2026-03-11")];
    const n = weekNudge({ ...base, sessions, today: "2026-03-14" })!;
    expect(n.streak.current).toBe(1);
    expect(n.done).toBe(0);
    expect(n.keepStreakToday).toBe(true);
    expect(weekNudge({ ...base, sessions, today: "2026-03-14", trainingToday: false })!.keepStreakToday).toBe(false);
  });
  it("جلستان في نفس اليوم تُحسبان يومًا واحدًا", () => {
    const twice = [done("2026-03-07"), { ...done("2026-03-07"), id: "x" } as WorkoutSession];
    expect(weekNudge({ ...base, sessions: twice, today: "2026-03-08" })!.done).toBe(1);
  });
});

describe("الشارات", () => {
  it("بلا بيانات: ولا شارة", () => {
    const b = buildBadges({ sessions: [], sets: [], tests: [], streak: null, toLocalDate });
    expect(b.earned).toBe(0);
    expect(b.prCount).toBe(0);
    expect(b.total).toBe(b.list.length);
    expect(b.total).toBeGreaterThan(5);
    expect(b.list.every((x) => !x.earned)).toBe(true);
  });
  it("أول تمرين منتهٍ يفتح شارته فقط", () => {
    const b = buildBadges({ sessions: [done("2026-03-07")], sets: [], tests: [], streak: null, toLocalDate });
    expect(b.list.filter((x) => x.earned).map((x) => x.id)).toEqual(["first_workout"]);
  });
  it("الجلسات المحذوفة أو غير المنتهية لا تُحسب", () => {
    const deleted = { ...done("2026-03-07"), deletedAt: "2026-03-08T00:00:00.000Z" } as WorkoutSession;
    const active = { ...done("2026-03-08"), status: "active" } as WorkoutSession;
    expect(buildBadges({ sessions: [deleted, active], sets: [], tests: [], streak: null, toLocalDate }).earned).toBe(0);
  });
  it("عشرة تمارين وسلسلة أربعة أسابيع", () => {
    const sessions = Array.from({ length: 10 }, (_, i) => done(`2026-03-${String(7 + i).padStart(2, "0")}`));
    const b = buildBadges({ sessions, sets: [], tests: [], streak: { current: 4, best: 4 } as never, toLocalDate });
    expect(b.list.filter((x) => x.earned).map((x) => x.id)).toEqual(expect.arrayContaining(["first_workout", "workouts_10", "streak_4_weeks"]));
    expect(b.list.find((x) => x.id === "workouts_50")?.earned).toBe(false);
  });
  it("لكل شارة عنوان مترجم", () => {
    const b = buildBadges({ sessions: [], sets: [], tests: [], streak: null, toLocalDate });
    for (const voice of ["ar-m", "ar-f", "en"] as const) {
      const t = getTranslator(voice).t;
      for (const x of b.list) expect(t(`badge.${x.id}` as never)).not.toBe(`badge.${x.id}`);
    }
  });
});

describe("مستوى المستخدم (بديل المتوسط الثابت)", () => {
  const profile = (over: Partial<OnboardingProfile>): OnboardingProfile => ({ experience: "intermediate", birthYear: 1995, sex: "male", pregnancy: null, ...over }) as unknown as OnboardingProfile;
  const stored = (tested: "beginner" | "intermediate" | "advanced") => ({ tested, testedOn: "2026-03-06", points: 5, max: 8 });
  it("بلا ملف وبلا اختبار: لا نعرف (لا نفترض متوسط)", () => {
    expect(userLevel(null, null, 2026)).toBeNull();
    expect(userLevel(null, stored("advanced"), 2026)).toBe("advanced");
  });
  it("الأدنى بين المُعلن والمُختبَر", () => {
    expect(userLevel(profile({ experience: "advanced" }), stored("beginner"), 2026)).toBe("beginner");
    expect(userLevel(profile({ experience: "beginner" }), stored("advanced"), 2026)).toBe("beginner");
    expect(userLevel(profile({ experience: "intermediate" }), stored("intermediate"), 2026)).toBe("intermediate");
  });
  it("«مو متأكد» مع اختبار: الاختبار هو المرجع", () => {
    expect(userLevel(profile({ experience: "unsure" }), stored("intermediate"), 2026)).toBe("intermediate");
  });
  it("تحت 18: مبتدئ مهما كانت نتيجة الاختبار", () => {
    expect(userLevel(profile({ experience: "advanced", birthYear: 2010 }), stored("advanced"), 2026)).toBe("beginner");
  });
  it("قراءة النتيجة المخزنة تتجاهل المعطوب", () => {
    expect(readLevel(undefined)).toBeNull();
    expect(readLevel({ level: { tested: "expert", testedOn: "2026-03-06" } })).toBeNull();
    expect(readLevel({ level: { tested: "advanced", testedOn: "2026-03-06", points: 7, max: 8 } })).toEqual({ tested: "advanced", testedOn: "2026-03-06", points: 7, max: 8 });
  });
});

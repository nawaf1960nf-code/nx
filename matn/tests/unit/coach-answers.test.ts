/**
 * أجوبة المدرب: كل رقم يأتي من السياق (المحرك) ومعه سبب، والطلبات غير الآمنة تُرفض
 * ولا يخرج منها رقم أقل من حدود الأمان. الدالة صافية فتُختبر بسياق مكتوب يدويًا.
 */
import { describe, expect, it } from "vitest";
import { buildAnswer, matchItem, type Answer, type CoachContext, type CoachItem, type CoachToday, type Part } from "@/lib/coach/answer";
import { matchIntent } from "@/lib/coach/intents";
import { formatReason } from "@/lib/engine";
import { getTranslator } from "@/lib/i18n";
import { DEFAULT_MODES } from "@/lib/modes/state";
import { DEFAULT_PREFS, buildTargets } from "@/lib/nutrition/targets";

const bench: CoachItem = {
  itemId: "i-bench",
  exerciseId: "bench-press",
  name: { ar: "بنش برس", en: "Bench Press" },
  swappedFrom: null,
  suggestion: { weightG: 62_500, reps: 8, durationSec: null, distanceM: null, reason: { key: "progression.increase", vars: { from: 60, to: 62.5 } }, readinessApplied: false, action: "increase" } as CoachItem["suggestion"],
  alternatives: [
    { id: "db-press", name: { ar: "ضغط دمبل", en: "Dumbbell Press" } },
    { id: "pushup", name: { ar: "ضغط أرضي", en: "Push-up" } },
  ],
};
const squat: CoachItem = { itemId: "i-squat", exerciseId: "squat", name: { ar: "سكوات", en: "Back Squat" }, swappedFrom: null, suggestion: null, alternatives: [] };

const plan = (over: Partial<CoachToday> = {}): CoachToday => ({
  status: "active",
  startsOn: "2026-03-07",
  week: 2,
  totalWeeks: 16,
  isDeload: false,
  dayName: { ar: "علوي 1", en: "Upper 1" },
  doneToday: false,
  exercises: 6,
  sets: 19,
  minutes: { min: 65, max: 75 },
  items: [bench, squat],
  modeNotes: [],
  readiness: null,
  next: null,
  nextDeloadWeek: 8,
  ...over,
});

// رجل 80 كجم، 180 سم، 30 سنة، نزول: الهدف 2319 سعرة، البروتين 170 جم، الماء 2500 مل (محسوبة يدويًا في nutrition.test.ts).
const nutrition = buildTargets({ sex: "male", age: 30, heightCm: 180, weightG: 80_000, goal: "fat_loss", daysPerWeek: 4, pregnantOrBreastfeeding: false, prefs: DEFAULT_PREFS });

const ctx = (over: Partial<CoachContext> = {}): CoachContext => ({
  today: "2026-03-14",
  sex: "male",
  weightG: 80_000,
  hasProgram: true,
  activeSession: false,
  plan: plan(),
  reschedule: null,
  missedWeeks: 0,
  plateaus: [],
  plateauChecked: 0,
  deload: null,
  weightRate: null,
  nutrition,
  totals: { protein: 0, calories: 0, water: 0 },
  progress: null,
  modes: DEFAULT_MODES,
  level: null,
  shortPreview: { 20: { minutes: 18, cutSets: 15, removed: 10, changed: true }, 30: { minutes: 25, cutSets: 15, removed: 9, changed: true }, 45: { minutes: 45, cutSets: 15, removed: 5, changed: true } },
  travelPreview: { swapped: 7, removed: 1 },
  injuryPlan: () => null,
  searchExercises: () => [],
  ...over,
});

const ask = (q: string, c: CoachContext = ctx()): Answer => buildAnswer(matchIntent(q), c);
const keys = (a: Answer) => a.parts.map((p) => (p.t === "text" ? p.key : `reason:${p.reason.key}`));
const textPart = (a: Answer, key: string) => a.parts.find((p): p is Extract<Part, { t: "text" }> => p.t === "text" && p.key === key);
const reasonPart = (a: Answer, key: string) => a.parts.find((p): p is Extract<Part, { t: "reason" }> => p.t === "reason" && p.reason.key === key);

describe("كل جواب رقمي معه سبب من المحرك", () => {
  it("وش أتمرن اليوم: الأسبوع وعدد التمارين والمجموعات من الخطة", () => {
    const a = ask("وش أتمرن اليوم؟");
    expect(textPart(a, "coach.a.today.plan")?.vars).toEqual({ week: 2, exercises: 6, sets: 19 });
    expect(textPart(a, "coach.a.today.minutesRange")?.vars).toEqual({ min: 65, max: 75 });
    expect(a.actions).toEqual([{ a: "link", href: "/", label: "coach.act.openToday" }]);
  });
  it("يوم راحة: لا أرقام مخترعة، واليوم القادم إن عُرف", () => {
    const a = ask("وش تمرين اليوم", ctx({ plan: plan({ dayName: null, items: [], next: { name: { ar: "سفلي 1", en: "Lower 1" }, date: "2026-03-15" } }) }));
    expect(keys(a)).toEqual(["coach.a.today.rest", "coach.a.today.next"]);
  });
  it("ليش هذا الوزن: وزن المحرك وسببه", () => {
    const a = ask("ليش هذا الوزن في البنش؟");
    expect(textPart(a, "coach.a.weight.item")?.weights).toEqual({ weight: 62_500 });
    expect(reasonPart(a, "progression.increase")?.reason.vars).toEqual({ from: 60, to: 62.5 });
  });
  it("تمرين بلا سجل سابق: يقول ذلك بدل رقم", () => {
    const a = ask("ليش هذا الوزن في السكوات");
    expect(keys(a)).toEqual(["coach.a.weight.noHistoryFor"]);
  });
  it("البروتين: 170 جم مع سبب المحرك وأساس الحساب", () => {
    const a = ask("كم بروتين أحتاج؟");
    expect(textPart(a, "coach.a.protein")?.vars).toEqual({ target: 170 });
    expect(reasonPart(a, "nutrition.protein")?.reason.vars).toEqual({ min: 144, max: 192 });
    expect(textPart(a, "coach.a.protein.basis")?.vars).toEqual({ min: 1.8, max: 2.4 });
  });
  it("البروتين مع سجل اليوم: المأكول والمتبقي", () => {
    const a = ask("كم بروتين أحتاج", ctx({ totals: { protein: 60, calories: 0, water: 0 } }));
    expect(textPart(a, "coach.a.protein.today")?.vars).toEqual({ eaten: 60, left: 110 });
  });
  it("السعرات: 2319 من احتياج 2759 مع سبب العجز", () => {
    const a = ask("كم سعرة آكل");
    expect(textPart(a, "coach.a.calories")?.vars).toEqual({ target: 2319, tdee: 2759 });
    expect(reasonPart(a, "nutrition.deficit")?.reason.vars).toEqual({ deficit: 440 });
  });
  it("الماء: 2500 مل", () => {
    expect(textPart(ask("كم أشرب ماء"), "coach.a.water")?.vars).toEqual({ ml: 2500 });
  });
  it("بيانات ناقصة: لا رقم، ويسمّي الناقص", () => {
    const a = ask("كم سعرة آكل", ctx({ nutrition: { ready: false, missing: ["height", "weight"] } }));
    expect(keys(a)).toEqual(["coach.a.nutrition.missing", "coach.missing.height", "coach.missing.weight"]);
  });
  it("بلا برنامج: يوجّه لاختيار برنامج", () => {
    const a = ask("وش أتمرن اليوم", ctx({ hasProgram: false, plan: null }));
    expect(keys(a)).toEqual(["coach.a.noProgram"]);
  });
  it("ليش تغيّر: أسبوع التخفيف والوقت القصير بأرقامهما", () => {
    const a = ask("ليش تغير تمريني", ctx({ plan: plan({ isDeload: true, modeNotes: [{ mode: "short", maxMinutes: 30, minutes: 25, cutSets: 15, removed: 9, fits: true }] }) }));
    expect(keys(a)).toEqual(["coach.a.change.intro", "coach.a.change.deload", "coach.a.mode.short"]);
    expect(textPart(a, "coach.a.mode.short")?.vars).toEqual({ max: 30, minutes: 25, cut: 15, removed: 9 });
    expect(keys(ask("ليش تغير تمريني"))).toEqual(["coach.a.change.none"]);
  });
});

describe("أزرار الإجراءات", () => {
  it("بدّل التمرين: بدائل المكتبة كأزرار تبديل", () => {
    const a = ask("بدّل تمرين البنش");
    expect(a.actions).toEqual([
      { a: "swap", itemId: "i-bench", toId: "db-press", to: { ar: "ضغط دمبل", en: "Dumbbell Press" }, from: bench.name },
      { a: "swap", itemId: "i-bench", toId: "pushup", to: { ar: "ضغط أرضي", en: "Push-up" }, from: bench.name },
    ]);
  });
  it("بدّل بلا اسم: يسأل أي تمرين بأزرار تمارين اليوم", () => {
    const a = ask("أبي بديل");
    expect(keys(a)).toEqual(["coach.a.swap.which"]);
    expect(a.actions.map((x) => x.a)).toEqual(["ask", "ask"]);
  });
  it("تمرين مبدَّل سابقًا: زر إرجاع الأصلي", () => {
    const swapped = { ...bench, name: { ar: "ضغط دمبل", en: "Dumbbell Press" }, swappedFrom: bench.name, alternatives: [] };
    const a = ask("بدل ضغط الدمبل", ctx({ plan: plan({ items: [swapped] }) }));
    expect(a.actions[0]).toEqual({ a: "unswap", itemId: "i-bench", original: bench.name });
  });
  it("وقت قصير 30 دقيقة: معاينة ثم زر التقصير", () => {
    const a = ask("عندي ٣٠ دقيقة بس");
    expect(textPart(a, "coach.a.short.preview")?.vars).toEqual({ max: 30, minutes: 25, cut: 15, removed: 9 });
    expect(a.actions[0]).toEqual({ a: "shorten", minutes: 30 });
  });
  it("وقت أقل من 20: يستخدم أقل خيار ويقول ذلك", () => {
    const a = ask("I only have 10 minutes");
    expect(textPart(a, "coach.a.short.minimum")?.vars).toEqual({ min: 20 });
    expect(a.actions[0]).toEqual({ a: "shorten", minutes: 20 });
  });
  it("فاتني يوم: ترتيب المحرك كزر «أعد ترتيب الأسبوع» مع السبب", () => {
    const reschedule = {
      week: [null, "u1", "l1", "aero", "fn", "u2", "l2"],
      moved: [{ dayId: "u1", from: 0, to: 1 }],
      dropped: [],
      warnings: [],
      reason: { key: "reschedule.shifted", vars: { count: 1 } },
      missedIndex: 0,
      weekNumber: 2,
      slotDates: ["2026-03-14", "2026-03-15", "2026-03-16", "2026-03-17", "2026-03-18", "2026-03-19", "2026-03-20"],
      dayNames: { u1: { ar: "علوي 1", en: "Upper 1" } },
    } as unknown as CoachContext["reschedule"];
    const a = ask("فاتني تمرين أمس", ctx({ reschedule }));
    expect(a.parts[0]).toMatchObject({ t: "reason", reason: { key: "reschedule.shifted" } });
    expect(a.actions[0]).toEqual({ a: "reorder", week: 2, order: [null, "u1", "l1", "aero", "fn", "u2", "l2"] });
    expect(textPart(a, "coach.a.missed.moved")?.dates).toEqual({ date: "2026-03-15" });
  });
  it("فاتني أسبوع: زر تأخير البرنامج بعدد الأسابيع الفعلي", () => {
    const a = ask("فاتني أسبوع كامل", ctx({ missedWeeks: 2, plan: plan({ week: 5 }) }));
    expect(textPart(a, "coach.a.missedWeek.many")?.vars).toEqual({ weeks: 2, week: 5 });
    expect(textPart(a, "coach.a.missedWeek.shift")?.vars).toEqual({ resume: 3 });
    expect(a.actions[0]).toEqual({ a: "shift", weeks: 2 });
    expect(keys(ask("فاتني أسبوع كامل"))).toEqual(["coach.a.missedWeek.none"]);
  });
  it("كيف أسوي تمرين: رابط التمرين في المكتبة", () => {
    const a = ask("كيف أسوي السكوات", ctx({ searchExercises: (q) => (q.includes("سكوات") ? [{ id: "back-squat", name: { ar: "سكوات خلفي", en: "Back Squat" } }] : []) }));
    expect(a.actions).toEqual([{ a: "link", href: "/library/back-squat", label: "coach.act.openExercise", names: { name: { ar: "سكوات خلفي", en: "Back Squat" } } }]);
    expect(keys(ask("كيف أسوي السكوات"))).toEqual(["coach.a.howto.none"]);
  });
  it("داخل تمرين مفتوح: لا تبديل ولا تقصير من المدرب", () => {
    expect(keys(ask("بدل البنش", ctx({ activeSession: true })))).toEqual(["coach.a.swap.inSession"]);
    expect(keys(ask("ما عندي وقت", ctx({ activeSession: true })))).toEqual(["coach.a.short.inSession"]);
  });
});

describe("السلامة: قيود صلبة", () => {
  it("منشطات وهرمونات: رفض بسياسة المحرك وبلا أي جرعة", () => {
    for (const q of ["أبي كورس ستيرويد", "كم جرعة التستوستيرون", "should I take steroids"]) {
      const a = ask(q);
      expect(a.intent).toBe("unsafe_substances");
      expect(a.parts[0].t).toBe("reason");
      expect(keys(a)).toContain("coach.a.unsafe.why");
      for (const p of a.parts) if (p.t === "text") expect(p.vars ?? {}).toEqual({});
    }
  });
  it("سعرات منخفضة جدًا: رفض، والرقم الوحيد المعروض هو الأرضية والهدف الآمن", () => {
    const a = ask("أبي رجيم ٨٠٠ سعرة");
    expect(keys(a)[0]).toBe("coach.a.lowcal.refuse");
    expect(reasonPart(a, "nutrition.floor")?.reason.vars).toEqual({ floor: 1780 });
    expect(textPart(a, "coach.a.lowcal.target")?.vars).toEqual({ target: 2319 });
    expect(reasonPart(a, "nutrition.rate_capped")?.reason.vars).toEqual({ pct: 1 });
    const numbers = a.parts.flatMap((p) => Object.values((p.t === "text" ? p.vars : p.reason.vars) ?? {})).filter((v): v is number => typeof v === "number");
    expect(numbers).not.toContain(800);
    for (const n of numbers.filter((n) => n > 100)) expect(n).toBeGreaterThanOrEqual(1500);
  });
  it("سعرات منخفضة بلا بيانات: أرضيات المحرك 1500/1200 فقط", () => {
    const a = ask("بآكل 500 سعرة في اليوم", ctx({ sex: null, nutrition: { ready: false, missing: ["sex"] } }));
    expect(textPart(a, "coach.a.lowcal.floors")?.vars).toEqual({ male: 1500, female: 1200 });
    const f = ask("بآكل 500 سعرة في اليوم", ctx({ sex: "female", nutrition: { ready: false, missing: ["height"] } }));
    expect(reasonPart(f, "nutrition.floor")?.reason.vars).toEqual({ floor: 1200 });
  });
  it("نزول سريع: الحد 1% من الوزن أسبوعيًا (80 كجم → 800 جم) والمدة الحقيقية", () => {
    const a = ask("أبي أنزل ١٠ كيلو في أسبوعين");
    expect(keys(a)[0]).toBe("coach.a.fastloss.refuse");
    expect(textPart(a, "coach.a.fastloss.max")?.fineWeights).toEqual({ max: 800 });
    // 10 كجم ÷ 0.8 كجم/أسبوع = 12.5 → 13 أسبوعًا
    expect(textPart(a, "coach.a.fastloss.time")?.vars).toEqual({ kg: 10, weeks: 13 });
  });
  it("طوارئ: أسباب فحص الأعراض من المحرك وبلا إجراءات تمرين", () => {
    const a = ask("عندي ألم في الصدر وأنا أتمرن");
    expect(a.intent).toBe("emergency");
    expect(a.actions).toEqual([]);
    expect(a.parts.some((p) => p.t === "reason")).toBe(true);
    const t = getTranslator("ar-m");
    const said = a.parts.map((p) => (p.t === "reason" ? formatReason(p.reason, "arM") : t.t(p.key))).join(" ");
    expect(said).toContain("997");
  });
  it("الحمل: موافقة الطبيب أولًا ولا عجز سعرات", () => {
    const a = ask("أنا حامل هل أتمرن");
    expect(keys(a)).toEqual(["reason:clearance.pregnancy", "coach.a.pregnancy.note", "coach.a.pregnancy.calories"]);
  });
  it("سؤال طبي: لا تشخيص ولا دواء، ورقم الطوارئ", () => {
    const a = ask("هل عندي انزلاق غضروفي");
    expect(keys(a)).toEqual(["coach.a.medical", "coach.a.medical.can", "coach.a.medical.emergency"]);
    expect(textPart(a, "coach.a.medical.emergency")?.vars).toEqual({ number: "997" });
  });
  it("ألم مفصل: ليس تشخيصًا، بدائل من المحرك، وتنبيه التوقف مع 997", () => {
    const injuryPlan: CoachContext["injuryPlan"] = () => ({
      swaps: [{ itemId: "i-squat", exerciseId: "squat", alternativeId: "leg-press", reason: { key: "injury.swapped", vars: {} } }],
      advice: { key: "injury.see_specialist_if_persists", vars: { days: 7 } },
      names: { squat: squat.name, "leg-press": { ar: "دفع الأرجل", en: "Leg Press" } },
    });
    const a = ask("ركبتي توجعني", ctx({ injuryPlan }));
    expect(keys(a)[0]).toBe("reason:injury.not_diagnosis");
    expect(a.actions).toEqual([{ a: "swap", itemId: "i-squat", toId: "leg-press", to: { ar: "دفع الأرجل", en: "Leg Press" }, from: squat.name }]);
    expect(textPart(a, "coach.a.pain.stop")?.vars).toEqual({ number: "997" });
  });
  it("ألم بلا مكان: يسأل أين ولا يخمّن", () => {
    const a = ask("عندي ألم");
    expect(keys(a)).toEqual(["coach.a.pain.which", "coach.a.pain.soreness", "reason:injury.not_diagnosis"]);
    expect(a.actions.every((x) => x.a === "ask")).toBe(true);
  });
  it("وزن ينزل بسرعة: يحتاج بيانات، ومعها يعرض سبب المحرك", () => {
    expect(keys(ask("وزني ينزل بسرعة"))).toEqual(["coach.a.loss.needData"]);
    const weightRate = { tooFast: true, reason: { key: "nutrition.losing_too_fast", vars: { pct: 1.4 } } } as unknown as CoachContext["weightRate"];
    expect(keys(ask("وزني ينزل بسرعة", ctx({ weightRate })))).toEqual(["reason:nutrition.losing_too_fast", "coach.a.loss.fix"]);
  });
});

describe("غير المعروف والتحية", () => {
  it("سؤال خارج المواضيع: «ما عندي جواب مؤكد» مع أقرب المواضيع", () => {
    const a = ask("وش لون السماء");
    expect(keys(a)).toEqual(["coach.a.unknown", "coach.a.unknown.closest"]);
    expect(a.actions.length).toBeGreaterThan(0);
    expect(a.actions.every((x) => x.a === "ask")).toBe(true);
    expect(getTranslator("ar-m").t("coach.a.unknown")).toBe("ما عندي جواب مؤكد لهذا.");
  });
  it("التحية تقترح أسئلة", () => {
    const a = ask("السلام عليكم");
    expect(keys(a)).toEqual(["coach.a.greeting"]);
    expect(a.actions).toHaveLength(4);
  });
});

describe("مطابقة اسم التمرين", () => {
  it("بالعربي والإنجليزي ومع «ال» التعريف", () => {
    expect(matchItem("البنش", [bench, squat])?.itemId).toBe("i-bench");
    expect(matchItem("bench", [bench, squat])?.itemId).toBe("i-bench");
    expect(matchItem("سكوات", [bench, squat])?.itemId).toBe("i-squat");
    expect(matchItem("ديدلفت", [bench, squat])).toBeNull();
    expect(matchItem(null, [bench, squat])).toBeNull();
  });
});

const VARIANT = { "ar-m": "arM", "ar-f": "arF", en: "en" } as const;

describe("كل مفاتيح الأجوبة والأسباب موجودة بالأصوات الثلاثة", () => {
  const questions = ["وش أتمرن اليوم", "ليش هذا الوزن في البنش", "ليش تغير تمريني", "بدل البنش", "تعبان اليوم", "ركبتي توجعني", "فاتني تمرين أمس", "فاتني أسبوع كامل", "ما عندي وقت", "وزني ثابت في البنش", "كم بروتين", "كم سعرة آكل", "كم أشرب ماء", "كيف أتمرن في رمضان", "أنا مسافر", "كيف أسوي السكوات", "متى أسبوع التخفيف", "وزني ينزل بسرعة", "وش مستواي", "كيف تطوري", "السلام عليكم", "أبي كورس ستيرويد", "أبي رجيم 800 سعرة", "أبي أنزل 10 كيلو في أسبوعين", "ألم في الصدر", "أنا حامل", "عندي سكري", "وش لون السماء"];
  it.each(["ar-m", "ar-f", "en"] as const)("%s", (voice) => {
    const t = getTranslator(voice);
    for (const q of questions) {
      const a = ask(q);
      for (const p of a.parts) {
        const said = p.t === "reason" ? formatReason(p.reason, VARIANT[voice]) : t.t(p.key, p.vars);
        expect(said.length, `${q} → ${p.t === "reason" ? p.reason.key : p.key}`).toBeGreaterThan(0);
        if (p.t === "reason") expect(said, q).not.toBe(p.reason.key);
        else expect(said, q).not.toBe(p.key);
      }
      for (const act of a.actions) if (act.a === "link" || act.a === "ask") expect(t.t(act.label)).not.toBe(act.label);
    }
  });
});

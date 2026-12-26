/**
 * أسئلة البداية: ترتيب الشاشات، فحص المدخلات، قواعد السلامة، الترشيح، تكييف البرنامج، و«ابنِ لي برنامج».
 * كل الأرقام هنا محسوبة يدويًا في التعليقات.
 */
import { describe, expect, it } from "vitest";
import type { Program } from "@/lib/domain/types";
import { stressesJoints } from "@/lib/engine";
import { loadExerciseIndex } from "@/lib/exercises";
import {
  adaptProgram,
  baseId,
  buildCoachProgram,
  canStartProgram,
  clearanceOf,
  COACH_PROGRAM_ID,
  contextOf,
  effectiveLevel,
  emptyProfile,
  firstMissingRequired,
  fitOf,
  isMinor,
  nextStep,
  ONBOARDING_EXTRA_KEY,
  personalizeProgram,
  prevStep,
  rankPrograms,
  readProfile,
  recommendPrograms,
  resumeStep,
  stepsFor,
  validateAge,
  validateHeightCm,
  validateWeightG,
  type OnboardingProfile,
} from "@/lib/onboarding";
import { getBuiltinPrograms, getProgram, OWNER_PROGRAM_ID, resolveDay } from "@/lib/programs";
import { EXERCISE_FACTS, FACT_LIST } from "@/lib/programs/builtin";

const YEAR = 2026;
const programs = getBuiltinPrograms();

function profile(patch: Partial<OnboardingProfile>): OnboardingProfile {
  return { ...emptyProfile(), sex: "male", goal: "general", experience: "beginner", daysPerWeek: 3, sessionMinutes: 60, place: "gym", injuries: [], ...patch };
}
const exerciseIds = (p: Program) => p.days.flatMap((d) => d.blocks.flatMap((b) => b.items.map((i) => i.exerciseId)));
const top = (p: OnboardingProfile) => recommendPrograms(programs, p, YEAR).map((f) => f.program.id);

describe("الملف والشاشات", () => {
  it("يقرأ المحفوظ بتسامح: القيم الغريبة تُهمل ولا ترمي", () => {
    expect(readProfile(undefined)).toBeNull();
    expect(readProfile({})).toBeNull();
    const read = readProfile(
      { [ONBOARDING_EXTRA_KEY]: { status: "done", step: "nope", sex: "female", name: "x".repeat(80), birthYear: "1990", heightCm: 500, weightG: 70_000, goal: "win", daysPerWeek: 9, place: "home_dumbbell", homeExtras: ["band", "sled"], injuries: ["knee", "tail"], doctorCleared: "yes" } },
      null,
    );
    expect(read).toMatchObject({ status: "done", step: "sex", sex: "female", birthYear: null, heightCm: null, weightG: 70_000, goal: null, daysPerWeek: null, place: "home_dumbbell", homeExtras: ["band"], injuries: ["knee"], doctorCleared: false });
    expect(read?.name).toHaveLength(40);
    // الجنس من الإعدادات إن لم يُحفظ في الملف.
    expect(readProfile({ [ONBOARDING_EXTRA_KEY]: { status: "draft" } }, "female")?.sex).toBe("female");
  });

  it("الشاشات: المعدات لمن اختار البيت بدمبل، وسؤال الحمل للنساء فقط", () => {
    expect(stepsFor({ sex: "male", place: "gym" })).toEqual(["sex", "name", "age", "height", "weight", "goal", "experience", "days", "minutes", "place", "injuries", "result"]);
    expect(stepsFor({ sex: "female", place: "home_dumbbell" })).toEqual(["sex", "name", "age", "height", "weight", "goal", "experience", "days", "minutes", "place", "equipment", "injuries", "health", "result"]);
    expect(stepsFor({ sex: null, place: null })[0]).toBe("sex");
    expect(nextStep({ sex: "male", place: "gym" }, "place")).toBe("injuries");
    expect(nextStep({ sex: "male", place: "home_dumbbell" }, "place")).toBe("equipment");
    expect(nextStep({ sex: "female", place: "gym" }, "injuries")).toBe("health");
    expect(nextStep({ sex: "male", place: "gym" }, "injuries")).toBe("result");
    expect(prevStep({ sex: "male", place: "gym" }, "injuries")).toBe("place");
    expect(prevStep({ sex: "male", place: "gym" }, "sex")).toBeNull();
    // شاشة خرجت من المسار بعد تغيير الإجابة: ننتقل لأقرب شاشة صالحة.
    expect(nextStep({ sex: "male", place: "gym" }, "equipment")).toBe("injuries");
    expect(prevStep({ sex: "male", place: "gym" }, "health")).toBe("injuries");
  });

  it("الإكمال: نرجع لأول سؤال مطلوب ناقص قبل الشاشة المحفوظة", () => {
    expect(firstMissingRequired(emptyProfile())).toBe("sex");
    expect(firstMissingRequired(profile({}))).toBeNull();
    expect(resumeStep(profile({ step: "minutes" }))).toBe("minutes");
    expect(resumeStep(profile({ step: "result", goal: null }))).toBe("goal");
    // رجل محفوظ عنده شاشة الحمل (غيّر الجنس): تُتخطى.
    expect(resumeStep(profile({ step: "health" }))).toBe("result");
  });

  it("فحص المدخلات بأرقام يدوية", () => {
    // عمر 25 في 2026 ← مواليد 2001.
    expect(validateAge(25, YEAR)).toEqual({ ok: true, value: 2001 });
    expect(validateAge(13, YEAR)).toEqual({ ok: true, value: 2013 });
    expect(validateAge(12, YEAR)).toEqual({ ok: false, error: "too_low" });
    expect(validateAge(91, YEAR)).toEqual({ ok: false, error: "too_high" });
    expect(validateAge(null, YEAR)).toEqual({ ok: false, error: "invalid" });
    expect(validateHeightCm(172.4)).toEqual({ ok: true, value: 172 });
    expect(validateHeightCm(119)).toEqual({ ok: false, error: "too_low" });
    expect(validateHeightCm(231)).toEqual({ ok: false, error: "too_high" });
    // 72.5 كجم = 72500 جم؛ 29.9 كجم مرفوض؛ 300 كجم مقبول و300.1 مرفوض.
    expect(validateWeightG(72_500)).toEqual({ ok: true, value: 72_500 });
    expect(validateWeightG(29_900)).toEqual({ ok: false, error: "too_low" });
    expect(validateWeightG(300_000)).toEqual({ ok: true, value: 300_000 });
    expect(validateWeightG(300_100)).toEqual({ ok: false, error: "too_high" });
  });
});

describe("السلامة", () => {
  it("تحت 18: مبتدئ دائمًا، ولا يُرشَّح له إلا برامج المبتدئ", () => {
    // مواليد 2009 في 2026 = 17 سنة؛ مواليد 2008 = 18.
    expect(isMinor({ birthYear: 2009 }, YEAR)).toBe(true);
    expect(isMinor({ birthYear: 2008 }, YEAR)).toBe(false);
    expect(isMinor({ birthYear: null }, YEAR)).toBe(false);
    const teen = profile({ birthYear: 2010, experience: "advanced", goal: "muscle", daysPerWeek: 6 });
    expect(effectiveLevel(teen, YEAR)).toBe("beginner");
    const fits = rankPrograms(programs, teen, YEAR).filter((f) => f.fits);
    expect(fits.length).toBeGreaterThan(0);
    for (const f of fits) expect(f.program.level).toBe("beginner");
    expect(fitOf(getProgram("matn-m-ppl-6")!, teen, YEAR).misfits).toContain("level");
  });

  it("«مو متأكد» وبلا إجابة = مبتدئ؛ المُعلن يبقى كما هو للبالغ", () => {
    expect(effectiveLevel({ experience: "unsure", birthYear: 1995 }, YEAR)).toBe("beginner");
    expect(effectiveLevel({ experience: null, birthYear: null }, YEAR)).toBe("beginner");
    expect(effectiveLevel({ experience: "intermediate", birthYear: 1995 }, YEAR)).toBe("intermediate");
    expect(effectiveLevel({ experience: "advanced", birthYear: null }, YEAR)).toBe("advanced");
  });

  it("الحمل وما بعد الولادة: لا برنامج قبل موافقة الطبيب، وبعدها بمستوى مبتدئ", () => {
    for (const womensHealth of ["pregnant", "postpartum"] as const) {
      const p = profile({ sex: "female", womensHealth, experience: "advanced" });
      const blocked = clearanceOf(p);
      expect(blocked.canBuildProgram).toBe(false);
      expect(blocked.requiresDoctorClearance).toBe(true);
      expect(blocked.reason.key).toBe(womensHealth === "pregnant" ? "clearance.pregnancy" : "clearance.postpartum");
      expect(canStartProgram(p)).toBe(false);
      const cleared = { ...p, doctorCleared: true };
      expect(canStartProgram(cleared)).toBe(true);
      expect(clearanceOf(cleared).reason.key).toBe("clearance.cleared");
      expect(effectiveLevel(cleared, YEAR)).toBe("beginner");
      for (const f of recommendPrograms(programs, cleared, YEAR)) expect(f.program.level).toBe("beginner");
    }
    expect(canStartProgram(profile({ sex: "female", womensHealth: "none" }))).toBe(true);
    expect(canStartProgram(profile({ sex: "female", womensHealth: "skip" }))).toBe(true);
    expect(canStartProgram(null)).toBe(true);
    // إجابة قديمة عند من غيّر الجنس إلى رجل لا تمنعه.
    expect(canStartProgram(profile({ sex: "male", womensHealth: "pregnant" }))).toBe(true);
  });
});

describe("الترشيح", () => {
  it("رجل: كل ملف يأخذ برنامجه", () => {
    expect(top(profile({}))[0]).toBe("matn-m-full-3");
    expect(top(profile({ experience: "intermediate", goal: "muscle", daysPerWeek: 4, sessionMinutes: 75 }))[0]).toBe("matn-m-upper-lower-4");
    expect(top(profile({ experience: "intermediate", goal: "muscle", daysPerWeek: 6, sessionMinutes: 75 }))[0]).toBe("matn-m-ppl-6");
    expect(top(profile({ experience: "intermediate", goal: "muscle", daysPerWeek: 5, sessionMinutes: 75 }))[0]).toBe("matn-m-ppl-6");
    expect(top(profile({ place: "home_dumbbell", daysPerWeek: 4 }))[0]).toBe("matn-m-home-db-4");
    expect(top(profile({ place: "home_bodyweight" }))).toEqual(["matn-m-home-bw-3"]);
  });

  it("امرأة: كل ملف يأخذ برنامجه", () => {
    const woman = (patch: Partial<OnboardingProfile>) => profile({ sex: "female", womensHealth: "none", ...patch });
    expect(top(woman({}))[0]).toBe("matn-f-full-3");
    expect(top(woman({ goal: "fat_loss", daysPerWeek: 4 }))[0]).toBe("matn-f-tone-4");
    expect(top(woman({ experience: "intermediate", goal: "muscle", daysPerWeek: 4, sessionMinutes: 75 }))[0]).toBe("matn-f-glutes-4");
    expect(top(woman({ place: "home_dumbbell", homeExtras: ["band"] }))[0]).toBe("matn-f-home-db-4");
    // بلا مطاط: البرنامج يبقى مناسبًا لأن تمارين المطاط لها بدائل بالدمبل ووزن الجسم.
    expect(top(woman({ place: "home_dumbbell" }))[0]).toBe("matn-f-home-db-4");
    expect(top(woman({ place: "home_bodyweight" }))).toEqual(["matn-f-home-bw-3"]);
  });

  it("المناسب دائمًا: نفس الجنس، نفس المكان، ومعدات كافية، ولا شيء فوق المستوى", () => {
    for (const sex of ["male", "female"] as const) {
      for (const place of ["gym", "home_dumbbell", "home_bodyweight"] as const) {
        for (const experience of ["beginner", "intermediate"] as const) {
          const p = profile({ sex, place, experience });
          const ctx = contextOf(p);
          for (const f of rankPrograms(programs, p, YEAR).filter((x) => x.fits)) {
            expect(f.program.place).toBe(ctx.place);
            expect(["any", sex]).toContain(f.program.audience);
            if (experience === "beginner") expect(f.program.level).toBe("beginner");
            if (ctx.place === "home") {
              const adapted = personalizeProgram(f.program, p).program;
              for (const id of exerciseIds(adapted)) {
                for (const q of EXERCISE_FACTS[id].equipment) expect(["bodyweight", ...ctx.equipment], `${f.program.id}: ${id}`).toContain(q);
              }
            }
          }
        }
      }
    }
  });

  it("برنامج المالك يبقى مناسبًا لمتمرن نادٍ متوسط، ولا يُعرض لمن في البيت أو للمبتدئ", () => {
    const owner = getProgram(OWNER_PROGRAM_ID)!;
    expect(fitOf(owner, profile({ experience: "intermediate", goal: "lean", daysPerWeek: 6 }), YEAR).fits).toBe(true);
    expect(fitOf(owner, profile({ sex: "female", womensHealth: "none", experience: "advanced", goal: "lean", daysPerWeek: 6 }), YEAR).fits).toBe(true);
    expect(fitOf(owner, profile({ experience: "beginner" }), YEAR).misfits).toEqual(["level"]);
    expect(fitOf(owner, profile({ experience: "intermediate", place: "home_bodyweight" }), YEAR).misfits).toContain("equipment");
  });

  it("الأسباب تذكر الهدف والأيام والمعدات عند التطابق", () => {
    const fit = fitOf(getProgram("matn-m-upper-lower-4")!, profile({ experience: "intermediate", goal: "muscle", daysPerWeek: 4, sessionMinutes: 90 }), YEAR);
    expect(fit.reasons).toEqual(["goal", "place", "audience", "level", "days", "minutes"]);
    // 3 مكان + 1 جمهور + 2 مستوى + 3 هدف + 2.5 أيام + 1 وقت = 12.5
    expect(fit.score).toBe(12.5);
    expect(fit.days).toBe(4);
    // من عنده 5 أيام في برنامج 5-6: ينفذ 5.
    expect(fitOf(getProgram("matn-m-ppl-6")!, profile({ experience: "intermediate", daysPerWeek: 5 }), YEAR).days).toBe(5);
  });
});

describe("تكييف البرنامج", () => {
  const fullBody = getProgram("matn-m-full-3")!;

  it("بلا إصابات في النادي: البرنامج نفسه بمعرّفه", () => {
    const r = adaptProgram(fullBody, { place: "gym", equipment: [], injuries: [] }, FACT_LIST);
    expect(r.changed).toBe(false);
    expect(r.program).toBe(fullBody);
    expect(personalizeProgram(fullBody, profile({})).program).toBe(fullBody);
    expect(personalizeProgram(fullBody, null).program).toBe(fullBody);
  });

  it("إصابة ركبة: لا يبقى تمرين يحمّل الركبة، والتبديلات مسجّلة، والنسخة بمعرّف مختلف", () => {
    const r = adaptProgram(fullBody, { place: "gym", equipment: [], injuries: ["knee"] }, FACT_LIST);
    expect(r.changed).toBe(true);
    expect(r.program.id).toBe("matn-m-full-3.custom");
    expect(baseId(r.program.id)).toBe("matn-m-full-3");
    expect(getProgram(r.program.id)).toBeUndefined();
    expect(r.swaps.length).toBeGreaterThan(0);
    expect(r.swaps.every((s) => s.why === "injury")).toBe(true);
    for (const id of exerciseIds(r.program)) expect(stressesJoints(EXERCISE_FACTS[id], ["knee"]), id).toBe(false);
    for (const item of r.program.days.flatMap((d) => d.blocks.flatMap((b) => b.items))) {
      for (const alt of item.alternativeIds) expect(stressesJoints(EXERCISE_FACTS[alt], ["knee"]), alt).toBe(false);
      expect(item.name).toEqual(EXERCISE_FACTS[item.exerciseId].name);
      expect(item.primaryMuscles).toEqual(EXERCISE_FACTS[item.exerciseId].primary);
    }
    // دفع الأرجل يحمّل الركبة: إما بُدّل أو حُذف، ولا يبقى باسمه.
    expect(exerciseIds(r.program)).not.toContain("leg-press");
    expect(r.swaps.find((s) => s.from.en === "Leg Press")).toBeDefined();
    // الأصل لم يتغير.
    expect(exerciseIds(fullBody)).toContain("leg-press");
    expect(r.emptyDayIds).toEqual([]);
    for (const day of r.program.days) for (let w = 1; w <= r.program.weeks; w++) expect(resolveDay(r.program, day.id, w)).not.toBeNull();
  });

  it("بيت بدمبل بلا مطاط: تمارين المطاط تتبدل ببدائلها", () => {
    const women = getProgram("matn-f-home-db-4")!;
    expect(exerciseIds(women)).toContain("band-pull-apart");
    const p = profile({ sex: "female", womensHealth: "none", place: "home_dumbbell", homeExtras: [] });
    const r = personalizeProgram(women, p, { includeOptional: true });
    expect(r.swaps.map((s) => s.why)).toEqual(["equipment", "equipment"]);
    expect(r.swaps.every((s) => s.to !== null)).toBe(true);
    for (const id of exerciseIds(r.program)) expect(EXERCISE_FACTS[id].equipment, id).not.toContain("band");
    // ومع المطاط لا تبديل.
    expect(personalizeProgram(women, { ...p, homeExtras: ["band"] }, { includeOptional: true }).program).toBe(women);
  });

  it("الأيام الاختيارية وصيغة الخطاب", () => {
    const ppl = getProgram("matn-m-ppl-6")!;
    const five = personalizeProgram(ppl, profile({ experience: "intermediate", daysPerWeek: 5 }));
    expect(five.droppedDayIds).toEqual(["f"]);
    expect(five.program.days.map((d) => d.id)).toEqual(["a", "b", "c", "d", "e"]);
    expect(five.program.defaultWeek).toEqual(["a", "b", "c", "d", "e", null, null]);
    expect(five.program.daysPerWeek).toBe(5);
    expect(five.program.id).toBe("matn-m-ppl-6.custom");
    expect(personalizeProgram(ppl, profile({ experience: "intermediate", daysPerWeek: 6 })).program).toBe(ppl);
    // امرأة تختار برنامج الرجال: نسخة بالمؤنث.
    const forHer = personalizeProgram(fullBody, profile({ sex: "female", womensHealth: "none" })).program;
    expect(forHer.id).toBe("matn-m-full-3.custom");
    expect(forHer.days[0].coachNote?.ar).toContain("لا تستعجلين");
    expect(fullBody.days[0].coachNote?.ar).toContain("لا تستعجل.");
    // برنامج المالك لا يُلمس حتى مع إصابات.
    const owner = getProgram(OWNER_PROGRAM_ID)!;
    expect(personalizeProgram(owner, profile({ sex: "female", injuries: ["knee"] })).program).toBe(owner);
  });
});

describe("ابنِ لي برنامج (محرك المدرب)", () => {
  it("يبني برنامجًا من الإجابات: بأسماء التمارين، ويبدأ من يوم المستخدم، وبمعدات المكان", async () => {
    const exercises = await loadExerciseIndex();
    const byId = new Map(exercises.map((e) => [e.id, e]));
    const built = buildCoachProgram(profile({ place: "home_bodyweight", daysPerWeek: 3, injuries: ["knee"] }), exercises, YEAR);
    expect(built.ok).toBe(true);
    if (!built.ok) return;
    expect(built.program.id).toBe(COACH_PROGRAM_ID);
    expect(built.program.source).toBe("coach");
    expect(getProgram(built.program.id)).toBeUndefined();
    expect(built.program.defaultWeekBase).toBe("start");
    expect(built.program.defaultWeek[0]).not.toBeNull();
    expect(built.program.days).toHaveLength(3);
    expect(built.warnings.map((w) => w.key)).toContain("builder.injury_note");
    for (const item of built.program.days.flatMap((d) => d.blocks.flatMap((b) => b.items))) {
      const ex = byId.get(item.exerciseId)!;
      expect(item.name).toEqual(ex.name);
      expect(item.primaryMuscles).toEqual(ex.primary);
      expect(ex.equipment.every((q) => q === "bodyweight"), item.exerciseId).toBe(true);
      expect(ex.places).toContain("home");
      expect(stressesJoints(ex, ["knee"]), item.exerciseId).toBe(false);
      expect(ex.level).toBe("beginner");
    }
    for (const day of built.program.days) for (let w = 1; w <= built.program.weeks; w++) expect(resolveDay(built.program, day.id, w)).not.toBeNull();
  });

  it("حامل بلا موافقة الطبيب: المحرك يرفض البناء بسبب واضح، ومع الموافقة يبني بمستوى مبتدئ", async () => {
    const exercises = await loadExerciseIndex();
    const pregnant = profile({ sex: "female", womensHealth: "pregnant", experience: "advanced" });
    const blocked = buildCoachProgram(pregnant, exercises, YEAR);
    expect(blocked).toEqual({ ok: false, reason: { key: "clearance.pregnancy" } });
    const cleared = buildCoachProgram({ ...pregnant, doctorCleared: true }, exercises, YEAR);
    expect(cleared.ok).toBe(true);
    if (cleared.ok) {
      expect(cleared.program.level).toBe("beginner");
      expect(cleared.warnings.map((w) => w.key)).toContain("clearance.cleared");
    }
    expect(buildCoachProgram(emptyProfile(), exercises, YEAR)).toEqual({ ok: false, reason: null });
  });
});

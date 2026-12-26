/**
 * الأجزاء المقروءة آليًا من مراحل برنامج المالك.
 * نص المراحل في الملف حر، فكُتبت هذه القواعد يدويًا من النص، وكل قاعدة تحمل «دليلها»:
 * مسار في الملف الخام + جملة يجب أن تكون موجودة فيه حرفيًا. إذا تغيّر النص يفشل المحوّل
 * بدل أن تبقى قاعدة قديمة تعمل بصمت. ما سكت عنه النص وأُخذ من المرحلة السابقة مكتوب في inherited
 * ومشروح في OWNER_INTERPRETATIONS.
 */
import type { PhaseRules, ProgramInterpretation } from "@/lib/domain/types";

/** معرّفات البلوكات التي تذكرها المراحل بالاسم. */
export const OWNER_BLOCKS = {
  /** «الدائرة»: يوم اللياقة الوظيفية. */
  circuit: "fn.circuit",
  /** «الحمل»: حمل المزارع في علوي (أ). */
  carry: "u1.iv.farmer-s-carry",
  /** «التزلج»: فترات جهاز التزلج في سفلي (أ). */
  ski: "l1.iv.skierg-intervals",
  /** «الدراجة»: فترات الدراجة الهوائية في علوي (ب). */
  bike: "u2.iv.air-bike-intervals",
  /** فترات التجديف في علوي (أ): لا تذكرها المراحل بالاسم. */
  row: "u1.iv.row-intervals",
  /** الانطلاقات القصيرة في اليوم الهوائي. */
  strides: "aero.iv.strides",
} as const;

export const OWNER_AEROBIC_ITEM_ID = "aero.run-walk-progression";
export const OWNER_AEROBIC_NOTE_PATH = "days[2].groups[1].noteAr";

export interface RuleEvidence {
  /** مسار داخل الملف الخام، مثل phases[0].itemsAr[1]. */
  path: string;
  /** جملة يجب أن يحتويها النص في ذلك المسار. */
  includes: string;
}

export interface OwnerPhaseSpec {
  deload: boolean;
  /** فهارس بنود التغذية داخل itemsAr. */
  nutritionItems: number[];
  rules: PhaseRules;
  evidence: RuleEvidence[];
}

const B = OWNER_BLOCKS;
const p = (phase: number, item: number, includes: string): RuleEvidence => ({
  path: `phases[${phase}].itemsAr[${item}]`,
  includes,
});
const aeroNote = (includes: string): RuleEvidence => ({ path: OWNER_AEROBIC_NOTE_PATH, includes });

/** بترتيب المراحل في الملف (6 مراحل). */
export const OWNER_PHASE_SPECS: readonly OwnerPhaseSpec[] = [
  {
    // الأسابيع 1 إلى 4 — التأسيس
    deload: false,
    nutritionItems: [2],
    rules: {
      rir: [
        { weekFrom: 1, weekTo: 2, min: 3, max: 3 },
        { weekFrom: 3, weekTo: 4, min: 2, max: 2 },
      ],
      rounds: { [B.circuit]: 3, [B.carry]: 3, [B.ski]: 4, [B.bike]: 4 },
      effort: { [B.circuit]: { rpe: 7 } },
      stepsPerDay: { min: 7000, max: 8000 },
      aerobic: [
        { weekFrom: 1, weekTo: 4, itemId: OWNER_AEROBIC_ITEM_ID, prescription: { mode: "incline_walk", minutes: { min: 30, max: 30 } } },
      ],
      tests: [{ test: "fitness", week: 1, when: "any" }],
    },
    evidence: [
      p(0, 0, "3 تكرارات احتياطية أول أسبوعين، ثم 2"),
      p(0, 1, "الدائرة 3 جولات بجهد 7 من 10"),
      p(0, 1, "الحمل 3 جولات، التزلج 4، الدراجة 4"),
      p(0, 3, "7 إلى 8 آلاف خطوة"),
      p(0, 4, "مشي بميلان 30 دقيقة"),
      p(0, 5, "الأسبوع الأول: سوّ اختبار اللياقة"),
      aeroNote("الأسابيع 1 إلى 4: مشي بميلان 30 دقيقة"),
    ],
  },
  {
    // الأسابيع 5 إلى 7 — التصعيد
    deload: false,
    nutritionItems: [2],
    rules: {
      rir: [{ weekFrom: 5, weekTo: 7, min: 1, max: 2 }],
      lastIsolationSetNearFailure: true,
      rounds: { [B.circuit]: 4, [B.carry]: 4, [B.ski]: 6, [B.bike]: 5 },
      stepsPerDay: { min: 8000, max: 10000 },
      aerobic: [
        {
          weekFrom: 5,
          weekTo: 7,
          itemId: OWNER_AEROBIC_ITEM_ID,
          prescription: { mode: "run_walk", runSec: 120, walkSec: 60, repeats: { min: 8, max: 10 } },
        },
      ],
      barbellOptionAllowed: true,
    },
    evidence: [
      p(1, 0, "1 إلى 2 تكرار احتياطي"),
      p(1, 0, "آخر مجموعة عزل قريبة من الفشل"),
      p(1, 1, "الدائرة 4 جولات. الحمل 4، التزلج 6، الدراجة 5"),
      p(1, 3, "بدّل التمارين المعلّمة بالبار"),
      p(1, 4, "جري دقيقتين ومشي دقيقة، 8 إلى 10 مرات"),
      p(1, 5, "8 إلى 10 آلاف خطوة"),
      aeroNote("الأسابيع 5 إلى 8: جري دقيقتين ومشي دقيقة، 8 إلى 10 مرات"),
    ],
  },
  {
    // الأسبوع 8 — تخفيف
    deload: true,
    nutritionItems: [2],
    rules: {
      halveSets: true,
      noFailure: true,
      // «الدائرة جولتين» صريحة. «والباقي نص»: نصف أرقام المرحلة السابقة (4، 6، 5) ونصف فترات التجديف (4).
      rounds: { [B.circuit]: 2, [B.carry]: 2, [B.ski]: 3, [B.bike]: 3, [B.row]: 2 },
      effort: { [B.circuit]: { light: true } },
      aerobic: [
        {
          weekFrom: 8,
          weekTo: 8,
          itemId: OWNER_AEROBIC_ITEM_ID,
          prescription: { mode: "run_walk", runSec: 120, walkSec: 60, repeats: { min: 8, max: 10 } },
        },
      ],
      tests: [{ test: "fitness", week: 8, when: "end_of_week" }],
      barbellOptionAllowed: true,
      inherited: ["barbellOptionAllowed"],
    },
    evidence: [
      p(2, 0, "نص عدد المجموعات"),
      p(2, 0, "بدون فشل"),
      p(2, 1, "الدائرة جولتين بجهد خفيف، والباقي نص"),
      p(2, 3, "آخر الأسبوع: أعد اختبار اللياقة"),
      aeroNote("الأسابيع 5 إلى 8: جري دقيقتين ومشي دقيقة، 8 إلى 10 مرات"),
    ],
  },
  {
    // الأسابيع 9 إلى 12 — التنشيف
    deload: false,
    nutritionItems: [2],
    rules: {
      rir: [{ weekFrom: 9, weekTo: 12, min: 1, max: 2 }],
      rounds: { [B.circuit]: 5, [B.carry]: 4, [B.ski]: 8, [B.bike]: 6 },
      roundsAlternative: { [B.circuit]: 4 },
      stepsPerDay: { min: 10000, max: 10000 },
      aerobic: [
        { weekFrom: 9, weekTo: 12, itemId: OWNER_AEROBIC_ITEM_ID, prescription: { mode: "continuous_run", minutes: { min: 20, max: 25 } } },
      ],
      barbellOptionAllowed: true,
      inherited: ["rir", `rounds.${B.carry}`, "barbellOptionAllowed"],
    },
    evidence: [
      p(3, 1, "الدائرة 5 جولات أو نفس العدد بوزن أثقل"),
      p(3, 1, "التزلج 8، الدراجة 6"),
      p(3, 3, "10 آلاف خطوة"),
      p(3, 4, "جري متواصل 20 إلى 25 دقيقة + انطلاقات قصيرة"),
      aeroNote("الأسابيع 9 إلى 12: جري متواصل 20 إلى 25 دقيقة"),
    ],
  },
  {
    // الأسابيع 13 إلى 15 — التحديد
    deload: false,
    nutritionItems: [2],
    rules: {
      rir: [{ weekFrom: 13, weekTo: 15, min: 1, max: 2 }],
      rounds: { [B.circuit]: 5, [B.carry]: 4, [B.ski]: 8, [B.bike]: 6 },
      focusTimeBlockIds: [B.circuit],
      stepsPerDay: { min: 10000, max: 12000 },
      aerobic: [
        { weekFrom: 13, weekTo: 15, itemId: OWNER_AEROBIC_ITEM_ID, prescription: { mode: "continuous_run", minutes: { min: 30, max: 30 } } },
      ],
      barbellOptionAllowed: true,
      inherited: ["rir", `rounds.${B.circuit}`, `rounds.${B.carry}`, `rounds.${B.ski}`, `rounds.${B.bike}`, "barbellOptionAllowed"],
    },
    evidence: [
      p(4, 1, "حاول تنزّل وقت الدائرة، مو تزيد عدد الجولات"),
      p(4, 3, "10 إلى 12 ألف خطوة"),
      p(4, 4, "جري 30 دقيقة متواصل"),
      aeroNote("الأسابيع 13 إلى 16: جري 30 دقيقة"),
    ],
  },
  {
    // الأسبوع 16 — تقييم («أسبوع تخفيف» بلا تفاصيل: طبّقنا قواعد الأسبوع 8 على أرقام المرحلة السابقة)
    deload: true,
    nutritionItems: [3, 4],
    rules: {
      halveSets: true,
      noFailure: true,
      rounds: { [B.circuit]: 2, [B.carry]: 2, [B.ski]: 4, [B.bike]: 3, [B.row]: 2, [B.strides]: 3 },
      aerobic: [
        { weekFrom: 16, weekTo: 16, itemId: OWNER_AEROBIC_ITEM_ID, prescription: { mode: "continuous_run", minutes: { min: 30, max: 30 } } },
      ],
      tests: [
        { test: "fitness", week: 16, when: "end_of_week" },
        { test: "run_3k", week: 16, when: "any" },
      ],
      barbellOptionAllowed: true,
      inherited: ["halveSets", "noFailure", "rounds", "barbellOptionAllowed"],
    },
    evidence: [
      p(5, 0, "أسبوع تخفيف، وآخره اختبار اللياقة النهائي"),
      p(5, 1, "اجرِ 3 كم وسجّل وقتك"),
      aeroNote("الأسابيع 13 إلى 16: جري 30 دقيقة"),
    ],
  },
];

/** خيار البار: المفتاح في الملف barbellOptionFromWeek5. */
export const OWNER_BARBELL_FROM_WEEK = 5;
/** «من الأسبوع 9 فقط» في جملة الانطلاقات. */
export const OWNER_STRIDES = { itemId: "aero.strides", fromWeek: 9, evidence: { path: "days[2].groups[1].exercises[1].cueAr", includes: "من الأسبوع 9 فقط" } } as const;

/** أنواع التمارين التي يُطبَّق عليها RIR («الأوزان»). */
export const OWNER_RIR_KINDS = ["strength", "hypertrophy", "isolation", "shoulder_health"] as const;

const t = (id: string, sourceAr: string | null, ar: string, en: string, needsConfirmation: boolean): ProgramInterpretation => ({
  id,
  sourceAr,
  text: { ar, en },
  needsConfirmation,
});

/** «كيف فسّرنا برنامجك»: كل موضع لم يكن النص فيه صريحًا وماذا اخترنا. */
export const OWNER_INTERPRETATIONS: readonly ProgramInterpretation[] = [
  t(
    "conditioning-rounds-source",
    "عدد الجولات حسب المرحلة",
    "جدول التمارين يكتب للدائرة 5 جولات وللتزلج 6 وللدراجة 6 وللحمل 4، ونص المراحل يكتب أرقامًا مختلفة لكل مرحلة. اعتمدنا أرقام المرحلة: الدائرة 3 ثم 4 ثم 2 ثم 5، الحمل 3 ثم 4، التزلج 4 ثم 6 ثم 8، الدراجة 4 ثم 5 ثم 6.",
    "The exercise table lists 5 circuit rounds, 6 SkiErg, 6 bike and 4 carry rounds, while the phase text gives different numbers per phase. We follow the phase numbers: circuit 3, 4, 2, 5; carry 3, 4; SkiErg 4, 6, 8; bike 4, 5, 6.",
    true,
  ),
  t(
    "carry-is-upper-a",
    "الحمل 3 جولات",
    "«الحمل» في نص المراحل = حمل المزارع في يوم علوي (أ). حمل المزارع داخل الدائرة يتبع عدد جولات الدائرة.",
    "\"Carry\" in the phase text means the farmer's carry on Upper A. The farmer's carry inside the circuit follows the circuit's rounds.",
    true,
  ),
  t(
    "row-intervals-rounds",
    null,
    "فترات التجديف في علوي (أ) لا تذكرها المراحل، فتبقى 4 جولات كما في الجدول، وتصير 2 في أسبوعي التخفيف.",
    "The rowing intervals on Upper A are not mentioned in the phases, so they stay at 4 rounds as in the table, and 2 in the deload weeks.",
    true,
  ),
  t(
    "week8-rest-halved",
    "اللياقة: الدائرة جولتين بجهد خفيف، والباقي نص.",
    "«والباقي نص» = نصف أرقام الأسابيع 5 إلى 7: الحمل 2، التزلج 3، الدراجة 3 (نصف 5 مقرّب لأعلى)، فترات التجديف 2. اليوم الهوائي لا يُنصَّف لأن جدوله مكتوب للأسابيع 5 إلى 8.",
    "\"The rest halved\" = half of the weeks 5–7 numbers: carry 2, SkiErg 3, bike 3 (half of 5 rounded up), rowing intervals 2. The aerobic day is not halved because its table explicitly covers weeks 5–8.",
    true,
  ),
  t(
    "halve-sets-rounding",
    "نص عدد المجموعات",
    "النصف يُقرَّب لأعلى ولا ينزل عن مجموعة: 4 تصير 2، 3 تصير 2، 2 تصير 1. يشمل كل بند يُعدّ بالمجموعات (ومنها البطن والثبات). الإحماء والتهدئة والمشي (مرة واحدة) كما هي.",
    "Halves round up and never go below one set: 4 becomes 2, 3 becomes 2, 2 becomes 1. This applies to every item counted in sets (abs and stability included). Warm-up, cool-down and single walks stay as they are.",
    true,
  ),
  t(
    "deload-no-rir-number",
    "نص عدد المجموعات، نفس الأوزان تقريبًا، بدون فشل.",
    "أسبوع التخفيف لا يذكر رقم تكرارات احتياطية، فلا نعرض رقمًا؛ نعرض «بدون فشل» فقط. الأوزان تبقى كما هي (لا نخفضها 10% كما يفعل التخفيف العام في التطبيق).",
    "The deload week gives no reps-in-reserve number, so we show none; only \"no failure\". Loads stay the same (we do not cut them by 10% as the app's generic deload does).",
    false,
  ),
  t(
    "rir-which-exercises",
    "الأوزان: 3 تكرارات احتياطية أول أسبوعين، ثم 2.",
    "التكرارات الاحتياطية تُطبَّق على تمارين القوة والتضخيم والعزل وصحة الكتف. تمارين البطن والثبات واللياقة بلا رقم.",
    "Reps in reserve apply to strength, hypertrophy, isolation and shoulder-health exercises. Abs, stability and conditioning items get no number.",
    true,
  ),
  t(
    "rir-range-low-bound",
    "الأوزان: 1 إلى 2 تكرار احتياطي، وآخر مجموعة عزل قريبة من الفشل.",
    "المدى «1 إلى 2» يُعرض كمدى، والمدرب يعتبر المجموعة ضمن الهدف إذا بقي تكرار واحد على الأقل. تنبيه «قريبة من الفشل» يظهر على آخر مجموعة في تمارين العزل فقط.",
    "The \"1 to 2\" range is shown as a range, and the coach treats a set as on target when at least one rep is left. The \"close to failure\" hint appears on the last set of isolation exercises only.",
    false,
  ),
  t(
    "rir-weeks-9-15",
    "الأوزان: حافظ على الثقيل. هو اللي يحمي عضلك.",
    "الأسابيع 9 إلى 15 لا تذكر رقم تكرارات احتياطية، فأبقينا 1 إلى 2 كما في الأسابيع 5 إلى 7.",
    "Weeks 9–15 give no reps-in-reserve number, so we kept 1–2 as in weeks 5–7.",
    true,
  ),
  t(
    "weeks-9-12-circuit",
    "اللياقة: الدائرة 5 جولات أو نفس العدد بوزن أثقل. التزلج 8، الدراجة 6.",
    "الافتراضي 5 جولات، والخيار الثاني (4 جولات بوزن أثقل) معروض كبديل. الحمل غير مذكور فيبقى 4.",
    "The default is 5 rounds, with the second option (4 rounds, heavier) shown as an alternative. The carry is not mentioned and stays at 4.",
    true,
  ),
  t(
    "weeks-13-15-rounds",
    "اللياقة: حاول تنزّل وقت الدائرة، مو تزيد عدد الجولات.",
    "الأسابيع 13 إلى 15 تبقى على أرقام المرحلة السابقة: الدائرة 5، الحمل 4، التزلج 8، الدراجة 6، والهدف تنزيل وقت الدائرة.",
    "Weeks 13–15 keep the previous phase's numbers: circuit 5, carry 4, SkiErg 8, bike 6, and the goal is a faster circuit time.",
    true,
  ),
  t(
    "week16-deload",
    "أسبوع تخفيف، وآخره اختبار اللياقة النهائي.",
    "الأسبوع 16 «أسبوع تخفيف» بلا تفاصيل، فطبّقنا قواعد الأسبوع 8: نصف المجموعات، بدون فشل، الدائرة جولتين، ونصف الباقي من أرقام الأسابيع 13 إلى 15 (الحمل 2، التزلج 4، الدراجة 3، فترات التجديف 2، الانطلاقات 3). الجري 30 دقيقة كما في جدول اليوم الهوائي.",
    "Week 16 is called a deload week without details, so we applied the week 8 rules: half the sets, no failure, 2 circuit rounds, and half of the weeks 13–15 numbers for the rest (carry 2, SkiErg 4, bike 3, rowing intervals 2, strides 3). The run stays 30 minutes as in the aerobic day table.",
    true,
  ),
  t(
    "strides-weeks",
    "من الأسبوع 9 فقط: بعد الجري، 20 ثانية بسرعة قوية مريحة (مو أقصى سرعة)، ثم مشي دقيقة.",
    "الانطلاقات القصيرة تختفي من اليوم الهوائي قبل الأسبوع 9، وتبقى من الأسبوع 9 إلى آخر البرنامج (النص يذكرها صراحة في الأسابيع 9 إلى 12 فقط).",
    "Strides are hidden from the aerobic day before week 9, and stay from week 9 to the end of the program (the text mentions them explicitly only for weeks 9–12).",
    true,
  ),
  t(
    "run-walk-total",
    "جري دقيقتين ومشي دقيقة، 8 إلى 10 مرات.",
    "المدة الكلية محسوبة من النص: 8 إلى 10 مرات × 3 دقائق = 24 إلى 30 دقيقة.",
    "Total time is computed from the text: 8–10 repeats × 3 minutes = 24–30 minutes.",
    false,
  ),
  t(
    "barbell-option",
    "الأوزان الحرة: إذا أداؤك نظيف، بدّل التمارين المعلّمة بالبار.",
    "خيار البار يظهر من الأسبوع 5 إلى آخر البرنامج، اختياري، ولا يُطبَّق تلقائيًا أبدًا. التمرين الأصلي يبقى الافتراضي.",
    "The barbell option appears from week 5 to the end of the program, is optional, and is never applied automatically. The original exercise stays the default.",
    true,
  ),
  t(
    "rest-range",
    "2-3 د",
    "الراحة المكتوبة كمدى (مثل 2-3 د، وراحة الدائرة 2 إلى 3 دقائق): المؤقت ينبّه عند الحد الأدنى، والمدى كاملًا معروض.",
    "Rest written as a range (such as 2–3 min, and the circuit's 2 to 3 minutes): the timer alerts at the lower bound and the full range is shown.",
    false,
  ),
  t(
    "superset-rest",
    "سوبر ست مع التمرين اللي بعده",
    "التمرين الذي عليه ملاحظة السوبر ست يُدمج مع الذي بعده: مجموعة من الأول ثم مجموعة من الثاني ثم الراحة المكتوبة (60 ث).",
    "An exercise with the superset note is paired with the next one: one set of the first, one set of the second, then the written rest (60 s).",
    false,
  ),
  t(
    "week-order",
    null,
    "الملف لا يحدد أيام الأسبوع. الافتراضي: الأيام الستة بترتيب الملف في ستة أيام متتالية من يوم البداية الذي تختاره، واليوم السابع راحة. تقدر تغيّر الترتيب.",
    "The file does not name weekdays. Default: the six days in file order on six consecutive days from your chosen start day, with the seventh day off. You can change the order.",
    true,
  ),
  t(
    "steps-deload-weeks",
    null,
    "الأسبوعان 8 و16 لا يذكران هدف خطوات، فلا نعرض هدفًا فيهما.",
    "Weeks 8 and 16 give no step target, so none is shown for them.",
    false,
  ),
  t(
    "tests-timing",
    "الأسبوع الأول: سوّ اختبار اللياقة وسجّله.",
    "اختبار اللياقة: في أي يوم من الأسبوع 1، وآخر الأسبوع 8، وآخر الأسبوع 16. جري 3 كم بالوقت في الأسبوع 16.",
    "Fitness test: any day of week 1, end of week 8, and end of week 16. The timed 3 km run is in week 16.",
    false,
  ),
  t(
    "app-metadata",
    null,
    "الملف لا يحمل عنوانًا ولا هدفًا ولا مستوى. وضعنا: العنوان «برنامجي: 16 أسبوع»، الهدف تنشيف مع لياقة، المستوى متوسط، المكان النادي.",
    "The file has no title, goal or level. We set: title \"My program: 16 weeks\", goal lean with conditioning, level intermediate, place gym.",
    true,
  ),
];

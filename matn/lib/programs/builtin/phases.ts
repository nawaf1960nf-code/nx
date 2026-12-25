/**
 * مخططا المراحل للبرامج الجاهزة. الأرقام تُطبَّق في lib/engine/phases:
 * rirTarget يغلب RIR البند، وأسبوع التخفيف ينصّف المجموعات (تقريب لأعلى) وينزّل الوزن 10% ولا يقل RIR عن 4.
 */
import type { PhaseSpec } from "./spec";
import { nt, tx } from "./text";

const DELOAD_POINTS = [
  nt("نص عدد المجموعات تقريبًا لكل تمرين.", "About half the sets on every exercise."),
  nt("الوزن أخف بحوالي 10% من آخر أسبوع.", "Loads about 10% lighter than last week."),
  tx("وقّف وباقي عندك 4 تكرارات أو أكثر. الهدف راحة، مو رقم جديد.", "وقّفي وباقي عندكِ 4 تكرارات أو أكثر. الهدف راحة، مو رقم جديد.", "Stop with 4 or more reps in reserve. The goal is recovery, not a new record."),
];

/** 8 أسابيع للمبتدئ: تأسيس ← بناء ← تخفيف. */
export const BEGINNER_8: readonly PhaseSpec[] = [
  {
    id: "foundation",
    name: nt("تأسيس", "Foundation"),
    weeks: [1, 2],
    intent: tx("تعلّم الحركة واختر أوزان البداية.", "تعلّمي الحركة واختاري أوزان البداية.", "Learn the movements and find your starting weights."),
    rir: 4,
    points: [
      tx("اختر وزنًا تكمل به كل التكرارات وباقي عندك 4 تكرارات.", "اختاري وزنًا تكملين به كل التكرارات وباقي عندكِ 4 تكرارات.", "Pick a weight that lets you finish every rep with 4 left in reserve."),
      tx("ثبّت نفس الوزن أسبوعين وركّز على الأداء النظيف.", "ثبّتي نفس الوزن أسبوعين وركّزي على الأداء النظيف.", "Keep the same weight for two weeks and focus on clean technique."),
    ],
  },
  {
    id: "build",
    name: nt("بناء", "Build"),
    weeks: [3, 7],
    intent: nt("تدرج مزدوج: التكرارات أولًا ثم الوزن.", "Double progression: reps first, then load."),
    rir: 3,
    points: [
      tx("إذا وصلت أعلى المدى في كل المجموعات، زد أصغر وزن ممكن المرة الجاية.", "إذا وصلتِ أعلى المدى في كل المجموعات، زيدي أصغر وزن ممكن المرة الجاية.", "When you reach the top of the range on every set, add the smallest possible weight next time."),
      tx("وقّف وباقي عندك 3 تكرارات. لا تروح للفشل.", "وقّفي وباقي عندكِ 3 تكرارات. لا تروحين للفشل.", "Stop with 3 reps in reserve. Do not train to failure."),
    ],
  },
  {
    id: "deload",
    name: nt("تخفيف", "Deload"),
    weeks: [8, 8],
    intent: nt("أسبوع خفيف للاستشفاء قبل الدورة التالية.", "A light week to recover before the next cycle."),
    deload: true,
    points: DELOAD_POINTS,
  },
];

/** 12 أسبوعًا للمتوسط: تأسيس ← بناء ← تخفيف ← ضغط ← تخفيف. */
export const INTERMEDIATE_12: readonly PhaseSpec[] = [
  {
    id: "foundation",
    name: nt("تأسيس", "Foundation"),
    weeks: [1, 2],
    intent: tx("ثبّت الأداء وحدّد أوزانك.", "ثبّتي الأداء وحدّدي أوزانكِ.", "Groove the movements and set your weights."),
    rir: 3,
    points: [
      tx("وقّف وباقي عندك 3 تكرارات في كل مجموعة.", "وقّفي وباقي عندكِ 3 تكرارات في كل مجموعة.", "Stop with 3 reps in reserve on every set."),
      tx("سجّل كل مجموعة؛ أرقام هذين الأسبوعين هي نقطة بدايتك.", "سجّلي كل مجموعة؛ أرقام هذين الأسبوعين هي نقطة بدايتكِ.", "Log every set; these two weeks are your baseline."),
    ],
  },
  {
    id: "build",
    name: nt("بناء", "Build"),
    weeks: [3, 6],
    intent: nt("تدرج مزدوج: التكرارات أولًا ثم الوزن.", "Double progression: reps first, then load."),
    rir: 2,
    points: [
      tx("إذا وصلت أعلى المدى في كل المجموعات، زد أصغر وزن ممكن.", "إذا وصلتِ أعلى المدى في كل المجموعات، زيدي أصغر وزن ممكن.", "When you reach the top of the range on every set, add the smallest possible weight."),
      tx("وقّف وباقي عندك تكراران.", "وقّفي وباقي عندكِ تكراران.", "Stop with 2 reps in reserve."),
    ],
  },
  {
    id: "deload-1",
    name: nt("تخفيف", "Deload"),
    weeks: [7, 7],
    intent: nt("أسبوع خفيف في نص البرنامج.", "A light week in the middle of the program."),
    deload: true,
    points: DELOAD_POINTS,
  },
  {
    id: "push",
    name: nt("ضغط", "Push"),
    weeks: [8, 11],
    intent: nt("أقرب للحد مع أداء نظيف.", "Closer to your limit with clean reps."),
    rir: 1,
    points: [
      tx("وقّف وباقي عندك تكرار واحد. إذا خرب الأداء، المجموعة انتهت.", "وقّفي وباقي عندكِ تكرار واحد. إذا خرب الأداء، المجموعة انتهت.", "Stop with 1 rep in reserve. If technique breaks, the set is over."),
      tx("كمّل نفس التدرج: تكرارات ثم وزن.", "كمّلي نفس التدرج: تكرارات ثم وزن.", "Keep the same progression: reps, then load."),
    ],
  },
  {
    id: "deload-2",
    name: nt("تخفيف", "Deload"),
    weeks: [12, 12],
    intent: nt("أسبوع خفيف قبل إعادة البرنامج أو تغييره.", "A light week before repeating or changing the program."),
    deload: true,
    points: DELOAD_POINTS,
  },
];

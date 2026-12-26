/** برامج النساء الجاهزة. نفس مدى التكرارات والتدرج في برامج الرجال: الهدف يقود البرنامج لا الجنس. */
import { ACCESSORY, CIRCUIT, CONDITIONING, CORE, MAIN, WEEK_3, WEEK_3_PLUS_1, WEEK_4 } from "./groups";
import { BEGINNER_8, INTERMEDIATE_12 } from "./phases";
import { hold, reps, type ProgramSpec } from "./spec";
import { nt, tx } from "./text";
import { BASE_TIPS, TIP_FAT_LOSS, TIP_NOT_REVIEWED, TIP_OPTIONAL_DAY, TIP_PAIN, TIP_PROGRESSION, TIP_PROGRESSION_BODYWEIGHT, TIP_REST_DAYS, TIP_WARMUP } from "./tips";

const FULL_BODY_3: ProgramSpec = {
  id: "matn-f-full-3",
  version: 1,
  title: nt("جسم كامل للمبتدئة: 3 أيام", "Beginner full body: 3 days"),
  summary: tx(
    "ثلاث جلسات في النادي تمرّن فيها الجسم كله، بأجهزة سهلة التعلّم.",
    "ثلاث جلسات في النادي تمرّنين فيها الجسم كله، بأجهزة سهلة التعلّم.",
    "Three gym sessions that train the whole body on machines that are easy to learn.",
  ),
  audience: "female",
  goal: "general",
  level: "beginner",
  place: "gym",
  equipment: [],
  phases: BEGINNER_8,
  week: WEEK_3,
  tips: BASE_TIPS,
  days: [
    {
      key: "a",
      name: nt("جسم كامل أ", "Full body A"),
      short: nt("كامل أ", "Full A"),
      minutes: [50, 60],
      heavy: ["legs", "push"],
      intro: nt("دفع أرجل، سحب أمامي، ضغط صدر، ثم هيب ثرست ومساعدات.", "Leg press, pulldown, chest press, then hip thrust and accessories."),
      coach: tx("أول أسبوعين: وزن خفيف وأداء نظيف. لا تستعجل.", "أول أسبوعين: وزن خفيف وأداء نظيف. لا تستعجلين.", "First two weeks: light weight and clean technique. No rush."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("leg-press", 3, [8, 12], 120, ["hack-squat-machine", "smith-machine-squat", "dumbbell-goblet-squat"], "hypertrophy", { warmup: true }),
            reps("lat-pulldown", 3, [8, 12], 120, ["assisted-pull-up-machine", "close-grip-front-lat-pulldown"], "hypertrophy", { warmup: true }),
            reps("chest-press-machine", 3, [8, 12], 120, ["dumbbell-bench-press", "smith-machine-bench-press", "knee-push-up"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("hip-thrust-machine-or-smith", 2, [10, 12], 90, ["butt-lift-bridge", "pull-through"], "hypertrophy"),
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["cable-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("cable-triceps-pushdown-rope", 3, [10, 15], 60, ["triceps-pushdown", "overhead-cable-extension"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 2, [8, 10], 45, ["reverse-crunch", "knee-plank"], "core", { perSide: "side" })] },
      ],
    },
    {
      key: "b",
      name: nt("جسم كامل ب", "Full body B"),
      short: nt("كامل ب", "Full B"),
      minutes: [50, 60],
      heavy: ["legs", "push", "back"],
      intro: nt("سكوات الكأس، تجديف، ضغط أكتاف، ثم خلفية وذراع.", "Goblet squat, rows, shoulder press, then hamstrings and arms."),
      coach: tx("في السكوات: الكعب على الأرض وصدرك مرفوع. العمق قبل الوزن.", "في السكوات: الكعب على الأرض وصدركِ مرفوع. العمق قبل الوزن.", "On squats: heels down and chest up. Depth before weight."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-goblet-squat", 3, [8, 12], 120, ["leg-press", "smith-machine-squat", "bodyweight-squat"], "hypertrophy", { warmup: true }),
            reps("seated-cable-row", 3, [8, 12], 120, ["machine-seated-row", "chest-supported-row-machine"], "hypertrophy", { warmup: true }),
            reps("shoulder-press-machine", 3, [8, 12], 120, ["seated-dumbbell-press", "smith-machine-overhead-shoulder-press"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("seated-leg-curl", 3, [10, 15], 75, ["lying-leg-curl"], "isolation"),
            reps("thigh-abductor", 2, [12, 15], 60, ["cable-hip-abduction", "fire-hydrant"], "isolation"),
            reps("dumbbell-bicep-curl", 3, [10, 15], 60, ["cable-curl", "preacher-curl-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("cable-crunch", 2, [10, 15], 45, ["ab-crunch-machine", "crunches"], "core")] },
      ],
    },
    {
      key: "c",
      name: nt("جسم كامل ج", "Full body C"),
      short: nt("كامل ج", "Full C"),
      minutes: [50, 60],
      heavy: ["legs", "push", "back"],
      intro: nt("سكوات بالسميث، تجديف بسند، ضغط مائل، ثم خلفية ومقعدة وكتف خلفي.", "Smith squat, supported rows, incline press, then hamstrings, glutes and rear delts."),
      coach: tx("هذا آخر يوم في الأسبوع: إذا كل التكرارات سهلة، زد الوزن الأسبوع الجاي.", "هذا آخر يوم في الأسبوع: إذا كل التكرارات سهلة، زيدي الوزن الأسبوع الجاي.", "Last day of the week: if every rep felt easy, add weight next week."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("smith-machine-squat", 3, [8, 12], 120, ["leg-press", "dumbbell-goblet-squat"], "hypertrophy", { warmup: true }),
            reps("chest-supported-row-machine", 3, [8, 12], 120, ["one-arm-dumbbell-row", "seated-cable-row"], "hypertrophy", { warmup: true }),
            reps("incline-chest-press-machine", 3, [8, 12], 120, ["incline-dumbbell-press", "incline-smith-press"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("lying-leg-curl", 3, [10, 15], 75, ["seated-leg-curl"], "isolation"),
            reps("glute-kickback-machine", 2, [12, 15], 60, ["glute-kickback", "pull-through"], "isolation"),
            reps("reverse-pec-deck", 3, [12, 15], 60, ["face-pull", "cable-rear-delt-fly"], "isolation"),
            reps("standing-calf-raise-machine", 2, [10, 15], 60, ["seated-calf-raise", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("reverse-crunch", 2, [10, 15], 45, ["crunches", "dead-bug"], "core")] },
      ],
    },
  ],
};

const GLUTES_4: ProgramSpec = {
  id: "matn-f-glutes-4",
  version: 1,
  title: nt("تركيز مقعدة وأرجل: 4 أيام", "Glutes & legs focus: 4 days"),
  summary: tx(
    "يومان للمقعدة والأرجل ويومان للجزء العلوي حتى يبقى الجسم متوازنًا.",
    "يومان للمقعدة والأرجل ويومان للجزء العلوي حتى يبقى الجسم متوازنًا.",
    "Two glute and leg days and two upper-body days so the body stays balanced.",
  ),
  audience: "female",
  goal: "glutes",
  level: "intermediate",
  place: "gym",
  equipment: [],
  phases: INTERMEDIATE_12,
  week: WEEK_4,
  tips: BASE_TIPS,
  days: [
    {
      key: "a",
      name: nt("مقعدة وخلفية", "Glutes & hamstrings"),
      short: nt("مقعدة", "Glutes"),
      minutes: [60, 70],
      heavy: ["legs", "back"],
      intro: nt("هيب ثرست بالبار وديدلفت روماني، ثم خلفية ومقعدة وفتح.", "Barbell hip thrust and Romanian deadlift, then curls, kickbacks and abduction."),
      coach: tx("الهيب ثرست: ثانية ثبات فوق في كل تكرار. إذا حسّيت بأسفل ظهرك أكثر من المقعدة، نزّل الأضلاع وخفف الوزن.", "الهيب ثرست: ثانية ثبات فوق في كل تكرار. إذا حسّيتي بأسفل ظهركِ أكثر من المقعدة، نزّلي الأضلاع وخففي الوزن.", "Hip thrust: hold the top for a second on every rep. If you feel your lower back more than your glutes, bring the ribs down and go lighter."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("barbell-hip-thrust", 4, [8, 12], 120, ["hip-thrust-machine-or-smith", "barbell-glute-bridge"], "hypertrophy", { warmup: true }),
            reps("romanian-deadlift", 3, [8, 10], 150, ["smith-machine-romanian-deadlift", "stiff-legged-dumbbell-deadlift"], "strength", { warmup: true }),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("lying-leg-curl", 3, [10, 15], 75, ["seated-leg-curl"], "isolation"),
            reps("glute-kickback-machine", 2, [12, 15], 60, ["one-legged-cable-kickback", "glute-kickback"], "isolation", { perSide: "leg" }),
            reps("thigh-abductor", 3, [15, 20], 60, ["cable-hip-abduction", "monster-walk"], "isolation"),
            reps("seated-calf-raise", 3, [12, 15], 60, ["standing-calf-raise-machine", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("cable-crunch", 4, [10, 15], 60, ["ab-crunch-machine", "reverse-crunch"], "core")] },
      ],
    },
    {
      key: "b",
      name: nt("علوي أ", "Upper A"),
      short: nt("علوي أ", "Upper A"),
      minutes: [55, 65],
      heavy: ["push", "back"],
      intro: nt("سحب أمامي، بنش بالدمبل، تجديف، ضغط أكتاف، ثم كتف جانبي وذراع.", "Pulldowns, dumbbell bench, rows, shoulder press, then side delts and arms."),
      coach: tx("الجزء العلوي يشد القوام ويقوّي الظهر. لا تخفف وزنه عن اللي تقدر عليه.", "الجزء العلوي يشد القوام ويقوّي الظهر. لا تخففين وزنه عن اللي تقدرين عليه.", "Upper-body work builds posture and a strong back. Do not go lighter than you are capable of."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("lat-pulldown", 3, [8, 12], 120, ["assisted-pull-up-machine", "close-grip-front-lat-pulldown"], "hypertrophy", { warmup: true }),
            reps("dumbbell-bench-press", 4, [8, 12], 120, ["chest-press-machine", "smith-machine-bench-press"], "hypertrophy", { warmup: true }),
            reps("seated-cable-row", 3, [8, 12], 120, ["machine-seated-row", "one-arm-dumbbell-row"], "hypertrophy"),
            reps("seated-dumbbell-press", 4, [8, 12], 120, ["shoulder-press-machine", "smith-machine-overhead-shoulder-press"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("butterfly", 2, [12, 15], 60, ["cable-crossover", "dumbbell-flyes"], "isolation"),
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["cable-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("reverse-pec-deck", 2, [12, 15], 60, ["cable-rear-delt-fly", "face-pull"], "isolation"),
            reps("cable-triceps-pushdown-rope", 2, [10, 15], 60, ["triceps-pushdown", "overhead-cable-extension"], "isolation"),
            reps("dumbbell-bicep-curl", 2, [10, 15], 60, ["cable-curl", "ez-bar-curl"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "c",
      name: nt("أمامية ومقعدة", "Quads & glutes"),
      short: nt("أرجل", "Legs"),
      minutes: [60, 70],
      heavy: ["legs"],
      intro: nt("دفع أرجل، سكوات بلغاري، هيب ثرست، ثم أمامية وخلفية وسمانة.", "Leg press, Bulgarian split squat, hip thrust, then extensions, curls and calves."),
      coach: tx("السكوات البلغاري صعب في البداية: ابدأ بدون وزن لين تثبّت التوازن.", "السكوات البلغاري صعب في البداية: ابدئي بدون وزن لين تثبّتين التوازن.", "Bulgarian split squats are hard at first: start without weight until your balance is solid."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("leg-press", 3, [8, 12], 150, ["hack-squat-machine", "smith-machine-squat"], "hypertrophy", { warmup: true }),
            reps("split-squat-with-dumbbells", 3, [8, 12], 120, ["smith-single-leg-split-squat", "dumbbell-lunges"], "hypertrophy", { perSide: "leg" }),
            reps("hip-thrust-machine-or-smith", 3, [10, 15], 120, ["barbell-hip-thrust", "pull-through"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("leg-extension", 3, [12, 15], 75, ["leg-press-low-foot-placement"], "isolation"),
            reps("seated-leg-curl", 3, [10, 15], 75, ["lying-leg-curl"], "isolation"),
            reps("standing-calf-raise-machine", 4, [10, 15], 60, ["seated-calf-raise", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("captain-s-chair-leg-raise", 3, [8, 12], 60, ["reverse-crunch", "ab-crunch-machine"], "core")] },
      ],
    },
    {
      key: "d",
      name: nt("علوي ب", "Upper B"),
      short: nt("علوي ب", "Upper B"),
      minutes: [55, 65],
      heavy: ["push", "back"],
      intro: nt("تجديف بسند، ضغط مائل، عقلة بالمساعدة، ثم كتف خلفي وجانبي وذراع وبطن.", "Supported rows, incline press, assisted pull-ups, then rear and side delts, arms and abs."),
      coach: tx("جهاز العقلة المساعد: كل ما نزّلت وزن المساعدة صارت أصعب. نزّله تدريجيًا.", "جهاز العقلة المساعد: كل ما نزّلتي وزن المساعدة صارت أصعب. نزّليه تدريجيًا.", "Assisted pull-up machine: less assistance weight means harder. Reduce it gradually."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("chest-supported-row-machine", 3, [8, 12], 120, ["machine-seated-row", "one-arm-dumbbell-row"], "hypertrophy", { warmup: true }),
            reps("incline-dumbbell-press", 4, [8, 12], 120, ["incline-chest-press-machine", "incline-smith-press"], "hypertrophy", { warmup: true }),
            reps("assisted-pull-up-machine", 3, [6, 10], 120, ["close-grip-front-lat-pulldown", "lat-pulldown"], "hypertrophy"),
            reps("shoulder-press-machine", 2, [10, 12], 90, ["smith-machine-overhead-shoulder-press", "arnold-dumbbell-press"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("face-pull", 4, [12, 15], 60, ["reverse-pec-deck", "cable-rear-delt-fly"], "isolation"),
            reps("cable-lateral-raise", 3, [12, 15], 60, ["dumbbell-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("overhead-cable-extension", 2, [10, 15], 60, ["cable-triceps-pushdown-rope", "standing-dumbbell-triceps-extension"], "isolation"),
            reps("hammer-curls", 2, [10, 12], 60, ["cable-hammer-curls-rope-attachment", "dumbbell-bicep-curl"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 3, [8, 10], 45, ["reverse-crunch"], "core", { perSide: "side" })] },
      ],
    },
  ],
};

const TONE_4: ProgramSpec = {
  id: "matn-f-tone-4",
  version: 1,
  title: nt("شدّ ونزول دهون: 4 أيام", "Tone & fat loss: 4 days"),
  summary: tx(
    "أوزان للجسم كله على أربعة أيام، وكل جلسة تنتهي بلياقة قصيرة.",
    "أوزان للجسم كله على أربعة أيام، وكل جلسة تنتهي بلياقة قصيرة.",
    "Whole-body lifting across four days, each session ending with short conditioning.",
  ),
  audience: "female",
  goal: "fat_loss",
  level: "beginner",
  place: "gym",
  equipment: [],
  phases: BEGINNER_8,
  week: WEEK_4,
  tips: [TIP_WARMUP, TIP_PROGRESSION, TIP_FAT_LOSS, TIP_PAIN, TIP_REST_DAYS, TIP_NOT_REVIEWED],
  days: [
    {
      key: "a",
      name: nt("سفلي أ ومشي بميلان", "Lower A & incline walk"),
      short: nt("سفلي أ", "Lower A"),
      minutes: [55, 65],
      heavy: ["legs"],
      intro: nt("دفع أرجل وديدلفت روماني بالدمبل، ثم خلفية وفتح وبطن، ومشي بميلان.", "Leg press and dumbbell Romanian deadlift, then curls, abduction and abs, and an incline walk."),
      coach: tx("الأوزان أولًا وأنت بطاقتك، والمشي في الآخر.", "الأوزان أولًا وأنتِ بطاقتكِ، والمشي في الآخر.", "Lift first while you are fresh; walk at the end."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("leg-press", 3, [10, 15], 90, ["hack-squat-machine", "dumbbell-goblet-squat"], "hypertrophy", { warmup: true }),
            reps("stiff-legged-dumbbell-deadlift", 3, [10, 12], 90, ["smith-machine-romanian-deadlift", "pull-through"], "hypertrophy", { warmup: true }),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("seated-leg-curl", 3, [12, 15], 60, ["lying-leg-curl"], "isolation"),
            reps("thigh-abductor", 2, [15, 20], 60, ["cable-hip-abduction", "fire-hydrant"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("cable-crunch", 3, [10, 15], 45, ["ab-crunch-machine", "crunches"], "core")] },
        { name: CONDITIONING, items: [hold("incline-treadmill-walk", 1, [600, 900], 0, ["walking-treadmill", "elliptical-trainer", "bicycling-stationary"], "conditioning")] },
      ],
    },
    {
      key: "b",
      name: nt("علوي أ ودراجة", "Upper A & bike"),
      short: nt("علوي أ", "Upper A"),
      minutes: [55, 65],
      heavy: ["push", "back"],
      intro: nt("سحب أمامي، ضغط صدر، تجديف، ضغط أكتاف، ثم ذراع ودراجة.", "Pulldowns, chest press, rows, shoulder press, then arms and the bike."),
      coach: tx("الدراجة بإيقاع تقدر تتكلم معه. مو لازم تطلع منها منهك.", "الدراجة بإيقاع تقدرين تتكلمين معه. مو لازم تطلعين منها منهكة.", "Ride at a pace where you can still talk. You do not need to finish exhausted."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("lat-pulldown", 3, [10, 12], 90, ["assisted-pull-up-machine", "close-grip-front-lat-pulldown"], "hypertrophy", { warmup: true }),
            reps("chest-press-machine", 3, [10, 12], 90, ["dumbbell-bench-press", "knee-push-up"], "hypertrophy", { warmup: true }),
            reps("seated-cable-row", 3, [10, 12], 90, ["machine-seated-row", "chest-supported-row-machine"], "hypertrophy"),
            reps("shoulder-press-machine", 3, [10, 12], 90, ["seated-dumbbell-press"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("cable-triceps-pushdown-rope", 3, [12, 15], 60, ["triceps-pushdown"], "isolation"),
            reps("dumbbell-bicep-curl", 3, [12, 15], 60, ["cable-curl"], "isolation"),
          ],
        },
        { name: CONDITIONING, items: [hold("bicycling-stationary", 1, [600, 720], 0, ["elliptical-trainer", "walking-treadmill"], "conditioning")] },
      ],
    },
    {
      key: "c",
      name: nt("سفلي ب ودائرة", "Lower B & circuit"),
      short: nt("سفلي ب", "Lower B"),
      minutes: [55, 65],
      heavy: ["legs"],
      intro: nt("سكوات الكأس وهيب ثرست، ثم أمامية وسمانة وبطن، ودائرة قصيرة.", "Goblet squat and hip thrust, then extensions, calves and abs, and a short circuit."),
      coach: tx("الدائرة بإيقاع ثابت. إذا خرب أداؤك، ارتح أكثر بين الجولات.", "الدائرة بإيقاع ثابت. إذا خرب أداؤكِ، ارتاحي أكثر بين الجولات.", "Keep a steady pace in the circuit. If technique slips, rest longer between rounds."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-goblet-squat", 3, [10, 15], 90, ["leg-press", "smith-machine-squat"], "hypertrophy", { warmup: true }),
            reps("hip-thrust-machine-or-smith", 3, [10, 15], 90, ["butt-lift-bridge", "pull-through"], "hypertrophy", { warmup: true }),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("leg-extension", 3, [12, 15], 60, ["leg-press-low-foot-placement"], "isolation"),
            reps("standing-calf-raise-machine", 3, [12, 15], 60, ["seated-calf-raise"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 2, [8, 10], 45, ["reverse-crunch"], "core", { perSide: "side" })] },
        {
          name: CIRCUIT,
          type: "circuit",
          rounds: 3,
          restBetweenRounds: 90,
          items: [
            reps("dumbbell-thruster", 1, [10, 12], 0, ["bodyweight-squat"], "conditioning"),
            hold("mountain-climbers", 1, [20, 30], 0, ["high-knees"], "conditioning"),
            hold("high-knees", 1, [20, 30], 0, ["jumping-jacks"], "conditioning"),
          ],
        },
      ],
    },
    {
      key: "d",
      name: nt("علوي ب وجهاز الدرج", "Upper B & stair climber"),
      short: nt("علوي ب", "Upper B"),
      minutes: [55, 65],
      heavy: ["push", "back"],
      intro: nt("تجديف بسند، ضغط مائل، سحب ضيق، ثم كتف خلفي وجانبي وبطن، وجهاز الدرج.", "Supported rows, incline press, close-grip pulldowns, then rear and side delts and abs, and the stair climber."),
      coach: tx("إذا جهاز الدرج مشغول، امشِ على السير بميلان نفس المدة.", "إذا جهاز الدرج مشغول، امشي على السير بميلان نفس المدة.", "If the stair climber is taken, walk on an incline treadmill for the same time."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("chest-supported-row-machine", 3, [10, 12], 90, ["machine-seated-row", "one-arm-dumbbell-row"], "hypertrophy", { warmup: true }),
            reps("incline-chest-press-machine", 3, [10, 12], 90, ["incline-dumbbell-press", "incline-smith-press"], "hypertrophy", { warmup: true }),
            reps("close-grip-front-lat-pulldown", 3, [10, 12], 90, ["lat-pulldown", "assisted-pull-up-machine"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("reverse-pec-deck", 3, [12, 15], 60, ["face-pull", "cable-rear-delt-fly"], "isolation"),
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["cable-lateral-raise", "lateral-raise-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("reverse-crunch", 3, [10, 15], 45, ["crunches", "dead-bug"], "core")] },
        { name: CONDITIONING, items: [hold("stairmaster", 1, [480, 720], 0, ["incline-treadmill-walk", "elliptical-trainer"], "conditioning")] },
      ],
    },
  ],
};

const HOME_DUMBBELL: ProgramSpec = {
  id: "matn-f-home-db-4",
  version: 1,
  title: nt("البيت بالدمبل والمطاط: 3 إلى 4 أيام", "Home with dumbbells & bands: 3 to 4 days"),
  summary: tx(
    "ثلاث جلسات بدمبلين ومطاط: سفلي، علوي، وجسم كامل، ويوم رابع اختياري للياقة.",
    "ثلاث جلسات بدمبلين ومطاط: سفلي، علوي، وجسم كامل، ويوم رابع اختياري للياقة.",
    "Three sessions with dumbbells and a band: lower, upper and full body, plus an optional fourth conditioning day.",
  ),
  audience: "female",
  goal: "general",
  level: "beginner",
  place: "home",
  equipment: ["dumbbell", "band"],
  phases: BEGINNER_8,
  week: WEEK_3_PLUS_1,
  tips: [TIP_WARMUP, TIP_PROGRESSION, TIP_PAIN, TIP_REST_DAYS, TIP_OPTIONAL_DAY, TIP_NOT_REVIEWED],
  days: [
    {
      key: "a",
      name: nt("سفلي ومقعدة", "Lower body & glutes"),
      short: nt("سفلي", "Lower"),
      minutes: [40, 50],
      heavy: ["legs"],
      intro: nt("سكوات الكأس، ديدلفت روماني، جسر المقعدة، ومشية المطاط.", "Goblet squat, Romanian deadlift, glute bridge and banded walks."),
      coach: tx("جسر المقعدة: حط الدمبل على الحوض إذا صار وزن الجسم سهل.", "جسر المقعدة: حطّي الدمبل على الحوض إذا صار وزن الجسم سهل.", "Glute bridge: rest a dumbbell on your hips once bodyweight gets easy."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-goblet-squat", 3, [10, 15], 90, ["plie-dumbbell-squat", "bodyweight-squat"], "hypertrophy", { warmup: true }),
            reps("stiff-legged-dumbbell-deadlift", 3, [10, 12], 90, ["butt-lift-bridge"], "hypertrophy", { warmup: true }),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("butt-lift-bridge", 2, [12, 15], 60, ["single-leg-glute-bridge"], "isolation"),
            reps("monster-walk", 2, [10, 15], 45, ["clamshell", "fire-hydrant"], "isolation", { perSide: "side" }),
            reps("bodyweight-calf-raise", 4, [15, 20], 45, [], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 3, [8, 10], 45, ["reverse-crunch"], "core", { perSide: "side" })] },
      ],
    },
    {
      key: "b",
      name: nt("علوي", "Upper body"),
      short: nt("علوي", "Upper"),
      minutes: [40, 50],
      heavy: ["push"],
      intro: nt("ضغط، تجديف بالدمبل، ضغط أكتاف، شد المطاط، ثم ذراع وبطن.", "Push-ups, dumbbell rows, shoulder press, band pull-aparts, then arms and abs."),
      coach: tx("ضغط الركبتين نسخة كاملة من التمرين. إذا وصلتِ 15 نظيفة، انتقل للضغط العادي.", "ضغط الركبتين نسخة كاملة من التمرين. إذا وصلتِ 15 نظيفة، انتقلي للضغط العادي.", "Knee push-ups are a full version of the exercise. Once you reach 15 clean reps, move to regular push-ups."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("knee-push-up", 3, [8, 15], 90, ["pushups"], "hypertrophy"),
            reps("bent-over-two-dumbbell-row", 4, [8, 12], 90, ["bent-over-two-dumbbell-row-with-palms-in"], "hypertrophy", { warmup: true }),
            reps("dumbbell-shoulder-press", 3, [8, 12], 90, ["front-dumbbell-raise"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("band-pull-apart", 3, [12, 15], 45, ["seated-bent-over-rear-delt-raise"], "isolation"),
            reps("dumbbell-bicep-curl", 3, [10, 15], 60, ["hammer-curls"], "isolation"),
            reps("tricep-dumbbell-kickback", 3, [10, 15], 60, ["standing-dumbbell-triceps-extension"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("reverse-crunch", 3, [10, 15], 45, ["crunches", "dead-bug"], "core")] },
      ],
    },
    {
      key: "c",
      name: nt("جسم كامل", "Full body"),
      short: nt("كامل", "Full"),
      minutes: [40, 50],
      heavy: ["legs", "push"],
      intro: nt("طعنات، تجديف، ضغط، ثم كتف جانبي وجذع.", "Lunges, rows, push-ups, then side delts and core."),
      coach: tx("الطعنات: خطوة طويلة ونزول عمودي. امسك جدار إذا توازنك ضعيف.", "الطعنات: خطوة طويلة ونزول عمودي. امسكي جدار إذا توازنكِ ضعيف.", "Lunges: long step, straight down. Hold a wall if your balance is shaky."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-lunges", 3, [8, 12], 90, ["bodyweight-walking-lunge", "dumbbell-goblet-squat"], "hypertrophy", { perSide: "leg", warmup: true }),
            reps("bent-over-two-dumbbell-row-with-palms-in", 4, [8, 12], 90, ["bent-over-two-dumbbell-row"], "hypertrophy"),
            reps("knee-push-up", 3, [8, 15], 90, ["pushups"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["front-dumbbell-raise"], "isolation"),
            reps("standing-dumbbell-triceps-extension", 2, [10, 15], 60, ["tricep-dumbbell-kickback"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("plank-shoulder-taps", 2, [8, 12], 45, ["high-plank", "dead-bug"], "core", { perSide: "side" })] },
      ],
    },
    {
      key: "d",
      optional: true,
      name: nt("لياقة (اختياري)", "Conditioning (optional)"),
      short: nt("لياقة", "Conditioning"),
      minutes: [20, 30],
      intro: nt("دائرة قصيرة ترفع النبض بدون قفز عنيف.", "A short circuit that raises your heart rate without hard jumping."),
      coach: tx("إيقاع ثابت تقدر تكمّله في كل الجولات. مو سباق.", "إيقاع ثابت تقدرين تكمّلينه في كل الجولات. مو سباق.", "A steady pace you can keep for every round. It is not a race."),
      groups: [
        {
          name: CIRCUIT,
          type: "circuit",
          rounds: 3,
          restBetweenRounds: 90,
          items: [
            reps("dumbbell-thruster", 1, [10, 12], 0, ["bodyweight-squat"], "conditioning"),
            hold("mountain-climbers", 1, [20, 30], 0, ["high-knees"], "conditioning"),
            hold("high-knees", 1, [20, 30], 0, ["bodyweight-squat"], "conditioning"),
            hold("jumping-jacks", 1, [20, 30], 0, ["bodyweight-squat"], "conditioning"),
          ],
        },
      ],
    },
  ],
};

const HOME_BODYWEIGHT: ProgramSpec = {
  id: "matn-f-home-bw-3",
  version: 1,
  title: nt("البيت بوزن الجسم: 3 أيام", "Home bodyweight: 3 days"),
  summary: tx(
    "ثلاث جلسات بدون أي معدات: أرجل، ضغط، وجذع.",
    "ثلاث جلسات بدون أي معدات: أرجل، ضغط، وجذع.",
    "Three sessions with no equipment at all: legs, push-ups and core.",
  ),
  audience: "female",
  goal: "general",
  level: "beginner",
  place: "home",
  equipment: [],
  phases: BEGINNER_8,
  week: WEEK_3,
  tips: [TIP_WARMUP, TIP_PROGRESSION_BODYWEIGHT, TIP_PAIN, TIP_REST_DAYS, TIP_NOT_REVIEWED],
  untrained: {
    muscles: ["lats", "upper_back", "biceps", "rear_delts", "side_delts"],
    reason: tx(
      "بدون عقلة أو مطاط أو دمبل ما فيه تمرين سحب، فالظهر والبايسبس ما يتمرّنون في هذا البرنامج. إذا قدرت تجيب مطاط أو دمبل، انتقل لبرنامج البيت بالدمبل.",
      "بدون عقلة أو مطاط أو دمبل ما فيه تمرين سحب، فالظهر والبايسبس ما يتمرّنون في هذا البرنامج. إذا قدرتِ تجيبين مطاط أو دمبل، انتقلي لبرنامج البيت بالدمبل والمطاط.",
      "Without a pull-up bar, band or dumbbell there is no pulling exercise, so the back and biceps are not trained in this program. If you can get a band or dumbbells, move to the home dumbbell and band program.",
    ),
  },
  days: [
    {
      key: "a",
      name: nt("جسم كامل أ", "Full body A"),
      short: nt("كامل أ", "Full A"),
      minutes: [30, 40],
      intro: nt("سكوات، ضغط على الركبتين، جسر المقعدة، ثم ظهر وسمانة وبطن.", "Squats, knee push-ups, glute bridge, then back, calves and abs."),
      coach: tx("كل تكرار ببطء وتحكّم. بدون أوزان، الجودة هي اللي تصعّب التمرين.", "كل تكرار ببطء وتحكّم. بدون أوزان، الجودة هي اللي تصعّب التمرين.", "Every rep slow and controlled. Without weights, quality is what makes the exercise hard."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("bodyweight-squat", 3, [12, 20], 75, ["bodyweight-walking-lunge", "wall-sit"], "hypertrophy"),
            reps("knee-push-up", 3, [8, 15], 75, ["pushups"], "hypertrophy"),
            reps("butt-lift-bridge", 2, [12, 15], 60, ["single-leg-glute-bridge", "glute-kickback"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("superman", 2, [10, 12], 45, ["bird-dog"], "isolation"),
            reps("bodyweight-calf-raise", 3, [15, 20], 45, [], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 3, [8, 10], 45, ["reverse-crunch"], "core", { perSide: "side" })] },
      ],
    },
    {
      key: "b",
      name: nt("جسم كامل ب", "Full body B"),
      short: nt("كامل ب", "Full B"),
      minutes: [25, 35],
      intro: nt("طعنات، ضغط، ثم بطن وخاتمة قصيرة.", "Lunges, push-ups, then abs and a short finisher."),
      coach: tx("الطعنات: خطوة طويلة ونزول عمودي. امسك جدار إذا توازنك ضعيف.", "الطعنات: خطوة طويلة ونزول عمودي. امسكي جدار إذا توازنكِ ضعيف.", "Lunges: long step, straight down. Hold a wall if your balance is shaky."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("bodyweight-walking-lunge", 3, [8, 12], 75, ["bodyweight-squat"], "hypertrophy", { perSide: "leg" }),
            reps("knee-push-up", 3, [8, 15], 75, ["pushups"], "hypertrophy"),
          ],
        },
        {
          name: CORE,
          items: [
            reps("reverse-crunch", 2, [10, 15], 45, ["crunches", "dead-bug"], "core"),
            reps("plank-shoulder-taps", 2, [8, 12], 45, ["high-plank", "knee-plank"], "core", { perSide: "side" }),
          ],
        },
        { name: nt("خاتمة", "Finisher"), items: [hold("high-knees", 3, [20, 30], 30, ["jumping-jacks"], "conditioning")] },
      ],
    },
    {
      key: "c",
      name: nt("جسم كامل ج", "Full body C"),
      short: nt("كامل ج", "Full C"),
      minutes: [30, 40],
      intro: nt("سكوات، ضغط، رفس خلفي، ثم سمانة وبلانك.", "Squats, push-ups, kickbacks, then calves and plank."),
      coach: tx("حاول تزيد تكرارًا واحدًا عن يوم (أ) في السكوات والضغط.", "حاولي تزيدين تكرارًا واحدًا عن يوم (أ) في السكوات والضغط.", "Try to beat day A by one rep on squats and push-ups."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("bodyweight-squat", 3, [12, 20], 75, ["bodyweight-walking-lunge", "wall-sit"], "hypertrophy"),
            reps("knee-push-up", 3, [8, 15], 75, ["pushups"], "hypertrophy"),
            reps("glute-kickback", 2, [12, 15], 45, ["fire-hydrant", "butt-lift-bridge"], "hypertrophy", { perSide: "leg" }),
          ],
        },
        { name: ACCESSORY, items: [reps("bodyweight-calf-raise", 3, [15, 20], 45, [], "isolation")] },
        { name: CORE, items: [hold("high-plank", 2, [20, 40], 45, ["knee-plank", "dead-bug"], "core")] },
      ],
    },
  ],
};

export const WOMEN_PROGRAMS: readonly ProgramSpec[] = [FULL_BODY_3, GLUTES_4, TONE_4, HOME_DUMBBELL, HOME_BODYWEIGHT];

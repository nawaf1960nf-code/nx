/** برامج الرجال الجاهزة. البنية والمصادر في docs/builtin-programs.md. */
import { ACCESSORY, CIRCUIT, CORE, MAIN, WEEK_3, WEEK_3_PLUS_1, WEEK_4, WEEK_6 } from "./groups";
import { BEGINNER_8, INTERMEDIATE_12 } from "./phases";
import { hold, reps, type ProgramSpec } from "./spec";
import { nt, tx } from "./text";
import { BASE_TIPS, TIP_NOT_REVIEWED, TIP_OPTIONAL_DAY, TIP_PAIN, TIP_PROGRESSION, TIP_PROGRESSION_BODYWEIGHT, TIP_REST_DAYS, TIP_WARMUP } from "./tips";

const FULL_BODY_3: ProgramSpec = {
  id: "matn-m-full-3",
  version: 1,
  title: nt("جسم كامل للمبتدئ: 3 أيام", "Beginner full body: 3 days"),
  summary: tx(
    "ثلاث جلسات في النادي تمرّن فيها الجسم كله، بأجهزة ودمبل سهلة التعلّم.",
    "ثلاث جلسات في النادي تمرّنين فيها الجسم كله، بأجهزة ودمبل سهلة التعلّم.",
    "Three gym sessions that train the whole body with machines and dumbbells that are easy to learn.",
  ),
  audience: "male",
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
      intro: nt("دفع أرجل، ضغط صدر، وسحب أمامي، ثم مساعدات.", "Leg press, chest press and pulldown, then accessories."),
      coach: tx("أول أسبوعين: وزن خفيف وأداء نظيف. لا تستعجل.", "أول أسبوعين: وزن خفيف وأداء نظيف. لا تستعجلين.", "First two weeks: light weight and clean technique. No rush."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("leg-press", 3, [8, 12], 120, ["hack-squat-machine", "smith-machine-squat", "dumbbell-goblet-squat"], "hypertrophy", { warmup: true }),
            reps("chest-press-machine", 3, [8, 12], 120, ["dumbbell-bench-press", "smith-machine-bench-press", "pushups"], "hypertrophy", { warmup: true }),
            reps("lat-pulldown", 3, [8, 12], 120, ["assisted-pull-up-machine", "close-grip-front-lat-pulldown"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("seated-leg-curl", 3, [10, 15], 75, ["lying-leg-curl", "stiff-legged-dumbbell-deadlift"], "isolation"),
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["cable-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("cable-triceps-pushdown-rope", 2, [10, 15], 60, ["triceps-pushdown", "overhead-cable-extension"], "isolation"),
          ],
        },
        { name: CORE, items: [hold("plank", 2, [20, 40], 45, ["knee-plank", "dead-bug"], "core")] },
      ],
    },
    {
      key: "b",
      name: nt("جسم كامل ب", "Full body B"),
      short: nt("كامل ب", "Full B"),
      minutes: [50, 60],
      heavy: ["back", "push"],
      intro: nt("ديدلفت روماني بالدمبل، ضغط أكتاف، وتجديف.", "Dumbbell Romanian deadlift, shoulder press and rows."),
      coach: tx("في الديدلفت الروماني ظهرك مستقيم دائمًا. إذا انحنى، الوزن ثقيل عليك.", "في الديدلفت الروماني ظهركِ مستقيم دائمًا. إذا انحنى، الوزن ثقيل عليكِ.", "Keep your back flat on the Romanian deadlift. If it rounds, the weight is too heavy."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("stiff-legged-dumbbell-deadlift", 3, [8, 12], 120, ["smith-machine-romanian-deadlift", "pull-through", "seated-leg-curl"], "hypertrophy", { warmup: true }),
            reps("shoulder-press-machine", 3, [8, 12], 120, ["seated-dumbbell-press", "smith-machine-overhead-shoulder-press"], "hypertrophy", { warmup: true }),
            reps("seated-cable-row", 3, [8, 12], 120, ["machine-seated-row", "chest-supported-row-machine"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("leg-extension", 3, [10, 15], 75, ["leg-press-low-foot-placement", "dumbbell-goblet-squat"], "isolation"),
            reps("incline-chest-press-machine", 2, [10, 12], 90, ["incline-dumbbell-press", "incline-smith-press"], "hypertrophy"),
            reps("dumbbell-bicep-curl", 3, [10, 15], 60, ["cable-curl", "preacher-curl-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 2, [8, 10], 45, ["reverse-crunch", "plank"], "core", { perSide: "side" })] },
      ],
    },
    {
      key: "c",
      name: nt("جسم كامل ج", "Full body C"),
      short: nt("كامل ج", "Full C"),
      minutes: [50, 60],
      heavy: ["legs", "push"],
      intro: nt("سكوات الكأس، بنش بالدمبل، وتجديف بسند.", "Goblet squat, dumbbell bench press and supported rows."),
      coach: tx("هذا آخر يوم في الأسبوع: إذا كل التكرارات سهلة، زد الوزن الأسبوع الجاي.", "هذا آخر يوم في الأسبوع: إذا كل التكرارات سهلة، زيدي الوزن الأسبوع الجاي.", "Last day of the week: if every rep felt easy, add weight next week."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-goblet-squat", 3, [8, 12], 120, ["leg-press", "smith-machine-squat", "bodyweight-squat"], "hypertrophy", { warmup: true }),
            reps("dumbbell-bench-press", 3, [8, 12], 120, ["chest-press-machine", "pushups"], "hypertrophy", { warmup: true }),
            reps("chest-supported-row-machine", 3, [8, 12], 120, ["one-arm-dumbbell-row", "seated-cable-row"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("hip-thrust-machine-or-smith", 2, [10, 12], 90, ["butt-lift-bridge", "pull-through"], "hypertrophy"),
            reps("reverse-pec-deck", 3, [12, 15], 60, ["face-pull", "cable-rear-delt-fly"], "isolation"),
            reps("standing-calf-raise-machine", 3, [10, 15], 60, ["seated-calf-raise", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("cable-crunch", 2, [10, 15], 45, ["ab-crunch-machine", "crunches"], "core")] },
      ],
    },
  ],
};

const UPPER_LOWER_4: ProgramSpec = {
  id: "matn-m-upper-lower-4",
  version: 1,
  title: nt("علوي / سفلي: 4 أيام", "Upper / lower: 4 days"),
  summary: tx(
    "كل عضلة مرتين في الأسبوع: يومان أثقل بالبار ويومان بحجم أعلى.",
    "كل عضلة مرتين في الأسبوع: يومان أثقل بالبار ويومان بحجم أعلى.",
    "Every muscle twice a week: two heavier barbell days and two higher-volume days.",
  ),
  audience: "male",
  goal: "muscle",
  level: "intermediate",
  place: "gym",
  equipment: [],
  phases: INTERMEDIATE_12,
  week: WEEK_4,
  tips: BASE_TIPS,
  days: [
    {
      key: "a",
      name: nt("علوي أ: ثقيل", "Upper A: heavy"),
      short: nt("علوي أ", "Upper A"),
      minutes: [70, 80],
      heavy: ["push", "back"],
      intro: nt("بنش بالبار وتجديف بالبار بتكرارات أقل، ثم مساعدات.", "Barbell bench and barbell rows at lower reps, then accessories."),
      coach: tx("خذ راحتك كاملة بين مجموعات البنش والتجديف. الجودة قبل السرعة.", "خذي راحتكِ كاملة بين مجموعات البنش والتجديف. الجودة قبل السرعة.", "Take the full rest between bench and row sets. Quality before speed."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("barbell-bench-press-medium-grip", 4, [5, 8], 150, ["dumbbell-bench-press", "smith-machine-bench-press", "chest-press-machine"], "strength", { warmup: true }),
            reps("bent-over-barbell-row", 4, [6, 10], 150, ["t-bar-row-with-handle", "chest-supported-row-machine", "seated-cable-row"], "strength", { warmup: true }),
            reps("seated-dumbbell-press", 3, [8, 10], 120, ["shoulder-press-machine", "seated-barbell-military-press"], "hypertrophy"),
            reps("lat-pulldown", 3, [8, 12], 90, ["pullups", "assisted-pull-up-machine"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["cable-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("face-pull", 3, [12, 15], 60, ["reverse-pec-deck", "cable-rear-delt-fly"], "isolation"),
            reps("ez-bar-skullcrusher", 2, [10, 12], 75, ["triceps-pushdown", "overhead-cable-extension"], "isolation"),
            reps("barbell-curl", 2, [8, 12], 75, ["ez-bar-curl", "dumbbell-bicep-curl"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "b",
      name: nt("سفلي أ: ثقيل", "Lower A: heavy"),
      short: nt("سفلي أ", "Lower A"),
      minutes: [65, 75],
      heavy: ["legs", "back"],
      intro: nt("سكوات بالبار وديدلفت روماني، ثم دفع أرجل وخلفية وسمانة.", "Barbell squat and Romanian deadlift, then leg press, curls and calves."),
      coach: tx("سخّن السكوات بمجموعتين أو ثلاث تصاعدية. إذا عندك ألم ظهر، بدّل للسميث أو دفع الأرجل.", "سخّني السكوات بمجموعتين أو ثلاث تصاعدية. إذا عندكِ ألم ظهر، بدّلي للسميث أو دفع الأرجل.", "Warm up the squat with two or three ramping sets. If your back hurts, switch to the Smith machine or leg press."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("barbell-squat", 4, [5, 8], 180, ["smith-machine-squat", "hack-squat-machine", "leg-press"], "strength", { warmup: true }),
            reps("romanian-deadlift", 3, [8, 10], 150, ["smith-machine-romanian-deadlift", "stiff-legged-dumbbell-deadlift"], "strength", { warmup: true }),
            reps("leg-press", 3, [10, 12], 120, ["hack-squat-machine", "split-squat-with-dumbbells"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("lying-leg-curl", 3, [10, 12], 75, ["seated-leg-curl"], "isolation"),
            reps("standing-calf-raise-machine", 4, [10, 15], 60, ["seated-calf-raise", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("cable-crunch", 4, [10, 15], 60, ["ab-crunch-machine", "reverse-crunch"], "core")] },
      ],
    },
    {
      key: "c",
      name: nt("علوي ب: حجم", "Upper B: volume"),
      short: nt("علوي ب", "Upper B"),
      minutes: [65, 75],
      heavy: ["push", "back"],
      intro: nt("ضغط مائل، تجديف كيبل، ضغط أكتاف بالجهاز، ثم تفتيح وكتف خلفي وذراع.", "Incline press, cable rows, machine shoulder press, then flyes, rear delts and arms."),
      coach: tx("تحكّم بالنزول ثانيتين في كل تكرار. هنا الهدف إحساس العضلة مو أثقل وزن.", "تحكّمي بالنزول ثانيتين في كل تكرار. هنا الهدف إحساس العضلة مو أثقل وزن.", "Control the lowering for two seconds on every rep. The goal here is muscle tension, not the heaviest weight."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("incline-dumbbell-press", 4, [8, 12], 120, ["incline-chest-press-machine", "barbell-incline-bench-press-medium-grip"], "hypertrophy", { warmup: true }),
            reps("seated-cable-row", 3, [8, 12], 120, ["machine-seated-row", "one-arm-dumbbell-row"], "hypertrophy", { warmup: true }),
            reps("shoulder-press-machine", 3, [10, 12], 90, ["smith-machine-overhead-shoulder-press", "arnold-dumbbell-press"], "hypertrophy"),
            reps("close-grip-front-lat-pulldown", 3, [10, 12], 90, ["underhand-cable-pulldowns", "assisted-pull-up-machine"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("butterfly", 2, [12, 15], 75, ["cable-crossover", "dumbbell-flyes"], "isolation"),
            reps("reverse-pec-deck", 4, [12, 15], 60, ["cable-rear-delt-fly", "seated-bent-over-rear-delt-raise"], "isolation"),
            reps("cable-lateral-raise", 2, [12, 15], 60, ["dumbbell-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("cable-triceps-pushdown-rope", 2, [10, 15], 60, ["triceps-pushdown", "overhead-cable-extension"], "isolation"),
            reps("hammer-curls", 2, [10, 12], 60, ["cable-hammer-curls-rope-attachment", "dumbbell-bicep-curl"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "d",
      name: nt("سفلي ب: حجم", "Lower B: volume"),
      short: nt("سفلي ب", "Lower B"),
      minutes: [60, 70],
      heavy: ["legs"],
      intro: nt("هاك سكوات وهيب ثرست، ثم خلفية وأمامية وسمانة وبطن.", "Hack squat and hip thrust, then curls, extensions, calves and abs."),
      coach: tx("هذا يوم الأجهزة: نزول كامل وتحكّم، وخلّ الظهر يرتاح من الحمل الثقيل.", "هذا يوم الأجهزة: نزول كامل وتحكّم، وخلّي الظهر يرتاح من الحمل الثقيل.", "Machine day: full range and control, and let your back rest from heavy loading."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("hack-squat-machine", 3, [8, 12], 150, ["leg-press", "smith-machine-squat"], "hypertrophy", { warmup: true }),
            reps("barbell-hip-thrust", 3, [8, 12], 120, ["hip-thrust-machine-or-smith", "barbell-glute-bridge"], "hypertrophy", { warmup: true }),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("seated-leg-curl", 3, [10, 15], 75, ["lying-leg-curl"], "isolation"),
            reps("leg-extension", 3, [12, 15], 75, ["leg-press-low-foot-placement"], "isolation"),
            reps("seated-calf-raise", 3, [12, 15], 60, ["standing-calf-raise-machine", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("hanging-leg-raise", 4, [8, 12], 60, ["captain-s-chair-leg-raise", "reverse-crunch"], "core")] },
      ],
    },
  ],
};

const PPL_6: ProgramSpec = {
  id: "matn-m-ppl-6",
  version: 1,
  title: nt("دفع / سحب / أرجل: 5 إلى 6 أيام", "Push / pull / legs: 5 to 6 days"),
  summary: tx(
    "دورتان في الأسبوع: الأولى أثقل والثانية بحجم أعلى. يوم الأرجل الثاني اختياري لمن عنده 5 أيام.",
    "دورتان في الأسبوع: الأولى أثقل والثانية بحجم أعلى. يوم الأرجل الثاني اختياري لمن عندها 5 أيام.",
    "Two rounds a week: the first heavier, the second higher volume. The second leg day is optional if you have 5 days.",
  ),
  audience: "male",
  goal: "muscle",
  level: "intermediate",
  place: "gym",
  equipment: [],
  phases: INTERMEDIATE_12,
  week: WEEK_6,
  tips: [...BASE_TIPS.slice(0, 4), TIP_OPTIONAL_DAY, TIP_NOT_REVIEWED],
  days: [
    {
      key: "a",
      name: nt("دفع أ: ثقيل", "Push A: heavy"),
      short: nt("دفع أ", "Push A"),
      minutes: [55, 65],
      heavy: ["push"],
      intro: nt("بنش بالبار، ضغط أكتاف، ثم صدر علوي وكتف جانبي وترايسبس.", "Barbell bench, shoulder press, then upper chest, side delts and triceps."),
      coach: tx("البنش أول تمرين وأنت بكامل طاقتك. لا تروح للفشل فيه.", "البنش أول تمرين وأنتِ بكامل طاقتكِ. لا تروحين للفشل فيه.", "Bench comes first while you are fresh. Do not take it to failure."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("barbell-bench-press-medium-grip", 4, [5, 8], 150, ["dumbbell-bench-press", "smith-machine-bench-press", "chest-press-machine"], "strength", { warmup: true }),
            reps("seated-dumbbell-press", 3, [8, 10], 120, ["shoulder-press-machine", "seated-barbell-military-press"], "hypertrophy", { warmup: true }),
            reps("incline-dumbbell-press", 3, [8, 12], 120, ["incline-chest-press-machine", "incline-smith-press"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["cable-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("triceps-pushdown", 3, [10, 12], 60, ["cable-triceps-pushdown-rope", "ez-bar-skullcrusher"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "b",
      name: nt("سحب أ: ثقيل", "Pull A: heavy"),
      short: nt("سحب أ", "Pull A"),
      minutes: [55, 65],
      heavy: ["back"],
      intro: nt("سحب أمامي وتجديف بالبار، ثم كتف خلفي وبايسبس.", "Pulldowns and barbell rows, then rear delts and biceps."),
      coach: tx("اسحب بكوعك مو بيدك. إذا تأرجح جسمك، خفف الوزن.", "اسحبي بكوعكِ مو بيدكِ. إذا تأرجح جسمكِ، خففي الوزن.", "Pull with your elbows, not your hands. If your body swings, drop the weight."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("lat-pulldown", 4, [6, 10], 120, ["pullups", "assisted-pull-up-machine"], "strength", { warmup: true }),
            reps("bent-over-barbell-row", 3, [6, 10], 150, ["t-bar-row-with-handle", "chest-supported-row-machine"], "strength", { warmup: true }),
            reps("seated-cable-row", 3, [10, 12], 90, ["machine-seated-row", "one-arm-dumbbell-row"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("face-pull", 3, [12, 15], 60, ["reverse-pec-deck", "cable-rear-delt-fly"], "isolation"),
            reps("barbell-curl", 3, [8, 12], 75, ["ez-bar-curl", "dumbbell-bicep-curl"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "c",
      name: nt("أرجل أ: ثقيل", "Legs A: heavy"),
      short: nt("أرجل أ", "Legs A"),
      minutes: [65, 75],
      heavy: ["legs", "back"],
      intro: nt("سكوات بالبار وديدلفت روماني، ثم دفع أرجل وأمامية وخلفية وسمانة وبطن.", "Barbell squat and Romanian deadlift, then leg press, extensions, curls, calves and abs."),
      coach: tx("سخّن السكوات تصاعديًا. عمق ثابت في كل تكرار أهم من الوزن.", "سخّني السكوات تصاعديًا. عمق ثابت في كل تكرار أهم من الوزن.", "Ramp up your squat warm-up. The same depth on every rep matters more than the weight."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("barbell-squat", 4, [5, 8], 180, ["smith-machine-squat", "hack-squat-machine", "leg-press"], "strength", { warmup: true }),
            reps("romanian-deadlift", 3, [8, 10], 150, ["smith-machine-romanian-deadlift", "stiff-legged-dumbbell-deadlift"], "strength", { warmup: true }),
            reps("leg-press", 3, [10, 12], 120, ["hack-squat-machine", "split-squat-with-dumbbells"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("leg-extension", 3, [12, 15], 75, ["leg-press-low-foot-placement"], "isolation"),
            reps("lying-leg-curl", 3, [10, 12], 75, ["seated-leg-curl"], "isolation"),
            reps("standing-calf-raise-machine", 4, [10, 15], 60, ["seated-calf-raise", "calf-press-on-the-leg-press-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("cable-crunch", 4, [10, 15], 60, ["ab-crunch-machine", "reverse-crunch"], "core")] },
      ],
    },
    {
      key: "d",
      name: nt("دفع ب: حجم", "Push B: volume"),
      short: nt("دفع ب", "Push B"),
      minutes: [50, 60],
      heavy: ["push"],
      intro: nt("ضغط مائل، ضغط أكتاف بالجهاز، تفتيح، ثم كتف جانبي وترايسبس.", "Incline press, machine shoulder press, flyes, then side delts and triceps."),
      coach: tx("نزول بطيء وتحكّم. إذا كتفك يوجعك في التفتيح، قصّر المدى.", "نزول بطيء وتحكّم. إذا كتفكِ يوجعكِ في التفتيح، قصّري المدى.", "Slow, controlled lowering. If your shoulder hurts on flyes, shorten the range."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("barbell-incline-bench-press-medium-grip", 3, [8, 10], 120, ["incline-dumbbell-press", "incline-chest-press-machine"], "hypertrophy", { warmup: true }),
            reps("shoulder-press-machine", 3, [10, 12], 90, ["seated-dumbbell-press", "smith-machine-overhead-shoulder-press"], "hypertrophy"),
            reps("butterfly", 3, [12, 15], 75, ["cable-crossover", "dumbbell-flyes"], "isolation"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("cable-lateral-raise", 3, [12, 15], 60, ["dumbbell-lateral-raise", "lateral-raise-machine"], "isolation"),
            reps("overhead-cable-extension", 3, [10, 15], 60, ["cable-triceps-pushdown-rope", "standing-dumbbell-triceps-extension"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "e",
      name: nt("سحب ب: حجم", "Pull B: volume"),
      short: nt("سحب ب", "Pull B"),
      minutes: [50, 60],
      heavy: ["back"],
      intro: nt("تجديف بسند، سحب ضيق، ثم كتف خلفي وبايسبس.", "Supported rows, close-grip pulldowns, then rear delts and biceps."),
      coach: tx("ثانية ضغط على لوحي الكتف في نهاية كل تكرار.", "ثانية ضغط على لوحي الكتف في نهاية كل تكرار.", "Squeeze the shoulder blades for one second at the end of every rep."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("chest-supported-row-machine", 3, [8, 12], 120, ["one-arm-dumbbell-row", "machine-seated-row"], "hypertrophy", { warmup: true }),
            reps("close-grip-front-lat-pulldown", 3, [10, 12], 90, ["underhand-cable-pulldowns", "assisted-pull-up-machine"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("reverse-pec-deck", 3, [12, 15], 60, ["face-pull", "cable-rear-delt-fly"], "isolation"),
            reps("ez-bar-curl", 3, [10, 12], 60, ["cable-curl", "dumbbell-bicep-curl"], "isolation"),
            reps("hammer-curls", 2, [10, 12], 60, ["cable-hammer-curls-rope-attachment"], "isolation"),
          ],
        },
      ],
    },
    {
      key: "f",
      optional: true,
      name: nt("أرجل ب: حجم (اختياري)", "Legs B: volume (optional)"),
      short: nt("أرجل ب", "Legs B"),
      minutes: [50, 60],
      heavy: ["legs"],
      intro: nt("هاك سكوات وهيب ثرست، ثم خلفية وسكوات بلغاري وسمانة وبطن.", "Hack squat and hip thrust, then curls, split squats, calves and abs."),
      coach: tx("يوم بتكرارات أعلى. إذا رجلك لسا تعبانة من يوم الأرجل الأول، خفف الوزن.", "يوم أجهزة بتكرارات أعلى. إذا رجلكِ لسا تعبانة من يوم الأرجل الأول، خففي الوزن.", "A machine day at higher reps. If your legs are still tired from the first leg day, go lighter."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("hack-squat-machine", 3, [8, 12], 150, ["leg-press", "smith-machine-squat"], "hypertrophy", { warmup: true }),
            reps("barbell-hip-thrust", 3, [8, 12], 120, ["hip-thrust-machine-or-smith", "barbell-glute-bridge"], "hypertrophy", { warmup: true }),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("seated-leg-curl", 3, [10, 15], 75, ["lying-leg-curl"], "isolation"),
            reps("split-squat-with-dumbbells", 2, [10, 12], 90, ["dumbbell-lunges", "smith-single-leg-split-squat"], "hypertrophy", { perSide: "leg" }),
            reps("seated-calf-raise", 3, [12, 15], 60, ["standing-calf-raise-machine"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("hanging-leg-raise", 4, [8, 12], 60, ["captain-s-chair-leg-raise", "reverse-crunch"], "core")] },
      ],
    },
  ],
};

const HOME_DUMBBELL: ProgramSpec = {
  id: "matn-m-home-db-4",
  version: 1,
  title: nt("البيت بالدمبل: 3 إلى 4 أيام", "Home with dumbbells: 3 to 4 days"),
  summary: tx(
    "ثلاث جلسات جسم كامل بدمبلين فقط، ويوم رابع اختياري للياقة.",
    "ثلاث جلسات جسم كامل بدمبلين فقط، ويوم رابع اختياري للياقة.",
    "Three full-body sessions with just a pair of dumbbells, plus an optional fourth conditioning day.",
  ),
  audience: "male",
  goal: "general",
  level: "beginner",
  place: "home",
  equipment: ["dumbbell"],
  phases: BEGINNER_8,
  week: WEEK_3_PLUS_1,
  tips: [TIP_WARMUP, TIP_PROGRESSION, TIP_PAIN, TIP_REST_DAYS, TIP_OPTIONAL_DAY, TIP_NOT_REVIEWED],
  days: [
    {
      key: "a",
      name: nt("جسم كامل أ", "Full body A"),
      short: nt("كامل أ", "Full A"),
      minutes: [40, 50],
      heavy: ["legs", "push"],
      intro: nt("سكوات الكأس، ضغط، تجديف، وديدلفت روماني بالدمبل.", "Goblet squat, push-ups, rows and dumbbell Romanian deadlift."),
      coach: tx("إذا دمبلك خفيف، بطّئ النزول 3 ثوانٍ وزد التكرارات قبل ما تشتري أثقل.", "إذا دمبلكِ خفيف، بطّئي النزول 3 ثوانٍ وزيدي التكرارات قبل ما تشترين أثقل.", "If your dumbbells are light, lower for 3 seconds and add reps before buying heavier ones."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-goblet-squat", 3, [10, 15], 90, ["plie-dumbbell-squat", "bodyweight-squat"], "hypertrophy", { warmup: true }),
            reps("pushups", 3, [6, 12], 90, ["knee-push-up"], "hypertrophy"),
            reps("bent-over-two-dumbbell-row", 3, [8, 12], 90, ["bent-over-two-dumbbell-row-with-palms-in"], "hypertrophy"),
            reps("stiff-legged-dumbbell-deadlift", 3, [10, 12], 90, ["butt-lift-bridge"], "hypertrophy"),
          ],
        },
        { name: ACCESSORY, items: [reps("dumbbell-lateral-raise", 3, [12, 15], 60, ["front-dumbbell-raise"], "isolation")] },
        { name: CORE, items: [reps("reverse-crunch", 3, [10, 15], 45, ["crunches", "dead-bug"], "core")] },
      ],
    },
    {
      key: "b",
      name: nt("جسم كامل ب", "Full body B"),
      short: nt("كامل ب", "Full B"),
      minutes: [40, 50],
      heavy: ["legs", "push"],
      intro: nt("طعنات، ضغط أكتاف، تجديف بقبضة متقابلة، ثم ذراع وبطن.", "Lunges, shoulder press, neutral-grip rows, then arms and abs."),
      coach: tx("ضغط الأكتاف واقف: شد بطنك ولا تقوّس ظهرك. إذا تقوّس، خفف الوزن.", "ضغط الأكتاف واقف: شدّي بطنكِ ولا تقوّسين ظهركِ. إذا تقوّس، خففي الوزن.", "Standing shoulder press: brace and do not arch your back. If it arches, go lighter."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("dumbbell-lunges", 3, [8, 12], 90, ["bodyweight-walking-lunge", "dumbbell-goblet-squat"], "hypertrophy", { perSide: "leg", warmup: true }),
            reps("dumbbell-shoulder-press", 3, [8, 12], 90, ["front-dumbbell-raise"], "hypertrophy"),
            reps("bent-over-two-dumbbell-row-with-palms-in", 3, [8, 12], 90, ["bent-over-two-dumbbell-row"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("dumbbell-bicep-curl", 3, [10, 15], 60, ["hammer-curls", "dumbbell-alternate-bicep-curl"], "isolation"),
            reps("standing-dumbbell-triceps-extension", 3, [10, 15], 60, ["tricep-dumbbell-kickback"], "isolation"),
          ],
        },
        { name: CORE, items: [reps("dead-bug", 2, [8, 10], 45, ["reverse-crunch", "plank"], "core", { perSide: "side" })] },
      ],
    },
    {
      key: "c",
      name: nt("جسم كامل ج", "Full body C"),
      short: nt("كامل ج", "Full C"),
      minutes: [40, 50],
      heavy: ["legs", "push"],
      intro: nt("سكوات واسع، ضغط، تجديف، ديدلفت روماني، وكتف خلفي.", "Wide squat, push-ups, rows, Romanian deadlift and rear delts."),
      coach: tx("الضغط: إذا ما تكمل 6 تكرارات نظيفة، كمّل على الركبتين.", "الضغط: إذا ما تكملين 6 تكرارات نظيفة، كمّلي على الركبتين.", "Push-ups: if you cannot get 6 clean reps, finish the set on your knees."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("plie-dumbbell-squat", 3, [10, 15], 90, ["dumbbell-goblet-squat", "bodyweight-squat"], "hypertrophy", { warmup: true }),
            reps("pushups", 3, [6, 12], 90, ["knee-push-up"], "hypertrophy"),
            reps("bent-over-two-dumbbell-row", 3, [8, 12], 90, ["bent-over-two-dumbbell-row-with-palms-in"], "hypertrophy"),
            reps("stiff-legged-dumbbell-deadlift", 2, [10, 12], 90, ["butt-lift-bridge"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("seated-bent-over-rear-delt-raise", 3, [12, 15], 60, ["bent-over-two-dumbbell-row-with-palms-in"], "isolation"),
            reps("bodyweight-calf-raise", 4, [15, 20], 45, [], "isolation"),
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
  id: "matn-m-home-bw-3",
  version: 1,
  title: nt("البيت بوزن الجسم: 3 أيام", "Home bodyweight: 3 days"),
  summary: tx(
    "ثلاث جلسات بدون أي معدات: ضغط، أرجل، وجذع.",
    "ثلاث جلسات بدون أي معدات: ضغط، أرجل، وجذع.",
    "Three sessions with no equipment at all: push-ups, legs and core.",
  ),
  audience: "male",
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
      "بدون عقلة أو مطاط أو دمبل ما فيه تمرين سحب، فالظهر والبايسبس ما يتمرّنون في هذا البرنامج. إذا قدرتِ تجيبين مطاط أو دمبل، انتقلي لبرنامج البيت بالدمبل.",
      "Without a pull-up bar, band or dumbbell there is no pulling exercise, so the back and biceps are not trained in this program. If you can get a band or dumbbells, move to the home dumbbell program.",
    ),
  },
  days: [
    {
      key: "a",
      name: nt("جسم كامل أ", "Full body A"),
      short: nt("كامل أ", "Full A"),
      minutes: [30, 40],
      intro: nt("سكوات، ضغط، جسر المقعدة، سوبرمان، وبطن.", "Squats, push-ups, glute bridge, superman and abs."),
      coach: tx("كل تكرار ببطء وتحكّم. بدون أوزان، الجودة هي اللي تصعّب التمرين.", "كل تكرار ببطء وتحكّم. بدون أوزان، الجودة هي اللي تصعّب التمرين.", "Every rep slow and controlled. Without weights, quality is what makes the exercise hard."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("bodyweight-squat", 3, [12, 20], 75, ["bodyweight-walking-lunge", "wall-sit"], "hypertrophy"),
            reps("pushups", 3, [6, 12], 90, ["knee-push-up"], "hypertrophy"),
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
      intro: nt("طعنات، ضغط على الركبتين بتكرارات أعلى، بطن وجوانب، وخاتمة قصيرة.", "Lunges, higher-rep knee push-ups, abs and obliques, and a short finisher."),
      coach: tx("الطعنات: خطوة طويلة ونزول عمودي. امسك جدار إذا توازنك ضعيف.", "الطعنات: خطوة طويلة ونزول عمودي. امسكي جدار إذا توازنكِ ضعيف.", "Lunges: long step, straight down. Hold a wall if your balance is shaky."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("bodyweight-walking-lunge", 3, [8, 12], 75, ["bodyweight-squat"], "hypertrophy", { perSide: "leg" }),
            reps("knee-push-up", 3, [10, 15], 75, ["pushups"], "hypertrophy"),
          ],
        },
        {
          name: CORE,
          items: [
            reps("reverse-crunch", 3, [10, 15], 45, ["crunches", "dead-bug"], "core"),
            hold("side-plank", 2, [20, 30], 45, ["dead-bug"], "core", { perSide: "side" }),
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
      intro: nt("سكوات، ضغط، سوبرمان، سمانة، بطن، وخاتمة قصيرة.", "Squats, push-ups, superman, calves, abs and a short finisher."),
      coach: tx("حاول تزيد تكرارًا واحدًا عن يوم (أ) في السكوات والضغط.", "حاولي تزيدين تكرارًا واحدًا عن يوم (أ) في السكوات والضغط.", "Try to beat day A by one rep on squats and push-ups."),
      groups: [
        {
          name: MAIN,
          items: [
            reps("bodyweight-squat", 3, [12, 20], 75, ["bodyweight-walking-lunge", "wall-sit"], "hypertrophy"),
            reps("pushups", 3, [6, 12], 90, ["knee-push-up"], "hypertrophy"),
          ],
        },
        {
          name: ACCESSORY,
          items: [
            reps("superman", 2, [10, 12], 45, ["bird-dog"], "isolation"),
            reps("bodyweight-calf-raise", 3, [15, 20], 45, [], "isolation"),
          ],
        },
        { name: CORE, items: [reps("crunches", 2, [12, 15], 45, ["dead-bug", "reverse-crunch"], "core")] },
        { name: nt("خاتمة", "Finisher"), items: [hold("jumping-jacks", 3, [30, 40], 30, ["high-knees"], "conditioning")] },
      ],
    },
  ],
};

export const MEN_PROGRAMS: readonly ProgramSpec[] = [FULL_BODY_3, UPPER_LOWER_4, PPL_6, HOME_DUMBBELL, HOME_BODYWEIGHT];

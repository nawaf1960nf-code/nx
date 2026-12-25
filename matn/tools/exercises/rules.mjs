// قواعد تحويل بيانات المصدر (free-exercise-db) إلى شكل Exercise عندنا.
// كل قاعدة هنا «تخمين مبدئي»؛ التمارين المشهورة تُصحَّح يدويًا في curated/*.txt.

export const MUSCLES = ["chest","front_delts","side_delts","rear_delts","biceps","triceps","forearms","lats","upper_back","traps","lower_back","abs","obliques","glutes","quads","hamstrings","adductors","abductors","calves","hip_flexors","neck"];
export const EQUIPMENT = ["barbell","dumbbell","machine","cable","smith","bodyweight","band","kettlebell","ez_bar","plate","medicine_ball","pullup_bar","dip_bars","bench","rower","treadmill","bike","sled","rope","trx","foam_roller","other"];
export const JOINTS = ["shoulder","elbow","wrist","neck","upper_back","lower_back","hip","knee","ankle"];
export const LOAD_TYPES = ["barbell_total","dumbbell_each","machine","cable","bodyweight","bodyweight_plus","assisted","band","time","distance"];
export const CATEGORIES = ["strength","conditioning","stretch","mobility","plyometric"];
export const LEVELS = ["beginner","intermediate","advanced"];
export const PLACES = ["gym","home","outdoor"];

/** قاعدة المعرّف: حروف صغيرة، وكل ما ليس حرفًا أو رقمًا لاتينيًا يصير شرطة واحدة. */
export function toId(sourceId) {
  return sourceId.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

const MUSCLE_MAP = {
  abdominals: "abs", quadriceps: "quads", "middle back": "upper_back", "lower back": "lower_back",
  chest: "chest", biceps: "biceps", triceps: "triceps", forearms: "forearms", lats: "lats", traps: "traps",
  glutes: "glutes", hamstrings: "hamstrings", adductors: "adductors", abductors: "abductors", calves: "calves", neck: "neck",
};

const RE_REAR = /rear|reverse fl|face pull|back fl|bent[- ]over.*(raise|lateral)|pull apart|external rotation|row to neck|cuban|sled reverse/i;
const RE_SIDE = /lateral|upright row|deltoid raise|iron cross|scaption|power partials|car drivers|crucifix|side press/i;
const RE_OBLIQUE = /oblique|side bend|side bridge|side jackknife|twist|russian|wood ?chop|windmill|landmine 180|pallof|judo|bent press|cross-body crunch|heel touch|figure 8|cable lift|spell caster|torso rotation|lateral stretch|side plank/i;
const RE_HIPFLEX = /leg raise|knee raise|knee.*hip raise|leg pull-in|pike|sit-up|flutter|scissor kick|mountain climber|high knees|jackknife|leg tuck|hanging|leg lift/i;

function deltFor(name, role, src) {
  if (RE_REAR.test(name)) return "rear_delts";
  if (RE_SIDE.test(name)) return "side_delts";
  if (role === "secondary") {
    const prim = src.primaryMuscles;
    if (prim.some((m) => ["lats", "middle back", "traps", "biceps"].includes(m)) || src.force === "pull") return "rear_delts";
  }
  return "front_delts";
}

export function mapMuscles(src) {
  const name = src.name;
  const primary = [];
  const secondary = [];
  const push = (arr, m) => { if (m && !arr.includes(m)) arr.push(m); };
  for (const m of src.primaryMuscles) {
    if (m === "shoulders") push(primary, deltFor(name, "primary", src));
    else if (m === "abdominals" && RE_OBLIQUE.test(name)) { push(primary, "obliques"); push(secondary, "abs"); }
    else push(primary, MUSCLE_MAP[m]);
  }
  for (const m of src.secondaryMuscles) {
    const mapped = m === "shoulders" ? deltFor(name, "secondary", src) : MUSCLE_MAP[m];
    if (!primary.includes(mapped)) push(secondary, mapped);
  }
  if (primary.includes("front_delts") && /press|jerk|handstand/i.test(name) && !/bench|floor/i.test(name)) push(secondary, "side_delts");
  if (primary.includes("abs") && RE_HIPFLEX.test(name)) push(secondary, "hip_flexors");
  if (/hip flexor/i.test(name)) { if (!primary.includes("hip_flexors")) primary.unshift("hip_flexors"); }
  return { primary, secondary: secondary.filter((m) => !primary.includes(m)) };
}

export function mapCategory(src) {
  const c = src.category;
  if (c === "stretching") return /smr\b|foam/i.test(src.name) || src.equipment === "foam roll" ? "mobility" : "stretch";
  if (c === "plyometrics") return "plyometric";
  if (c === "cardio") return "conditioning";
  return "strength";
}

export function mapLevel(src) { return src.level === "expert" ? "advanced" : src.level; }

export function mapEquipment(src) {
  const n = src.name;
  const eq = src.equipment;
  const out = [];
  const add = (x) => { if (!out.includes(x)) out.push(x); };
  const BASE = { barbell: "barbell", dumbbell: "dumbbell", cable: "cable", machine: "machine", kettlebells: "kettlebell", bands: "band", "medicine ball": "medicine_ball", "foam roll": "foam_roller", "e-z curl bar": "ez_bar", "exercise ball": "other", "body only": "bodyweight" };
  if (/smith/i.test(n)) add("smith");
  else if (/treadmill|assault runner/i.test(n)) add("treadmill");
  else if (/bicycling, stationary|recumbent bike|fan bike/i.test(n)) add("bike");
  else if (/rowing, stationary/i.test(n)) add("rower");
  else if (eq && BASE[eq]) add(BASE[eq]);
  const free = ["barbell", "dumbbell", "ez_bar"].includes(out[0]);
  if (/ez[- ]?bar|e-z/i.test(n) && out[0] === "barbell") out[0] = "ez_bar";
  if (free && /bench|incline|decline|preacher|skull|pullover|seated|flye|lying|step ups?|prone|hip thrust|spider|concentration|one-arm dumbbell row|tate|jm press|pin press|board press/i.test(n) && !/floor press|bent[- ]over/i.test(n)) add("bench");
  if (out[0] === "smith" && /bench|incline|decline press/i.test(n)) add("bench");
  if (eq === "body only" || eq === "other" || eq == null) {
    if (/pull-?ups?|chin|muscle[- ]up|hanging|one handed hang|london bridges|wind sprints/i.test(n) && !/rope climb/i.test(n)) add("pullup_bar");
    if (/(^|\b)dips? -|parallel bar/i.test(n)) add("dip_bars");
    if (/bench (dip|jump|sprint)|flat bench|decline (crunch|oblique|reverse|push)|incline push|push-ups with feet elevated/i.test(n)) add("bench");
    if (/sled|prowler|drag/i.test(n)) add("sled");
    if (/rope (jump|climb)|battling/i.test(n)) add("rope");
    if (/suspended|with straps/i.test(n)) add("trx");
    if (/plate/i.test(n)) add("plate");
    if (/bicycling$/i.test(n)) add("bike");
    if (/band/i.test(n)) add("band");
  }
  if (out.length === 0) add(eq === "other" || eq == null ? "other" : "bodyweight");
  if (out.length > 1 && out[0] === "bodyweight") out.shift();
  return out;
}

export function mapLoadType(src, equipment, category) {
  const n = src.name;
  if (category === "stretch" || category === "mobility") return "time";
  if (/plank|side bridge|isometric|hold\b|one handed hang|stomach vacuum|plate pinch|crucifix|wall sit/i.test(n)) return "time";
  if (category === "conditioning") return /sprint|shuttle|prowler|swimming|rowing|running|walking|hiking|rucking|jogging/i.test(n) ? "distance" : "time";
  if (/farmer|yoke|rickshaw carry|sled|drag|keg load|sandbag load|conan|power stairs|bear crawl/i.test(n)) return "distance";
  if (/assist/i.test(n)) return "assisted";
  const e = equipment[0];
  if (/weighted (pull|bench dip|sit)/i.test(n)) return "bodyweight_plus";
  if (e === "barbell" || e === "ez_bar") return "barbell_total";
  if (e === "dumbbell" || e === "kettlebell" || e === "plate" || e === "medicine_ball") return "dumbbell_each";
  if (e === "cable") return "cable";
  if (e === "machine" || e === "smith") return "machine";
  if (e === "band") return "band";
  if (e === "pullup_bar" || e === "dip_bars") return /pull|chin|dip/i.test(n) ? "bodyweight_plus" : "bodyweight";
  return "bodyweight";
}

export function mapPlaces(src, equipment, category) {
  const n = src.name;
  if (/outdoor|hiking|rucking|trail|hill sprints|skating|bicycling$|on water|wind sprints$/i.test(n) && category === "conditioning") return ["outdoor"];
  if (/swimming|aqua/i.test(n)) return ["gym", "outdoor"];
  const HOME = ["bodyweight", "band", "dumbbell", "kettlebell", "foam_roller", "medicine_ball", "trx", "pullup_bar", "rope"];
  const OUT = ["bodyweight", "band", "rope", "sled", "medicine_ball"];
  const places = ["gym"];
  const needsFixture = /wall|chair|bench|box|stairs|ball\b/i.test(n);
  if (equipment.every((e) => HOME.includes(e)) && !/rope climb|battling/i.test(n)) places.push("home");
  if (equipment.every((e) => OUT.includes(e)) && !needsFixture && category !== "stretch" && category !== "mobility") places.push("outdoor");
  if (src.category === "strongman" && !places.includes("outdoor")) places.push("outdoor");
  return places;
}

export function mapUnilateral(name) {
  return /\b(one|single)[- ](arm|leg|hand|handed|legged|knee)\b|one-legged|single-arm|single-leg|split squat|lunge|step[- ]ups?|pistol|concentration curl|side bridge|side plank|kickback|turkish|windmill|bent press|side-lying|on your side/i.test(name) && !/two-arm|alternat/i.test(name);
}

/** مفاصل تتحمل الضغط: قاعدة عامة من العضلة الأساسية + كلمات الحركة. */
export function mapJoints(name, primary, equipment, category) {
  const j = new Set();
  const add = (...xs) => xs.forEach((x) => j.add(x));
  const p = primary[0];
  const n = name.toLowerCase();
  const BY_MUSCLE = {
    chest: ["shoulder", "elbow"], front_delts: ["shoulder", "elbow"], side_delts: ["shoulder"], rear_delts: ["shoulder"],
    biceps: ["elbow"], triceps: ["elbow"], forearms: ["wrist"], lats: ["shoulder", "elbow"], upper_back: ["shoulder", "elbow"],
    traps: ["neck", "shoulder"], lower_back: ["lower_back", "hip"], abs: ["lower_back"], obliques: ["lower_back"],
    glutes: ["hip"], quads: ["knee", "hip"], hamstrings: ["knee", "hip"], adductors: ["hip"], abductors: ["hip"],
    calves: ["ankle"], hip_flexors: ["hip"], neck: ["neck"],
  };
  add(...(BY_MUSCLE[p] ?? []));
  if (category === "stretch" || category === "mobility") return [...j];
  if (/press|push-?up|dip|handstand/.test(n) && ["chest", "front_delts", "triceps"].includes(p)) add("shoulder", "elbow", "wrist");
  if (/curl/.test(n) && ["biceps", "forearms"].includes(p)) add("elbow", "wrist");
  if (/overhead|behind the (neck|head)|french/.test(n) && p === "triceps") add("shoulder");
  if (/upright row/.test(n)) add("shoulder", "wrist", "elbow");
  if (/behind the neck|behind neck|rear pull-up/.test(n)) add("shoulder", "neck");
  if (/squat|lunge|leg press|step up|pistol/.test(n)) { add("knee", "hip"); if (/squat|lunge|pistol/.test(n)) add("ankle"); }
  if (/squat/.test(n) && ["barbell", "smith"].includes(equipment[0])) add("lower_back");
  if (/front squat|clean|snatch|jerk|overhead squat|zercher/.test(n)) add("wrist", "shoulder", "lower_back", "knee", "hip");
  if (/deadlift|good morning|rack pull|pull through|hyperextension|back extension|bent[- ]over|t-bar|kettlebell swing|atlas|tire|keg|sandbag/.test(n)) add("lower_back", "hip");
  if (/deadlift/.test(n) && !/stiff|romanian/.test(n)) add("knee");
  if (/leg extension/.test(n)) { j.delete("hip"); add("knee"); }
  if (/leg curl/.test(n)) { j.delete("hip"); add("knee"); }
  if (/hip thrust|glute bridge/.test(n)) add("hip", "lower_back");
  if (/sit-up|crunch/.test(n)) add("lower_back", "neck");
  if (/hanging|pull-?up|chin/.test(n)) add("shoulder", "elbow");
  if (category === "plyometric" && ["quads", "hamstrings", "glutes", "calves", "adductors", "abductors"].includes(p)) add("knee", "ankle", "hip");
  if (category === "conditioning" && /run|jog|sprint|rope|jack|burpee|knees|kicks|stair|step mill|shuttle|hiking|rucking/.test(n)) add("knee", "ankle", "hip");
  if (/burpee/.test(n)) add("wrist", "shoulder");
  if (/row/.test(n) && category === "conditioning") add("lower_back", "knee");
  if (/wrist|farmer|plate pinch/.test(n)) add("wrist");
  if (/farmer|yoke|carry/.test(n)) add("lower_back", "shoulder", "knee");
  return JOINTS.filter((x) => j.has(x));
}

/** كلمات بحث عربية تُضاف تلقائيًا حسب الاسم الإنجليزي (مصطلحات نوادٍ شائعة، ليست ترجمة للاسم). */
export const KEYWORD_ALIASES = [
  [/bench press/i, ["بنش", "بنش برس"]],
  [/squat/i, ["سكوات", "قرفصاء"]],
  [/deadlift/i, ["ديدلفت", "رفعة ميتة"]],
  [/pull-?ups?|chin-?ups?/i, ["عقلة", "بول اب"]],
  [/pulldown/i, ["سحب عالي", "لات بول داون"]],
  [/\brows?\b/i, ["تجديف", "سحب"]],
  [/curl/i, ["كيرل"]],
  [/lunge/i, ["لانجز", "طعن"]],
  [/\bdips?\b/i, ["متوازي", "ديبس"]],
  [/push-?ups?/i, ["ضغط", "بوش اب"]],
  [/fly(e|es)?\b|crossover/i, ["تفتيح", "فلاي"]],
  [/crunch|sit-?up/i, ["بطن", "كرنش"]],
  [/plank/i, ["بلانك"]],
  [/shrug/i, ["ترابيس", "شرق"]],
  [/lateral raise|side lat/i, ["رفرفة جانبي"]],
  [/calf|calves/i, ["سمانة", "بطة"]],
  [/stretch/i, ["إطالة", "استرتش"]],
  [/kettlebell/i, ["كيتل بل"]],
  [/smith/i, ["سميث"]],
  [/hip thrust/i, ["هيب ثرست"]],
  [/leg press/i, ["ليق برس", "دفع الأرجل"]],
  [/leg extension/i, ["ليق اكستنشن"]],
  [/leg curl/i, ["ليق كيرل"]],
  [/clean/i, ["كلين"]],
  [/snatch/i, ["سناتش", "خطف"]],
  [/tricep/i, ["ترايسبس"]],
  [/bicep/i, ["بايسبس"]],
  [/-SMR|foam/i, ["فوم رولر", "تدليك"]],
  [/jump|hop|bound/i, ["قفز", "نط"]],
  [/sprint|running|jogging/i, ["جري", "ركض"]],
];

// يولّد mapping.json: كل جزء في BodyParts3D (إصدار 3.0 / 20110915) ← مجموعتنا العضلية أو طبقة أساس.
// القواعد بالاسم التشريحي (بعد حذف left/right)، والناتج قائمة صريحة بمعرّفات FMA تُراجع وتُحفظ في جيت.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

/** المجموعات القابلة للاختيار: نفس MUSCLES في lib/domain/types.ts */
export const GROUP_RULES = {
  chest: ["clavicular part of pectoralis major", "sternocostal part of pectoralis major", "abdominal part of pectoralis major"],
  front_delts: ["clavicular part of deltoid"],
  side_delts: ["acromial part of deltoid"],
  rear_delts: ["spinal part of deltoid"],
  biceps: ["long head of biceps brachii", "short head of biceps brachii", "brachialis", "coracobrachialis"],
  triceps: ["long head of triceps brachii", "lateral head of triceps brachii", "medial head of triceps brachii", "anconeus"],
  forearms: [
    "brachioradialis", "extensor carpi radialis brevis", "extensor carpi radialis longus", "extensor digiti minimi",
    "extensor digitorum", "extensor indicis", "extensor pollicis brevis", "extensor pollicis longus", "abductor pollicis longus",
    "flexor carpi radialis", "flexor digitorum profundus", "flexor pollicis longus", "palmaris longus", "pronator quadratus",
    "supinator", "humeral head of extensor carpi ulnaris", "ulnar head of extensor carpi ulnaris",
    "humeral head of flexor carpi ulnaris", "ulnar head of flexor carpi ulnaris", "humeral head of pronator teres",
    "ulnar head of pronator teres", "humeroulnar head of flexor digitorum superficialis", "radial head of flexor digitorum superficialis",
  ],
  lats: ["latissimus dorsi", "teres major"],
  // وسط الظهر: المعينية + الجزء الأوسط والسفلي من شبه المنحرفة + تحت الشوكة والمدورة الصغيرة
  upper_back: ["rhomboid major", "rhomboid minor", "transverse part of trapezius", "ascending part of trapezius", "infraspinatus muscle", "teres minor", "supraspinatus"],
  traps: ["descending part of trapezius"],
  lower_back: ["iliocostalis lumborum", "iliocostalis thoracis", "longissimus thoracis", "spinalis thoracis", "multifidus", "quadratus lumborum"],
  abs: ["rectus abdominis", "pyramidalis"],
  obliques: ["external oblique", "internal oblique"],
  glutes: ["gluteus maximus"],
  quads: ["rectus femoris", "vastus lateralis", "vastus medialis", "vastus intermedius"],
  hamstrings: ["long head of biceps femoris", "short head of biceps femoris", "semitendinosus", "semimembranosus"],
  adductors: ["adductor brevis", "adductor longus", "adductor magnus", "adductor minimus", "gracilis", "pectineus"],
  abductors: ["gluteus medius", "gluteus minimus", "tensor fasciae latae"],
  calves: ["lateral head of gastrocnemius", "medial head of gastrocnemius", "soleus", "plantaris"],
  hip_flexors: ["iliacus", "psoas major", "sartorius"],
  neck: [
    "sternocleidomastoid", "scalenus anterior", "scalenus medius", "scalenus posterior", "splenius capitis", "splenius cervicis",
    "semispinalis capitis", "semispinalis cervicis", "levator scapulae", "longissimus capitis", "longissimus cervicis",
    "iliocostalis cervicis", "spinalis cervicis",
  ],
};

/** عضلات وأوتار غير قابلة للاختيار، تُرسم بلون محايد حتى لا تبقى فراغات. */
const BASE_MUSCLE = [
  "serratus anterior", "tibialis anterior", "fibularis brevis", "fibularis longus", "fibularis tertius", "extensor digitorum longus",
  "extensor hallucis longus", "flexor digitorum longus", "flexor hallucis longus", "tibialis posterior", "popliteus",
  "calcaneal tendon", "iliotibial tract", "linea alba", "inguinal ligament", "pectoralis minor", "subscapularis", "subclavius",
"external intercostal muscle", "transversus abdominis",
  "piriformis", "quadratus femoris", "obturator internus", "obturator externus", "gemellus inferior", "gemellus superior",
  "sternohyoid", "sternothyroid", "omohyoid", "thyrohyoid", "mylohyoid", "anterior belly of digastric", "posterior belly of digastric", "stylohyoid", "geniohyoid",
  "semispinalis thoracis", "interosseous membrane of forearm", "interosseous membrane of leg", "flexor retinaculum of wrist",
  // اليد والقدم
  "abductor digiti minimi of foot", "abductor digiti minimi of hand", "abductor hallucis", "abductor pollicis brevis",
  "deep head of flexor pollicis brevis", "superficial head of flexor pollicis brevis", "flexor digiti minimi brevis of foot",
  "flexor digiti minimi brevis of hand", "flexor digitorum brevis", "extensor digitorum brevis", "extensor hallucis brevis",
  "oblique head of adductor pollicis", "transverse head of adductor pollicis", "opponens digiti minimi of hand", "opponens pollicis",
  "set of dorsal interossei of hand", "set of dorsal interossei of foot", "set of lumbricals of hand", "set of palmar interossei of hand",
  "long plantar ligament", "flexor accessorius", "oblique head of adductor hallucis", "transverse head of adductor hallucis",
  "medial head of flexor hallucis brevis", "lateral head of flexor hallucis brevis",
  // الرأس
  "temporalis", "superficial part of masseter", "deep part of masseter", "frontalis", "occipitalis", "aponeurosis of epicranius",
  "orbicularis oris", "orbital part of orbicularis oculi", "palpebral part of orbicularis oculi", "buccinator", "zygomaticus major",
  "zygomaticus minor", "nasalis", "procerus", "mentalis", "depressor anguli oris", "depressor labii inferioris", "risorius",
  "levator labii superioris", "levator labii superioris alaeque nasi", "levator anguli oris", "corrugator supercilii", "temporoparietalis",
  "depressor septi nasi",
];

const BONE_RE = [
  /vertebra$/, /^intervertebral disk/, /rib$/, /costal cartilage$/, /phalanx/, /metacarpal bone$/, /metatarsal bone$/,
  /cuneiform bone$/, /tooth$/,
];
const BONE = new Set([
  "atlas", "axis", "body of sternum", "manubrium", "xiphoid process", "clavicle", "scapula", "humerus", "radius", "ulna", "hip bone",
  "sacrum", "femur", "patella", "tibia", "fibula", "calcaneus", "talus", "cuboid bone", "navicular bone of foot", "capitate", "hamate",
  "lunate", "pisiform", "scaphoid", "trapezium", "trapezoid", "triquetral", "sesamoid bone of foot", "frontal bone", "parietal bone",
  "occipital bone", "temporal bone", "sphenoid bone", "ethmoid", "mandible", "maxilla", "nasal bone", "zygomatic bone", "lacrimal bone",
  "palatine bone", "vomer", "inferior nasal concha", "hyoid bone", "thyroid cartilage", "set of nasal cartilages", "coccyx",
]);
const SKIN = new Set(["skin"]);
const SOFT = new Set(["ear", "eyeball"]);

function classify(name) {
  const base = name.replace(/\b(left|right)\b ?/g, "").trim();
  for (const [g, list] of Object.entries(GROUP_RULES)) if (list.includes(base)) return { layer: g, base };
  if (BASE_MUSCLE.includes(base)) return { layer: "base_muscle", base };
  if (BONE.has(base) || BONE_RE.some((r) => r.test(base))) return { layer: "base_bone", base };
  if (SKIN.has(base)) return { layer: "base_skin", base };
  if (SOFT.has(base)) return { layer: "base_soft", base };
  return { layer: null, base };
}

function main() {
  const names = new Map();
  for (const line of readFileSync(path.join(here, "meta/parts_list_e.txt"), "utf8").split("\n")) {
    const [id, en] = line.split("\t");
    if (id && en) names.set(id.replaceAll('"', ""), en.trim());
  }
  const stlDir = path.join(here, "raw/src/assets/BodyParts3D_data/stl");
  if (!existsSync(stlDir)) throw new Error("شغّل download.mjs أولًا");
  const ids = readdirSync(stlDir).filter((f) => f.endsWith(".stl")).map((f) => f.slice(0, -4)).sort();
  const layers = {};
  const unused = [];
  for (const id of ids) {
    const name = names.get(id);
    if (!name) throw new Error(`لا اسم للجزء ${id}`);
    const { layer } = classify(name);
    const side = /\bleft\b/.test(name) ? "L" : /\bright\b/.test(name) ? "R" : "M";
    if (!layer) { unused.push({ id, name }); continue; }
    (layers[layer] ??= []).push({ id, name, side });
  }
  // كل قاعدة لازم تطابق جزءًا واحدًا على الأقل، وإلا فيه خطأ إملائي.
  for (const [g, list] of Object.entries(GROUP_RULES))
    for (const n of list)
      if (!layers[g]?.some((p) => p.name.replace(/\b(left|right)\b ?/g, "").trim() === n)) throw new Error(`قاعدة بلا تطابق: ${g} ← ${n}`);
  for (const n of BASE_MUSCLE)
    if (!layers.base_muscle.some((p) => p.name.replace(/\b(left|right)\b ?/g, "").trim() === n)) throw new Error(`قاعدة بلا تطابق: base_muscle ← ${n}`);
  const out = {
    source: "BodyParts3D 3.0 (20110915), mirror github.com/Kevin-Mattheus-Moerman/BodyParts3D @ 2c83c698788cff57f6317bddcf712e7acfbea7d8",
    note: "L/R/M = يسار/يمين/منتصف. المجموعات = MUSCLES في lib/domain/types.ts. base_* غير قابلة للاختيار.",
    layers,
    unused,
  };
  writeFileSync(path.join(here, "mapping.json"), JSON.stringify(out, null, 1) + "\n");
  for (const [k, v] of Object.entries(layers)) console.log(k.padEnd(12), v.length);
  console.log("unused", unused.length);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();

#!/usr/bin/env node
// مستورد مكتبة التمارين: يحوّل free-exercise-db إلى شكل Exercise، يدمج المحتوى اليدوي
// (curated/) وتمارين برنامج المالك، ويكتب data/exercises و lib/exercises/chunks.generated.ts.
//   node tools/exercises/import.mjs                 بيانات فقط (الصور الموجودة على القرص تُسجَّل)
//   node tools/exercises/import.mjs --images        يعالج الصور أيضًا (sharp من node_modules المشروع)
//   --images-from <dir>   مجلد exercises/ من نسخة محلية للمستودع (وإلا تُنزَّل كل صورة)
//   --refresh             يعيد تنزيل exercises.json     --force   يعيد ضغط الصور الموجودة
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import * as R from "./rules.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const RAW = path.join(HERE, "raw");
const CUR = path.join(HERE, "curated");
const OUT = path.join(ROOT, "data/exercises");
const PUB = path.join(ROOT, "public/exercises");
const SRC_URL = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/";
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);

const IMAGE_SOURCE = "yuhonas/free-exercise-db (upstream: wrkout/exercises.json)";
const IMAGE_LICENSE = "unverified: repo is Unlicense, but its README says image copyright is not confirmed (issue #13)";

const fail = (m) => { console.error("خطأ: " + m); process.exit(1); };
const uniq = (a) => [...new Set(a)];
const list = (s) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);

async function download(url, file) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
}

/* ---------- توحيد المصطلحات مع مفردات المالك ---------- */
const HARMONIZE = [
  [/كيرل الرسغ/g, "ثني الرسغ"], [/كيرل الأصابع/g, "ثني الأصابع"], [/كيرل هامر/g, "هامر"], [/كيرل/g, "بايسبس"],
  [/البار المتعرج/g, "البار زد"], [/للأرداف/g, "للمقعدة"], [/الأرداف/g, "المقعدة"], [/(^|\s)طعن(?=\s|$)/g, "$1طعنات"],
  [/رفرفة (جانبي|خلفي|أمامي)(?!ة)/g, "رفرفة $1ة"],
  [/سحب عالي أمامي/g, "سحب أمامي"], [/سحب عالي(?! سومو)/g, "سحب أمامي"],
  [/ضغط بنش مائل/g, "ضغط مائل"], [/ضغط بنش منحدر/g, "ضغط منحدر"], [/ضغط بنش/g, "بنش برس"],
  [/ على سميث/g, " بالسميث"], [/دفع ترايسبس بالكيبل/g, "ترايسبس كيبل"], [/دفع ترايسبس/g, "ترايسبس كيبل"],
  [/(^|\s)جلوس(?=\s|$)/g, "$1جالس"], [/(^|\s)وقوف(?=\s|$)/g, "$1واقف"],
  [/حبال المعركة/g, "حبال القتال"], [/مشية المزارع/g, "حمل المزارع"],
];
const harmonize = (s) => HARMONIZE.reduce((acc, [re, to]) => acc.replace(re, to), s);
const TEXT_FIX = (s) => s.replace(/الأرداف/g, "المقعدة");

const BREATHING = {
  press: { ar: "شهيق مع إنزال الوزن، وزفير مع دفعه.", en: "Inhale as you lower the weight, exhale as you push." },
  pull: { ar: "زفير مع السحب، وشهيق مع الرجوع.", en: "Exhale as you pull, inhale as you return." },
  lift: { ar: "زفير في مرحلة الجهد (الرفع)، وشهيق مع الإنزال البطيء.", en: "Exhale on the effort (the lift), inhale as you lower slowly." },
  brace: { ar: "نفس عميق وشد البطن قبل النزول، وحبسه في أثقل نقطة، ثم زفير مع الصعود.", en: "Take a deep breath and brace before descending, hold it through the hardest point, then exhale on the way up." },
  hold: { ar: "تنفس هادئ ومنتظم طوال التمرين دون حبس النفس.", en: "Breathe calmly and steadily throughout; do not hold your breath." },
  stretch: { ar: "شهيق من الأنف وزفير طويل، ومع كل زفير إرخاء العضلة أكثر دون ارتداد.", en: "Inhale through the nose and exhale long; relax further into the stretch with each exhale, no bouncing." },
  cardio: { ar: "تنفس بإيقاع ثابت؛ العجز عن قول جملة كاملة يعني أن الشدة فوق المتوسطة.", en: "Breathe in a steady rhythm; if you cannot say a full sentence you are above moderate intensity." },
  crunch: { ar: "زفير مع الانقباض، وشهيق مع الرجوع.", en: "Exhale as you contract, inhale as you return." },
  explosive: { ar: "زفير قوي لحظة الدفع، وشهيق مع الرجوع لوضع البداية.", en: "Exhale sharply on the drive, inhale as you reset." },
};

/* ---------- قراءة الملفات اليدوية ---------- */
function parseNames() {
  const m = new Map();
  for (const line of fs.readFileSync(path.join(CUR, "names.txt"), "utf8").split("\n")) {
    if (!line.trim()) continue;
    const i = line.indexOf("=");
    const [name, al] = line.slice(i + 1).split("|");
    m.set(line.slice(0, i), { name: name.trim(), aliases: al ? al.split(";").map((x) => x.trim()).filter(Boolean) : [] });
  }
  return m;
}

const pair = (v) => { const i = v.indexOf(" // "); if (i < 0) fail("سطر بدون ترجمة: " + v); return { ar: v.slice(0, i).trim(), en: v.slice(i + 4).trim() }; };

function parseTop() {
  const entries = [];
  const files = fs.readdirSync(CUR).filter((f) => /^top-.*\.txt$/.test(f)).sort();
  files.forEach((file, fileIndex) => {
    let cur = null;
    for (const raw of fs.readFileSync(path.join(CUR, file), "utf8").split("\n")) {
      const line = raw.trim();
      if (!line) continue;
      const head = line.match(/^([#+]) (.+)$/);
      if (head) {
        const parts = head[2].split("|").map((x) => x.trim());
        const added = head[1] === "+";
        cur = { added, file, fileIndex, id: parts[0], tier: Number(parts[1].slice(1)), nameAr: parts[2], nameEn: added ? parts[3] : undefined,
          aliases: (parts[added ? 4 : 3] ?? "").split(";").map((x) => x.trim()).filter(Boolean), steps: [], stepOverrides: {}, mistakes: [], f: {} };
        if (!cur.id || !cur.nameAr || Number.isNaN(cur.tier) || (added && !cur.nameEn)) fail(`ترويسة ناقصة في ${file}: ${line}`);
        entries.push(cur);
        continue;
      }
      const m = line.match(/^([a-z]+\d*): (.*)$/);
      if (!m || !cur) fail(`سطر غير مفهوم في ${file}: ${line}`);
      const [, k, v] = m;
      if (k === "s") cur.steps.push(pair(v));
      else if (/^s\d+$/.test(k)) cur.stepOverrides[Number(k.slice(1))] = pair(v);
      else if (k === "x") cur.mistakes.push(pair(v));
      else cur.f[k] = v;
    }
  });
  return entries;
}

function parseOwner() {
  const owners = []; const alts = new Map(); const barbell = new Map();
  let cur = null;
  for (const raw of fs.readFileSync(path.join(CUR, "owner.txt"), "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let m;
    if ((m = line.match(/^@ (.+)$/))) {
      const [id, base, cueEn] = m[1].split("|").map((x) => x.trim());
      cur = { id, base, cueEn, f: {} }; owners.push(cur);
    } else if ((m = line.match(/^= (.+)$/))) {
      const [en, id, ar] = m[1].split("|").map((x) => x.trim()); alts.set(en, { id, ar: ar === "-" ? null : ar });
    } else if ((m = line.match(/^B= (.+)$/))) {
      const [en, id, ar, cueEn] = m[1].split("|").map((x) => x.trim()); barbell.set(en, { id, ar, cueEn });
    } else if ((m = line.match(/^([a-z]+): (.*)$/)) && cur) cur.f[m[1]] = m[2];
    else fail("سطر غير مفهوم في owner.txt: " + line);
  }
  return { owners, alts, barbell };
}

const splitMuscles = (v) => { const [p, s] = v.split(">"); return { primary: list(p), secondary: list(s) }; };
const OWNER_MUSCLE = { fdelt: "front_delts", sdelt: "side_delts", rdelt: "rear_delts", midback: "upper_back", lowback: "lower_back", hams: "hamstrings" };

/* ---------- البناء ---------- */
async function main() {
  const rawFile = path.join(RAW, "exercises.json");
  if (!fs.existsSync(rawFile) || flag("--refresh")) { console.log("تنزيل exercises.json ..."); await download(SRC_URL + "dist/exercises.json", rawFile); }
  const source = JSON.parse(fs.readFileSync(rawFile, "utf8"));
  const names = parseNames();
  const top = parseTop();
  const { owners, alts, barbell } = parseOwner();
  const program = JSON.parse(fs.readFileSync(path.join(ROOT, "data/programs/program.json"), "utf8"));

  /** @type {Map<string, any>} */
  const ex = new Map();
  const sourceIdOf = {};
  for (const src of source) {
    const id = R.toId(src.id);
    if (ex.has(id)) fail("معرف مكرر من المصدر: " + id);
    const n = names.get(src.id);
    if (!n) fail("لا يوجد اسم عربي لـ " + src.id);
    const category = R.mapCategory(src);
    const { primary, secondary } = R.mapMuscles(src);
    const equipment = R.mapEquipment(src);
    const kw = R.KEYWORD_ALIASES.filter(([re]) => re.test(src.name)).flatMap(([, a]) => a);
    const nameAr = harmonize(n.name);
    ex.set(id, {
      id, sourceId: src.id, name: { ar: nameAr, en: src.name },
      aliases: uniq([...(nameAr !== n.name ? [n.name] : []), ...n.aliases, ...kw]),
      category, primary, secondary, equipment,
      loadType: R.mapLoadType(src, equipment, category), level: R.mapLevel(src),
      places: R.mapPlaces(src, equipment, category), stressedJoints: R.mapJoints(src.name, primary, equipment, category),
      unilateral: R.mapUnilateral(src.name) || undefined, mechanic: src.mechanic ?? "compound",
      steps: { ar: [], en: src.instructions.map((s) => s.trim()).filter(Boolean) },
      srcImages: src.images, curated: false,
    });
    sourceIdOf[src.id] = id;
  }

  // المحتوى اليدوي
  const topById = new Map(top.map((t) => [t.id, t]));
  if (topById.size !== top.length) fail("معرف مكرر في ملفات top");
  const resolveText = (t, seen = []) => {
    if (seen.includes(t.id)) fail("وراثة دائرية: " + t.id);
    let steps = t.steps, mistakes = t.mistakes, b = t.f.b;
    if (t.f.i) {
      const base = topById.get(t.f.i) ?? fail(`${t.id} يرث من مدخل غير موجود ${t.f.i}`);
      const inh = resolveText(base, [...seen, t.id]);
      if (!steps.length) steps = inh.steps.map((s, i) => t.stepOverrides[i + 1] ?? s);
      if (!mistakes.length) mistakes = inh.mistakes;
      b ??= inh.b;
    }
    if (!steps.length || !mistakes.length || !b) fail(`${t.id}: نص ناقص (خطوات/أخطاء/تنفس)`);
    if (!BREATHING[b]) fail(`${t.id}: مفتاح تنفس مجهول ${b}`);
    return { steps, mistakes, b };
  };
  for (const t of top) {
    let e = ex.get(t.id);
    if (t.added) {
      if (e) fail("مدخل مضاف يصطدم بمعرف من المصدر: " + t.id);
      for (const k of ["c", "k", "v", "p", "q", "l", "j"]) if (!t.f[k]) fail(`${t.id}: الحقل ${k} مطلوب للتمارين المضافة`);
      e = { id: t.id, name: { ar: t.nameAr, en: t.nameEn }, aliases: [], srcImages: [], secondary: [] };
      ex.set(t.id, e);
    } else if (!e) fail("مدخل يدوي بلا مصدر: " + t.id);
    const f = t.f;
    if (!t.added) { const h = harmonize(t.nameAr); e.aliases = uniq([...(h !== t.nameAr ? [t.nameAr] : []), ...(e.name.ar !== h ? [] : []), ...e.aliases]); e.name.ar = h; }
    e.aliases = uniq([...t.aliases, ...e.aliases]);
    if (f.c) e.category = f.c;
    if (f.k) e.mechanic = f.k;
    if (f.v) e.level = f.v;
    if (!f.p) fail(`${t.id}: العضلات (p:) مطلوبة`);
    Object.assign(e, splitMuscles(f.p));
    if (f.q) e.equipment = list(f.q);
    if (f.l) e.loadType = f.l;
    if (f.j) e.stressedJoints = list(f.j);
    if (f.u) e.unilateral = true;
    if (t.added) {
      const pseudo = { name: t.nameEn, category: "" };
      e.places = f.w ? list(f.w) : R.mapPlaces(pseudo, e.equipment, e.category);
    } else if (f.w) e.places = list(f.w);
    else if (f.q || f.c) e.places = R.mapPlaces({ name: e.name.en, category: "" }, e.equipment, e.category);
    if ((f.c === "stretch" || f.c === "mobility" || e.category === "stretch" || e.category === "mobility") && !f.l) e.loadType = "time";
    const txt = resolveText(t);
    e.steps = { ar: txt.steps.map((s) => TEXT_FIX(s.ar)), en: txt.steps.map((s) => s.en) };
    e.mistakes = { ar: txt.mistakes.map((s) => TEXT_FIX(s.ar)), en: txt.mistakes.map((s) => s.en) };
    e.breathing = { ...BREATHING[txt.b] };
    e.easierId = f.e; e.harderId = f.h; e.alternativeIds = list(f.a);
    if (e.category === "stretch" || e.category === "mobility") e.mechanic = "isolation";
    if (!f.w && e.equipment.length === 1 && e.equipment[0] === "bench") e.places = ["gym", "home"];
    e.curated = true; e.tier = t.tier; e.fileIndex = t.fileIndex; e.order = top.indexOf(t);
  }

  // تمارين المالك: المعرف والاسم والعضلات من ملفه
  const ownerEx = new Map(); // id -> أول ظهور
  for (const d of program.days) for (const g of d.groups) for (const o of g.exercises) if (!ownerEx.has(o.id)) ownerEx.set(o.id, o);
  const redirects = {};
  const mapOwnerMuscle = (m) => { const x = OWNER_MUSCLE[m] ?? m; if (!R.MUSCLES.includes(x)) fail("عضلة مجهولة في برنامج المالك: " + m); return x; };
  const ownerDefs = new Map(owners.map((o) => [o.id, o]));
  let ownerOrder = 0;
  for (const [oid, o] of ownerEx) {
    const def = ownerDefs.get(oid) ?? fail("تمرين في برنامج المالك بلا تعريف في owner.txt: " + oid);
    const e = ex.get(def.base) ?? fail(`${oid}: المدخل الأساسي غير موجود ${def.base}`);
    if (!e.curated) fail(`${oid}: المدخل الأساسي ${def.base} بلا نص يدوي`);
    if (def.base !== oid) { if (ex.has(oid)) fail("معرف المالك يصطدم بمدخل آخر: " + oid); ex.delete(def.base); redirects[def.base] = oid; }
    e.aliases = uniq([e.name.ar, ...(e.name.en !== o.nameEn ? [e.name.en] : []), ...e.aliases].filter((a) => a !== o.nameAr));
    e.id = oid; e.name = { ar: o.nameAr, en: o.nameEn };
    e.primary = uniq(o.primaryMuscles.map(mapOwnerMuscle));
    e.secondary = uniq(o.secondaryMuscles.map(mapOwnerMuscle)).filter((m) => !e.primary.includes(m));
    const drop = list(def.f.ds).map(Number);
    const keep = (arr) => arr.filter((_, i) => !drop.includes(i + 1));
    e.steps = { ar: [o.cueAr, ...keep(e.steps.ar)], en: [def.cueEn, ...keep(e.steps.en)] };
    if (def.f.l) e.loadType = def.f.l;
    if (def.f.c) e.category = def.f.c;
    if (def.f.q) e.equipment = list(def.f.q);
    e.owner = true; e.tier = 0; e.order = ownerOrder++;
    ex.set(oid, e);
  }
  for (const o of owners) if (!ownerEx.has(o.id)) fail("تعريف في owner.txt لتمرين غير موجود في البرنامج: " + o.id);
  const redirect = (id) => (id && redirects[id]) || id;

  // بدائل المالك وخيارات البار
  const ownerMap = {};
  const altLabels = new Map(); // id -> تسميات المالك
  for (const [oid, o] of ownerEx) {
    const a = o.alternative ? (alts.get(o.alternative.nameEn) ?? fail(`بديل غير معرّف في owner.txt: ${o.alternative.nameEn}`)) : null;
    const b = o.barbellOptionFromWeek5 ? (barbell.get(o.barbellOptionFromWeek5.nameEn) ?? fail(`خيار بار غير معرّف: ${o.barbellOptionFromWeek5.nameEn}`)) : null;
    ownerMap[oid] = { alternativeId: a ? a.id : null, barbellOptionId: b ? b.id : null,
      alternativeLabelAr: o.alternative?.nameAr ?? null, barbellOptionLabelAr: o.barbellOptionFromWeek5?.nameAr ?? null };
  }
  for (const d of program.days) for (const g of d.groups) for (const o of g.exercises) {
    if (o.alternative) { const a = alts.get(o.alternative.nameEn) ?? fail("بديل غير معرّف: " + o.alternative.nameEn); (altLabels.get(a.id) ?? altLabels.set(a.id, new Set()).get(a.id)).add(o.alternative.nameAr).add(o.alternative.nameEn); }
  }
  for (const [, a] of alts) {
    const e = ex.get(a.id) ?? fail("معرف بديل غير موجود في المكتبة: " + a.id);
    if (!e.curated) fail("بديل للمالك بلا نص يدوي: " + a.id);
    if (a.ar && !e.owner && e.name.ar !== a.ar) { e.aliases.unshift(e.name.ar); e.name.ar = a.ar; }
    e.aliases = uniq([...e.aliases, ...(altLabels.get(a.id) ?? [])]).filter((x) => x !== e.name.ar && x !== e.name.en);
    e.ownerLinked = true;
  }
  const barbellCue = new Map();
  for (const [, o] of ownerEx) if (o.barbellOptionFromWeek5) barbellCue.set(o.barbellOptionFromWeek5.nameEn, o.barbellOptionFromWeek5);
  for (const [en, b] of barbell) {
    const e = ex.get(b.id) ?? fail("خيار بار غير موجود: " + b.id);
    const src = barbellCue.get(en) ?? fail("خيار بار غير مستخدم في البرنامج: " + en);
    e.aliases = uniq([e.name.ar, en, ...e.aliases]).filter((x) => x !== b.ar && x !== e.name.en);
    e.name.ar = b.ar;
    e.steps = { ar: [src.cueAr, ...e.steps.ar], en: [b.cueEn, ...e.steps.en] };
    e.ownerLinked = true;
  }

  // المراجع
  for (const e of ex.values()) {
    for (const k of ["easierId", "harderId"]) { e[k] = redirect(e[k]); if (e[k] === e.id) e[k] = undefined; if (e[k] && !ex.has(e[k])) fail(`${e.id}: ${k} يشير لمعرف غير موجود ${e[k]}`); }
    if (e.alternativeIds) {
      e.alternativeIds = uniq(e.alternativeIds.map(redirect)).filter((x) => x !== e.id);
      for (const a of e.alternativeIds) if (!ex.has(a)) fail(`${e.id}: بديل غير موجود ${a}`);
    }
  }
  for (const [oid, m] of Object.entries(ownerMap)) {
    const e = ex.get(oid);
    if (m.alternativeId) e.alternativeIds = [m.alternativeId, ...e.alternativeIds.filter((x) => x !== m.alternativeId)];
    if (m.barbellOptionId && !e.alternativeIds.includes(m.barbellOptionId)) e.alternativeIds.push(m.barbellOptionId);
  }

  // الشيوع: تمارين المالك أولًا بترتيب برنامجه، ثم الفئات 1..3 بالتناوب بين الملفات
  const curated = [...ex.values()].filter((e) => e.curated);
  const ranked = curated.filter((e) => e.owner).sort((a, b) => a.order - b.order);
  for (const tier of [1, 2, 3]) {
    const groups = new Map();
    for (const e of curated.filter((x) => !x.owner && x.tier === tier).sort((a, b) => a.order - b.order)) (groups.get(e.fileIndex) ?? groups.set(e.fileIndex, []).get(e.fileIndex)).push(e);
    const queues = [...groups.values()];
    while (queues.some((q) => q.length)) for (const q of queues) if (q.length) ranked.push(q.shift());
  }
  ranked.forEach((e, i) => { e.popularity = i + 1; });

  // المراجعة الثانية
  const reviewFile = path.join(CUR, "review.json");
  const review = fs.existsSync(reviewFile) ? JSON.parse(fs.readFileSync(reviewFile, "utf8")) : { passed: [], imagesVisuallyChecked: [], imageMismatch: [] };
  const passed = new Set(review.passed);
  for (const id of [...passed, ...review.imagesVisuallyChecked, ...(review.imageMismatch ?? [])]) if (!ex.has(id)) fail("review.json يشير لمعرف غير موجود: " + id);

  // الصور
  const fromDir = opt("--images-from");
  const hashOwners = new Map();
  const srcPath = async (rel) => {
    if (fromDir) { const p = path.join(fromDir, rel); return fs.existsSync(p) ? p : null; }
    const p = path.join(RAW, "images", rel);
    if (!fs.existsSync(p)) { try { await download(SRC_URL + "exercises/" + rel, p); } catch { return null; } }
    return p;
  };
  if (flag("--images")) {
    const sharp = (await import("sharp")).default;
    let done = 0, skipped = 0;
    for (const e of ex.values()) {
      for (let i = 0; i < e.srcImages.length; i++) {
        const dest = path.join(PUB, e.id, `${i}.jpg`);
        const sp = await srcPath(e.srcImages[i]);
        if (!sp) { console.warn("صورة مفقودة في المصدر: " + e.srcImages[i]); continue; }
        const h = crypto.createHash("sha1").update(fs.readFileSync(sp)).digest("hex");
        (hashOwners.get(h) ?? hashOwners.set(h, new Set()).get(h)).add(e.id);
        if (fs.existsSync(dest) && !flag("--force")) { skipped++; continue; }
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        const hi = e.curated;
        await sharp(sp).resize({ width: hi ? 720 : 520, withoutEnlargement: true }).jpeg({ quality: hi ? 70 : 55, mozjpeg: true, progressive: true }).toFile(dest);
        done++;
      }
    }
    console.log(`الصور: عولج ${done}، موجود مسبقًا ${skipped}`);
    const dup = [...hashOwners.values()].filter((s) => s.size > 1).map((s) => [...s].sort());
    fs.writeFileSync(path.join(CUR, "image-duplicates.json"), JSON.stringify(dup, null, 1) + "\n");
  }
  const dupFile = path.join(CUR, "image-duplicates.json");
  const dupIds = new Set(fs.existsSync(dupFile) ? JSON.parse(fs.readFileSync(dupFile, "utf8")).flat() : []);
  const mismatch = new Set(review.imageMismatch ?? []);
  const seen = new Set(review.imagesVisuallyChecked);

  /* ---------- الإخراج ---------- */
  const order = (a, b) => (a.popularity ?? 1e9) - (b.popularity ?? 1e9) || a.id.localeCompare(b.id);
  const all = [...ex.values()].sort(order);
  const index = []; const chunks = {}; const stats = { total: all.length, fromSource: 0, added: 0, ownerProgram: 0, curatedText: 0, fullyReviewed: 0, nameOnly: 0, withImages: 0, imageFiles: 0, imagesVisuallyChecked: review.imagesVisuallyChecked.length, imageReviewTrue: 0, duplicateImageExercises: 0 };
  for (const e of all) {
    for (const m of [...e.primary, ...e.secondary]) if (!R.MUSCLES.includes(m)) fail(`${e.id}: عضلة مجهولة ${m}`);
    for (const q of e.equipment) if (!R.EQUIPMENT.includes(q)) fail(`${e.id}: معدة مجهولة ${q}`);
    for (const j of e.stressedJoints) if (!R.JOINTS.includes(j)) fail(`${e.id}: مفصل مجهول ${j}`);
    for (const p of e.places) if (!R.PLACES.includes(p)) fail(`${e.id}: مكان مجهول ${p}`);
    if (!R.LOAD_TYPES.includes(e.loadType)) fail(`${e.id}: loadType مجهول ${e.loadType}`);
    if (!R.CATEGORIES.includes(e.category)) fail(`${e.id}: تصنيف مجهول ${e.category}`);
    if (!R.LEVELS.includes(e.level)) fail(`${e.id}: مستوى مجهول ${e.level}`);
    if (!e.primary.length) fail(`${e.id}: بلا عضلة أساسية`);
    const images = e.srcImages.map((_, i) => `/exercises/${e.id}/${i}.jpg`).filter((p) => fs.existsSync(path.join(ROOT, "public", p)));
    if (!e.curated && e.equipment.includes("smith")) e.loadType = "barbell_total";
    const ok = e.curated && passed.has(e.id);
    const entry = {
      id: e.id, name: e.name, aliases: uniq(e.aliases).filter((a) => a && a !== e.name.ar && a !== e.name.en),
      category: e.category, primary: e.primary, secondary: e.secondary.filter((m) => !e.primary.includes(m)), equipment: e.equipment,
      loadType: e.loadType, level: e.level, places: e.places, stressedJoints: R.JOINTS.filter((j) => e.stressedJoints.includes(j)),
      ...(e.unilateral ? { unilateral: true } : {}), mechanic: e.mechanic,
      ...(e.easierId ? { easierId: e.easierId } : {}), ...(e.harderId ? { harderId: e.harderId } : {}),
      ...(e.alternativeIds?.length ? { alternativeIds: e.alternativeIds } : {}),
      media: images.length ? { images, imageSource: IMAGE_SOURCE, imageLicense: IMAGE_LICENSE } : { images: [] },
      review: { muscles: ok, text: ok, image: images.length > 0 && images.length === e.srcImages.length && (!dupIds.has(e.id) || seen.has(e.id)) && !mismatch.has(e.id), video: false },
      ...(e.popularity ? { popularity: e.popularity } : {}),
      ...(e.sourceId ? { sourceId: e.sourceId } : {}),
    };
    index.push(entry);
    const chunk = e.primary[0];
    (chunks[chunk] ??= {})[e.id] = { steps: e.steps, ...(e.mistakes ? { mistakes: e.mistakes } : {}), ...(e.breathing ? { breathing: e.breathing } : {}) };
    stats.fromSource += e.sourceId ? 1 : 0; stats.added += e.sourceId ? 0 : 1; stats.ownerProgram += e.owner ? 1 : 0;
    stats.curatedText += e.curated ? 1 : 0; stats.fullyReviewed += ok ? 1 : 0; stats.nameOnly += e.curated ? 0 : 1;
    stats.withImages += images.length ? 1 : 0; stats.imageFiles += images.length; stats.imageReviewTrue += entry.review.image ? 1 : 0;
    stats.duplicateImageExercises += dupIds.has(e.id) && images.length ? 1 : 0;
  }
  if (new Set(index.map((e) => e.id)).size !== index.length) fail("معرفات مكررة في الناتج");

  fs.mkdirSync(path.join(OUT, "detail"), { recursive: true });
  for (const f of fs.readdirSync(path.join(OUT, "detail"))) fs.unlinkSync(path.join(OUT, "detail", f));
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index) + "\n");
  for (const [k, v] of Object.entries(chunks)) fs.writeFileSync(path.join(OUT, "detail", `${k}.json`), JSON.stringify(v) + "\n");
  const bySource = {}; for (const e of all) if (e.sourceId) bySource[e.sourceId] = e.id;
  fs.writeFileSync(path.join(OUT, "source-ids.json"), JSON.stringify({ rule: "id = lowercase(sourceId) with every run of non [a-z0-9] replaced by '-'; owner-program ids override (see redirects)", bySourceId: bySource, redirects }, null, 1) + "\n");
  fs.writeFileSync(path.join(OUT, "owner-program-map.json"), JSON.stringify(ownerMap, null, 1) + "\n");
  fs.writeFileSync(path.join(OUT, "stats.json"), JSON.stringify(stats, null, 1) + "\n");
  const keys = Object.keys(chunks).sort();
  fs.mkdirSync(path.join(ROOT, "lib/exercises"), { recursive: true });
  fs.writeFileSync(path.join(ROOT, "lib/exercises/chunks.generated.ts"),
    `// ملف مولَّد من tools/exercises/import.mjs — لا يُعدَّل يدويًا.\ntype Loader = () => Promise<{ default: unknown }>;\n\n/** تفاصيل التمارين مقسمة حسب العضلة الأساسية الأولى؛ كل ملف يُحمَّل عند الحاجة فقط. */\nexport const DETAIL_CHUNKS: Record<string, Loader> = {\n${keys.map((k) => `  ${k}: () => import("@/data/exercises/detail/${k}.json"),`).join("\n")}\n};\n`);
  console.log(stats);
  if (flag("--table")) for (const e of all.filter((x) => x.curated)) console.log([e.popularity, e.id, e.name.ar, e.primary.join(",") + ">" + e.secondary.join(","), e.equipment.join("+"), e.loadType, e.level, e.category, e.mechanic, e.places.join("/"), e.stressedJoints.join(","), e.unilateral ? "U" : ""].join(" | "));
}
main();

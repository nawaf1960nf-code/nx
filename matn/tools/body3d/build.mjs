// يبني public/models/body-male.glb و body-female.glb من أجزاء BodyParts3D.
// الخطوات: قراءة STL ← تحويل المحاور ← تبسيط كل جزء ← حذف ما لا يُرى من الخارج ← دمج كل مجموعة في شبكة واحدة
// ← (للأنثى) تعديل النِّسب ← لحام + تكميم + ضغط meshopt ← GLB.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { weld, quantize, reorder, prune, dedup } from "@gltf-transform/functions";
import { MeshoptSimplifier, MeshoptEncoder } from "meshoptimizer";
import { readStlWelded } from "./lib-stl.mjs";
import { cullHidden, reveal } from "./lib-visibility.mjs";
import { femaleMorph } from "./lib-morph.mjs";
import { cropSkin } from "./lib-skin.mjs";
import { outline2d } from "./lib-outline.mjs";
import { GROUP_RULES } from "./make-mapping.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const STL = path.join(here, "raw/src/assets/BodyParts3D_data/stl");
const CACHE = path.join(here, "raw/cache");
const OUT = path.resolve(here, "../../public/models");
const args = new Set(process.argv.slice(2));

/** خطأ التبسيط المسموح بالمليمتر لكل طبقة (قبل حذف المخفي). */
const ERR_MM = { muscle: 0.45, base_muscle: 0.9, base_bone: 0.9, base_soft: 0.8, base_skin: 0.7 };
const errFor = (layer) => ERR_MM[layer] ?? ERR_MM.muscle;

await MeshoptSimplifier.ready;
await MeshoptEncoder.ready;

/** BodyParts3D: مم، Z للأعلى، الأمام −Y، يمين الجسم −X. ثري: متر، Y للأعلى، الأمام +Z، يمين الجسم −X. */
const Z_CENTER = 0.085; // يجعل محور الدوران يمر بمنتصف الجسم
function toThree(p) {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    out[i] = p[i] / 1000;
    out[i + 1] = p[i + 2] / 1000;
    out[i + 2] = -p[i + 1] / 1000 - Z_CENTER;
  }
  return out;
}

function compact(positions, indices) {
  const remap = new Int32Array(positions.length / 3).fill(-1);
  const pos = [];
  const idx = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const v = indices[i];
    if (remap[v] < 0) {
      remap[v] = pos.length / 3;
      pos.push(positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]);
    }
    idx[i] = remap[v];
  }
  return { positions: new Float32Array(pos), indices: idx };
}

function simplifyPart(mesh, errMm) {
  const scale = MeshoptSimplifier.getScale(mesh.positions, 3); // بالمتر
  const targetError = errMm / 1000 / scale;
  const [idx] = MeshoptSimplifier.simplify(mesh.indices, mesh.positions, 3, 0, targetError, []);
  return compact(mesh.positions, idx);
}

function loadPart(id, layer) {
  const err = errFor(layer);
  mkdirSync(CACHE, { recursive: true });
  const f = path.join(CACHE, `${id}-${err}-c.bin`);
  if (existsSync(f) && statSync(f).mtimeMs > statSync(path.join(STL, id + ".stl")).mtimeMs) {
    const b = readFileSync(f);
    const nv = b.readUInt32LE(0), ni = b.readUInt32LE(4);
    return {
      positions: new Float32Array(b.buffer.slice(b.byteOffset + 8, b.byteOffset + 8 + nv * 12)),
      indices: new Uint32Array(b.buffer.slice(b.byteOffset + 8 + nv * 12, b.byteOffset + 8 + nv * 12 + ni * 4)),
    };
  }
  const raw = readStlWelded(path.join(STL, id + ".stl"));
  const m = simplifyPart({ positions: toThree(raw.positions), indices: raw.indices }, err);
  const head = Buffer.alloc(8);
  head.writeUInt32LE(m.positions.length / 3, 0);
  head.writeUInt32LE(m.indices.length, 4);
  writeFileSync(f, Buffer.concat([head, Buffer.from(m.positions.buffer), Buffer.from(m.indices.buffer)]));
  return m;
}

function merge(parts) {
  let nv = 0, ni = 0;
  for (const p of parts) { nv += p.positions.length; ni += p.indices.length; }
  const positions = new Float32Array(nv), indices = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const p of parts) {
    positions.set(p.positions, ov);
    const base = ov / 3;
    for (let i = 0; i < p.indices.length; i++) indices[oi + i] = p.indices[i] + base;
    ov += p.positions.length; oi += p.indices.length;
  }
  return { positions, indices };
}

function computeNormals({ positions, indices }) {
  const n = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; // موزون بالمساحة
    for (const k of [a, b, c]) { n[k] += nx; n[k + 1] += ny; n[k + 2] += nz; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  return n;
}

// ---------- 1) التحميل والتبسيط ----------
const mapping = JSON.parse(readFileSync(path.join(here, "mapping.json"), "utf8"));
const t0 = Date.now();
/** @type {Record<string, {positions: Float32Array, indices: Uint32Array}>} */
let layers = {};
const bones = {};
for (const [layer, parts] of Object.entries(mapping.layers)) {
  const loaded = [];
  for (const p of parts) {
    const m = loadPart(p.id, layer);
    loaded.push(m);
    if (layer === "base_bone") bones[p.name] = m;
  }
  layers[layer] = merge(loaded);
}
layers.base_skin = compact(...Object.values(cropSkin(layers.base_skin, bones)));

// صفائح وترية تخفي عضلات يختارها المستخدم: نكشفها.
// 1) غمد المستقيمة (جزء من شبكة المائلة الخارجية/الداخلية في المصدر) يغطي عضلات البطن كاملة.
layers.obliques = reveal(layers.obliques, layers.abs, { dir: +1 });
// 2) اللفافة القطنية (جزء من شبكة الظهرية العريضة) تغطي ناصبات الفقار؛ نكشف المنطقة القطنية فقط (تحت T11).
const lumbarTop = Math.max(...Array.from({ length: bones["eleventh thoracic vertebra"].positions.length / 3 }, (_, i) => bones["eleventh thoracic vertebra"].positions[i * 3 + 1]));
layers.lats = reveal(layers.lats, layers.lower_back, { dir: -1, keep: (x, y) => y > lumbarTop });

const tris = (ls) => Object.values(ls).reduce((s, l) => s + l.indices.length / 3, 0);
console.log(`بعد التبسيط: ${tris(layers)} مثلث (${((Date.now() - t0) / 1000).toFixed(1)}ث)`);

// ---------- 2) حذف المثلثات التي لا تُرى من أي زاوية خارجية ----------
if (!args.has("--no-cull")) {
  const t1 = Date.now();
  const report = cullHidden(layers);
  for (const [k, r] of Object.entries(report)) console.log(`  ${k.padEnd(12)} ${String(r.before).padStart(7)} → ${String(r.after).padStart(7)}  (${Math.round((100 * r.after) / r.before)}% ظاهر)`);
  for (const k of Object.keys(layers)) layers[k] = compact(layers[k].positions, layers[k].indices);
  console.log(`بعد حذف المخفي: ${tris(layers)} مثلث (${((Date.now() - t1) / 1000).toFixed(1)}ث)`);
}

// ---------- 3) الكتابة ----------
async function write(name, ls, extras) {
  const doc = new Document();
  doc.getRoot().getAsset().copyright = "BodyParts3D, © The Database Center for Life Science, CC BY-SA 2.1 JP. Derived model: CC BY-SA 2.1 JP.";
  doc.getRoot().getAsset().generator = "matn tools/body3d";
  const buffer = doc.createBuffer();
  const scene = doc.createScene("body");
  const root = doc.createNode("body").setExtras(extras);
  scene.addChild(root);
  const report = {};
  for (const [layer, m] of Object.entries(ls)) {
    if (m.indices.length === 0) { console.warn(`!! طبقة فارغة: ${layer}`); continue; }
    const prim = doc.createPrimitive()
      .setAttribute("POSITION", doc.createAccessor().setType("VEC3").setArray(m.positions).setBuffer(buffer))
      .setAttribute("NORMAL", doc.createAccessor().setType("VEC3").setArray(computeNormals(m)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType("SCALAR").setArray(m.indices).setBuffer(buffer));
    root.addChild(doc.createNode(layer).setMesh(doc.createMesh(layer).addPrimitive(prim)));
    report[layer] = m.indices.length / 3;
  }
  doc.createExtension(KHRMeshQuantization).setRequired(true);
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await doc.transform(
    weld(),
    reorder({ encoder: MeshoptEncoder, level: "high" }),
    quantize({ quantizePosition: 14, quantizeNormal: 8 }),
    dedup(),
    prune(),
  );
  const io = new NodeIO().registerExtensions([KHRMeshQuantization, EXTMeshoptCompression]).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
  const glb = await io.writeBinary(doc);
  mkdirSync(OUT, { recursive: true });
  writeFileSync(path.join(OUT, name), glb);
  const total = Object.values(report).reduce((a, b) => a + b, 0);
  console.log(`${name}: ${(glb.byteLength / 1e6).toFixed(2)} MB، ${total} مثلث، ${Object.keys(report).length} شبكة`);
  return { file: name, bytes: glb.byteLength, triangles: total, meshes: Object.keys(report).length, perLayer: report };
}

const stats = [];
stats.push(await write("body-male.glb", layers, { sex: "male" }));
const female = femaleMorph(layers, bones);
stats.push(await write("body-female.glb", female, { sex: "female" }));

// ---------- 4) الرسم البديل ثنائي الأبعاد (يُولَّد من نفس الشبكات) ----------
const muscles = Object.keys(GROUP_RULES);
const data2d = { male: outline2d(layers, muscles), female: outline2d(female, muscles) };
const ts = `// ملف مولَّد: لا تعدّله يدويًا. المصدر: tools/body3d/build.mjs (lib-outline.mjs).
// مشتق من BodyParts3D، © The Database Center for Life Science، CC BY-SA 2.1 JP.
import type { MuscleId, Sex } from "@/lib/domain/types";

export interface Body2DView {
  silhouette: string;
  muscles: Record<MuscleId, string>;
}
export interface Body2DFigure {
  w: number;
  h: number;
  front: Body2DView;
  back: Body2DView;
}

export const BODY_2D: Record<Sex, Body2DFigure> = ${JSON.stringify(data2d)};
`;
const tsPath = path.resolve(here, "../../components/body/body-2d-data.ts");
mkdirSync(path.dirname(tsPath), { recursive: true });
writeFileSync(tsPath, ts);
console.log(`body-2d-data.ts: ${(ts.length / 1024).toFixed(0)} KB`);
writeFileSync(path.join(here, "build-stats.json"), JSON.stringify({ errMm: ERR_MM, models: stats }, null, 1) + "\n");

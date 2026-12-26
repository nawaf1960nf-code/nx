// النسخة الأنثوية: المصدر جسم ذكر واحد، فنشتق منه نسخة بتعديل النِّسب الإقليمية فقط (تشويه مكاني أملس):
// كتفان وقفص صدري أضيق، خصر أنحف، حوض أعرض، أطراف أنحف، وطول أقل. لا تُضاف أي تفاصيل تشريحية خاصة.
// الدالة تعتمد على الموضع فقط، فالرؤوس المشتركة بين الشبكات تبقى متطابقة (لا شقوق).

const GLOBAL = 0.95; // الطول الكلي
const ARM_SHIFT = 0.88; // إزاحة الذراع مع الكتف
const ARM_THICK = 0.86; // سماكة الذراع حول محورها

// [الارتفاع بالمتر في المجسم الذكر، المعامل]
const SX = [[0, 1], [0.1, 1], [0.45, 1.02], [0.75, 1.06], [0.88, 1.07], [0.96, 1.0], [1.08, 0.86], [1.2, 0.9], [1.36, 0.88], [1.45, 0.92], [1.6, 0.97], [1.7, 0.97]];
const SZ = [[0, 1], [0.1, 0.95], [0.45, 0.95], [0.75, 1.0], [0.9, 1.04], [1.08, 0.88], [1.3, 0.9], [1.45, 0.92], [1.6, 0.97], [1.7, 0.97]];
// سماكة الساق حول محورها (تحت الحوض)
const KLEG = [[0, 0.96], [0.1, 0.93], [0.42, 0.95], [0.6, 1.0], [0.78, 1.06]];
const LEG_TOP = 0.78, LEG_BLEND = 0.1;

function curve(table, y) {
  if (y <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++)
    if (y <= table[i][0]) {
      const [y0, v0] = table[i - 1], [y1, v1] = table[i];
      const t = (y - y0) / (y1 - y0);
      const s = t * t * (3 - 2 * t);
      return v0 + (v1 - v0) * s;
    }
  return table[table.length - 1][1];
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function meanWhere(pos, pred) {
  let n = 0; const s = [0, 0, 0];
  for (let i = 0; i < pos.length; i += 3) if (pred(pos[i], pos[i + 1], pos[i + 2])) { s[0] += pos[i]; s[1] += pos[i + 1]; s[2] += pos[i + 2]; n++; }
  return s.map((v) => v / n);
}
function yRange(pos) { let a = Infinity, b = -Infinity; for (let i = 1; i < pos.length; i += 3) { if (pos[i] < a) a = pos[i]; if (pos[i] > b) b = pos[i]; } return [a, b]; }

function closestOnPolyline(pts, x, y, z) {
  let best = Infinity, q = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1];
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const len2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    // الجزء الأخير يُمدّ بعد نهايته (الأصابع)
    const tMax = i + 2 === pts.length ? 1.6 : 1;
    const t = Math.min(tMax, Math.max(0, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / len2));
    const c = [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
    const dist = (x - c[0]) ** 2 + (y - c[1]) ** 2 + (z - c[2]) ** 2;
    if (dist < best) { best = dist; q = c; }
  }
  return [q, Math.sqrt(best)];
}

/** @returns {(x:number,y:number,z:number)=>[number,number,number]} */
export function makeFemaleWarp(bones) {
  const arms = ["right", "left"].map((side) => {
    const hum = bones[`${side} humerus`].positions, [h0, h1] = yRange(hum);
    const shoulder = meanWhere(hum, (_x, y) => y > h1 - 0.03);
    const elbow = meanWhere(hum, (_x, y) => y < h0 + 0.03);
    const wrist = meanWhere(bones[`${side} lunate`].positions, () => true);
    const knuckle = meanWhere(bones[`${side} third metacarpal bone`].positions, () => true);
    return [shoulder, elbow, wrist, knuckle];
  });
  const legX = ["right", "left"].map((side) => meanWhere(bones[`${side} patella`].positions, () => true)[0]);

  return (x, y, z) => {
    // 1) الجذع والرأس والساقان
    let tx = x * curve(SX, y);
    const tz = z * curve(SZ, y);
    if (y < LEG_TOP + LEG_BLEND) {
      const cx = x < 0 ? legX[0] : legX[1];
      const lx = cx * curve(SX, y) + (x - cx) * curve(KLEG, y);
      tx += (lx - tx) * (1 - smooth(LEG_TOP, LEG_TOP + LEG_BLEND, y));
    }
    // 2) الذراع: تنتقل مع الكتف وتنحف حول محورها
    const [q, dist] = closestOnPolyline(x < 0 ? arms[0] : arms[1], x, y, z);
    const w = y > 1.47 ? 0 : 1 - smooth(0.05, 0.085, dist);
    let ox = tx, oy = y, oz = tz;
    if (w > 0) {
      const ax = q[0] * ARM_SHIFT + (x - q[0]) * ARM_THICK;
      const ay = q[1] + (y - q[1]) * (0.5 + 0.5 * ARM_THICK);
      const az = q[2] * curve(SZ, 1.3) + (z - q[2]) * ARM_THICK;
      ox += (ax - ox) * w; oy += (ay - oy) * w; oz += (az - oz) * w;
    }
    return [ox * GLOBAL, oy * GLOBAL, oz * GLOBAL];
  };
}

export function femaleMorph(layers, bones) {
  const warp = makeFemaleWarp(bones);
  const out = {};
  for (const [name, m] of Object.entries(layers)) {
    const p = new Float32Array(m.positions.length);
    for (let i = 0; i < p.length; i += 3) {
      const r = warp(m.positions[i], m.positions[i + 1], m.positions[i + 2]);
      p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2];
    }
    out[name] = { positions: p, indices: m.indices };
  }
  return out;
}

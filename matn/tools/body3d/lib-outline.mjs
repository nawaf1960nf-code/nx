// يولّد الرسم ثنائي الأبعاد البديل (SVG) من نفس المجسم: إسقاط أمامي وخلفي مع مخزن عمق،
// ثم تتبّع حدود كل مجموعة عضلية وتبسيطها. هكذا يتطابق البديل مع المجسم تلقائيًا لكلا الجنسين.

const CELL = 0.001; // 1 مم
const SCALE = 2; // وحدة الرسم = 2 مم

function rasterIds(layers, names, back) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const n of names) {
    const p = layers[n].positions;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < minX) minX = p[i]; if (p[i] > maxX) maxX = p[i];
      if (p[i + 1] < minY) minY = p[i + 1]; if (p[i + 1] > maxY) maxY = p[i + 1];
    }
  }
  const pad = 4;
  const W = Math.ceil((maxX - minX) / CELL) + pad * 2, H = Math.ceil((maxY - minY) / CELL) + pad * 2;
  const zb = new Float32Array(W * H).fill(-Infinity);
  const ids = new Int16Array(W * H).fill(-1);
  names.forEach((n, id) => {
    const { positions: p, indices: idx } = layers[n];
    for (let t = 0; t < idx.length; t += 3) {
      const v = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      const X = v.map((k) => (back ? maxX - p[k] : p[k] - minX) / CELL + pad);
      const Y = v.map((k) => (maxY - p[k + 1]) / CELL + pad);
      const Z = v.map((k) => (back ? -p[k + 2] : p[k + 2])); // الأكبر أقرب
      const area = (X[1] - X[0]) * (Y[2] - Y[0]) - (X[2] - X[0]) * (Y[1] - Y[0]);
      if (area === 0) continue;
      const inv = 1 / area;
      const xa = Math.max(0, Math.ceil(Math.min(...X) - 0.5)), xb = Math.min(W - 1, Math.floor(Math.max(...X) - 0.5));
      const ya = Math.max(0, Math.ceil(Math.min(...Y) - 0.5)), yb = Math.min(H - 1, Math.floor(Math.max(...Y) - 0.5));
      for (let py = ya; py <= yb; py++)
        for (let px = xa; px <= xb; px++) {
          const cx = px + 0.5, cy = py + 0.5;
          const w0 = ((X[1] - cx) * (Y[2] - cy) - (X[2] - cx) * (Y[1] - cy)) * inv;
          const w1 = ((X[2] - cx) * (Y[0] - cy) - (X[0] - cx) * (Y[2] - cy)) * inv;
          const w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = w0 * Z[0] + w1 * Z[1] + w2 * Z[2];
          const k = py * W + px;
          if (z > zb[k]) { zb[k] = z; ids[k] = id; }
        }
    }
  });
  return { ids, W, H };
}

/** فلتر أغلبية 3×3 لإزالة النقاط المتناثرة قبل تتبع الحدود. */
function majority(mask, W, H) {
  const out = new Uint8Array(mask.length);
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      let s = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += mask[(y + dy) * W + x + dx];
      out[y * W + x] = s >= 5 ? 1 : 0;
    }
  return out;
}

function loops(mask, W, H) {
  const V = W + 1;
  const next = new Map();
  const add = (a, b) => { const l = next.get(a); if (l) l.push(b); else next.set(a, [b]); };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      const tl = y * V + x, tr = tl + 1, bl = tl + V, br = bl + 1;
      if (y === 0 || !mask[(y - 1) * W + x]) add(tl, tr);
      if (x === W - 1 || !mask[y * W + x + 1]) add(tr, br);
      if (y === H - 1 || !mask[(y + 1) * W + x]) add(br, bl);
      if (x === 0 || !mask[y * W + x - 1]) add(bl, tl);
    }
  const out = [];
  for (const start of [...next.keys()]) {
    while (next.get(start)?.length) {
      const loop = [start];
      let cur = next.get(start).pop();
      while (cur !== start) {
        loop.push(cur);
        const l = next.get(cur);
        if (!l || !l.length) break;
        cur = l.pop();
      }
      out.push(loop.map((k) => [k % V, Math.floor(k / V)]));
    }
  }
  return out;
}

function area(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; a += x0 * y1 - x1 * y0; }
  return a / 2;
}

function simplify(pts, eps) {
  // Douglas–Peucker على حلقة مغلقة: نقسمها عند أبعد نقطتين
  const dp = (a, b, keep) => {
    let far = -1, fd = eps;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / len;
      if (d > fd) { fd = d; far = i; }
    }
    if (far >= 0) { dp(a, far, keep); keep[far] = 1; dp(far, b, keep); }
  };
  let far = 0, fd = -1;
  for (let i = 1; i < pts.length; i++) { const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(pts.length);
  keep[0] = 1; keep[far] = 1;
  dp(0, far, keep);
  pts = [...pts, pts[0]];
  dp(far, pts.length - 1, keep);
  return pts.slice(0, -1).filter((_, i) => keep[i]);
}

function toPath(mask, W, H, minArea, eps) {
  let d = "";
  for (const loop of loops(majority(mask, W, H), W, H)) {
    if (Math.abs(area(loop)) < minArea) continue;
    const s = simplify(loop, eps);
    if (s.length < 3) continue;
    let px = 0, py = 0;
    s.forEach(([x, y], i) => {
      const X = Math.round(x / SCALE), Y = Math.round(y / SCALE);
      d += i === 0 ? `M${X} ${Y}` : `l${X - px} ${Y - py}`;
      px = X; py = Y;
    });
    d += "z";
  }
  return d;
}

/** @returns {{w:number,h:number,front:object,back:object}} */
export function outline2d(layers, muscles) {
  const names = Object.keys(layers);
  const result = {};
  for (const view of ["front", "back"]) {
    const { ids, W, H } = rasterIds(layers, names, view === "back");
    result.w = Math.ceil(W / SCALE); result.h = Math.ceil(H / SCALE);
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < mask.length; i++) mask[i] = ids[i] >= 0 ? 1 : 0;
    const out = { silhouette: toPath(mask, W, H, 200, 1.6), muscles: {} };
    for (const m of muscles) {
      const id = names.indexOf(m);
      for (let i = 0; i < mask.length; i++) mask[i] = ids[i] === id ? 1 : 0;
      out.muscles[m] = toPath(mask, W, H, 60, 1.6);
    }
    result[view] = out;
  }
  return result;
}

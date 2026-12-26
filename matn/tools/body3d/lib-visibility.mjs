// حذف المثلثات التي لا تُرى من أي اتجاه خارجي.
// المجسم ثابت (لا حركة بين الأجزاء)، فما لا يظهر من أي زاوية لن يظهر أبدًا: العضلات العميقة، الأسطح الداخلية، العظام المغطاة.
// الطريقة: إسقاط متعامد من اتجاهات كثيرة حول الكرة، مخزن عمق، ثم اعتبار المثلث ظاهرًا إذا كان أي بكسل منه قريبًا من السطح الأمامي.

const RES = 0.001; // 1 مم لكل بكسل
const EPS = 0.0006; // سماحية العمق للأسطح المتلاصقة

function directions(n) {
  const out = [];
  const g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    out.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]);
  }
  // اتجاهات إضافية أفقية (أكثر ما ينظر منه المستخدم)
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    for (const e of [-0.25, 0, 0.25]) out.push([Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]);
  }
  return out;
}

function basis(d) {
  const up = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  let u = [up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]];
  const l = Math.hypot(...u);
  u = u.map((x) => x / l);
  const v = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  return [u, v];
}

/**
 * @param {Record<string,{positions:Float32Array,indices:Uint32Array}>} layers تُعدَّل في مكانها (indices فقط)
 * @param {{views?: number}} [opts]
 */
export function cullHidden(layers, opts = {}) {
  const names = Object.keys(layers);
  let nv = 0, nt = 0;
  for (const n of names) { nv += layers[n].positions.length / 3; nt += layers[n].indices.length / 3; }
  const P = new Float32Array(nv * 3);
  const T = new Uint32Array(nt * 3);
  const ranges = {};
  let ov = 0, ot = 0;
  for (const n of names) {
    const l = layers[n];
    P.set(l.positions, ov * 3);
    for (let i = 0; i < l.indices.length; i++) T[ot * 3 + i] = l.indices[i] + ov;
    ranges[n] = [ot, ot + l.indices.length / 3, ov];
    ov += l.positions.length / 3; ot += l.indices.length / 3;
  }
  const visible = new Uint8Array(nt);
  const sx = new Float32Array(nv), sy = new Float32Array(nv), sz = new Float32Array(nv);
  const dirs = directions(opts.views ?? 140);

  for (const d of dirs) {
    const [u, v] = basis(d);
    let minU = Infinity, minV = Infinity, maxU = -Infinity, maxV = -Infinity;
    for (let i = 0; i < nv; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      const a = x * u[0] + y * u[1] + z * u[2], b = x * v[0] + y * v[1] + z * v[2];
      sx[i] = a; sy[i] = b; sz[i] = -(x * d[0] + y * d[1] + z * d[2]); // الكاميرا عند +d وتنظر نحو −d: الأقرب = الأصغر
      if (a < minU) minU = a; if (a > maxU) maxU = a; if (b < minV) minV = b; if (b > maxV) maxV = b;
    }
    const W = Math.ceil((maxU - minU) / RES) + 2, H = Math.ceil((maxV - minV) / RES) + 2;
    for (let i = 0; i < nv; i++) { sx[i] = (sx[i] - minU) / RES + 0.5; sy[i] = (sy[i] - minV) / RES + 0.5; }
    const zb = new Float32Array(W * H).fill(Infinity);
    for (let pass = 0; pass < 2; pass++) {
      for (let t = 0; t < nt; t++) {
        if (pass === 1 && visible[t]) continue;
        const i0 = T[t * 3], i1 = T[t * 3 + 1], i2 = T[t * 3 + 2];
        const x0 = sx[i0], y0 = sy[i0], x1 = sx[i1], y1 = sy[i1], x2 = sx[i2], y2 = sy[i2];
        const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (area === 0) continue;
        const inv = 1 / area;
        const xa = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)), xb = Math.min(W - 1, Math.floor(Math.max(x0, x1, x2) - 0.5));
        const ya = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)), yb = Math.min(H - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
        const z0 = sz[i0], z1 = sz[i1], z2 = sz[i2];
        let seen = false;
        for (let py = ya; py <= yb && !seen; py++) {
          const cy = py + 0.5;
          for (let px = xa; px <= xb; px++) {
            const cx = px + 0.5;
            const w0 = ((x1 - cx) * (y2 - cy) - (x2 - cx) * (y1 - cy)) * inv;
            const w1 = ((x2 - cx) * (y0 - cy) - (x0 - cx) * (y2 - cy)) * inv;
            const w2 = 1 - w0 - w1;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const z = w0 * z0 + w1 * z1 + w2 * z2;
            const k = py * W + px;
            if (pass === 0) { if (z < zb[k]) zb[k] = z; }
            else if (z <= zb[k] + EPS) { seen = true; break; }
          }
        }
        if (seen) visible[t] = 1;
      }
    }
  }

  // توسيع بحلقة واحدة: أي مثلث يشارك رأسًا مع مثلث ظاهر يبقى (يمنع الثقوب الصغيرة على الحواف).
  const vertVisible = new Uint8Array(nv);
  for (let t = 0; t < nt; t++) if (visible[t]) { vertVisible[T[t * 3]] = 1; vertVisible[T[t * 3 + 1]] = 1; vertVisible[T[t * 3 + 2]] = 1; }
  const report = {};
  for (const n of names) {
    const [a, b, base] = ranges[n];
    const keep = [];
    for (let t = a; t < b; t++)
      if (visible[t] || vertVisible[T[t * 3]] || vertVisible[T[t * 3 + 1]] || vertVisible[T[t * 3 + 2]]) keep.push(T[t * 3] - base, T[t * 3 + 1] - base, T[t * 3 + 2] - base);
    report[n] = { before: b - a, after: keep.length / 3 };
    layers[n] = { positions: layers[n].positions, indices: new Uint32Array(keep) };
  }
  return report;
}

/**
 * يحذف من الطبقة `over` المثلثات التي تغطي الطبقة `under` من اتجاه واحد (أمام = +1، خلف = −1 على محور Z).
 * يُستخدم لإزالة الصفائح الوترية التي تخفي عضلة مهمة (غمد المستقيمة البطنية، اللفافة القطنية).
 */
export function reveal(over, under, { dir, keep }) {
  const CELL = 0.0015;
  const grid = new Map();
  const key = (x, y) => Math.round(x / CELL) * 100003 + Math.round(y / CELL);
  const up = under.positions, ui = under.indices;
  for (let t = 0; t < ui.length; t += 3) {
    const a = ui[t] * 3, b = ui[t + 1] * 3, c = ui[t + 2] * 3;
    const minX = Math.min(up[a], up[b], up[c]), maxX = Math.max(up[a], up[b], up[c]);
    const minY = Math.min(up[a + 1], up[b + 1], up[c + 1]), maxY = Math.max(up[a + 1], up[b + 1], up[c + 1]);
    const z = dir > 0 ? Math.max(up[a + 2], up[b + 2], up[c + 2]) : Math.min(up[a + 2], up[b + 2], up[c + 2]);
    for (let x = minX; x <= maxX + CELL; x += CELL)
      for (let y = minY; y <= maxY + CELL; y += CELL) {
        const k = key(x, y);
        const cur = grid.get(k);
        if (cur === undefined || (dir > 0 ? z > cur : z < cur)) grid.set(k, z);
      }
  }
  const op = over.positions, oi = over.indices;
  const out = [];
  for (let t = 0; t < oi.length; t += 3) {
    const a = oi[t] * 3, b = oi[t + 1] * 3, c = oi[t + 2] * 3;
    const cx = (op[a] + op[b] + op[c]) / 3, cy = (op[a + 1] + op[b + 1] + op[c + 1]) / 3, cz = (op[a + 2] + op[b + 2] + op[c + 2]) / 3;
    const z = grid.get(key(cx, cy));
    const covers = z !== undefined && (dir > 0 ? cz > z - 0.004 : cz < z + 0.004);
    if (covers && !(keep && keep(cx, cy, cz))) continue;
    out.push(oi[t], oi[t + 1], oi[t + 2]);
  }
  return { positions: op, indices: new Uint32Array(out) };
}

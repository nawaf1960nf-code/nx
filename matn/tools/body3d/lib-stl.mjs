// قارئ STL ثنائي + لحام الرؤوس المتطابقة. بدون اعتمادات.
import { readFileSync } from "node:fs";

/** @returns {{positions: Float32Array, indices: Uint32Array}} */
export function readStlWelded(path) {
  const buf = readFileSync(path);
  const n = buf.readUInt32LE(80);
  if (buf.length < 84 + n * 50) throw new Error(`STL مبتور: ${path}`);
  const map = new Map();
  const pos = [];
  const idx = new Uint32Array(n * 3);
  let o = 84;
  let t = 0;
  for (let i = 0; i < n; i++) {
    o += 12; // normal
    const tri = [0, 0, 0];
    for (let v = 0; v < 3; v++) {
      const x = buf.readFloatLE(o), y = buf.readFloatLE(o + 4), z = buf.readFloatLE(o + 8);
      o += 12;
      // مفتاح بدقة 0.001 مم
      const key = `${Math.round(x * 1000)},${Math.round(y * 1000)},${Math.round(z * 1000)}`;
      let id = map.get(key);
      if (id === undefined) {
        id = pos.length / 3;
        map.set(key, id);
        pos.push(x, y, z);
      }
      tri[v] = id;
    }
    o += 2;
    if (tri[0] === tri[1] || tri[1] === tri[2] || tri[0] === tri[2]) continue;
    idx[t++] = tri[0]; idx[t++] = tri[1]; idx[t++] = tri[2];
  }
  return { positions: new Float32Array(pos), indices: idx.slice(0, t) };
}

export function bbox(positions) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v = positions[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  return { min, max };
}

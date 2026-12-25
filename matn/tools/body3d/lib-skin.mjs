// نأخذ من الجلد الرأس والكفين والقدمين فقط، فيظهر المجسم كإنسان بعضلات مكشوفة لا كهيكل بجمجمة.
import { bbox } from "./lib-stl.mjs";

/**
 * @param {{positions:Float32Array,indices:Uint32Array}} skin
 * @param {Record<string,{positions:Float32Array}>} bones بالاسم الإنجليزي
 */
export function cropSkin(skin, bones) {
  const hands = ["right", "left"].map((side) => {
    const ulna = bbox(bones[`${side} ulna`].positions), radius = bbox(bones[`${side} radius`].positions);
    const lunate = bbox(bones[`${side} lunate`].positions);
    const mid = (b) => [(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, (b.min[2] + b.max[2]) / 2];
    const wrist = mid(lunate);
    // محور الساعد: من أعلى الزند (المرفق) إلى الرسغ
    const elbow = [mid(ulna)[0] * 2 - wrist[0], ulna.max[1], mid(radius)[2] * 2 - wrist[2]];
    const ax = [wrist[0] - elbow[0], wrist[1] - elbow[1], wrist[2] - elbow[2]];
    const l = Math.hypot(...ax);
    return { wrist, ax: ax.map((v) => v / l) };
  });
  const ankleY = Math.max(bbox(bones["right talus"].positions).max[1], bbox(bones["left talus"].positions).max[1]) + 0.022;
  const chin = bbox(bones["mandible"].positions), occ = bbox(bones["occipital bone"].positions);
  // مستوى مائل من أسفل الذقن إلى قاعدة الجمجمة من الخلف
  const zf = chin.max[2], yf = chin.min[1] - 0.004, zb = occ.min[2], yb = occ.min[1] + 0.012;
  const slope = (yf - yb) / (zf - zb);

  const p = skin.positions;
  const inside = (i) => {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    if (y < ankleY) return true;
    if (Math.abs(x) < 0.12 && y > yb + (z - zb) * slope) return true;
    for (const h of hands) {
      const dx = x - h.wrist[0], dy = y - h.wrist[1], dz = z - h.wrist[2];
      const along = dx * h.ax[0] + dy * h.ax[1] + dz * h.ax[2];
      const r2 = dx * dx + dy * dy + dz * dz;
      // قريب من امتداد محور الساعد فقط (حتى لا يدخل جلد الفخذ المجاور لليد)
      if (along > 0.004 && r2 < 0.25 * 0.25 && r2 - along * along < 0.085 * 0.085 && Math.abs(x) > Math.abs(h.wrist[0]) - 0.06) return true;
    }
    return false;
  };
  const mark = new Uint8Array(p.length / 3);
  for (let i = 0; i < mark.length; i++) mark[i] = inside(i) ? 1 : 0;
  const out = [];
  const idx = skin.indices;
  for (let t = 0; t < idx.length; t += 3) if (mark[idx[t]] && mark[idx[t + 1]] && mark[idx[t + 2]]) out.push(idx[t], idx[t + 1], idx[t + 2]);
  return { positions: p, indices: new Uint32Array(out) };
}

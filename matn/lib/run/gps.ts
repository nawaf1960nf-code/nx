/**
 * مسافة GPS: فلتر صافٍ فوق نقاط المتصفح. المواقع لا تُحفظ ولا تغادر الجهاز؛
 * نحتفظ فقط بآخر نقطة مقبولة في الذاكرة وبمجموع الأمتار.
 */

export interface GpsPoint {
  lat: number;
  lon: number;
  /** نصف قطر الدقة بالمتر كما يعطيه المتصفح. */
  accuracyM: number;
  /** ms منذ 1970. */
  at: number;
}

export interface GpsState {
  last: GpsPoint | null;
  distanceM: number;
  accepted: number;
  rejected: number;
}

export const GPS_INITIAL: GpsState = { last: null, distanceM: 0, accepted: 0, rejected: 0 };

/** نقطة بدقة أسوأ من هذا تُهمل (داخل المباني وبين الأبراج). */
export const GPS_MAX_ACCURACY_M = 30;
/** أقل حركة تُحسب: تحتها هي ارتعاش الإشارة والواقف في مكانه. */
export const GPS_MIN_STEP_M = 5;
/** أقصى سرعة معقولة (م/ث): فوقها قفزة إشارة لا حركة. 12 م/ث للجري والمشي، 25 للدراجة. */
export const GPS_MAX_SPEED: Record<"foot" | "bike", number> = { foot: 12, bike: 25 };

const R = 6_371_000;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** مسافة الدائرة العظمى بالمتر (هافرساين). */
export function haversineM(a: Pick<GpsPoint, "lat" | "lon">, b: Pick<GpsPoint, "lat" | "lon">): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function valid(p: GpsPoint): boolean {
  return Number.isFinite(p.lat) && Number.isFinite(p.lon) && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180 && Number.isFinite(p.accuracyM) && p.accuracyM >= 0 && Number.isFinite(p.at);
}

/**
 * يضيف نقطة: تُرفض إذا دقتها ضعيفة، أو وقتها ليس بعد السابقة، أو سرعتها غير معقولة.
 * حركة أصغر من الحد الأدنى (أو من دقة النقطتين) لا تُحسب ولا تحرّك المرجع، فلا يتراكم الارتعاش.
 */
export function gpsStep(state: GpsState, point: GpsPoint, mode: "foot" | "bike" = "foot"): GpsState {
  if (!valid(point) || point.accuracyM > GPS_MAX_ACCURACY_M) return { ...state, rejected: state.rejected + 1 };
  if (!state.last) return { ...state, last: point, accepted: state.accepted + 1 };
  const dt = (point.at - state.last.at) / 1000;
  if (dt <= 0) return { ...state, rejected: state.rejected + 1 };
  const d = haversineM(state.last, point);
  if (d / dt > GPS_MAX_SPEED[mode]) return { ...state, rejected: state.rejected + 1 };
  const floor = Math.max(GPS_MIN_STEP_M, Math.min(point.accuracyM, state.last.accuracyM));
  if (d < floor) return state;
  return { last: point, distanceM: state.distanceM + d, accepted: state.accepted + 1, rejected: state.rejected };
}

/** بعد الإيقاف المؤقت: ننسى آخر نقطة حتى لا تُحسب المسافة المقطوعة أثناء التوقف. */
export function gpsPause(state: GpsState): GpsState {
  return { ...state, last: null };
}

/**
 * أوضاع المدرب (رمضان، سفر/بيت، وقت قصير). الحالة تُحفظ في settings.extra تحت المفتاح "modes"
 * (نفس آلية الإعداد الأولي: كل ميزة تكتب تحت مفتاحها).
 */
import type { ISODate } from "@/lib/domain/types";
import type { RamadanTiming } from "@/lib/engine";
import { addDays } from "@/lib/engine/dates";

export const MODES_EXTRA_KEY = "modes";

export const RAMADAN_TIMINGS: readonly RamadanTiming[] = ["before_iftar", "after_iftar", "before_suhoor"];
export const TRAVEL_KITS = ["bodyweight", "dumbbell"] as const;
export type TravelKit = (typeof TRAVEL_KITS)[number];
export const SHORT_MINUTES = [20, 30, 45] as const;
export type ShortMinutes = (typeof SHORT_MINUTES)[number];

export interface RamadanMode {
  on: boolean;
  /** المدى الذي اختاره المستخدم. null = بلا حد (يبقى الوضع حتى يُطفأ). */
  from: ISODate | null;
  to: ISODate | null;
  timing: RamadanTiming;
  /** وقت المغرب/الفجر بالدقائق من منتصف الليل، اختياري (لاقتراح وقت البداية فقط). */
  iftarMin: number | null;
  fajrMin: number | null;
}

export interface TravelMode {
  on: boolean;
  kit: TravelKit;
}

export interface ShortTimeMode {
  on: boolean;
  minutes: ShortMinutes;
  /** إن وُجد: الوضع ليوم واحد فقط (زر المدرب «قصّر تمرين اليوم»). */
  onlyDate: ISODate | null;
}

export interface ModesState {
  ramadan: RamadanMode;
  travel: TravelMode;
  shortTime: ShortTimeMode;
  /** تبديلات دائمة اختارها المستخدم من المدرب: معرّف بند البرنامج → معرّف التمرين البديل. */
  swaps: Record<string, string>;
}

export const DEFAULT_MODES: ModesState = {
  ramadan: { on: false, from: null, to: null, timing: "after_iftar", iftarMin: null, fajrMin: null },
  travel: { on: false, kit: "bodyweight" },
  shortTime: { on: false, minutes: 30, onlyDate: null },
  swaps: {},
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: unknown): v is ISODate => typeof v === "string" && ISO.test(v);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const minuteOfDay = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1440 ? v : null);

/** يقرأ الحالة من extra ويتجاهل أي قيمة غريبة (بيانات قديمة أو معطوبة لا تكسر الشاشة). */
export function readModes(extra: Record<string, unknown> | undefined): ModesState {
  const raw = extra?.[MODES_EXTRA_KEY];
  if (!isObj(raw)) return DEFAULT_MODES;
  const r = isObj(raw.ramadan) ? raw.ramadan : {};
  const tr = isObj(raw.travel) ? raw.travel : {};
  const s = isObj(raw.shortTime) ? raw.shortTime : {};
  const swaps: Record<string, string> = {};
  if (isObj(raw.swaps)) for (const [k, v] of Object.entries(raw.swaps)) if (typeof v === "string" && v) swaps[k] = v;
  return {
    ramadan: {
      on: r.on === true,
      from: isDate(r.from) ? r.from : null,
      to: isDate(r.to) ? r.to : null,
      timing: RAMADAN_TIMINGS.includes(r.timing as RamadanTiming) ? (r.timing as RamadanTiming) : DEFAULT_MODES.ramadan.timing,
      iftarMin: minuteOfDay(r.iftarMin),
      fajrMin: minuteOfDay(r.fajrMin),
    },
    travel: { on: tr.on === true, kit: TRAVEL_KITS.includes(tr.kit as TravelKit) ? (tr.kit as TravelKit) : "bodyweight" },
    shortTime: {
      on: s.on === true,
      minutes: SHORT_MINUTES.includes(s.minutes as ShortMinutes) ? (s.minutes as ShortMinutes) : 30,
      onlyDate: isDate(s.onlyDate) ? s.onlyDate : null,
    },
    swaps,
  };
}

/** رمضان فعّال اليوم: مفعَّل واليوم داخل المدى (إن حُدد مدى). */
export function ramadanActive(state: Pick<ModesState, "ramadan">, today: ISODate): boolean {
  const r = state.ramadan;
  if (!r.on) return false;
  if (r.from && today < r.from) return false;
  if (r.to && today > r.to) return false;
  return true;
}

/** الوقت القصير فعّال اليوم: مفعَّل دائمًا، أو ليوم واحد يطابق اليوم. */
export function shortActive(state: Pick<ModesState, "shortTime">, today: ISODate): boolean {
  const s = state.shortTime;
  return s.on && (s.onlyDate === null || s.onlyDate === today);
}

export function anyModeActive(state: ModesState, today: ISODate): boolean {
  return ramadanActive(state, today) || state.travel.on || shortActive(state, today);
}

/* ---------- تاريخ رمضان: يُحسب من تقويم أم القرى في المتصفح، ولا تواريخ مكتوبة يدويًا ---------- */

const RAMADAN_MONTH = 9;

function hijriMonthOf(date: ISODate): number | null {
  try {
    const fmt = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura", { month: "numeric", timeZone: "UTC" });
    // بعض المتصفحات لا تدعم التقويم وترجع للميلادي بصمت: نتحقق مما اختارته فعلًا.
    if (fmt.resolvedOptions().calendar !== "islamic-umalqura") return null;
    const [y, m, d] = date.split("-").map(Number);
    const month = Number(fmt.format(new Date(Date.UTC(y, m - 1, d))));
    return Number.isInteger(month) ? month : null;
  } catch {
    return null;
  }
}

/**
 * مدى رمضان الجاري أو القادم حسب تقويم أم القرى (تقدير حسابي؛ البداية الفعلية حسب إعلان الرؤية،
 * لذلك نعرضه كاقتراح يعدّله المستخدم). null إذا المتصفح لا يدعم التقويم.
 */
export function suggestRamadanRange(today: ISODate): { from: ISODate; to: ISODate } | null {
  if (hijriMonthOf(today) === null) return null;
  let start = today;
  if (hijriMonthOf(today) === RAMADAN_MONTH) {
    while (hijriMonthOf(addDays(start, -1)) === RAMADAN_MONTH) start = addDays(start, -1);
  } else {
    let found = false;
    for (let i = 1; i <= 360; i++) {
      const d = addDays(today, i);
      if (hijriMonthOf(d) === RAMADAN_MONTH) {
        start = d;
        found = true;
        break;
      }
    }
    if (!found) return null;
  }
  let end = start;
  while (hijriMonthOf(addDays(end, 1)) === RAMADAN_MONTH) end = addDays(end, 1);
  return { from: start, to: end };
}

/** "18:35" ↔ دقائق من منتصف الليل. */
export function minutesToClock(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function clockToMinutes(value: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  return h < 24 && mm < 60 ? h * 60 + mm : null;
}

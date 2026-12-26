/**
 * يحوّل جملة منطوقة («ثمانين كيلو عشر تكرارات») إلى وزن وتكرارات.
 * دالة صافية بلا متصفح: التعرّف على الصوت يعطي نصًا، وهذا الملف يفهم النص فقط.
 * النتيجة تُعرض دائمًا للتأكيد قبل الحفظ؛ ما لا نفهمه يرجع null ولا نخمّن.
 */
import type { Unit } from "@/lib/domain/types";
import { normalizeDigits } from "@/lib/units/digits";

export interface VoiceParse {
  weight: number | null;
  /** الوحدة إن قيلت صراحة، وإلا null (تُستخدم وحدة المستخدم). */
  unit: Unit | null;
  reps: number | null;
  rir: number | null;
  /** النص بعد التطبيع (للعرض في التأكيد). */
  heard: string;
}

const ONES: Record<string, number> = {
  صفر: 0,
  واحد: 1,
  واحده: 1,
  وحده: 1,
  احد: 1,
  احدي: 1,
  اثنا: 2,
  اثني: 2,
  اثنتا: 2,
  اثنين: 2,
  اثنان: 2,
  اثنتين: 2,
  ثنتين: 2,
  ثنين: 2,
  ثلاث: 3,
  ثلاثه: 3,
  اربع: 4,
  اربعه: 4,
  خمس: 5,
  خمسه: 5,
  ست: 6,
  سته: 6,
  سبع: 7,
  سبعه: 7,
  ثمان: 8,
  ثماني: 8,
  ثمانيه: 8,
  تسع: 9,
  تسعه: 9,
};

const TEN_WORDS = new Set(["عشر", "عشره"]);

const TEENS: Record<string, number> = {
  احدعش: 11,
  احدعشر: 11,
  ادعش: 11,
  ادعشر: 11,
  حدعش: 11,
  اثنعش: 12,
  اثنعشر: 12,
  اطنعش: 12,
  اطنعشر: 12,
  ثنعش: 12,
  ثلاثطعش: 13,
  ثلاثطعشر: 13,
  ثلطعش: 13,
  ثلطعشر: 13,
  اربعطعش: 14,
  اربعطعشر: 14,
  خمسطعش: 15,
  خمسطعشر: 15,
  ستطعش: 16,
  ستطعشر: 16,
  سبعطعش: 17,
  سبعطعشر: 17,
  ثمنطعش: 18,
  ثمنطعشر: 18,
  ثمانطعش: 18,
  ثمانطعشر: 18,
  تسعطعش: 19,
  تسعطعشر: 19,
};

const TENS: Record<string, number> = {
  عشرين: 20,
  عشرون: 20,
  ثلاثين: 30,
  ثلاثون: 30,
  اربعين: 40,
  اربعون: 40,
  خمسين: 50,
  خمسون: 50,
  ستين: 60,
  ستون: 60,
  سبعين: 70,
  سبعون: 70,
  ثمانين: 80,
  ثمانون: 80,
  تسعين: 90,
  تسعون: 90,
};

const HUNDREDS: Record<string, number> = {
  ميه: 100,
  مايه: 100,
  مئه: 100,
  ميتين: 200,
  مايتين: 200,
  ميتان: 200,
  ثلاثميه: 300,
  ثلاثمايه: 300,
  اربعميه: 400,
  اربعمايه: 400,
};

const FRACTIONS: Record<string, number> = { نص: 0.5, نصف: 0.5, ربع: 0.25 };

const KG = new Set(["كيلو", "كيلوجرام", "كيلوغرام", "كجم", "كغم", "كغ", "كيلوات", "kg", "kgs", "kilo", "kilos", "kilogram", "kilograms"]);
const LB = new Set(["رطل", "ارطال", "باوند", "باوندات", "lb", "lbs", "pound", "pounds"]);
const REPS = new Set(["تكرار", "تكرارات", "تكرارا", "مره", "مرات", "عده", "عدات", "rep", "reps", "times"]);
const TIMES = new Set(["في", "ضرب", "x", "×", "*", "by"]);
const RIR = new Set(["باقي", "الباقي", "بالخزان", "الخزان", "خزان", "احتياط", "احتياطي", "rir"]);

/** تطبيع عربي: يحذف التشكيل والتطويل ويوحّد الألف والياء والتاء المربوطة والهمزات. */
export function normalizeSpoken(raw: string): string {
  return normalizeDigits(raw)
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[،,؛;:!?؟]/g, " ")
    .replace(/(\d)\s*[x×*]\s*(\d)/g, "$1 × $2")
    .replace(/(\d)(?=[^\d.\s])/g, "$1 ")
    .replace(/([^\d.\s])(?=\d)/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

type Tok =
  | { t: "num"; v: number; and: boolean; word: boolean; hundred?: boolean; ten?: boolean; one?: boolean }
  | { t: "frac"; v: number }
  | { t: "kg" }
  | { t: "lb" }
  | { t: "reps" }
  | { t: "times" }
  | { t: "rir" }
  | { t: "and" }
  | { t: "x" };

function wordValue(w: string): Omit<Extract<Tok, { t: "num" }>, "t" | "and" | "word"> | null {
  if (w in ONES) return { v: ONES[w], one: true };
  if (TEN_WORDS.has(w)) return { v: 10, ten: true };
  if (w in TEENS) return { v: TEENS[w] };
  if (w in TENS) return { v: TENS[w], ten: true };
  if (w in HUNDREDS) return { v: HUNDREDS[w], hundred: true };
  return null;
}

function classify(word: string): Tok[] {
  if (/^\d+(\.\d+)?$/.test(word)) return [{ t: "num", v: Number(word), and: false, word: false }];
  if (word === "و") return [{ t: "and" }];
  const direct = lookup(word, false);
  if (direct) return [direct];
  // واو العطف ملتصقة: «وثمانين»، «ونص».
  if (word.length > 1 && word.startsWith("و")) {
    const rest = lookup(word.slice(1), true);
    if (rest) return rest.t === "num" || rest.t === "frac" ? [rest] : [{ t: "and" }, rest];
  }
  // «الكيلو»، «بالكيلو»، «تكرارات»...
  const stripped = word.replace(/^(بال|ال|ب|ل)/, "");
  if (stripped !== word) {
    const again = lookup(stripped, false);
    if (again) return [again];
  }
  return [{ t: "x" }];
}

function lookup(word: string, and: boolean): Tok | null {
  const n = wordValue(word);
  if (n) return { t: "num", and, word: true, ...n };
  if (word in FRACTIONS) return { t: "frac", v: FRACTIONS[word] };
  if (KG.has(word)) return { t: "kg" };
  if (LB.has(word)) return { t: "lb" };
  if (REPS.has(word)) return { t: "reps" };
  if (TIMES.has(word)) return { t: "times" };
  if (RIR.has(word)) return { t: "rir" };
  return null;
}

type Item = { k: "n"; v: number } | { k: "kg" | "lb" | "reps" | "times" | "rir" };

/** يجمع كلمات العدد المتتالية: «مئة وخمسة وعشرين» = 125، «خمسة عشر» = 15، «ثمانين ونص» = 80.5. */
function compose(tokens: Tok[]): Item[] {
  const out: Item[] = [];
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];
    if (tok.t === "and") {
      i++;
      continue;
    }
    if (tok.t === "x") {
      i++;
      continue;
    }
    if (tok.t === "frac") {
      // «ونص» بعد عدد تُضاف له (حتى لو بينهما الوحدة: «ثمانين كيلو ونص»)؛ لوحدها = 0.5.
      let j = out.length - 1;
      if (j >= 0 && (out[j].k === "kg" || out[j].k === "lb")) j--;
      const target = j >= 0 ? out[j] : undefined;
      if (target && target.k === "n") target.v += tok.v;
      else out.push({ k: "n", v: tok.v });
      i++;
      continue;
    }
    if (tok.t !== "num") {
      out.push({ k: tok.t });
      i++;
      continue;
    }
    // عدد: نبني مركّبًا من الكلمات المتتالية.
    let value = tok.v;
    let last = tok;
    i++;
    if (tok.word) {
      while (i < tokens.length) {
        const next = tokens[i];
        let andNext = false;
        let cand: Tok | undefined = next;
        if (next.t === "and" && tokens[i + 1]?.t === "num") {
          andNext = true;
          cand = tokens[i + 1];
        }
        if (!cand || cand.t !== "num" || !cand.word) break;
        const viaAnd = andNext || cand.and;
        // آحاد + «عشر» بلا واو = 11..19.
        if (!viaAnd && last.one && cand.ten && cand.v === 10 && last.v >= 1) {
          value += 10;
        } else if (viaAnd && ((last.hundred && cand.v < 100) || (last.one && cand.ten && cand.v >= 20) || (value >= 100 && value % 100 < 10 && last.one && cand.ten && cand.v >= 20))) {
          value += cand.v;
        } else if (viaAnd && value >= 100 && value % 100 === 0 && cand.v < 100) {
          value += cand.v;
        } else break;
        last = cand;
        i += andNext ? 2 : 1;
      }
    }
    out.push({ k: "n", v: value });
  }
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * يفهم: «ثمانين كيلو عشر تكرارات»، «80 في 10»، «مية وعشرين كيلو ثمان مرات»،
 * «سبعة وستين ونص كيلو ١٢ تكرار باقي اثنين»، «١٢ تكرار» (تكرارات فقط)، «ستين» (وزن فقط).
 */
export function parseSpokenSet(raw: string): VoiceParse | null {
  const heard = normalizeSpoken(raw);
  if (!heard) return null;
  const items = compose(heard.split(" ").flatMap(classify));
  let weight: number | null = null;
  let unit: Unit | null = null;
  let reps: number | null = null;
  let rir: number | null = null;
  const loose: number[] = [];

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.k === "rir") {
      const next = items[i + 1];
      if (next?.k === "n") {
        rir = next.v;
        i++;
      }
      continue;
    }
    if (it.k !== "n") continue;
    const next = items[i + 1];
    if (next?.k === "kg" || next?.k === "lb") {
      weight = it.v;
      unit = next.k;
      i++;
      continue;
    }
    if (next?.k === "reps") {
      reps = it.v;
      i++;
      continue;
    }
    if (next?.k === "rir" && items[i + 2]?.k !== "n") {
      // «اثنين باقي».
      rir = it.v;
      i++;
      continue;
    }
    if (next?.k === "times" && items[i + 2]?.k === "n") {
      const b = items[i + 2] as { k: "n"; v: number };
      if (weight === null) weight = it.v;
      else loose.push(it.v);
      const after = items[i + 3];
      if (after?.k === "kg" || after?.k === "lb") {
        // «10 في 80 كيلو»: الثاني هو الوزن.
        reps = weight;
        weight = b.v;
        unit = after.k;
        i += 3;
      } else {
        reps = b.v;
        i += 2;
        if (after?.k === "reps") i++;
      }
      continue;
    }
    loose.push(it.v);
  }

  for (const v of loose) {
    if (weight === null && !(reps === null && loose.length === 1 && items.some((x) => x.k === "reps"))) weight = v;
    else if (reps === null) reps = v;
    else if (rir === null && v <= 10) rir = v;
  }

  if (weight === null && reps === null && rir === null) return null;
  if (reps !== null && (!Number.isInteger(reps) || reps < 0 || reps > 200)) {
    // تكرارات بكسر أو خارج المعقول: الأرجح أن الترتيب معكوس (10 × 82.5).
    if (weight !== null && Number.isInteger(weight) && weight <= 200) {
      const swap = weight;
      weight = reps;
      reps = swap;
    } else reps = null;
  }
  if (weight !== null && (weight < 0 || weight > 1000)) weight = null;
  if (rir !== null && (!Number.isInteger(rir) || rir < 0 || rir > 10)) rir = null;
  if (weight === null && reps === null && rir === null) return null;
  return { weight: weight === null ? null : round(weight), unit, reps, rir, heard };
}

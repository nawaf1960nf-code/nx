"use client";

/**
 * أصوات قصيرة بـ Web Audio (بلا ملفات). السياق يُفتح عند أول لمسة من المستخدم
 * (شرط سفاري)، وكل شيء يسكت بهدوء إن لم يكن مدعومًا أو كان الصوت مطفأ.
 */
type Ctx = AudioContext;
let ctx: Ctx | null = null;
let enabled = true;

function audioCtor(): typeof AudioContext | undefined {
  if (typeof window === "undefined") return undefined;
  return window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

/** يُستدعى داخل معالج لمسة/ضغطة: ينشئ السياق أو يوقظه. */
export function unlockAudio(): void {
  const Ctor = audioCtor();
  if (!Ctor) return;
  try {
    ctx ??= new Ctor();
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq: number, startOffset: number, duration: number, gain = 0.12, type: OscillatorType = "sine"): void {
  if (!ctx || !enabled) return;
  try {
    const at = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0.0001, at);
    amp.gain.exponentialRampToValueAtTime(gain, at + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  } catch {
    /* سياق مغلق: نسكت */
  }
}

export type Cue = "restDone" | "work" | "rest" | "finish" | "pr" | "tick";

export function playCue(cue: Cue): void {
  if (!enabled) return;
  if (ctx?.state === "suspended") void ctx.resume();
  switch (cue) {
    case "restDone":
      tone(880, 0, 0.16);
      tone(1175, 0.2, 0.22);
      break;
    case "work":
      tone(988, 0, 0.12, 0.14, "triangle");
      tone(1319, 0.14, 0.26, 0.14, "triangle");
      break;
    case "rest":
      tone(660, 0, 0.3, 0.12);
      break;
    case "finish":
      tone(784, 0, 0.14);
      tone(988, 0.16, 0.14);
      tone(1319, 0.32, 0.34);
      break;
    case "pr":
      tone(659, 0, 0.12, 0.1);
      tone(784, 0.12, 0.12, 0.1);
      tone(1047, 0.24, 0.12, 0.1);
      tone(1319, 0.36, 0.4, 0.1);
      break;
    case "tick":
      tone(740, 0, 0.07, 0.08);
      break;
  }
}

/** اهتزاز حيث يدعمه المتصفح فقط (سفاري آيفون لا يدعمه: بلا أثر). */
export function vibrate(pattern: number | number[], on = true): void {
  if (!on || typeof navigator === "undefined" || typeof navigator.vibrate !== "function") return;
  try {
    navigator.vibrate(pattern);
  } catch {
    /* غير مسموح: نسكت */
  }
}

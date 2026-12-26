/**
 * نص البرامج الجاهزة بثلاث صيغ (مذكر، مؤنث، إنجليزي).
 * نوع Program يحمل Localized (ar/en) فقط، فالبرنامج يُبنى مرة لكل صيغة عربية (انظر materialize).
 */
import type { Localized, Sex } from "@/lib/domain/types";

export interface GText {
  readonly m: string;
  readonly f: string;
  readonly en: string;
}

/** نص له صيغتان عربيتان. */
export function tx(m: string, f: string, en: string): GText {
  return { m, f, en };
}

/** نص عربي واحد للصيغتين (أسماء، عناوين). */
export function nt(ar: string, en: string): GText {
  return { m: ar, f: ar, en };
}

export function localize(text: GText, voice: Sex): Localized {
  return { ar: voice === "female" ? text.f : text.m, en: text.en };
}

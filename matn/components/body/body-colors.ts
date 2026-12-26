"use client";

import { useEffect, useState, type RefObject } from "react";
import type { BodyColors } from "./body-types";

/** قيم احتياطية إذا لم توجد رموز التصميم (مثلاً في اختبار بلا CSS). */
export const DEFAULT_BODY_COLORS: BodyColors = {
  idle: "#d3dcd8",
  primary: "#f0a92b",
  secondary: "#e2bf6c",
  selected: "#f0a92b",
  heat: "#b8301f",
  base: "#e3e9e6",
  outline: "#667b78",
};

const TOKENS: Record<keyof BodyColors, string> = {
  idle: "--body-idle",
  primary: "--accent",
  secondary: "--body-secondary",
  selected: "--accent",
  heat: "--danger",
  base: "--sunken",
  outline: "--border-strong",
};

function read(element: Element): BodyColors {
  const style = getComputedStyle(element);
  const out = { ...DEFAULT_BODY_COLORS };
  for (const key of Object.keys(TOKENS) as Array<keyof BodyColors>) {
    const value = style.getPropertyValue(TOKENS[key]).trim();
    if (value) out[key] = value;
  }
  return out;
}

function same(a: BodyColors, b: BodyColors): boolean {
  return (Object.keys(a) as Array<keyof BodyColors>).every((key) => a[key] === b[key]);
}

/**
 * ألوان المجسم من رموز التصميم، وتتحدّث عند تبديل المظهر (data-theme أو مظهر النظام).
 * `override` يغلب الرموز (ألوان ممرَّرة من الأب).
 */
export function useBodyColors(ref: RefObject<Element | null>, override?: Partial<BodyColors>): BodyColors {
  const [colors, setColors] = useState<BodyColors>(DEFAULT_BODY_COLORS);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const sync = () => {
      const next = read(element);
      setColors((prev) => (same(prev, next) ? prev : next));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", sync);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", sync);
    };
  }, [ref]);
  return override ? { ...colors, ...override } : colors;
}

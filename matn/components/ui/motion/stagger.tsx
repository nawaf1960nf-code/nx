"use client";

import type { CSSProperties, ElementType, HTMLAttributes, ReactNode } from "react";
import { useEnterOnce } from "./use-enter-once";

export interface StaggerProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  /** up: صعود خفيف (الافتراضي). plates: أقراص تنزلق على البار. */
  kind?: "up" | "plates";
  children?: ReactNode;
}

/** أبناء يدخلون بالتتابع (40ms بين كل واحد) عند أول ظهور فقط. */
export function Stagger({ as: Tag = "div", kind = "up", children, ...rest }: StaggerProps) {
  const entering = useEnterOnce(1100);
  return (
    <Tag {...rest} data-stagger={entering ? kind : undefined}>
      {children}
    </Tag>
  );
}

export interface RevealProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  kind?: "up" | "scale" | "stamp" | "spin";
  /** تأخير بالمللي ثانية (لتنسيق أكثر من عنصر في نفس اللحظة). */
  delay?: number;
  children?: ReactNode;
}

/** عنصر واحد يدخل مرة واحدة. */
export function Reveal({ as: Tag = "div", kind = "up", delay = 0, style, children, ...rest }: RevealProps) {
  const entering = useEnterOnce(1100 + delay);
  const merged = entering && delay > 0 ? ({ ...style, "--reveal-delay": `${delay}ms` } as CSSProperties) : style;
  return (
    <Tag {...rest} style={merged} data-reveal={entering ? kind : undefined}>
      {children}
    </Tag>
  );
}

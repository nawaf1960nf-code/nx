import type { ReactNode } from "react";
import { cn } from "./cn";
import { TickRing } from "./motion/tick-ring";

export interface ProgressRingProps {
  /** من 0 إلى 1. */
  value: number;
  /** وصف لقارئ الشاشة، مثل «المجموعات المنجزة». */
  label: string;
  /** القطر بوحدة rem (يتبع تكبير النص). */
  size?: number;
  /** سماكة الخط نسبة من 100. */
  thickness?: number;
  tone?: "accent" | "success" | "danger";
  children?: ReactNode;
  className?: string;
}

export function ProgressRing({ value, label, size = 6, thickness = 9, tone = "accent", children, className }: ProgressRingProps) {
  const clamped = Math.min(1, Math.max(0, value));

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(clamped * 100)}
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
      style={{ width: `${size}rem`, height: `${size}rem` }}
    >
      <span className="absolute inset-0" aria-hidden="true">
        <TickRing value={clamped} thickness={thickness} tone={tone} ticks={size >= 5 ? 60 : 30} />
      </span>
      {children && <div className="relative flex flex-col items-center justify-center text-center leading-none">{children}</div>}
    </div>
  );
}

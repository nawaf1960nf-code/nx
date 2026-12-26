import type { ReactNode } from "react";
import { cn } from "./cn";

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

const TONE = { accent: "stroke-accent-graphic", success: "stroke-success", danger: "stroke-danger" } as const;

export function ProgressRing({ value, label, size = 6, thickness = 9, tone = "accent", children, className }: ProgressRingProps) {
  const clamped = Math.min(1, Math.max(0, value));
  const radius = 50 - thickness / 2;
  const circumference = 2 * Math.PI * radius;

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
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} fill="none" strokeWidth={thickness} className="stroke-border" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - clamped)}
          className={cn(TONE[tone], "transition-[stroke-dashoffset] duration-(--dur-slow) ease-standard")}
        />
      </svg>
      {children && <div className="relative flex flex-col items-center justify-center text-center leading-none">{children}</div>}
    </div>
  );
}

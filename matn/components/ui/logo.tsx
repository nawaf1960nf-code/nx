"use client";

import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";

export interface LogoMarkProps {
  /** rem */
  size?: number;
  className?: string;
  title?: string;
}

/**
 * علامة «مَتن»: حرف الميم الأول (مـ) مرسومًا كقرص حديد على بار، وفوقه الفتحة.
 * نفس الرسم في public/icons/logo-mark.svg (مصدر أيقونات التطبيق).
 */
export function LogoMark({ size = 2.5, className, title }: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("shrink-0", className)}
      style={{ width: `${size}rem`, height: `${size}rem` }}
    >
      <rect width="48" height="48" rx="13" className="fill-accent" />
      <g className="stroke-on-accent" fill="none" strokeWidth="6" strokeLinecap="round">
        <circle cx="30.5" cy="25.5" r="7.5" />
        <path d="M10 33h20.5" />
        <path d="M15 17.5l8.5-4" strokeWidth="4.5" />
      </g>
    </svg>
  );
}

export interface LogoProps {
  size?: "md" | "lg";
  /** في حاوية ضيقة (ترويسة الجوال) يبقى الاسم لقارئ الشاشة فقط حتى تسع الترويسة سطرًا واحدًا. */
  compactBelow?: boolean;
  className?: string;
}

/** العلامة + الاسم. الاسم نص حي بخط العرض حتى يتبع اللغة والمظهر. */
export function Logo({ size = "md", compactBelow = false, className }: LogoProps) {
  const { t } = useT();
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)} translate="no">
      <LogoMark size={size === "lg" ? 3.25 : 2.5} />
      <span className={cn("font-display font-extrabold leading-none text-fg", size === "lg" ? "text-3xl" : "text-2xl", compactBelow && "@max-[25rem]:sr-only")}>
        {t("app.name")}
      </span>
    </span>
  );
}

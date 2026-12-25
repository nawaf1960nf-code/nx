"use client";

import type { ReactNode } from "react";
import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";

export interface SkeletonProps {
  /** أصناف المقاس والشكل (h-*, w-*, rounded-*). */
  className?: string;
}

/** مستطيل تحميل. زخرفي: الإعلان لقارئ الشاشة من SkeletonGroup. */
export function Skeleton({ className }: SkeletonProps) {
  return <span aria-hidden="true" className={cn("block animate-shimmer rounded-md bg-border", className)} />;
}

/** يجمع عدة هياكل تحت إعلان واحد «جارٍ التحميل…». */
export function SkeletonGroup({ children, className }: { children: ReactNode; className?: string }) {
  const { t } = useT();
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{t("a11y.loading")}</span>
      {children}
    </div>
  );
}

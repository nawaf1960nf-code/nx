"use client";

import type { CSSProperties } from "react";
import { cn } from "../cn";
import { useEnterOnce } from "./use-enter-once";

/**
 * رقم صحيح يعدّ من صفر عند أول ظهور. العدّ بـCSS فقط (عنصر زائف + @property)،
 * والنص الحقيقي موجود في الصفحة من أول لحظة فلا يتأثر قارئ الشاشة ولا أي اختبار يقرأ القيمة.
 */
export function CountUp({ value, className }: { value: number; className?: string }) {
  const entering = useEnterOnce(800);
  const countable = Number.isInteger(value) && value > 1 && value < 100000;
  return (
    <bdi
      data-num=""
      dir="ltr"
      translate="no"
      className={cn("count-up", className)}
      data-counting={entering && countable ? "" : undefined}
      style={entering && countable ? ({ "--count-to": value } as CSSProperties) : undefined}
    >
      <span className="count-real">{value}</span>
    </bdi>
  );
}

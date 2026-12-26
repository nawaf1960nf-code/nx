"use client";

import { useState } from "react";
import { cn } from "../cn";

/**
 * خانات رقم تتدحرج عند التغيّر: الخانة التي تغيّرت فقط تدخل من تحت (زيادة) أو من فوق (نقص).
 * زخرفي (aria-hidden): القيمة الحقيقية في الحقل أو النص المجاور.
 */
export function RollingDigits({ text, className }: { text: string; className?: string }) {
  const [shown, setShown] = useState<{ text: string; dir: "up" | "down" }>({ text, dir: "up" });
  let dir = shown.dir;
  if (text !== shown.text) {
    const a = Number(text);
    const b = Number(shown.text);
    dir = Number.isFinite(a) && Number.isFinite(b) && a < b ? "down" : "up";
    setShown({ text, dir });
  }
  const chars = [...text];
  return (
    <span aria-hidden="true" dir="ltr" className={cn("inline-flex overflow-hidden tabular-nums", className)}>
      {chars.map((ch, i) => (
        // المفتاح من موضع الخانة من اليمين + قيمتها: الخانة التي لم تتغير لا تُعاد.
        <span key={`${chars.length - i}:${ch}`} className="inline-block" style={{ animation: `${dir === "up" ? "roll-up" : "roll-down"} var(--dur-base) var(--ease-spring)` }}>
          {ch}
        </span>
      ))}
    </span>
  );
}

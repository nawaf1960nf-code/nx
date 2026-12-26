"use client";

import { useMemo, useRef } from "react";
import BodyFallback2D from "@/components/body/body-fallback-2d";
import { useBodyColors } from "@/components/body/body-colors";
import type { BodyColors } from "@/components/body/body-types";
import { cn } from "@/components/ui";
import { useInView } from "@/components/ui/motion";
import type { MuscleId, Sex } from "@/lib/domain/types";

const NONE: readonly MuscleId[] = [];

/**
 * مسرح الجسم في شاشة اليوم: الأمامي كبير، والخلفي أصغر وراه (تركيب غير متماثل).
 * العضلات المستهدفة تنبض بهدوء: طبقة ثانية فوق الرسم فيها العضلات الأساسية فقط، ونحرّك شفافيتها
 * (طبقة مركّبة واحدة، لا إعادة رسم للمسارات). النبض يتوقف خارج الشاشة وعند إخفاء التبويب ومع «تقليل الحركة».
 */
export function BodyStage({ sex, primary, secondary, label, className }: { sex: Sex; primary: readonly MuscleId[]; secondary: readonly MuscleId[]; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const colors = useBodyColors(ref);
  const inView = useInView(ref);
  const highlight = useMemo(() => ({ primary, secondary }), [primary, secondary]);
  const glowHighlight = useMemo(() => ({ primary, secondary: NONE }), [primary]);
  const glow: BodyColors = useMemo(() => ({ idle: "transparent", secondary: "transparent", selected: "transparent", heat: "transparent", base: "transparent", outline: "transparent", primary: "var(--accent-hover)" }), []);
  const figure = "absolute inset-0 size-full";
  return (
    <div ref={ref} role="img" aria-label={label} data-paused={inView ? undefined : ""} data-testid="body-stage" className={cn("flex items-end justify-center gap-1", className)}>
      {(["front", "back"] as const).map((side) => (
        <div key={side} className={cn("relative aspect-[334/832]", side === "front" ? "h-full" : "h-[72%] opacity-80")}>
          <BodyFallback2D sex={sex} side={side} colors={colors} highlight={highlight} interactive={false} label="" className={figure} />
          {primary.length > 0 && (
            <div aria-hidden="true" className={cn("body-pulse", figure)}>
              <BodyFallback2D sex={sex} side={side} colors={glow} highlight={glowHighlight} interactive={false} label="" className={figure} />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

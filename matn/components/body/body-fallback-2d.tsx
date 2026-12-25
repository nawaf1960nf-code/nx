"use client";

import { MUSCLES, type MuscleId } from "@/lib/domain/types";
import { BODY_2D } from "./body-2d-data";
import { muscleState, type BodyColors, type BodySide, type BodyViewProps } from "./body-types";

export interface BodyFallback2DProps extends BodyViewProps {
  colors: BodyColors;
  side: BodySide;
  label: string;
  className?: string;
}

function fillFor(id: MuscleId, props: BodyFallback2DProps): { fill: string; opacity: number } {
  const state = muscleState(id, props);
  const { colors, heat } = props;
  if (state === "selected") return { fill: colors.selected, opacity: 1 };
  if (state === "primary") return { fill: colors.primary, opacity: 1 };
  if (state === "secondary") return { fill: colors.secondary, opacity: 1 };
  if (state === "heat") return { fill: colors.heat, opacity: Math.min(1, Math.max(0.15, heat?.[id] ?? 0)) };
  return { fill: colors.idle, opacity: 1 };
}

/**
 * رسم مسطّح أمامي/خلفي بنفس معرّفات العضلات، مولَّد من المجسم نفسه.
 * يُستخدم عند غياب WebGL أو فشل التحميل أو ضعف الجهاز. الاختيار بلوحة المفاتيح عبر قائمة العضلات المرافقة.
 */
export default function BodyFallback2D(props: BodyFallback2DProps) {
  const { sex, side, colors, onToggle, interactive = true, label, className } = props;
  const figure = BODY_2D[sex];
  const view = figure[side];
  return (
    <svg
      viewBox={`0 0 ${figure.w} ${figure.h}`}
      role="img"
      aria-label={label}
      className={className}
      data-body-flat={side}
      preserveAspectRatio="xMidYMid meet"
    >
      <path d={view.silhouette} fill={colors.base} stroke={colors.outline} strokeWidth={1.5} strokeLinejoin="round" fillRule="evenodd" />
      {MUSCLES.map((id) => {
        const d = view.muscles[id];
        if (!d) return null;
        const { fill, opacity } = fillFor(id, props);
        const selected = props.selected?.includes(id) ?? false;
        return (
          <g key={id}>
            {opacity < 1 && <path d={d} fill={colors.idle} fillRule="evenodd" />}
            <path
              d={d}
              data-muscle={id}
              data-selected={selected || undefined}
              fill={fill}
              fillOpacity={opacity}
              fillRule="evenodd"
              stroke={colors.outline}
              strokeWidth={selected ? 2.5 : 0.8}
              strokeLinejoin="round"
              onClick={interactive && onToggle ? () => onToggle(id) : undefined}
              style={interactive && onToggle ? { cursor: "pointer" } : undefined}
            />
          </g>
        );
      })}
    </svg>
  );
}

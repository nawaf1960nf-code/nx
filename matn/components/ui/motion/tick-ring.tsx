import { cn } from "../cn";

export interface TickRingProps {
  /** من 0 إلى 1: الجزء الممتلئ من الحلقة. */
  value: number;
  /** عدد التدريجات (علامة أطول كل خمس). */
  ticks?: number;
  thickness?: number;
  tone?: "accent" | "success" | "danger";
  /** مدة انتقال الحلقة بالمللي ثانية (250 لمؤقت يتحدث أربع مرات في الثانية). */
  transitionMs?: number;
  className?: string;
}

const TONE = { accent: "stroke-accent-graphic", success: "stroke-success", danger: "stroke-danger" } as const;
const TICKS = Array.from({ length: 120 }, (_, i) => i);

/**
 * حلقة القرص: مسار، قوس تقدم، وتدريجات على الحافة مثل علامات قرص الحديد.
 * زخرفية (الأب يحمل role و aria). القوس يتحرك بانتقال خطي قصير بين القيم فيبدو متصلًا.
 */
export function TickRing({ value, ticks = 60, thickness = 7, tone = "accent", transitionMs = 320, className }: TickRingProps) {
  const clamped = Math.min(1, Math.max(0, value));
  const radius = 50 - thickness / 2 - 6;
  const circumference = 2 * Math.PI * radius;
  return (
    <svg viewBox="0 0 100 100" className={cn("size-full -rotate-90", className)} aria-hidden="true">
      <g className="stroke-border-strong" strokeLinecap="round">
        {TICKS.slice(0, ticks).map((i) => {
          const major = i % 5 === 0;
          const angle = (i / ticks) * 2 * Math.PI;
          const outer = 49.5;
          const inner = major ? 45.6 : 47.4;
          return (
            <line
              key={i}
              x1={50 + Math.cos(angle) * inner}
              y1={50 + Math.sin(angle) * inner}
              x2={50 + Math.cos(angle) * outer}
              y2={50 + Math.sin(angle) * outer}
              strokeWidth={major ? 1 : 0.6}
              opacity={major ? 0.9 : 0.5}
            />
          );
        })}
      </g>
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
        className={`tick-ring-arc ${TONE[tone]}`}
        style={{ transition: `stroke-dashoffset ${transitionMs}ms linear, stroke var(--dur-base) linear` }}
      />
    </svg>
  );
}

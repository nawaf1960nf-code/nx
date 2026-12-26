import type { ReactNode } from "react";
import { cn } from "./cn";
import { Reveal } from "./motion/stagger";

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  /** جملة واحدة: ماذا يظهر هنا ومتى. */
  body?: ReactNode;
  /** الخطوة الأولى (زر واحد). */
  action?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}

const TICKS = Array.from({ length: 40 }, (_, i) => i);

/**
 * رسم الشاشة الفاضية: قرص حديد فاضي على بار، والأيقونة في محوره.
 * من عائلة أشكال النظام (القرص والتدريجات) ويتبع المظهر عبر رموز الألوان.
 */
export function PlateArt({ icon, className }: { icon?: ReactNode; className?: string }) {
  return (
    <span className={cn("relative flex size-28 items-center justify-center", className)} aria-hidden="true">
      {/* البار خلف القرص */}
      <span className="knurl absolute inset-x-[-12%] top-1/2 h-2 -translate-y-1/2 rounded-full bg-border" />
      <Reveal as="span" kind="spin" className="absolute inset-0">
        <svg viewBox="0 0 100 100" className="size-full">
          <circle cx="50" cy="50" r="48" className="fill-surface stroke-border-strong" strokeWidth="1.5" />
          <g className="stroke-border-strong" strokeLinecap="round">
            {TICKS.map((i) => {
              const angle = (i / TICKS.length) * 2 * Math.PI;
              const inner = i % 5 === 0 ? 39 : 42;
              return <line key={i} x1={50 + Math.cos(angle) * inner} y1={50 + Math.sin(angle) * inner} x2={50 + Math.cos(angle) * 45} y2={50 + Math.sin(angle) * 45} strokeWidth={i % 5 === 0 ? 1.4 : 0.8} opacity={i % 5 === 0 ? 1 : 0.55} />;
            })}
          </g>
          <circle cx="50" cy="50" r="32" fill="none" className="stroke-border" strokeWidth="1" strokeDasharray="2 4" />
          <circle cx="50" cy="50" r="21" className="fill-sunken stroke-border-strong" strokeWidth="1.5" />
        </svg>
      </Reveal>
      {icon && <span className="relative flex size-9 items-center justify-center text-muted [&>svg]:size-7">{icon}</span>}
    </span>
  );
}

/** شاشة فاضية توجّه لأول خطوة بدل أن تترك فراغًا. */
export function EmptyState({ icon, title, body, action, headingLevel = 2, className }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}>
      <PlateArt icon={icon} className="mb-1" />
      <Heading className="font-display text-xl font-bold">{title}</Heading>
      {body && <p className="max-w-sm text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

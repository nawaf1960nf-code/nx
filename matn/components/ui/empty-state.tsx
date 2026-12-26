import type { ReactNode } from "react";
import { cn } from "./cn";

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

/** شاشة فاضية توجّه لأول خطوة بدل أن تترك فراغًا. */
export function EmptyState({ icon, title, body, action, headingLevel = 2, className }: EmptyStateProps) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className={cn("flex flex-col items-center gap-3 px-4 py-10 text-center", className)}>
      <span className="flex size-16 items-center justify-center rounded-2xl bg-sunken text-muted [&>svg]:size-8" aria-hidden="true">
        {icon}
      </span>
      <Heading className="font-display text-xl font-bold">{title}</Heading>
      {body && <p className="max-w-sm text-muted">{body}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

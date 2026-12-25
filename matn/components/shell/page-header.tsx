import type { ReactNode } from "react";
import { cn } from "@/components/ui/cn";

/** عنوان الصفحة وما بجانبه. العنوان h1 واحد لكل صفحة. */
export function PageHeader({ title, trailing, children, className }: { title: string; trailing?: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <header className={cn("mb-4 lg:mb-6", className)}>
      <div className="flex items-end justify-between gap-3">
        <h1 className="min-w-0 pb-[0.12em] font-display text-3xl font-extrabold">{title}</h1>
        {trailing && <div className="shrink-0">{trailing}</div>}
      </div>
      {children}
    </header>
  );
}

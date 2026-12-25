import type { ElementType, HTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export type SurfaceTone = "flat" | "raised" | "sunken" | "accent";
export type SurfacePadding = "none" | "sm" | "md" | "lg";

const TONE: Record<SurfaceTone, string> = {
  flat: "border border-border bg-surface",
  raised: "bg-raised shadow-e2",
  sunken: "bg-sunken",
  accent: "bg-accent-soft",
};

const PADDING: Record<SurfacePadding, string> = { none: "", sm: "p-3", md: "p-4 sm:p-5", lg: "p-5 sm:p-7" };

export interface SurfaceProps extends HTMLAttributes<HTMLElement> {
  as?: ElementType;
  tone?: SurfaceTone;
  padding?: SurfacePadding;
  children?: ReactNode;
}

/** السطح الأساسي لكل محتوى مجمّع. النغمة تعبّر عن الدور لا عن الزينة. */
export function Surface({ as: Tag = "div", tone = "flat", padding = "md", className, children, ...rest }: SurfaceProps) {
  return (
    <Tag {...rest} className={cn("rounded-xl", TONE[tone], PADDING[padding], className)}>
      {children}
    </Tag>
  );
}

export interface CardProps extends Omit<SurfaceProps, "title"> {
  title?: ReactNode;
  /** عنصر في طرف العنوان (زر، وسم، رقم). */
  trailing?: ReactNode;
  headingLevel?: 2 | 3 | 4;
}

/** سطح بعنوان اختياري. */
export function Card({ title, trailing, headingLevel = 2, children, ...rest }: CardProps) {
  const Heading = `h${headingLevel}` as ElementType;
  return (
    <Surface as="section" {...rest}>
      {(title || trailing) && (
        <header className="mb-3 flex items-center justify-between gap-3">
          {title && <Heading className="min-w-0 font-display text-lg font-bold">{title}</Heading>}
          {trailing && <div className="shrink-0">{trailing}</div>}
        </header>
      )}
      {children}
    </Surface>
  );
}

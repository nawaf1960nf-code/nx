import { Check } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export type TagTone = "neutral" | "accent" | "success" | "danger" | "info";

const TAG_TONE: Record<TagTone, string> = {
  neutral: "bg-sunken text-muted",
  accent: "bg-accent-soft text-accent-ink",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  info: "bg-info-soft text-info",
};

export interface TagProps {
  tone?: TagTone;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** وسم للعرض فقط (غير قابل للضغط): عضلة، معدّة، حالة. */
export function Tag({ tone = "neutral", icon, children, className }: TagProps) {
  return (
    <span className={cn("inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 text-sm font-medium", TAG_TONE[tone], className)}>
      {icon && (
        <span className="size-4 shrink-0 [&>svg]:size-full" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </span>
  );
}

export interface ChipProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  selected?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

/** وسم قابل للاختيار (فلتر). هدف اللمس 48 وعلامة صح عند الاختيار. */
export function Chip({ selected = false, icon, children, className, type = "button", ...rest }: ChipProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-pressed={selected}
      className={cn(
        "inline-flex min-h-touch select-none items-center gap-2 rounded-full border px-4 text-sm transition-ui active:scale-[0.97]",
        "disabled:pointer-events-none disabled:border-transparent disabled:bg-sunken disabled:text-subtle",
        selected
          ? "border-fg bg-fg font-bold text-bg"
          : "border-border-strong bg-surface font-medium text-fg hover:bg-sunken active:bg-border",
        className,
      )}
    >
      <span className="size-4 shrink-0 [&>svg]:size-full" aria-hidden="true">
        {selected ? <Check strokeWidth={3} /> : icon}
      </span>
      {children}
    </button>
  );
}

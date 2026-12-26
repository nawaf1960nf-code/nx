import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "./cn";

export type IconButtonVariant = "ghost" | "secondary" | "primary";
export type IconButtonSize = "md" | "lg" | "xl";

const VARIANT: Record<IconButtonVariant, string> = {
  ghost: "text-fg hover:bg-sunken active:bg-border",
  secondary: "border border-border-strong bg-surface text-fg hover:bg-sunken active:bg-border",
  primary: "bg-accent text-on-accent shadow-e1 hover:bg-accent-hover active:bg-accent-press",
};

const SIZE: Record<IconButtonSize, string> = {
  md: "size-touch rounded-md [&>svg]:size-6",
  lg: "size-touch-lg rounded-lg [&>svg]:size-7",
  xl: "size-touch-xl rounded-xl [&>svg]:size-8",
};

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children" | "aria-label"> {
  /** اسم الفعل لقارئ الشاشة (إلزامي لأن الزر بلا نص). */
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
}

export function IconButton({
  label,
  icon,
  variant = "ghost",
  size = "md",
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center transition-ui active:scale-95",
        "disabled:pointer-events-none disabled:border-transparent disabled:bg-sunken disabled:text-subtle disabled:shadow-none",
        VARIANT[variant],
        SIZE[size],
        className,
      )}
    >
      {icon}
    </button>
  );
}

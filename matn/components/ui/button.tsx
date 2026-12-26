import Link from "next/link";
import { LoaderCircle } from "lucide-react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "md" | "lg" | "xl";

const BASE =
  "relative inline-flex select-none items-center justify-center gap-2 rounded-lg font-display font-bold press " +
  "disabled:pointer-events-none aria-disabled:pointer-events-none " +
  "disabled:bg-sunken disabled:text-subtle disabled:border-transparent disabled:shadow-none " +
  "aria-disabled:bg-sunken aria-disabled:text-subtle aria-disabled:border-transparent";

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent shadow-cta hover:bg-accent-hover active:bg-accent-press",
  // ممتلئ (tonal) بلا إطار: السطح المرفوع + ضوء علوي (DESIGN.md §15.1 بند 6).
  secondary: "bg-raised text-fg shadow-plate hover:bg-sunken active:bg-border",
  ghost: "text-fg hover:bg-sunken active:bg-border",
  danger: "bg-danger-solid text-on-danger hover:bg-danger-solid-hover active:bg-danger-solid",
};

/* 48 حد اللمس الأدنى، 56 للفعل الأساسي في الصفحة، 72 لشاشة التمرين (يد واحدة). */
const SIZE: Record<ButtonSize, string> = {
  md: "min-h-touch px-5 text-base",
  lg: "min-h-touch-lg px-6 text-lg",
  xl: "min-h-touch-xl rounded-xl px-7 text-xl",
};

const ICON_SIZE: Record<ButtonSize, string> = { md: "size-5", lg: "size-6", xl: "size-7" };

export interface ButtonStyleProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
}

export function buttonClasses({ variant = "primary", size = "md", fullWidth = false }: ButtonStyleProps = {}): string {
  // التوهج الزعفراني للفعل الأساسي الكبير فقط (معناه «الحين»).
  return cn(BASE, VARIANT[variant], SIZE[size], variant === "primary" && size === "xl" && "shadow-cta-glow", fullWidth && "w-full");
}

interface ContentProps {
  size: ButtonSize;
  iconStart?: ReactNode;
  iconEnd?: ReactNode;
  loading?: boolean;
  children: ReactNode;
}

function Content({ size, iconStart, iconEnd, loading, children }: ContentProps) {
  const icon = cn("shrink-0 [&>svg]:size-full", ICON_SIZE[size]);
  return (
    <>
      {loading ? (
        <span className={icon} aria-hidden="true">
          <LoaderCircle className="animate-spin" />
        </span>
      ) : (
        iconStart && (
          <span className={icon} aria-hidden="true">
            {iconStart}
          </span>
        )
      )}
      <span className="min-w-0">{children}</span>
      {iconEnd && !loading && (
        <span className={icon} aria-hidden="true">
          {iconEnd}
        </span>
      )}
    </>
  );
}

export interface ButtonProps extends ButtonStyleProps, Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  iconStart?: ReactNode;
  iconEnd?: ReactNode;
  /** يعرض دوّارة ويمنع الضغط المكرر. مرّر نصًا مثل «جارٍ الحفظ…» كـ children أثناء التحميل. */
  loading?: boolean;
  children: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  fullWidth,
  iconStart,
  iconEnd,
  loading = false,
  className,
  type = "button",
  disabled,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      // أثناء التحميل يبقى الزر قابلًا للتركيز (لا نفقد مكان قارئ الشاشة) لكن لا ينفّذ.
      aria-busy={loading || undefined}
      onClick={loading ? (event) => event.preventDefault() : onClick}
      className={cn(buttonClasses({ variant, size, fullWidth }), loading && "cursor-progress", className)}
    >
      <Content size={size} iconStart={iconStart} iconEnd={iconEnd} loading={loading}>
        {children}
      </Content>
    </button>
  );
}

export interface ButtonLinkProps extends ButtonStyleProps, Omit<ComponentProps<typeof Link>, "children"> {
  iconStart?: ReactNode;
  iconEnd?: ReactNode;
  children: ReactNode;
}

/** رابط بشكل زر: للتنقل فقط (الأفعال تستخدم Button). */
export function ButtonLink({
  variant = "primary",
  size = "md",
  fullWidth,
  iconStart,
  iconEnd,
  className,
  children,
  ...rest
}: ButtonLinkProps) {
  return (
    <Link {...rest} className={cn(buttonClasses({ variant, size, fullWidth }), className)}>
      <Content size={size} iconStart={iconStart} iconEnd={iconEnd}>
        {children}
      </Content>
    </Link>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Lightbulb } from "lucide-react";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { Skeleton, SkeletonGroup, cn } from "@/components/ui";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/react";

const SECTIONS: readonly { href: string; label: MessageKey; id: string }[] = [
  { id: "overview", href: "/progress", label: "progress.nav.overview" },
  { id: "exercise", href: "/progress/exercise", label: "progress.nav.exercise" },
  { id: "body", href: "/progress/body", label: "progress.nav.body" },
  { id: "tests", href: "/progress/tests", label: "progress.nav.tests" },
  { id: "report", href: "/progress/report", label: "progress.nav.report" },
];

function NavRow({ pathname }: { pathname: string | null }) {
  const { t } = useT();
  const activeRef = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // القسم الحالي يبقى ظاهرًا لو الصف أعرض من الشاشة.
    activeRef.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pathname]);
  return (
    <nav aria-label={t("progress.nav.label")} className="-mx-4 mb-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" data-testid="progress-nav">
      <ul className="flex w-max min-w-full gap-1 border-b border-border">
        {SECTIONS.map((s) => {
          const active = pathname === s.href;
          return (
            <li key={s.id} className="shrink-0">
              <Link
                ref={active ? activeRef : undefined}
                href={s.href}
                aria-current={active ? "page" : undefined}
                data-testid={`progress-nav-${s.id}`}
                className={cn(
                  "relative -mb-px flex min-h-touch items-center whitespace-nowrap rounded-t-md px-3 transition-ui -outline-offset-2",
                  "after:absolute after:inset-x-2 after:bottom-0 after:h-1 after:rounded-t-full",
                  active ? "font-bold text-fg after:bg-accent-graphic" : "font-medium text-muted hover:text-fg",
                )}
              >
                {t(s.label)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function PathNav() {
  return <NavRow pathname={usePathname()} />;
}

/** تنقل أقسام التطور. روابط حقيقية (كل قسم له مسار) لا تبويبات داخلية. */
export function ProgressNav() {
  return (
    <Suspense fallback={<NavRow pathname={null} />}>
      <PathNav />
    </Suspense>
  );
}

export function ProgressLoading() {
  return (
    <SkeletonGroup className="flex flex-col gap-3" >
      <Skeleton className="h-28 w-full rounded-xl" />
      <Skeleton className="h-40 w-full rounded-xl" />
      <Skeleton className="h-24 w-full rounded-xl" />
    </SkeletonGroup>
  );
}

/** رقم كبير بعنوانه. الرقم يُمرَّر جاهزًا داخل <Num> أو <bdi>. */
export function Stat({ label, children, sub, testId, className }: { label: string; children: ReactNode; sub?: ReactNode; testId?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)} data-testid={testId}>
      <div className="text-sm text-muted">{label}</div>
      <div className="font-display text-3xl font-extrabold leading-tight tabular-nums">{children}</div>
      {sub && <div className="mt-0.5 text-sm text-muted">{sub}</div>}
    </div>
  );
}

/** كلام المدرب (سبب من المحرك): دائمًا بأيقونة ونص، لا لون فقط. */
export function CoachLine({ children, tone = "accent", testId, className }: { children: ReactNode; tone?: "accent" | "neutral" | "danger" | "success"; testId?: string; className?: string }) {
  const tones = { accent: "bg-accent-soft", neutral: "bg-sunken", danger: "bg-danger-soft", success: "bg-success-soft" } as const;
  const inks = { accent: "text-accent-ink", neutral: "text-muted", danger: "text-danger", success: "text-success" } as const;
  return (
    <p className={cn("flex items-start gap-2.5 rounded-lg p-3", tones[tone], className)} data-testid={testId}>
      <Lightbulb className={cn("mt-1 size-5 shrink-0", inks[tone])} aria-hidden="true" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** فرق بإشارة صريحة داخل عزل اتجاهي. */
export function Delta({ text, className }: { text: string; className?: string }) {
  return (
    <bdi dir="ltr" data-num="" translate="no" className={cn("tabular-nums", className)}>
      {text}
    </bdi>
  );
}

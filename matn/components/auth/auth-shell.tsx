"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import { useT } from "@/lib/i18n/react";

/** هيكل صفحات الدخول والتسجيل: عمود واحد ضيق، الشعار يرجع للرئيسية. بلا شريط تنقل ولا إعلانات. */
export function AuthShell({ title, intro, children, footer, testId }: { title: string; intro?: ReactNode; children: ReactNode; footer?: ReactNode; testId?: string }) {
  const { t } = useT();
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-[max(1.5rem,env(safe-area-inset-top))]" data-testid={testId}>
      <Link href="/" aria-label={t("auth.backHome")} className="-ms-1 mb-8 inline-flex min-h-touch items-center self-start rounded-md px-1">
        <Logo />
      </Link>
      <h1 className="pb-[0.12em] font-display text-3xl font-extrabold">{title}</h1>
      {intro && <p className="mt-2 text-muted">{intro}</p>}
      <div className="mt-6 flex flex-col gap-5">{children}</div>
      {footer && <div className="mt-8 flex flex-col gap-2 border-t border-border pt-5">{footer}</div>}
    </main>
  );
}

export function AuthLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-touch items-center self-start rounded-md font-medium text-fg underline underline-offset-4">
      {children}
    </Link>
  );
}

/** ملاحظة داخل النموذج: خطأ عام أو تأكيد. */
export function FormNote({ tone, children }: { tone: "danger" | "success" | "info"; children: ReactNode }) {
  const cls = tone === "danger" ? "border-danger text-danger" : tone === "success" ? "border-success text-success" : "border-border-strong text-fg";
  return (
    <p role={tone === "danger" ? "alert" : "status"} className={`rounded-md border bg-surface px-4 py-3 text-sm font-medium ${cls}`}>
      {children}
    </p>
  );
}

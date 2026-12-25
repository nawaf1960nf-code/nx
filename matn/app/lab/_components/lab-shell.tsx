"use client";

import Link from "next/link";
import { CalendarDays, Dumbbell, FlaskConical, MessageCircle, TrendingUp, UserRound } from "lucide-react";
import type { ReactNode } from "react";
import { AppShell, SyncBadge, ThemeToggle, type NavItem, type SyncBadgeState } from "@/components/ui";
import { useT } from "@/lib/i18n/react";

/** شريط رفيع يوضح أن الصفحة معمل تصميم وأن أزرارها غير موصولة. */
export function LabNotice() {
  const { t } = useT();
  return (
    <p className="flex flex-wrap items-center justify-center gap-x-2 bg-sunken px-4 pt-(--safe-top) text-center text-xs text-muted lg:ps-[calc(var(--side-w)+1rem)]">
      <FlaskConical className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{t("lab.banner")}</span>
      <Link href="/lab" className="inline-flex min-h-touch min-w-touch shrink-0 items-center rounded-xs font-bold text-fg underline underline-offset-2">
        {t("lab.index")}
      </Link>
    </p>
  );
}

export interface LabShellProps {
  sync?: SyncBadgeState;
  children: ReactNode;
}

/** هيكل التطبيق بعناصر تنقل حقيقية الشكل؛ روابطها تبقى داخل الصفحة لأن الأقسام تُبنى لاحقًا. */
export function LabShell({ sync = "local", children }: LabShellProps) {
  const { t } = useT();
  const items: NavItem[] = [
    { id: "today", href: "#main", label: t("nav.today"), icon: <CalendarDays /> },
    { id: "exercises", href: "#main", label: t("nav.exercises"), icon: <Dumbbell /> },
    { id: "progress", href: "#main", label: t("nav.progress"), icon: <TrendingUp /> },
    { id: "coach", href: "#main", label: t("nav.coach"), icon: <MessageCircle /> },
    { id: "me", href: "#main", label: t("nav.me"), icon: <UserRound /> },
  ];
  return (
    <>
      <LabNotice />
      <AppShell
        items={items}
        activeId="today"
        headerEnd={<SyncBadge state={sync} />}
        sideFooter={
          <>
            <SyncBadge state={sync} className="self-start" />
            <ThemeToggle compact />
          </>
        }
      >
        {children}
      </AppShell>
    </>
  );
}

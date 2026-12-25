"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useMemo, type ReactNode } from "react";
import { AppShell, ThemeToggle, cn, type NavItem } from "@/components/ui";
import { useT } from "@/lib/i18n/react";
import { NAV, navEntry } from "./nav";
import { SyncIndicator } from "./sync-indicator";

function SettingsLinkView({ variant, active }: { variant: "icon" | "row"; active: boolean }) {
  const { t } = useT();
  const entry = navEntry("settings");
  const Icon = entry.icon;
  if (variant === "icon") {
    return (
      <Link
        href={entry.href}
        aria-label={t(entry.label)}
        title={t(entry.label)}
        aria-current={active ? "page" : undefined}
        className={cn("flex size-touch shrink-0 items-center justify-center rounded-md transition-ui hover:bg-sunken active:scale-95", active ? "text-fg" : "text-muted")}
      >
        <Icon className="size-6" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
      </Link>
    );
  }
  return (
    <Link
      href={entry.href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex min-h-touch items-center gap-3 rounded-md px-3 transition-ui",
        active ? "bg-sunken font-bold text-fg" : "font-medium text-muted hover:bg-sunken hover:text-fg",
      )}
    >
      <Icon className="size-6 shrink-0" strokeWidth={active ? 2.5 : 2} aria-hidden="true" />
      <span className="truncate">{t(entry.label)}</span>
    </Link>
  );
}

function PathSettingsLink({ variant }: { variant: "icon" | "row" }) {
  const pathname = usePathname();
  const entry = navEntry("settings");
  const active = [entry.href, ...(entry.match ?? [])].some((root) => pathname === root || pathname?.startsWith(`${root}/`));
  return <SettingsLinkView variant={variant} active={active} />;
}

function SettingsLink({ variant }: { variant: "icon" | "row" }) {
  if (!navEntry("settings").ready) return null;
  // usePathname يعلّق الرسم في المسارات الديناميكية؛ البديل نفس الرابط بلا حالة نشطة.
  return (
    <Suspense fallback={<SettingsLinkView variant={variant} active={false} />}>
      <PathSettingsLink variant={variant} />
    </Suspense>
  );
}

export interface AppFrameProps {
  /** prose للقراءة (إعدادات، حقوق)، wide للشاشات ذات العمودين. */
  width?: "prose" | "wide";
  children: ReactNode;
}

/**
 * هيكل التطبيق الحقيقي: تنقل من `NAV` (الجاهز فقط)، مؤشر الحفظ الدائم، ورابط الإعدادات.
 * شاشة التمرين لا تستخدمه (بلا تنقل حتى لا ينضغط شي بالغلط).
 */
export function AppFrame({ width = "wide", children }: AppFrameProps) {
  const { t } = useT();
  const items = useMemo<NavItem[]>(
    () =>
      NAV.filter((entry) => entry.ready && entry.slot === "main").map((entry) => {
        const Icon = entry.icon;
        return { id: entry.id, href: entry.href, label: t(entry.label), icon: <Icon />, match: entry.match };
      }),
    [t],
  );

  return (
    <AppShell
      items={items}
      width={width}
      headerEnd={
        <div className="flex min-w-0 items-center gap-1">
          <SyncIndicator className="min-w-0" />
          <SettingsLink variant="icon" />
        </div>
      }
      sideFooter={
        <>
          <SettingsLink variant="row" />
          <SyncIndicator className="self-start" />
          <ThemeToggle compact />
        </>
      }
    >
      {children}
    </AppShell>
  );
}

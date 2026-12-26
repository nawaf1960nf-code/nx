"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useMemo, type ReactNode } from "react";
import { AppShell, ThemeToggle, cn, type NavItem } from "@/components/ui";
import { InvalidProgramNotice } from "@/components/program/invalid-program-notice";
import { useT } from "@/lib/i18n/react";
import { NAV, navEntry, type NavId } from "./nav";
import { SyncIndicator } from "./sync-indicator";

type HeaderNavId = Extract<NavId, "settings" | "coach">;

function HeaderLinkView({ id, variant, active }: { id: HeaderNavId; variant: "icon" | "row"; active: boolean }) {
  const { t } = useT();
  const entry = navEntry(id);
  const Icon = entry.icon;
  if (variant === "icon") {
    return (
      <Link
        href={entry.href}
        aria-label={t(entry.label)}
        title={t(entry.label)}
        aria-current={active ? "page" : undefined}
        data-testid={`header-${id}`}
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

function PathHeaderLink({ id, variant }: { id: HeaderNavId; variant: "icon" | "row" }) {
  const pathname = usePathname();
  const entry = navEntry(id);
  const active = [entry.href, ...(entry.match ?? [])].some((root) => pathname === root || pathname?.startsWith(`${root}/`));
  return <HeaderLinkView id={id} variant={variant} active={active} />;
}

function HeaderLink({ id, variant }: { id: HeaderNavId; variant: "icon" | "row" }) {
  if (!navEntry(id).ready) return null;
  // usePathname يعلّق الرسم في المسارات الديناميكية؛ البديل نفس الرابط بلا حالة نشطة.
  return (
    <Suspense fallback={<HeaderLinkView id={id} variant={variant} active={false} />}>
      <PathHeaderLink id={id} variant={variant} />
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
  const [items, sideItems] = useMemo<[NavItem[], NavItem[]]>(() => {
    const toItem = (entry: (typeof NAV)[number]): NavItem => {
      const Icon = entry.icon;
      return { id: entry.id, href: entry.href, label: t(entry.label), icon: <Icon />, match: entry.match };
    };
    const ready = NAV.filter((entry) => entry.ready);
    const main = ready.filter((entry) => entry.slot === "main");
    // الشريط السفلي خمسة أقسام فقط؛ أدوات المدرب تظهر في الشريط الجانبي على الكمبيوتر.
    return [main.map(toItem), [...main, ...ready.filter((entry) => entry.side)].map(toItem)];
  }, [t]);

  return (
    <AppShell
      items={items}
      sideItems={sideItems}
      width={width}
      headerEnd={
        <div className="flex min-w-0 flex-wrap items-center justify-end gap-1">
          <SyncIndicator className="min-w-0" />
          <HeaderLink id="coach" variant="icon" />
          <HeaderLink id="settings" variant="icon" />
        </div>
      }
      sideFooter={
        <>
          <HeaderLink id="settings" variant="row" />
          <SyncIndicator className="self-start" />
          <ThemeToggle compact />
        </>
      }
    >
      <InvalidProgramNotice />
      {children}
    </AppShell>
  );
}

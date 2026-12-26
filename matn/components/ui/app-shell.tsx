"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";
import { Logo } from "./logo";

export interface NavItem {
  id: string;
  href: string;
  label: string;
  icon: ReactNode;
  /** مسارات إضافية تُعتبر داخل هذا القسم. */
  match?: string[];
}

function isActive(item: NavItem, pathname: string | null): boolean {
  if (!pathname) return false;
  const roots = [item.href.split("#")[0], ...(item.match ?? [])];
  return roots.some((root) => (root === "/" ? pathname === "/" : pathname === root || pathname.startsWith(`${root}/`)));
}

interface NavProps {
  items: ReadonlyArray<NavItem>;
  /** يتجاوز المسار الحالي (للمعمل والاختبارات). */
  activeId?: string;
}

function BottomNavView({ items, activeId, pathname }: NavProps & { pathname: string | null }) {
  const { t } = useT();
  return (
    <nav
      aria-label={t("a11y.mainNav")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface px-safe pb-safe lg:hidden"
    >
      <ul className="mx-auto flex h-nav max-w-xl items-stretch">
        {items.map((item) => {
          const active = activeId ? item.id === activeId : isActive(item, pathname);
          return (
            <li key={item.id} className="flex min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-1 select-none flex-col items-center justify-center gap-0.5 transition-ui -outline-offset-4 active:scale-95",
                  // المؤشر العلوي + الخط الأثقل يميّزان القسم الحالي بدون الاعتماد على اللون.
                  // العرض بحد أقصى ومحصور داخل الخانة: عند تكبير الخط 200% لا يتجاوز المؤشر عرض الخانة ويدفع الصفحة.
                  "before:absolute before:inset-x-1 before:top-0 before:mx-auto before:h-1 before:max-w-10 before:rounded-b-full before:transition-ui",
                  active ? "text-fg before:bg-accent-graphic" : "text-muted before:bg-transparent hover:text-fg",
                )}
              >
                <span className={cn("size-6 [&>svg]:size-full", active && "[&>svg]:stroke-[2.5]")} aria-hidden="true">
                  {item.icon}
                </span>
                <span className={cn("max-w-full truncate px-1 text-xs", active ? "font-bold" : "font-medium")}>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SideNavView({ items, activeId, pathname, footer }: NavProps & { pathname: string | null; footer?: ReactNode }) {
  const { t } = useT();
  return (
    <aside className="fixed inset-y-0 start-0 z-40 hidden w-side flex-col border-e border-border bg-surface px-4 pt-6 pb-5 lg:flex">
      <Link href="/" className="self-start rounded-md">
        <Logo />
      </Link>
      <nav aria-label={t("a11y.mainNav")} className="mt-8 flex-1">
        <ul className="flex flex-col gap-1">
          {items.map((item) => {
            const active = activeId ? item.id === activeId : isActive(item, pathname);
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-touch select-none items-center gap-3 rounded-md px-3 transition-ui",
                    "before:absolute before:inset-y-2.5 before:start-0 before:w-1 before:rounded-full before:transition-ui",
                    active
                      ? "bg-sunken font-bold text-fg before:bg-accent-graphic"
                      : "font-medium text-muted before:bg-transparent hover:bg-sunken hover:text-fg",
                  )}
                >
                  <span className={cn("size-6 shrink-0 [&>svg]:size-full", active && "[&>svg]:stroke-[2.5]")} aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {footer && <div className="flex flex-col gap-3">{footer}</div>}
    </aside>
  );
}

function PathBottomNav(props: NavProps) {
  return <BottomNavView {...props} pathname={usePathname()} />;
}

function PathSideNav(props: NavProps & { footer?: ReactNode }) {
  return <SideNavView {...props} pathname={usePathname()} />;
}

/** شريط سفلي للجوال (يختفي من lg فما فوق). */
export function BottomNav(props: NavProps) {
  // usePathname قد يعلّق الرسم في المسارات الديناميكية؛ البديل نفس الشريط بلا قسم نشط.
  return (
    <Suspense fallback={<BottomNavView {...props} pathname={null} />}>
      <PathBottomNav {...props} />
    </Suspense>
  );
}

/** شريط جانبي للكمبيوتر (يظهر من lg فما فوق). */
export function SideNav(props: NavProps & { footer?: ReactNode }) {
  return (
    <Suspense fallback={<SideNavView {...props} pathname={null} />}>
      <PathSideNav {...props} />
    </Suspense>
  );
}

export interface AppShellProps extends NavProps {
  /** عناصر الشريط الجانبي على الكمبيوتر إن اختلفت عن الشريط السفلي (افتراضيًا نفسها). */
  sideItems?: ReadonlyArray<NavItem>;
  /** طرف الشريط العلوي على الجوال (شارة الحفظ عادة). */
  headerEnd?: ReactNode;
  /** أسفل الشريط الجانبي على الكمبيوتر (شارة الحفظ، المظهر). */
  sideFooter?: ReactNode;
  /** يخفي الشريط العلوي على الجوال (شاشات لها ترويستها الخاصة). */
  hideHeader?: boolean;
  /** عرض المحتوى: prose للقراءة، wide للوحات. */
  width?: "prose" | "wide";
  children: ReactNode;
}

/**
 * هيكل التطبيق: جوال = ترويسة + محتوى + شريط سفلي. كمبيوتر = شريط جانبي + محتوى أوسع.
 * لا يُستخدم في شاشة التمرين (لها هيكلها بلا تنقل حتى لا تضغط شي بالغلط).
 */
export function AppShell({ items, sideItems, activeId, headerEnd, sideFooter, hideHeader = false, width = "wide", children }: AppShellProps) {
  return (
    <div className="min-h-dvh lg:ps-side">
      <SideNav items={sideItems ?? items} activeId={activeId} footer={sideFooter} />
      {!hideHeader && (
        <header className="px-safe lg:hidden">
          {/* flex-wrap: عند 320px مع تكبير الخط 200% تنزل الأزرار لسطر ثانٍ بدل تجاوز عرض الصفحة. */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 pt-[calc(var(--safe-top)+0.75rem)] pb-1 sm:px-6">
            <Link href="/" className="shrink-0 rounded-md">
              <Logo />
            </Link>
            {/* min-w-0 حتى تنقص الشارة نصها بدل أن تدفع الصفحة عند تكبير الخط. */}
            <div className="ms-auto flex min-w-0 max-w-full justify-end">{headerEnd}</div>
          </div>
        </header>
      )}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full px-4 pt-3 pb-nav outline-none sm:px-6 lg:px-10 lg:pt-8 lg:pb-12",
          width === "wide" ? "max-w-6xl" : "max-w-2xl",
        )}
      >
        {children}
      </main>
      <BottomNav items={items} activeId={activeId} />
    </div>
  );
}

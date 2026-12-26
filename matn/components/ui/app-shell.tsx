"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useT } from "@/lib/i18n/react";
import { cn } from "./cn";
import { Logo } from "./logo";
import { PageTransition, navTypes } from "./motion/page-transition";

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

/*
 * آخر موضع للمؤشر: شاشة اليوم لها هيكلها الخاص، فالشريط يُعاد تركيبه عند الانتقال منها وإليها.
 * نبدأ المؤشر من موضعه السابق ثم ننزلق إلى الجديد حتى تبقى الحركة متصلة بين الهيكلين.
 */
let lastIndicatorIndex = -1;

function useSlidingIndex(activeIndex: number): number {
  const [index, setIndex] = useState(() => (lastIndicatorIndex >= 0 && activeIndex >= 0 ? lastIndicatorIndex : activeIndex));
  useEffect(() => {
    if (activeIndex < 0) return;
    lastIndicatorIndex = activeIndex;
    const frame = window.requestAnimationFrame(() => setIndex(activeIndex));
    return () => window.cancelAnimationFrame(frame);
  }, [activeIndex]);
  return activeIndex < 0 ? -1 : index;
}

function BottomNavView({ items, activeId, pathname }: NavProps & { pathname: string | null }) {
  const { t } = useT();
  const activeIndex = items.findIndex((item) => (activeId ? item.id === activeId : isActive(item, pathname)));
  const shown = useSlidingIndex(activeIndex);
  return (
    <nav
      aria-label={t("a11y.mainNav")}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface/90 px-safe pb-safe shadow-e2 backdrop-blur-md lg:hidden"
    >
      <ul className="relative mx-auto flex h-nav max-w-xl items-stretch">
        {/* مؤشر واحد ينزلق بين الأقسام: قرص خلف الأيقونة + شرطة علوية. الاتجاه يتبع الكتابة (--vt-dir). */}
        {shown >= 0 && (
          <li
            aria-hidden="true"
            role="presentation"
            data-testid="nav-indicator"
            className="pointer-events-none absolute inset-y-0 start-0 flex justify-center transition-transform duration-(--dur-slow) ease-spring"
            style={{ width: `${100 / items.length}%`, transform: `translateX(calc(${shown * 100}% * var(--vt-dir)))` } as CSSProperties}
          >
            <span className="absolute top-0 h-1 w-full max-w-10 rounded-b-full bg-accent-graphic" />
            <span className="mt-2 h-8 w-full max-w-14 rounded-full bg-accent-soft" />
          </li>
        )}
        {items.map((item, index) => {
          const active = index === activeIndex;
          return (
            <li key={item.id} className="relative flex min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                transitionTypes={navTypes(activeIndex, index)}
                className={cn(
                  "group relative flex min-w-0 flex-1 select-none flex-col items-center justify-center gap-0.5 -outline-offset-4 press",
                  // الخط الأثقل + المؤشر يميّزان القسم الحالي بدون الاعتماد على اللون.
                  active ? "text-fg" : "text-muted hover:text-fg",
                )}
              >
                <span className={cn("size-6 [&>svg]:size-full", active && "animate-nav-pop [&>svg]:stroke-[2.5]")} aria-hidden="true">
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
  const activeIndex = items.findIndex((item) => (activeId ? item.id === activeId : isActive(item, pathname)));
  return (
    <aside className="fixed inset-y-0 start-0 z-40 hidden w-side flex-col border-e border-hairline bg-surface/80 px-4 pt-6 pb-5 backdrop-blur-md lg:flex">
      <Link href="/" className="self-start rounded-md">
        <Logo />
      </Link>
      <nav aria-label={t("a11y.mainNav")} className="mt-8 flex-1">
        <ul className="flex flex-col gap-1">
          {items.map((item, index) => {
            const active = index === activeIndex;
            return (
              <li key={item.id}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  transitionTypes={navTypes(activeIndex, index)}
                  className={cn(
                    "relative flex min-h-touch select-none items-center gap-3 rounded-md px-3 press",
                    "before:absolute before:inset-y-2.5 before:start-0 before:w-1 before:origin-center before:rounded-full before:bg-accent-graphic before:transition-transform before:duration-(--dur-base) before:ease-spring",
                    active ? "bg-raised font-bold text-fg shadow-plate before:scale-y-100" : "font-medium text-muted before:scale-y-0 hover:bg-sunken hover:text-fg",
                  )}
                >
                  <span className={cn("size-6 shrink-0 [&>svg]:size-full", active && "animate-nav-pop [&>svg]:stroke-[2.5]")} aria-hidden="true">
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

/**
 * ترويسة الجوال: لاصقة وتنكمش عند التمرير (الشعار يصغر ولوح ضبابي يظهر خلفها).
 * الارتفاع ثابت فلا يتحرك المحتوى؛ نحرّك transform و opacity فقط.
 */
function MobileHeader({ headerEnd }: { headerEnd?: ReactNode }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      {/* حارس بارتفاع صفر في أعلى الصفحة: خروجه من الشاشة = الصفحة تمررت. */}
      <div ref={sentinel} aria-hidden="true" className="h-px lg:hidden" />
      <header data-scrolled={scrolled || undefined} className="group/header sticky top-0 z-30 -mt-px px-safe lg:hidden">
        <span
          aria-hidden="true"
          className="absolute inset-0 border-b border-hairline bg-bg/85 opacity-0 shadow-e2 backdrop-blur-md transition-opacity duration-(--dur-base) group-data-scrolled/header:opacity-100"
        />
        {/* flex-wrap: عند 320px مع تكبير الخط 200% تنزل الأزرار لسطر ثانٍ بدل تجاوز عرض الصفحة. */}
        <div className="@container relative flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-4 pt-[calc(var(--safe-top)+0.5rem)] pb-1.5 sm:px-6">
          <Link
            href="/"
            className="shrink-0 rounded-md transition-transform duration-(--dur-base) ease-standard group-data-scrolled/header:scale-[0.86] rtl:origin-right ltr:origin-left"
          >
            <Logo compactBelow />
          </Link>
          {/* min-w-0 حتى تنقص الشارة نصها بدل أن تدفع الصفحة عند تكبير الخط. */}
          <div className="ms-auto flex min-w-0 max-w-full justify-end">{headerEnd}</div>
        </div>
      </header>
    </>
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
      {!hideHeader && <MobileHeader headerEnd={headerEnd} />}
      <main
        id="main"
        tabIndex={-1}
        className={cn(
          "mx-auto w-full px-4 pt-3 pb-nav outline-none sm:px-6 lg:px-10 lg:pt-8 lg:pb-12",
          width === "wide" ? "max-w-6xl" : "max-w-2xl",
        )}
      >
        <PageTransition>
          {/* عنصر واحد حول محتوى الصفحة: انتقال الصفحات يلتقطه كصورة واحدة. */}
          <div>{children}</div>
        </PageTransition>
      </main>
      <BottomNav items={items} activeId={activeId} />
    </div>
  );
}

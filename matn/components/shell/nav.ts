import { BookOpen, CalendarDays, CalendarRange, ClipboardList, Footprints, History, MessageCircle, PersonStanding, Play, Settings, TrendingUp, Utensils, type LucideIcon } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";

/**
 * مصدر واحد لكل أقسام التطبيق. القاعدة: لا رابط ميت.
 * `ready: false` = المسار غير مبني بعد، فلا يُرسم له أي رابط أو زر في أي مكان.
 * من يبني المسار يقلب `ready` إلى true هنا فقط، ويظهر في الشريط السفلي والجانبي تلقائيًا.
 */
export type NavId = "today" | "program" | "body" | "library" | "progress" | "settings" | "workout" | "history" | "coach" | "calendar" | "nutrition" | "run";

export interface NavEntry {
  id: NavId;
  href: string;
  label: MessageKey;
  icon: LucideIcon;
  ready: boolean;
  /** main: الشريط السفلي/الجانبي. header: أيقونة في الترويسة (وأسفل الشريط الجانبي). none: بلا رابط تنقل. */
  slot: "main" | "header" | "none";
  /** مسارات إضافية تُعتبر داخل هذا القسم. */
  match?: string[];
  /** يظهر في الشريط الجانبي على الكمبيوتر (الشريط السفلي يبقى خمسة أقسام). */
  side?: boolean;
}

export const NAV: readonly NavEntry[] = [
  { id: "today", href: "/", label: "nav.today", icon: CalendarDays, ready: true, slot: "main" },
  { id: "program", href: "/program", label: "nav.program", icon: ClipboardList, ready: true, slot: "main" },
  { id: "body", href: "/body", label: "nav.body", icon: PersonStanding, ready: true, slot: "main" },
  { id: "library", href: "/library", label: "nav.library", icon: BookOpen, ready: true, slot: "main" },
  { id: "progress", href: "/progress", label: "nav.progress", icon: TrendingUp, ready: true, slot: "main", match: ["/history"] },
  { id: "settings", href: "/settings", label: "nav.settings", icon: Settings, ready: true, slot: "header", match: ["/credits"] },
  // شاشة التمرين بلا شريط تنقل؛ وجودها هنا ليعرف باقي التطبيق هل زر «ابدأ التمرين» له وجهة.
  { id: "workout", href: "/workout/start", label: "today.start", icon: Play, ready: true, slot: "none" },
  { id: "history", href: "/history", label: "nav.progress", icon: History, ready: true, slot: "none" },
  // أدوات المدرب: أيقونة المدرب في الترويسة على الجوال، والثلاثة في الشريط الجانبي على الكمبيوتر.
  { id: "coach", href: "/coach", label: "nav.coach", icon: MessageCircle, ready: true, slot: "header", side: true },
  { id: "calendar", href: "/calendar", label: "calendar.title", icon: CalendarRange, ready: true, slot: "none", side: true },
  { id: "nutrition", href: "/nutrition", label: "nutrition.title", icon: Utensils, ready: true, slot: "none", side: true },
  { id: "run", href: "/run", label: "run.nav", icon: Footprints, ready: true, slot: "none", side: true },
];

/** مسارات جاهزة بلا مدخل تنقل خاص بها، تُجهَّز للعمل بدون نت أيضًا. */
const EXTRA_OFFLINE_ROUTES = ["/credits", "/onboarding", "/coach/modes", "/coach/level", "/settings/data"];

export function navEntry(id: NavId): NavEntry {
  const entry = NAV.find((item) => item.id === id);
  if (!entry) throw new Error(`unknown nav id: ${id}`);
  return entry;
}

/** هل المسار مبني؟ استخدمها قبل رسم أي رابط أو زر يقود إليه. */
export function isRouteReady(id: NavId): boolean {
  return navEntry(id).ready;
}

/** الصفحات التي تُجهَّز للعمل بدون نت: كل قسم جاهز له صفحة ثابتة. */
export function offlineRoutes(): string[] {
  return [...new Set([...NAV.filter((item) => item.ready && item.id !== "workout").map((item) => item.href), ...EXTRA_OFFLINE_ROUTES])];
}

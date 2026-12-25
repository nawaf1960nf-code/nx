import { BookOpen, CalendarDays, ClipboardList, History, PersonStanding, Play, Settings, TrendingUp, type LucideIcon } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";

/**
 * مصدر واحد لكل أقسام التطبيق. القاعدة: لا رابط ميت.
 * `ready: false` = المسار غير مبني بعد، فلا يُرسم له أي رابط أو زر في أي مكان.
 * من يبني المسار يقلب `ready` إلى true هنا فقط، ويظهر في الشريط السفلي والجانبي تلقائيًا.
 */
export type NavId = "today" | "program" | "body" | "library" | "progress" | "settings" | "workout" | "history";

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
}

export const NAV: readonly NavEntry[] = [
  { id: "today", href: "/", label: "nav.today", icon: CalendarDays, ready: true, slot: "main" },
  { id: "program", href: "/program", label: "nav.program", icon: ClipboardList, ready: true, slot: "main" },
  { id: "body", href: "/body", label: "nav.body", icon: PersonStanding, ready: true, slot: "main" },
  { id: "library", href: "/library", label: "nav.library", icon: BookOpen, ready: true, slot: "main" },
  { id: "progress", href: "/progress", label: "nav.progress", icon: TrendingUp, ready: false, slot: "main", match: ["/history"] },
  { id: "settings", href: "/settings", label: "nav.settings", icon: Settings, ready: true, slot: "header", match: ["/credits"] },
  // شاشة التمرين بلا شريط تنقل؛ وجودها هنا ليعرف باقي التطبيق هل زر «ابدأ التمرين» له وجهة.
  { id: "workout", href: "/workout/start", label: "today.start", icon: Play, ready: true, slot: "none" },
  { id: "history", href: "/history", label: "nav.progress", icon: History, ready: true, slot: "none" },
];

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
  return [...NAV.filter((item) => item.ready && item.id !== "workout").map((item) => item.href), "/credits"];
}

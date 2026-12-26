/**
 * ما الذي يقدر عليه هذا الجهاز في التذكيرات. دالة صافية تأخذ «بيئة» حتى تُختبر بدون متصفح.
 * لا يوجد خادم إشعارات: التذكير يعمل والتطبيق مفتوح (داخل الصفحة)، ومع الإذن يظهر كإشعار نظام
 * عبر عامل الخدمة ما دام التطبيق يعمل. لا نعد بإشعار والتطبيق مغلق.
 */
export interface NotificationEnv {
  hasNotification: boolean;
  hasServiceWorker: boolean;
  permission: "default" | "granted" | "denied" | null;
  /** آيفون/آيباد (يشمل آيباد الذي يعرّف نفسه كماك). */
  isIOS: boolean;
  /** التطبيق مثبت على الشاشة الرئيسية ويعمل كتطبيق مستقل. */
  standalone: boolean;
}

export type SystemSupport =
  /** إشعارات النظام متاحة (بعد الإذن). */
  | "available"
  /** آيفون في المتصفح: تحتاج تثبيت التطبيق على الشاشة الرئيسية أولًا. */
  | "needs_install"
  /** المتصفح لا يدعمها. */
  | "unsupported";

export interface Capability {
  /** التذكير داخل التطبيق يعمل دائمًا والتطبيق مفتوح. */
  inApp: true;
  system: SystemSupport;
  permission: "default" | "granted" | "denied" | null;
  /** يمكن طلب الإذن الآن. */
  canAsk: boolean;
  /** إشعار النظام يعمل فعلًا الآن. */
  systemActive: boolean;
}

export function detectCapability(env: NotificationEnv): Capability {
  let system: SystemSupport;
  if (env.isIOS && !env.standalone) system = "needs_install";
  else if (!env.hasNotification || !env.hasServiceWorker) system = "unsupported";
  else system = "available";
  const permission = system === "available" ? env.permission : null;
  return {
    inApp: true,
    system,
    permission,
    canAsk: system === "available" && permission === "default",
    systemActive: system === "available" && permission === "granted",
  };
}

/** يقرأ البيئة من المتصفح. خارج المتصفح: لا شيء مدعوم. */
export function readEnv(): NotificationEnv {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return { hasNotification: false, hasServiceWorker: false, permission: null, isIOS: false, standalone: false };
  }
  const ua = navigator.userAgent;
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches === true || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const hasNotification = "Notification" in window;
  return {
    hasNotification,
    hasServiceWorker: "serviceWorker" in navigator,
    permission: hasNotification ? Notification.permission : null,
    isIOS,
    standalone,
  };
}

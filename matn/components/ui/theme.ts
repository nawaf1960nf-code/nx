/**
 * منطق المظهر (بدون "use client" حتى يستورده layout.tsx على السيرفر).
 * التفضيل يُحفظ في localStorage: "system" | "light" | "dark".
 */

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "matn-theme";
export const THEME_CHANGE_EVENT = "matn:theme";

/** يطابق --bg في globals.css؛ يلوّن شريط المتصفح وشريط الحالة في آيفون. */
export const THEME_COLOR: Record<ResolvedTheme, string> = {
  light: "#eff3f1",
  dark: "#0c1719",
};

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

export function readThemePreference(): ThemePreference {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemePreference(stored) ? stored : "system";
  } catch {
    return "system";
  }
}

export function resolveTheme(preference: ThemePreference): ResolvedTheme {
  if (preference !== "system") return preference;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/** يطبّق المظهر على الصفحة ويحدّث لون شريط المتصفح. */
export function applyTheme(preference: ThemePreference): void {
  const resolved = resolveTheme(preference);
  document.documentElement.dataset.theme = resolved;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    meta.content = THEME_COLOR[resolved];
  }
}

export function storeThemePreference(preference: ThemePreference): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    /* تخزين محجوب: المظهر يتغير لهذه الصفحة فقط */
  }
  applyTheme(preference);
  window.dispatchEvent(new Event(THEME_CHANGE_EVENT));
}

/**
 * يعمل داخل <head> قبل أول رسم حتى لا تومض الصفحة بالمظهر الخطأ.
 * نص ثابت بلا أي مدخلات من المستخدم.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var k=${JSON.stringify(THEME_STORAGE_KEY)},p=localStorage.getItem(k),d=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light"}catch(e){}})()`;

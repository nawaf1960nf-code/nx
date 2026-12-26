import { expect, type BrowserContext, type Page } from "@playwright/test";

/** أفعال أمر مذكرة شائعة: لا يجوز أن تظهر في صيغة المؤنث. */
export const MASCULINE = /(^|[\s«(:،.])(اختر|ابدأ|حدد|حدّد|اكتب|كمّل|احفظ|حاول|راجع|سجّل|شارك|انسخ|اضغط|افتح|ارجع|أنشئ|استورد|تراجع عن|فعّل|ألغِ|تأكد|انتظر|احذف|أوقف|استخدم|تقدر)(?=$|[\s»):،.؟!])/;

/** يجمع أخطاء الصفحة والكونسول ومخالفات CSP. نداءه قبل أول goto. */
export function collectProblems(page: Page): string[] {
  const problems: string[] = [];
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message.slice(0, 300)}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // ردود 4xx المتوقعة في اختبارات الرفض يطبعها المتصفح كخطأ شبكة؛ ليست خطأ في الصفحة.
    if (/Failed to load resource/.test(text)) return;
    problems.push(`console: ${text.slice(0, 300)}`);
  });
  void page.addInitScript(() => {
    const w = window as unknown as { __csp?: string[] };
    w.__csp = [];
    document.addEventListener("securitypolicyviolation", (e) => w.__csp?.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return problems;
}

export async function cspViolations(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { __csp?: string[] }).__csp ?? []);
}

export async function noOverflow(page: Page, label: string): Promise<void> {
  const size = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(size.scroll, `${label}: horizontal overflow`).toBeLessThanOrEqual(size.client);
}

/** 320px ثم خط جذر 200%: بلا تجاوز أفقي في الحالتين. يعيد الصفحة لحالها بعدها. */
export async function checkNarrow(page: Page, label: string): Promise<void> {
  const original = page.viewportSize();
  await page.setViewportSize({ width: 320, height: 720 });
  await noOverflow(page, `${label} @320`);
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await noOverflow(page, `${label} @320 + 200%`);
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  if (original) await page.setViewportSize(original);
}

/** كل صفوف جدول من قاعدة التطبيق المحلية (IndexedDB «matn»). */
export async function allRows(page: Page, table: string): Promise<Record<string, unknown>[]> {
  return page.evaluate(async (table) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("matn");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = await new Promise<Record<string, unknown>[]>((resolve, reject) => {
      const request = db.transaction(table).objectStore(table).getAll();
      request.onsuccess = () => resolve(request.result as Record<string, unknown>[]);
      request.onerror = () => reject(request.error);
    });
    db.close();
    return rows;
  }, table);
}

/** المظهر يتبع تفضيل النظام ما لم يختر المستخدم غيره؛ للصور نضبطه مباشرة. */
export async function setTheme(page: Page, theme: "dark" | "light"): Promise<void> {
  await page.emulateMedia({ colorScheme: theme });
  await page.evaluate((theme) => {
    document.documentElement.dataset.theme = theme;
  }, theme);
  await page.waitForTimeout(150);
}

export const SHOTS_ENABLED = process.env.MATN_E2E_SHOTS === "1";

/** صورة للصفحة كاملة بالوضعين، باسم يحمل المشروع (mobile/desktop). تُلتقط فقط مع MATN_E2E_SHOTS=1. */
export async function shots(page: Page, dir: string, name: string, project: string): Promise<void> {
  if (!SHOTS_ENABLED) return;
  for (const theme of ["dark", "light"] as const) {
    await setTheme(page, theme);
    await page.screenshot({ path: `${dir}/${name}-${project}-${theme}.png`, fullPage: true });
  }
}

/* ---------- بناء الحسابات مقابل خادم المرحلة 8 الوهمي (tests/e2e/phase8-stub) ---------- */

export const P8_STUB = "http://localhost:54398";
export const P8_ENABLED = process.env.MATN_E2E_P8_STUB === "1";
const uid = (n: number) => `0b000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const P8_USERS = {
  sara: { id: uid(1), email: "sara@matn.test", password: "Tamreen-Sabah-47" },
  noura: { id: uid(2), email: "noura@matn.test", password: "Shareeka-Sabah-47" },
  coach: { id: uid(3), email: "coach@matn.test", password: "Mudarrib-Sabah-47" },
  other: { id: uid(4), email: "other@matn.test", password: "Ghareeb-Sabah-47" },
} as const;
/** نصوص مزروعة في بيانات سارة الخاصة على السيرفر: لا يجوز أن تظهر لشريك أو مدرب بأي شكل. */
export const P8_SECRETS = ["SECRET-NOTE", "SECRET-MACHINE", "SECRET-ONBOARDING", "SECRET-NUTRITION", "soreness", "readiness", "v1.AAAA"];

/** سياق متصفح جديد مسجَّل الدخول بحساب. كل سياق له عنوان خاص حتى لا تتشارك السياقات حد المحاولات. */
export async function signIn(context: BrowserContext, who: { email: string; password: string }, opts: { voice?: "ar-m" | "ar-f"; ip: string }): Promise<Page> {
  await context.setExtraHTTPHeaders({ "x-real-ip": opts.ip });
  const page = await context.newPage();
  await page.addInitScript((voice) => {
    try {
      window.localStorage.setItem("matn-install-dismissed", "1");
      window.localStorage.setItem("matn-onboarding-skip", "1");
      if (voice) window.localStorage.setItem("matn-voice", voice);
    } catch {
      /* لا تخزين */
    }
  }, opts.voice ?? null);
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({ contentType: "application/javascript", body: "window.turnstile={render(el,o){setTimeout(()=>o.callback('stub-token'),50);return 'w1'},remove(){},reset(){}};" }),
  );
  await page.goto("/login");
  await page.locator('input[name="email"]').fill(who.email);
  await page.locator('input[name="password"]').fill(who.password);
  await page.getByTestId("login-form").locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 20_000 });
  return page;
}

export async function p8Reset(page: Page): Promise<void> {
  expect((await page.request.get(`${P8_STUB}/__reset`)).ok()).toBe(true);
}

export async function p8Table(page: Page, name: string): Promise<Record<string, unknown>[]> {
  return (await (await page.request.get(`${P8_STUB}/__table?name=${name}`)).json()) as Record<string, unknown>[];
}

export function expectNoSecrets(text: string, label: string): void {
  for (const s of P8_SECRETS) expect(text.includes(s), `${label}: leaked "${s}"`).toBe(false);
}

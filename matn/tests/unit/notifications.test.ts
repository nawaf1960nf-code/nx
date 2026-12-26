/** كشف قدرة الجهاز على التذكيرات، وتوقيت التذكير. دوال صافية. */
import { describe, expect, it } from "vitest";
import { detectCapability, readEnv, type NotificationEnv } from "@/lib/notifications/capability";
import { DEFAULT_REMINDER, REMINDER_WINDOW_MIN, msUntilReminder, readReminder, reminderDue, type DueInput } from "@/lib/notifications/schedule";

const env = (over: Partial<NotificationEnv>): NotificationEnv => ({ hasNotification: true, hasServiceWorker: true, permission: "default", isIOS: false, standalone: false, ...over });

describe("قدرة الإشعارات", () => {
  it("متصفح يدعم والإذن لم يُطلب: نقدر نسأل", () => {
    expect(detectCapability(env({}))).toEqual({ inApp: true, system: "available", permission: "default", canAsk: true, systemActive: false });
  });
  it("الإذن ممنوح: إشعار النظام يعمل", () => {
    expect(detectCapability(env({ permission: "granted" }))).toMatchObject({ system: "available", canAsk: false, systemActive: true });
  });
  it("الإذن مرفوض: لا نسأل مرة ثانية ولا ندّعي أنه يعمل", () => {
    expect(detectCapability(env({ permission: "denied" }))).toMatchObject({ system: "available", permission: "denied", canAsk: false, systemActive: false });
  });
  it("آيفون في سفاري (غير مثبت): يحتاج التثبيت أولًا حتى لو واجهة الإشعارات موجودة", () => {
    expect(detectCapability(env({ isIOS: true, standalone: false, permission: "granted" }))).toEqual({ inApp: true, system: "needs_install", permission: null, canAsk: false, systemActive: false });
    expect(detectCapability(env({ isIOS: true, hasNotification: false, permission: null })).system).toBe("needs_install");
  });
  it("آيفون مثبت على الشاشة الرئيسية: متاح", () => {
    expect(detectCapability(env({ isIOS: true, standalone: true }))).toMatchObject({ system: "available", canAsk: true });
  });
  it("آيفون مثبت بنظام قديم بلا واجهة إشعارات: غير مدعوم", () => {
    expect(detectCapability(env({ isIOS: true, standalone: true, hasNotification: false, permission: null })).system).toBe("unsupported");
  });
  it("بلا عامل خدمة أو بلا واجهة إشعارات: غير مدعوم", () => {
    expect(detectCapability(env({ hasServiceWorker: false }))).toMatchObject({ system: "unsupported", canAsk: false, systemActive: false, permission: null });
    expect(detectCapability(env({ hasNotification: false, permission: null })).system).toBe("unsupported");
  });
  it("التذكير داخل التطبيق متاح دائمًا", () => {
    for (const e of [env({}), env({ isIOS: true }), env({ hasNotification: false, hasServiceWorker: false, permission: null })]) expect(detectCapability(e).inApp).toBe(true);
  });
  it("خارج المتصفح: لا شيء مدعوم", () => {
    expect(readEnv()).toEqual({ hasNotification: false, hasServiceWorker: false, permission: null, isIOS: false, standalone: false });
  });
});

const due = (over: Partial<DueInput>): DueInput => ({ prefs: { on: true, weekdays: [], timeMin: 18 * 60, system: false }, today: "2026-03-06", weekday: 5, nowMin: 18 * 60 + 5, plannedToday: true, trainedToday: false, lastShown: null, ...over });

describe("توقيت التذكير", () => {
  it("يظهر في وقته في يوم تمرين", () => {
    expect(reminderDue(due({}))).toBe(true);
  });
  it("لا يظهر: مطفأ، قبل الوقت، بعد النافذة، تمرّن، ظهر اليوم", () => {
    expect(reminderDue(due({ prefs: { ...DEFAULT_REMINDER } }))).toBe(false);
    expect(reminderDue(due({ nowMin: 18 * 60 - 1 }))).toBe(false);
    expect(reminderDue(due({ nowMin: 18 * 60 }))).toBe(true);
    expect(reminderDue(due({ nowMin: 18 * 60 + REMINDER_WINDOW_MIN - 1 }))).toBe(true);
    expect(reminderDue(due({ nowMin: 18 * 60 + REMINDER_WINDOW_MIN }))).toBe(false);
    expect(reminderDue(due({ trainedToday: true }))).toBe(false);
    expect(reminderDue(due({ lastShown: "2026-03-06" }))).toBe(false);
    expect(reminderDue(due({ lastShown: "2026-03-05" }))).toBe(true);
  });
  it("بلا أيام مختارة يتبع أيام البرنامج، ومعها يتبع اختيار المستخدم", () => {
    expect(reminderDue(due({ plannedToday: false }))).toBe(false);
    const prefs = { on: true, weekdays: [0, 5], timeMin: 18 * 60, system: false };
    expect(reminderDue(due({ prefs, plannedToday: false, weekday: 5 }))).toBe(true);
    expect(reminderDue(due({ prefs, plannedToday: true, weekday: 3 }))).toBe(false);
  });
  it("المدة حتى التذكير", () => {
    const prefs = { on: true, weekdays: [], timeMin: 18 * 60, system: false };
    expect(msUntilReminder(prefs, 17 * 60 + 30)).toBe(30 * 60 * 1000);
    expect(msUntilReminder(prefs, 17 * 60 + 59, 30)).toBe(30 * 1000);
    expect(msUntilReminder(prefs, 18 * 60)).toBeNull();
    expect(msUntilReminder({ ...prefs, on: false }, 10)).toBeNull();
  });
  it("قراءة الإعدادات تتجاهل القيم الغريبة", () => {
    expect(readReminder(undefined)).toEqual(DEFAULT_REMINDER);
    expect(readReminder({ notifications: { on: true, weekdays: [6, 1, 1, 9, "x", 2.5], timeMin: 5000, system: "yes" } })).toEqual({ on: true, weekdays: [1, 6], timeMin: DEFAULT_REMINDER.timeMin, system: false });
    expect(readReminder({ notifications: { on: true, weekdays: [], timeMin: 6 * 60 + 30, system: true } })).toEqual({ on: true, weekdays: [], timeMin: 390, system: true });
  });
});

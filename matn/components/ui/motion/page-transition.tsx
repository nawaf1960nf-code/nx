"use client";

import { ViewTransition, type ReactNode } from "react";

/** أنواع الانتقال: تُمرَّر إلى `<Link transitionTypes>` أو `router.push(href, { transitionTypes })`. */
export const NAV_FORWARD = ["nav-forward"];
export const NAV_BACK = ["nav-back"];

/** اتجاه الانتقال بين قسمين في شريط التنقل: القسم الأبعد في الترتيب = «للأمام». */
export function navTypes(fromIndex: number, toIndex: number): string[] | undefined {
  if (fromIndex < 0 || toIndex < 0 || fromIndex === toIndex) return undefined;
  return toIndex > fromIndex ? NAV_FORWARD : NAV_BACK;
}

const BY_TYPE = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "page-fade" } as const;

/**
 * يغلّف محتوى الصفحة: عند التنقل يتلاشى القديم ويدخل الجديد (بإزاحة اتجاهية إن حُدد نوع الانتقال).
 * يعتمد على View Transitions في المتصفح؛ بلا دعم يتبدل المحتوى فورًا كما كان.
 * التحديثات العادية داخل الصفحة (setState) لا تشغّله: فقط التنقل وما يجري داخل Transition.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition enter={BY_TYPE} exit={BY_TYPE} update={BY_TYPE} default="none">
      {children}
    </ViewTransition>
  );
}

/** عنصر مشترك بين صفحتين (صورة تمرين في القائمة ثم في التفاصيل): يتحول من مكانه القديم إلى الجديد. */
export function SharedElement({ name, children }: { name: string; children: ReactNode }) {
  return (
    <ViewTransition name={name} share="shared" default="none">
      {children}
    </ViewTransition>
  );
}

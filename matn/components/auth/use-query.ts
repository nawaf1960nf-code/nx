"use client";

import { useSyncExternalStore } from "react";

const noop = () => () => {};

/** يقرأ معامل الرابط بعد الترطيب (الصفحات ثابتة، فلا نقرأه في السيرفر). */
export function useQueryParam(name: string): string | null {
  return useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get(name),
    () => null,
  );
}

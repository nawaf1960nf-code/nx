import { useMemo } from "react";
import type { MessageKey } from "@/lib/i18n";
import type { Vars } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/react";

/** مفاتيح نصوص المجسم. النصوص نفسها في lib/i18n/messages/body.ts. */
export type BodyMessageKey = Extract<MessageKey, `body.${string}`>;

export function useBodyT(): { t: (key: BodyMessageKey, vars?: Vars) => string; locale: "ar" | "en" } {
  const { t, locale } = useT();
  return useMemo(() => ({ t, locale }), [t, locale]);
}

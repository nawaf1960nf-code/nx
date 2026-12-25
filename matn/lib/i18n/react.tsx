"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { DEFAULT_VOICE, formatNumber, isVoice, type NumberOptions, type Voice } from "./core";
import { getTranslator, type Translator } from "./index";

const STORAGE_KEY = "matn-voice";
const CHANGE_EVENT = "matn:voice";

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener("storage", onChange);
  };
}

function readStoredVoice(): Voice | null {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isVoice(stored) ? stored : null;
  } catch {
    return null; // تخزين محجوب (تصفح خاص): نبقى على الافتراضي.
  }
}

interface I18nContextValue extends Translator {
  setVoice: (voice: Voice) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export interface I18nProviderProps {
  /** الصيغة عند أول رسم (من السيرفر). اختيار المستخدم المحفوظ يغلبها بعد الترطيب. */
  initialVoice?: Voice;
  children: ReactNode;
}

export function I18nProvider({ initialVoice = DEFAULT_VOICE, children }: I18nProviderProps) {
  const voice = useSyncExternalStore(
    subscribe,
    () => readStoredVoice() ?? initialVoice,
    () => initialVoice,
  );

  const setVoice = useCallback((next: Voice) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* لا تخزين: التغيير يبقى لهذه الجلسة فقط عبر الحدث أدناه */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const value = useMemo<I18nContextValue>(() => ({ ...getTranslator(voice), setVoice }), [voice, setVoice]);

  // لغة واتجاه الصفحة يتبعان الصيغة حتى يقرأ قارئ الشاشة بالنطق الصحيح.
  useEffect(() => {
    const root = document.documentElement;
    root.lang = value.locale;
    root.dir = value.dir;
  }, [value.locale, value.dir]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** المترجم الحالي. خارج المزوّد يرجع الصيغة الافتراضية (مفيد في الاختبارات). */
export function useT(): I18nContextValue {
  const context = useContext(I18nContext);
  return useMemo(() => context ?? { ...getTranslator(DEFAULT_VOICE), setVoice: () => {} }, [context]);
}

export interface NumProps extends NumberOptions {
  value: number;
  className?: string;
}

/** رقم غربي بعرض ثابت داخل <bdi> حتى لا يقلب ترتيب السطر العربي. */
export function Num({ value, className, ...options }: NumProps) {
  return (
    <bdi data-num="" dir="ltr" translate="no" className={className}>
      {formatNumber(value, options)}
    </bdi>
  );
}

export interface LtrProps {
  children: ReactNode;
  className?: string;
  lang?: string;
}

/** اسم أو مصطلح لاتيني داخل نص عربي (اسم تمرين إنجليزي، بريد، رمز). */
export function Ltr({ children, className, lang = "en" }: LtrProps) {
  return (
    <bdi dir="ltr" lang={lang} className={className}>
      {children}
    </bdi>
  );
}
